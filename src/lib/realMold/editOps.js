// 실제 STEP 솔리드에 수정 레시피(ops)를 차례로 적용한다 (OpenCascade · replicad). 원본 STEP 은 그대로 두고 레시피만 저장한다.
// op: { kind: 'draft', angle, dir[3], h, region? } · { kind: 'fill' | 'cut', c[3], s[3] } · { kind: 'scale', factor }
import * as R from 'replicad';

const vol = (s) => { try { return s ? R.measureVolume(s) : 0; } catch { return 0; } };
const dot = (n, d) => n.x * d[0] + n.y * d[1] + n.z * d[2];
const inBox = (p, b) => [0, 1, 2].every((k) => p[k] >= b.c[k] - b.s[k] / 2 && p[k] <= b.c[k] + b.s[k] / 2);
const CURVED = ['CYLINDRE', 'CYLINDER', 'CONE'];
export const boxShape = (op) => R.makeBox(op.c.map((v, k) => v - op.s[k] / 2), op.c.map((v, k) => v + op.s[k] / 2));

// 곡면(원기둥·원뿔)은 축이 빼기 방향과 나란할 때만 구배를 넣을 수 있다 — 여러 점의 법선이 모두 옆을 보는지 본다
function sideways(f, d, lim) {
  if (f.geomType === 'PLANE') return Math.abs(dot(f.normalAt(), d)) < lim;
  return [[0.15, 0.5], [0.5, 0.15], [0.85, 0.85], [0.5, 0.5]].every(([u, v]) => Math.abs(dot(f.normalAt(f.pointOnSurface(u, v)), d)) < lim);
}

function tryDraft(solid, picked, op) {
  const oc = R.getOC();
  const d = op.dir;
  const builder = new oc.BRepOffsetAPI_DraftAngle(solid.wrapped);
  const pln = new oc.gp_Pln(new oc.gp_Pnt(d[0] * op.h, d[1] * op.h, d[2] * op.h), new oc.gp_Dir(d[0], d[1], d[2]));
  const dir = new oc.gp_Dir(d[0], d[1], d[2]);
  let done = 0;
  try {
    for (const [f, ang] of picked) {
      builder.Add(f.wrapped, dir, (ang * Math.PI) / 180, pln, false);
      if (builder.AddDone()) done++; else builder.Remove(f.wrapped);
    }
    builder.Build(new oc.Message_ProgressRange());
    if (!builder.IsDone() || !done) return null;
    const shape = R.cast(builder.ModifiedShape(solid.wrapped));
    return vol(shape) > 0 ? { shape, done } : null;
  } catch {
    return null;
  } finally { builder.delete(); pln.delete(); dir.delete(); }
}

function draft(solid, op) {
  const d = op.dir;
  const lim = Math.sin((op.angle * Math.PI) / 180) * 0.98;
  const picked = [];
  let freeform = 0;
  for (const f of solid.faces) {
    const c = f.center;
    if (op.region && !inBox([c.x, c.y, c.z], op.region)) continue;
    const plane = f.geomType === 'PLANE';
    const mid = plane ? f.normalAt() : f.normalAt(f.pointOnSurface(0.5, 0.5));
    if (Math.abs(dot(mid, d)) >= lim) continue;
    if (!plane && !CURVED.includes(f.geomType)) { if (sideways(f, d, lim)) freeform++; continue; }
    if (!sideways(f, d, lim)) continue;
    // 파팅면 위(캐비티 쪽)는 빼기 방향으로, 아래(코어 쪽)는 반대로 기울인다
    picked.push([f, dot(c, d) >= op.h ? op.angle : -op.angle]);
  }
  if (!picked.length) return { shape: solid, msg: freeform ? `평면·원통 측벽이 없습니다. 자유곡면 ${freeform}면은 원본 CAD 에서 구배를 넣어야 합니다` : '구배가 부족한 측벽이 없습니다', ok: !freeform };
  // 한 번에 안 되면 한 면씩 더해 가며 되는 면만 남긴다 (최대 40면)
  let res = tryDraft(solid, picked, op);
  if (!res) {
    let keep = [];
    for (const p of picked.slice(0, 40)) { const r = tryDraft(solid, [...keep, p], op); if (r) { keep = [...keep, p]; res = r; } }
  }
  if (!res) throw new Error('구배를 넣지 못했습니다 (면 연결이 복잡합니다). 범위를 좁혀 다시 해 보세요');
  const { shape, done } = res;
  const failed = picked.length - done;
  const notes = [`측벽 ${done}면에 ${op.angle}° 구배`];
  if (failed) notes.push(`${failed}면은 엔진이 기울이지 못함`);
  if (freeform) notes.push(`자유곡면 ${freeform}면은 원본 CAD 수정 필요`);
  return { shape, msg: notes.join(' · '), ok: !failed && !freeform };
}

export function applyOps(solid, ops) {
  let s = solid;
  const log = [];
  for (const op of ops) {
    const before = vol(s);
    try {
      let r;
      if (op.kind === 'draft') r = draft(s, op);
      else if (op.kind === 'fill') r = { shape: s.fuse(boxShape(op)), ok: true };
      else if (op.kind === 'cut') r = { shape: s.cut(boxShape(op)), ok: true };
      else if (op.kind === 'scale') {
        const [a, b] = s.boundingBox.bounds;
        r = { shape: s.scale(op.factor, [0, 1, 2].map((k) => (a[k] + b[k]) / 2)), ok: true };
      } else throw new Error(`알 수 없는 수정: ${op.kind}`);
      const after = vol(r.shape);
      if (!(after > 0)) throw new Error('결과가 올바른 솔리드가 아닙니다');
      const dv = Math.round(((after - before) / 1000) * 100) / 100;
      log.push({ ok: r.ok, msg: [r.msg, op.kind !== 'draft' || dv ? `부피 ${dv >= 0 ? '+' : ''}${dv}cm³` : ''].filter(Boolean).join(' · ') });
      s = r.shape;
    } catch (e) {
      log.push({ ok: false, failed: true, msg: typeof e === 'number' || !e?.message ? '솔리드 연산이 실패했습니다 (상자 위치 · 크기를 바꿔 보세요)' : e.message });
    }
  }
  return { shape: s, log, volume: vol(s) };
}