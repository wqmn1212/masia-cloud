// 그림이 기댈 기준선: 고른 면의 테두리와 구멍, 그 뒤에 있는 다른 부품의 윤곽을 그림 평면에 비춰 놓은 것.
// 달라붙기와 치수의 기준으로 쓴다. 치수를 걸면 그때 움직이지 않는 점·선으로 그림에 들어간다.
import { cross2, dist2, len2, mid2, sub2 } from './model.js';

/** 세 점을 지나는 원 */
export function circleOf(a, b, c) {
  const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1], d = 2 * (bx * cy - by * cx);
  if (Math.abs(d) < 1e-12) return null;
  const b2 = bx * bx + by * by, c2 = cx * cx + cy * cy, x = (cy * b2 - by * c2) / d, y = (bx * c2 - cx * b2) / d;
  return { c: [a[0] + x, a[1] + y], r: Math.hypot(x, y) };
}

/** 잘게 나뉜 고리 → 직선·호·원. 메시에서 온 테두리를 원래 도형으로 되돌린다 */
export function loopGeo(ptsIn) {
  let pts = ptsIn.filter((p, i) => dist2(p, ptsIn[(i + 1) % ptsIn.length]) > 1e-5);
  // 한 직선 위의 점은 뺀다
  for (let again = true; again && pts.length > 3;) {
    const next = pts.filter((p, i) => { const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length], u = sub2(p, a), v = sub2(b, p); return Math.abs(cross2(u, v)) > 0.004 * len2(u) * len2(v) || u[0] * v[0] + u[1] * v[1] < 0; });
    again = next.length !== pts.length && next.length >= 3;
    if (next.length >= 3) pts = next; else break;
  }
  const n = pts.length;
  if (n < 3) return [];
  const whole = n >= 8 ? circleOf(pts[0], pts[Math.floor(n / 3)], pts[Math.floor((2 * n) / 3)]) : null;
  if (whole && pts.every((p) => Math.abs(dist2(p, whole.c) - whole.r) < Math.max(0.004, whole.r * 0.002)) && pts.every((p, i) => dist2(p, pts[(i + 1) % n]) < whole.r)) return [{ k: 'circle', ...whole }];
  const seg = pts.map((p, i) => dist2(p, pts[(i + 1) % n])), i0 = seg.indexOf(Math.max(...seg)) + 1; // 가장 긴 직선 다음에서 시작한다
  const q = [...pts.slice(i0 % n), ...pts.slice(0, i0 % n)]; q.push(q[0]);
  const out = [];
  for (let i = 0; i < n;) {
    let end = i + 1, arc = null;
    if (i + 3 <= n) {
      const c = circleOf(q[i], q[i + 1], q[i + 2]);
      if (c && c.r < 2000) {
        const s = Math.sign(cross2(sub2(q[i + 1], q[i]), sub2(q[i + 2], q[i + 1])));
        const l0 = dist2(q[i], q[i + 1]); // 호를 나눈 조각은 길이가 서로 같다. 길이가 다르면 직선에서 호로 넘어가는 자리다
        const ok = (j) => Math.abs(dist2(q[j - 1], q[j]) - l0) < l0 * 0.25 && l0 < c.r * 0.55 && Math.abs(dist2(q[j], c.c) - c.r) < Math.max(0.004, c.r * 0.002) && (j < i + 2 || Math.sign(cross2(sub2(q[j - 1], q[j - 2]), sub2(q[j], q[j - 1]))) === s);
        let j = i + 1;
        while (j <= n && ok(j)) j++;
        if (j - 1 - i >= 3) { end = j - 1; arc = { k: 'arc', c: c.c, r: c.r, a: s > 0 ? q[i] : q[end], b: s > 0 ? q[end] : q[i] }; }
      }
    }
    out.push(arc || { k: 'line', a: q[i], b: q[end] });
    i = end;
  }
  return out;
}

/** 면 하나의 테두리 고리들. to: 형상 좌표 → (u, v) */
export function faceLoops(shape, face, to) {
  const { V, F, reg } = shape, next = new Map(), key = (a, b) => a * 4294967 + b, edges = new Map();
  for (let t = 0; t < reg.length; t++) if (reg[t] === face) for (let k = 0; k < 3; k++) edges.set(key(F[t * 3 + k], F[t * 3 + ((k + 1) % 3)]), [F[t * 3 + k], F[t * 3 + ((k + 1) % 3)]]);
  if (edges.size > 30000) return [];
  for (const [a, b] of edges.values()) if (!edges.has(key(b, a))) { if (!next.has(a)) next.set(a, []); next.get(a).push(b); }
  const loops = [];
  for (const a0 of [...next.keys()]) {
    while (next.get(a0)?.length) {
      const loop = [a0]; let cur = next.get(a0).pop();
      for (let guard = 0; cur !== a0 && guard < 40000; guard++) { loop.push(cur); const l = next.get(cur); if (!l?.length) break; cur = l.pop(); }
      if (cur === a0 && loop.length > 2) loops.push(loop.map((i) => to([V[i * 3], V[i * 3 + 1], V[i * 3 + 2]])));
    }
  }
  return loops;
}

/** 2D 볼록 껍질 */
function hull(pts) {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (list) => { const h = []; for (const p of list) { while (h.length > 1 && cross2(sub2(h[h.length - 1], h[h.length - 2]), sub2(p, h[h.length - 1])) <= 1e-9) h.pop(); h.push(p); } h.pop(); return h; };
  return s.length < 3 ? s : [...half(s), ...half(s.reverse())];
}

/** 그림 평면과 같은 높이에 있는 면들 */
export const facesOn = (shape, pl) => shape.faces.map((f, i) => i).filter((i) => { const f = shape.faces[i]; return f.n[0] * pl.n[0] + f.n[1] * pl.n[1] + f.n[2] * pl.n[2] > 0.9999 && Math.abs(f.d - (pl.o[0] * pl.n[0] + pl.o[1] * pl.n[1] + pl.o[2] * pl.n[2])) < 0.02; });

/**
 * @param own { shape, faces, to, turn } 고른 부품과 그림이 놓인 면들. turn: 형상 좌표 방향 → 평면 기준 방향 [u, v, 바깥]
 * @param others [{ name, shape, to, turn }]
 * @returns { geo: [{ k, a, b, c, r, of, own }], pts: [{ p, t }] }  t: 달라붙을 때 보여 줄 말
 */
export function makeRefs(own, others = []) {
  const geo = [], pts = [], cells = new Set();
  const once = (tag) => { if (cells.has(tag)) return false; cells.add(tag); return true; };
  const r3 = (p) => `${Math.round(p[0] * 500)},${Math.round(p[1] * 500)}`;
  const point = (p, t) => { if (once(`p${r3(p)}`)) pts.push({ p, t }); };
  const put = (g, of, mine) => {
    if (g.k === 'line') { if (dist2(g.a, g.b) < 0.15 || !once(`l${[r3(g.a), r3(g.b)].sort().join()}`)) return; point(g.a, '모서리'); point(g.b, '모서리'); point(mid2(g.a, g.b), '선 가운데'); } else { if (!once(`${g.k}${r3(g.c)}${Math.round(g.r * 500)}`)) return; point(g.c, g.k === 'circle' ? '원 가운데' : '둥근 모서리 가운데'); if (g.k === 'arc') { point(g.a, '모서리'); point(g.b, '모서리'); } }
    geo.push({ ...g, of, own: !!mine });
  };
  for (const f of own?.shape ? own.faces : []) {
    const loops = faceLoops(own.shape, f, own.to), all = loops.flat();
    for (const l of loops) for (const g of loopGeo(l)) put(g, own.name, true);
    if (all.length) { const x = all.map((p) => p[0]), y = all.map((p) => p[1]); point([(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2], '면 가운데'); }
  }
  // 같은 부품의 다른 높이에 있는 구멍·기둥 가운데
  const along = (s, t) => s.shape.faces.map((f, i) => ({ f, i, w: s.turn(f.n) })).filter(({ w }) => Math.abs(w[2]) > 0.9995 && (t === 0 || w[2] * t > 0));
  if (own?.shape) for (const { f } of along(own, 0)) for (const h of f.holes) { const c = own.to(h.c); if (once(`circle${r3(c)}${Math.round(h.r * 500)}`)) { point(c, h.hole ? '구멍 가운데' : '기둥 가운데'); geo.push({ k: 'circle', c, r: h.r, of: own.name, own: true, deep: true }); } }
  for (const o of others) {
    const flat = along(o, 1).sort((a, b) => b.f.area - a.f.area).slice(0, 6);
    for (const { i } of flat) for (const l of faceLoops(o.shape, i, o.to)) for (const g of loopGeo(l)) put(g, o.name, false);
    // 눕힌 원통처럼 마주 보는 평면이 없는 부품은 겉 윤곽으로
    const { V } = o.shape, step = Math.max(1, Math.floor(V.length / 3 / 6000)) * 3, cloud = [];
    for (let k = 0; k < V.length; k += step) cloud.push(o.to([V[k], V[k + 1], V[k + 2]]));
    const h = hull(cloud), box = h.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
    if (h.length > 2 && !flat.length) for (const g of loopGeo(h)) put(g, o.name, false);
    if (h.length > 2) point([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], `${o.name} 가운데`);
  }
  return { geo, pts };
}
