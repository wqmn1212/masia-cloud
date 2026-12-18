// 전개도 → 접을 수 있는 삼각형 (전개 좌표 x,u,w 로 저장해 두고 접을 때마다 옮긴다)
import { ShapeUtils, Vector2 } from 'three';

const SLICES = 16; // 굽힘 구간 한 곳을 나눌 띠 수

function clip(poly, lo, hi) {
  const cut = (P, keep, edge) => {
    const out = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], ka = keep(a), kb = keep(b);
      if (ka) out.push(a);
      if (ka !== kb) { const s = (edge - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * s, edge]); }
    }
    return out;
  };
  let p = cut(poly, q => q[1] >= lo, lo);
  if (p.length < 3) return [];
  p = cut(p, q => q[1] <= hi, hi);
  return p.length < 3 ? [] : p;
}

/** { tris: Float32Array (x,u,w ×3 per 삼각형), edges: Float32Array (선분) } */
export function flatMesh({ outline, holes }, zones, t) {
  const cuts = zones.flatMap(z => Array.from({ length: SLICES + 1 }, (_, i) => z.u0 + (z.u1 - z.u0) * i / SLICES)).sort((a, b) => a - b);
  const strips = cuts.length ? [[-Infinity, cuts[0]], ...cuts.slice(1).map((c, i) => [cuts[i], c]), [cuts.at(-1), Infinity]] : [[-Infinity, Infinity]];
  const v2 = p => new Vector2(p[0], p[1]);
  // 윤곽은 반시계, 구멍은 시계 방향으로 맞춘다
  const ccw = l => (ShapeUtils.isClockWise(l.map(v2)) ? l.slice().reverse() : l);
  const cw = l => (ShapeUtils.isClockWise(l.map(v2)) ? l : l.slice().reverse());
  const outer = ccw(outline), hs = holes.map(cw);
  const all = [outer, ...hs].flat();
  const idx = ShapeUtils.triangulateShape(outer.map(v2), hs.map(h => h.map(v2)));
  const tris = [];
  for (const tri of idx) {
    const P = tri.map(i => all[i]);
    const lo = Math.min(...P.map(p => p[1])), hi = Math.max(...P.map(p => p[1]));
    for (const [a, b] of strips) {
      if (b <= lo || a >= hi) continue;
      const q = clip(P, a, b);
      for (let i = 1; i < q.length - 1; i++) {
        for (const v of [q[0], q[i], q[i + 1]]) tris.push(v[0], v[1], t);
        for (const v of [q[0], q[i + 1], q[i]]) tris.push(v[0], v[1], 0);
      }
    }
  }
  const edges = [];
  for (const loop of [outer, ...hs]) {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length], pts = [a];
      if (b[1] !== a[1]) for (const s of cuts.map(c => (c - a[1]) / (b[1] - a[1])).filter(s => s > 0 && s < 1).sort((x, y) => x - y)) pts.push([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]);
      pts.push(b);
      for (let k = 0; k < pts.length - 1; k++) {
        const p = pts[k], q = pts[k + 1];
        tris.push(p[0], p[1], 0, q[0], q[1], 0, q[0], q[1], t, p[0], p[1], 0, q[0], q[1], t, p[0], p[1], t);
        edges.push(p[0], p[1], t, q[0], q[1], t, p[0], p[1], 0, q[0], q[1], 0);
      }
    }
  }
  return { tris: new Float32Array(tris), edges: new Float32Array(edges) };
}

/** 전개 좌표 배열을 접은 좌표로 옮겨 out 에 쓴다 */
export function foldInto(src, out, map, frac) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < src.length; i += 3) {
    const p = map(src[i], src[i + 1], src[i + 2], frac);
    out[i] = p[0]; out[i + 1] = p[1]; out[i + 2] = p[2];
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
    if (p[2] < z0) z0 = p[2]; if (p[2] > z1) z1 = p[2];
  }
  return { min: [x0, y0, z0], max: [x1, y1, z1] };
}

/** 이진 STL (접은 모양) */
export function toStl(pos) {
  const n = pos.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  dv.setUint32(80, n, true);
  for (let k = 0; k < n; k++) {
    const o = 84 + k * 50, p = pos.subarray(k * 9, k * 9 + 9);
    const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    [nx, ny, nz, ...p].forEach((v, j) => dv.setFloat32(o + j * 4, v, true));
  }
  return buf;
}
