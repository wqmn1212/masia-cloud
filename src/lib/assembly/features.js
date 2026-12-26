// 메시에서 평평한 면·둥근 구멍 찾기: 부품을 면에 붙이고 구멍 가운데에 맞출 때 쓴다 (형상 좌표, mm)
import { weldVertices, computeFaceData, buildTopology, buildBvh } from '../moldReview/geometry.js';
import { cross, dot, norm } from './math.js';

const FLAT = Math.cos((0.6 * Math.PI) / 180); // 같은 평면으로 보는 각도
const n4 = (v) => Math.round(v * 1e4) / 1e4;

/** 닫힌 고리의 원 맞추기 (Kåsa 최소제곱). 원이 아니면 null */
function fitCircle(pts) {
  const n = pts.length;
  if (n < 8) return null;
  let mx = 0, my = 0;
  for (const p of pts) { mx += p[0]; my += p[1]; }
  mx /= n; my /= n;
  let suu = 0, svv = 0, suv = 0, su = 0, sv = 0;
  for (const p of pts) { const u = p[0] - mx, v = p[1] - my, w = u * u + v * v; suu += u * u; svv += v * v; suv += u * v; su += u * w; sv += v * w; }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-12) return null;
  const a = (su * svv - sv * suv) / (2 * det), b = (sv * suu - su * suv) / (2 * det);
  const r = Math.sqrt(a * a + b * b + (suu + svv) / n);
  let err = 0; const ang = [];
  for (const p of pts) { const dx = p[0] - mx - a, dy = p[1] - my - b; err = Math.max(err, Math.abs(Math.hypot(dx, dy) - r)); ang.push(Math.atan2(dy, dx)); }
  if (err > Math.max(0.02 * r, 0.02)) return null;
  ang.sort((x, y) => x - y);
  let gap = ang[0] + Math.PI * 2 - ang[n - 1];
  for (let i = 1; i < n; i++) gap = Math.max(gap, ang[i] - ang[i - 1]);
  return gap > 1 ? null : { x: mx + a, y: my + b, r };
}

/**
 * @returns {{ V, F, bbox, bvh, reg: Int32Array, faces: Array<{ n, x, y, d, area, box:[u0,v0,u1,v1], holes:[{ c, r, hole }] }> }}
 *   reg[삼각형] = 면 번호. 면의 (u, v) 좌표 = (점·x, 점·y), 평면은 점·n = d
 */
export function analyzeMesh(Vin, Fin) {
  const w = weldVertices(Vin, Fin);
  const { V, F } = w, nt = F.length / 3;
  const { N, A } = computeFaceData(V, F);
  const { triNb } = buildTopology(F, V.length / 3);
  const reg = new Int32Array(nt).fill(-1);
  const faces = [];
  const order = Array.from({ length: nt }, (_, i) => i).sort((a, b) => A[b] - A[a]);
  const eps = Math.max(0.004, w.diag * 2e-5);
  const P = (i) => [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]];
  for (const s of order) {
    if (reg[s] >= 0) continue;
    const id = faces.length, n = [N[s * 3], N[s * 3 + 1], N[s * 3 + 2]];
    const d = dot(n, P(F[s * 3])), list = [s];
    reg[s] = id;
    let area = 0;
    const rim = [], rise = new Map(); // 경계 간선 [a, b], 그 너머가 면보다 얼마나 솟았는지
    for (let i = 0; i < list.length; i++) {
      const t = list[i]; area += A[t];
      for (let k = 0; k < 3; k++) {
        const u = triNb[t * 3 + k], a = F[t * 3 + k], b = F[t * 3 + ((k + 1) % 3)];
        if (u >= 0 && reg[u] === id) continue;
        if (u >= 0 && reg[u] < 0 && N[u * 3] * n[0] + N[u * 3 + 1] * n[1] + N[u * 3 + 2] * n[2] > FLAT) {
          const c = [0, 1, 2].map((m) => Math.abs(dot(n, P(F[u * 3 + m])) - d));
          if (Math.max(...c) < eps) { reg[u] = id; list.push(u); continue; }
        }
        rim.push([a, b]);
        if (u >= 0) rise.set(a, [0, 1, 2].reduce((m, j) => { const h = dot(n, P(F[u * 3 + j])) - d; return Math.abs(h) > Math.abs(m) ? h : m; }, 0));
      }
    }
    // 가로축: 가장 긴 곧은 테두리 방향
    let bx = null, bl = 0;
    for (const [a, b] of rim) { const p = P(a), q = P(b), e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...e); if (l > bl + 1e-6) { bl = l; bx = e; } }
    let x = bx ? norm(bx) : norm(Math.abs(n[2]) < 0.9 ? cross([0, 0, 1], n) : [1, 0, 0]);
    x = norm([x[0] - n[0] * dot(x, n), x[1] - n[1] * dot(x, n), x[2] - n[2] * dot(x, n)]);
    let y = cross(n, x);
    // 가로 = 세계 축에 가까운 쪽으로 방향 통일 (같은 면에서 부품이 뒤집히지 않게)
    const big = (a) => { const m = a.map(Math.abs), k = m.indexOf(Math.max(...m)); return { k, s: Math.sign(a[k]) }; };
    const kx = big(x), ky = big(y);
    if (ky.k < kx.k) { const t = x; x = y; y = [-t[0], -t[1], -t[2]]; }
    if (big(x).s < 0) { x = [-x[0], -x[1], -x[2]]; y = [-y[0], -y[1], -y[2]]; }
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    const uv = (i) => { const p = P(i); return [dot(p, x), dot(p, y)]; };
    for (const [a] of rim) { const [u, v] = uv(a); box[0] = Math.min(box[0], u); box[1] = Math.min(box[1], v); box[2] = Math.max(box[2], u); box[3] = Math.max(box[3], v); }
    const face = { n: n.map(n4), x: x.map(n4), y: y.map(n4), d, area, box, holes: [] };
    faces.push(face);
    if (rim.length < 8 || rim.length > 4000) continue;
    // 테두리를 고리로 잇고 원인지 본다
    const next = new Map();
    for (const [a, b] of rim) { if (!next.has(a)) next.set(a, []); next.get(a).push(b); }
    const used = new Set();
    for (const [a0] of rim) {
      if (used.has(a0)) continue;
      const loop = [a0]; used.add(a0);
      let cur = a0, closed = false;
      for (let guard = 0; guard < rim.length; guard++) {
        const nx = (next.get(cur) || []).find((b) => b === a0 || !used.has(b));
        if (nx === undefined) break;
        if (nx === a0) { closed = true; break; }
        used.add(nx); loop.push(nx); cur = nx;
      }
      if (!closed || loop.length < 8) continue;
      const pts = loop.map(uv), c = fitCircle(pts);
      if (!c || c.r < 0.3) continue;
      let turn = 0;
      for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; turn += p[0] * q[1] - q[0] * p[1]; }
      // 면 위로 솟은 기둥의 밑동은 구멍이 아니다
      if (turn < 0 && loop.reduce((m, i) => m + (rise.get(i) || 0), 0) > 0) continue;
      face.holes.push({ c: [0, 1, 2].map((k) => x[k] * c.x + y[k] * c.y + n[k] * d), r: Math.round(c.r * 1000) / 1000, hole: turn < 0 });
    }
  }
  return { V, F, bbox: w.bbox, reg, faces, bvh: buildBvh(V, F) };
}
