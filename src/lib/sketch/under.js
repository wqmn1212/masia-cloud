// 깔아 두고 따라 그리는 도면. 그림 파일(PDF·사진·DWG 미리보기)은 그림으로, DXF 는 선으로 깐다.
// 자리: 도면 가운데가 at 에 오고, s 배(그림은 화소당 mm, DXF 는 도면 단위당 mm) 크기로 rot 도 돌아간다.
import { get, n as num, read } from '../../components/cad2d/dxf.js';
import { dist2 } from './model.js';

const RAD = Math.PI / 180, UNIT = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 };
/** 도면 좌표(가운데 기준, 위가 +) → 그림 평면 */
export function underTo(u, p) { const c = Math.cos(u.rot * RAD), s = Math.sin(u.rot * RAD), x = p[0] * u.s, y = p[1] * u.s; return [u.at[0] + x * c - y * s, u.at[1] + x * s + y * c]; }
/** 그림 평면 → 도면 좌표 */
export function underFrom(u, q) { const c = Math.cos(u.rot * RAD), s = Math.sin(u.rot * RAD), x = q[0] - u.at[0], y = q[1] - u.at[1]; return [(x * c + y * s) / u.s, (-x * s + y * c) / u.s]; }
/** 도면 위 두 점 사이가 len mm 가 되게 크기를 맞춘다. 첫 점은 제자리에 둔다 */
export function calibrate(u, q1, q2, len) {
  const d = dist2(q1, q2);
  if (!(len > 0) || d < 1e-9) return u;
  const a = underFrom(u, q1), next = { ...u, s: (u.s * len) / d }, b = underTo(next, a);
  return { ...next, at: [u.at[0] + q1[0] - b[0], u.at[1] + q1[1] - b[1]] };
}
/** 두 점을 잇는 선이 가로가 되게 돌린다 (세로에 가까우면 세로로) */
export function level(u, q1, q2) {
  const t = Math.atan2(q2[1] - q1[1], q2[0] - q1[0]) / RAD, d = Math.round(t / 90) * 90 - t, a = underFrom(u, q1), next = { ...u, rot: ((u.rot + d + 540) % 360) - 180 }, b = underTo(next, a);
  return { ...next, at: [u.at[0] + q1[0] - b[0], u.at[1] + q1[1] - b[1]] };
}
export const shift = (u, from, to) => ({ ...u, at: [u.at[0] + to[0] - from[0], u.at[1] + to[1] - from[1]] });

const deg = (a) => a * RAD, at = (c, r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
/** 2×3 행렬 (이동·회전·크기) */
const mat = (x, y, a, sx, sy) => { const c = Math.cos(a), s = Math.sin(a); return [c * sx, s * sx, -s * sy, c * sy, x, y]; };
const mulM = (m, k) => [m[0] * k[0] + m[2] * k[1], m[1] * k[0] + m[3] * k[1], m[0] * k[2] + m[2] * k[3], m[1] * k[2] + m[3] * k[3], m[0] * k[4] + m[2] * k[5] + m[4], m[1] * k[4] + m[3] * k[5] + m[5]];
const on = (m, p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];

/** ASCII DXF → { geo: [직선·원·호], w, h, scale: 단위당 mm, skipped }. 좌표는 도면 가운데 기준 */
export function dxfGeo(bytes, limit = 20000) {
  const { model, blocks, units } = read(bytes), out = [], skipped = new Set();
  const line = (a, b) => { if (dist2(a, b) > 1e-6) out.push({ k: 'line', a, b }); };
  const arc = (m, c, r, a0, a1) => { // a0 → a1 시계 반대 방향
    const k = Math.hypot(m[0], m[1]), l = Math.hypot(m[2], m[3]);
    if (Math.abs(k - l) > 1e-4 * Math.max(k, l)) { const n = 32; for (let i = 0; i < n; i++) line(on(m, at(c, r, a0 + ((a1 - a0) * i) / n)), on(m, at(c, r, a0 + ((a1 - a0) * (i + 1)) / n))); return; }
    const flip = m[0] * m[3] - m[1] * m[2] < 0, p = on(m, at(c, r, a0)), q = on(m, at(c, r, a1));
    out.push(a1 - a0 >= Math.PI * 2 - 1e-6 ? { k: 'circle', c: on(m, c), r: r * k } : { k: 'arc', c: on(m, c), a: flip ? q : p, b: flip ? p : q, r: r * k });
  };
  const walk = (items, m, depth) => {
    for (const e of items) {
      if (out.length > limit) throw new Error('도면이 너무 복잡합니다. 필요한 부분만 DXF 로 내보내 주세요.');
      if (num(e, 60) || num(e, 67)) continue;
      const p = [num(e, 10), num(e, 20)];
      if (e.type === 'LINE') line(on(m, p), on(m, [num(e, 11), num(e, 21)]));
      else if (e.type === 'CIRCLE') arc(m, p, num(e, 40), 0, Math.PI * 2);
      else if (e.type === 'ARC') { const a = num(e, 50); let b = num(e, 51); while (b <= a) b += 360; arc(m, p, num(e, 40), deg(a), deg(b)); } else if (e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') {
        const v = [];
        if (e.vertices) for (const x of e.vertices) v.push([num(x, 10), num(x, 20), num(x, 42)]);
        else for (const [k, x] of e.p) { if (k === 10) v.push([+x, 0, 0]); if (v.length && (k === 20 || k === 42)) v[v.length - 1][k === 20 ? 1 : 2] = +x; }
        if (v.length && num(e, 70) & 1) v.push([v[0][0], v[0][1], 0]);
        for (let i = 0; i + 1 < v.length; i++) {
          const [x, y, t] = v[i], q = v[i + 1];
          if (!t) { line(on(m, [x, y]), on(m, q)); continue; }
          const dx = q[0] - x, dy = q[1] - y, k = (1 - t * t) / (4 * t), c = [x + dx / 2 - dy * k, y + dy / 2 + dx * k], r = Math.hypot(x - c[0], y - c[1]), a = Math.atan2(y - c[1], x - c[0]), s = 4 * Math.atan(t);
          if (s > 0) arc(m, c, r, a, a + s); else arc(m, c, r, a + s, a);
        }
      } else if (e.type === 'INSERT') {
        const b = blocks.get(get(e, 2));
        if (!b || depth > 12) { skipped.add('블록'); continue; }
        walk(b.items, mulM(mulM(m, mat(p[0], p[1], deg(num(e, 50)), num(e, 41, 1), num(e, 42, 1))), [1, 0, 0, 1, -num(b, 10), -num(b, 20)]), depth + 1);
      } else if (['ELLIPSE', 'SPLINE', 'HATCH', 'SOLID'].includes(e.type)) skipped.add({ ELLIPSE: '타원', SPLINE: '자유 곡선', HATCH: '빗금', SOLID: '채움' }[e.type]);
      // 글자·치수선은 따라 그릴 선이 아니므로 뺀다
    }
  };
  walk(model, [1, 0, 0, 1, 0, 0], 0);
  if (!out.length) throw new Error('이 DXF 에는 가져올 선이 없습니다. CAD 에서 블록을 분해해 다시 저장해 주세요.');
  const box = [Infinity, Infinity, -Infinity, -Infinity], grow = (p, r = 0) => { box[0] = Math.min(box[0], p[0] - r); box[1] = Math.min(box[1], p[1] - r); box[2] = Math.max(box[2], p[0] + r); box[3] = Math.max(box[3], p[1] + r); };
  for (const g of out) if (g.k === 'circle') grow(g.c, g.r); else { grow(g.a); grow(g.b); }
  const c = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], mv = (p) => [p[0] - c[0], p[1] - c[1]];
  return { geo: out.map((g) => ({ ...g, ...(g.a ? { a: mv(g.a), b: mv(g.b) } : {}), ...(g.c ? { c: mv(g.c) } : {}) })), w: box[2] - box[0], h: box[3] - box[1], scale: UNIT[units] || 1, known: !!UNIT[units], skipped: [...skipped] };
}
/** 깔아 둔 DXF 선을 그림 평면의 도형으로 */
export const underGeo = (u, geo) => geo.map((g) => ({ ...g, ...(g.a ? { a: underTo(u, g.a), b: underTo(u, g.b) } : {}), ...(g.c ? { c: underTo(u, g.c), r: g.r * u.s } : {}) }));
