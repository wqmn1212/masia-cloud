// 채팅 3면도 → STEP 바로 내려받기. 3D 화면에 보이는 모양과 STEP 의 모양이 같을 때만 파일을 준다.
import { shellGeometries } from '../../components/quickcad/threeViewMesh.js';
import { cleanBrief } from '../../../base44/shared/threeView.ts';
import { programFromThreeView } from './fromThreeView.js';

const VOLUME_TOL = 0.01; // 화면은 곡면을 잘게 나눈 평면으로 그리므로 부피가 조금 다르다
const SIZE_TOL = 0.1;    // mm

/** 3D 화면에 그리는 몸통(상판·하판)의 부피와 바깥 크기. 좌표는 형상 프로그램과 같다 (바닥 한가운데가 0, 앞 = −Y) */
export function screenBody(b) {
  let volume = 0; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const shells = Object.values(shellGeometries(b));
  for (const { geo, lines } of shells) {
    const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count; let v = 0;
    const at = (i) => { const k = ix ? ix.getX(i) : i; return [p.getX(k), -p.getZ(k), p.getY(k)]; };
    for (let i = 0; i < n; i += 3) {
      const [q, r, s] = [at(i), at(i + 1), at(i + 2)];
      v += (q[0] * (r[1] * s[2] - r[2] * s[1]) - q[1] * (r[0] * s[2] - r[2] * s[0]) + q[2] * (r[0] * s[1] - r[1] * s[0])) / 6;
      for (const t of [q, r, s]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], t[k]); hi[k] = Math.max(hi[k], t[k]); }
    }
    volume += Math.abs(v);
    geo.dispose(); lines.forEach((l) => l.dispose());
  }
  return { count: shells.length, volume, lo, hi };
}

const apart = (a, b) => Math.max(...[0, 1, 2].flatMap((k) => [Math.abs(a.lo[k] - b.lo[k]), Math.abs(a.hi[k] - b.hi[k])]));

/** 다르면 이유를 담은 Error. r = programToStep 결과 */
export function verifyStep(r, screen, partCount) {
  if (r.parts.length !== partCount) throw new Error(`부품 수가 다릅니다 (화면 ${partCount}개, STEP ${r.parts.length}개)`);
  if (r.read.solids !== r.made.solids || Math.abs(r.read.volume - r.made.volume) > r.made.volume * 0.001 || apart(r.read, r.made) > SIZE_TOL) throw new Error('만든 STEP 을 다시 읽었더니 모양이 달라 내려받지 않았습니다');
  const body = r.parts.filter((p) => /^body(_|$)/.test(p.id));
  const box = { lo: [0, 1, 2].map((k) => Math.min(...body.map((p) => p.lo[k]))), hi: [0, 1, 2].map((k) => Math.max(...body.map((p) => p.hi[k]))) };
  const diff = Math.abs(body.reduce((a, p) => a + p.volume, 0) - screen.volume) / screen.volume;
  if (body.length !== screen.count || diff > VOLUME_TOL || apart(box, screen) > SIZE_TOL) throw new Error(`화면과 STEP 의 몸통 모양이 달라 내려받지 않았습니다 (부피 차이 ${(diff * 100).toFixed(1)}%). 모서리 R·테두리·벽 두께를 조금 바꿔 다시 해 보세요`);
}

/**
 * @param raw 3면도 brief · @param run (program, params) => programToStep 결과 (화면에서는 CAD 워커)
 * @returns {{ buffer: ArrayBuffer, notes: string[], parts: string[] }}
 */
export async function threeViewStep(raw, run) {
  const b = cleanBrief(raw);
  const c = programFromThreeView(b, { exact: true });
  const r = await run(c.program, c.params);
  verifyStep(r, screenBody(b), c.program.parts.length + (b.split_z > 0 ? 1 : 0));
  return { buffer: r.buffer, notes: [...c.notes, ...r.notes], parts: r.parts.map((p) => p.name) };
}

export const stepFileName = (title, rev) => `${(title || '3D').replace(/[\\/:*?"<>|]/g, '_')}_${rev ? `R${String(rev).padStart(2, '0')}` : '미저장'}.step`;
