// 조립 계산용 벡터·쿼터니언 (단위 mm, 쿼터니언은 [x, y, z, w]). three.js 를 쓰지 않아 워커와 Node 검산에서 같이 돈다.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const n = len(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

export const QI = [0, 0, 0, 1];
export const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qInv = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qNorm = (q) => { const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return q.map((v) => v / n); };
export const qAxis = (axis, deg) => { const a = norm(axis), h = (deg * Math.PI) / 360, s = Math.sin(h); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(h)]; };
export const qRot = (q, v) => {
  const u = [q[0], q[1], q[2]], t = mul(cross(u, v), 2);
  return add(add(v, mul(t, q[3])), cross(u, t));
};
/** 쿼터니언 → 축과 각도(도) */
export function qToAxisAngle(q) {
  const n = qNorm(q), s = Math.hypot(n[0], n[1], n[2]);
  if (s < 1e-9) return { axis: [0, 0, 1], deg: 0 };
  return { axis: [n[0] / s, n[1] / s, n[2] / s], deg: (2 * Math.atan2(s, n[3]) * 180) / Math.PI };
}
/** 단위 벡터 a 를 b 로 돌리는 가장 짧은 회전 */
export function qFromTo(a, b) {
  const d = dot(a, b);
  if (d > 1 - 1e-12) return QI;
  if (d < -1 + 1e-9) { // 정반대: 아무 수직 축으로 180도
    const ax = Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    return qAxis(ax, 180);
  }
  const c = cross(a, b);
  return qNorm([c[0], c[1], c[2], 1 + d]);
}
/** 3축(열 벡터 x, y, z) → 쿼터니언 */
export function qFromBasis(x, y, z) {
  const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; return qNorm([(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]); }
  if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; return qNorm([s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]); }
  if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; return qNorm([(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]); }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return qNorm([(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]);
}

export const apply = (p, q, v) => add(qRot(q, v), p);
export const applyInv = (p, q, v) => qRot(qInv(q), sub(v, p));

/** 상자 [x0,y0,z0,x1,y1,z1] 를 옮긴 뒤의 축 나란한 상자 */
export function boxOf(bbox, p, q) {
  const r = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const w = apply(p, q, [bbox[i & 1 ? 3 : 0], bbox[i & 2 ? 4 : 1], bbox[i & 4 ? 5 : 2]]);
    for (let k = 0; k < 3; k++) { r[k] = Math.min(r[k], w[k]); r[k + 3] = Math.max(r[k + 3], w[k]); }
  }
  return r;
}
export const boxCenter = (b) => [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
export const boxSize = (b) => [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
export function boxUnion(list) {
  const r = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const b of list) for (let k = 0; k < 3; k++) { r[k] = Math.min(r[k], b[k]); r[k + 3] = Math.max(r[k + 3], b[k + 3]); }
  return r;
}
export const boxOk = (b) => !!b && b[0] <= b[3];
export function meshBox(V) {
  const r = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { const v = V[i + k]; if (v < r[k]) r[k] = v; if (v > r[k + 3]) r[k + 3] = v; }
  return r;
}
