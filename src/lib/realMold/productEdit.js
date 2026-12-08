// 제품 수정 레시피(ops) 화면용 규칙: 이름 · 제안 · 기본값 (원래 STEP 좌표, mm)
import { undercutBoxes } from './undercutBoxes';
import { partingHeight } from './splitPlan';

export const OP_KINDS = [
  ['draft', '측벽 구배 넣기'],
  ['fill', '살 붙이기 (상자)'],
  ['cut', '살 빼기 (상자)'],
  ['scale', '전체 배율'],
];
const r1 = (v) => Math.round(v * 10) / 10;
const uid = () => Math.random().toString(36).slice(2, 9);

export function opLabel(op) {
  if (op.kind === 'draft') return `측벽 구배 ${op.angle}°${op.region ? ' (지정 범위)' : ' (전체 측벽)'}`;
  if (op.kind === 'scale') return `전체 배율 × ${op.factor}`;
  return `${op.kind === 'fill' ? '살 붙이기' : '살 빼기'} ${op.s.map(r1).join(' × ')}mm @ (${op.c.map(r1).join(', ')})`;
}

/** 빈 수정 한 건 — 현재 검토 결과(빼기 방향 · 파팅 높이 · 제품 중심)로 채운다 */
export function newOp(kind, result, draftMin = 1) {
  const [mn, mx] = result.summary.bounds || boundsOf(result);
  const c = mn.map((v, k) => r1((v + mx[k]) / 2));
  if (kind === 'draft') return { id: uid(), kind, angle: Math.max(1, draftMin), dir: result.pull.dir, h: partingHeight(result) ?? 0, region: null, reason: '' };
  if (kind === 'scale') return { id: uid(), kind, factor: 1, reason: '' };
  return { id: uid(), kind, c, s: [10, 10, 5], reason: '' };
}

function boundsOf(result) {
  const V = result.mesh.V;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], V[i + k]); mx[k] = Math.max(mx[k], V[i + k]); }
  return [mn, mx];
}

/** 검토 결과에서 바로 적용해 볼 수 있는 수정 제안 (모두 비교 화면에서 확인 필요) */
export function suggestOps(result, report, draftMin = 1) {
  const out = [];
  const draftIt = report.items.find((it) => it.id === 'draft' && ['hi', 'mid'].includes(it.level));
  if (draftIt) out.push({ target: 'draft', short: `최소 구배 ${Math.max(1, draftMin)}° 넣기`, why: `구배 부족: ${draftIt.text.ko}`, op: { ...newOp('draft', result, draftMin), reason: '구배 부족 측벽에 최소 구배 적용' } });
  const [mn, mx] = boundsOf(result);
  const d = result.pull.dir;
  const boxes = undercutBoxes(result);
  result.undercuts.forEach((u, i) => {
    const [a, b] = boxes[i];
    // 메우기: 언더컷 면에서 빼기 반대쪽(제품 바닥)까지 채워 빠지게 만든다
    const fa = a.slice(), fb = b.slice();
    d.forEach((v, k) => { if (v > 0.5) fa[k] = mn[k]; if (v < -0.5) fb[k] = mx[k]; });
    out.push({ target: `uc:${i}`, short: '메우기', why: `언더컷 ${i + 1} (깊이 ${r1(u.depth)}mm) 메우기`, op: { id: uid(), kind: 'fill', c: fa.map((v, k) => r1((v + fb[k]) / 2)), s: fa.map((v, k) => r1(Math.max(0.5, fb[k] - v))), reason: `언더컷 ${i + 1} 메워서 슬라이드 없이 빼기` } });
    // 깎아내기: 언더컷 면을 빼는 방향(release)으로 깊이만큼 덜어낸다
    const ca = a.map((v) => v - 0.5), cb = b.map((v) => v + 0.5);
    u.release.forEach((v, k) => { if (v > 0.5) cb[k] += u.depth; if (v < -0.5) ca[k] -= u.depth; });
    out.push({ target: `uc:${i}`, short: '깎아내기', why: `언더컷 ${i + 1} 깎아내기`, op: { id: uid(), kind: 'cut', c: ca.map((v, k) => r1((v + cb[k]) / 2)), s: ca.map((v, k) => r1(cb[k] - v)), reason: `언더컷 ${i + 1} 걸림 부위 제거` } });
  });
  return out;
}

/** 저장된 버전 요약 한 줄 */
export const versionLabel = (v) => (v ? `v${v.no} · ${v.ops.length}건 수정${v.reason ? ` · ${v.reason}` : ''}` : '원본');