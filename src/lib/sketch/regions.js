// 그림에서 닫힌 칸 찾기: 선·원·호를 서로 만나는 곳에서 나누고, 둘러싸인 칸마다 하나의 영역으로 만든다.
// 겹쳐 그린 도형은 하나로 합치고, 안쪽에 따로 그린 도형은 구멍으로 본다. 사용자가 칸을 눌러 뒤집을 수 있다.
import { add2, angOf, cross2, dist2, dot2, geoOf, mid2, mul2, polyOf, sub2, sweepOf } from './model.js';

const EPS = 2e-3; // 이만큼 가까운 점은 같은 점으로 본다
const TAU = Math.PI * 2;

// 곡선 하나: 직선은 0~1, 원·호는 시작 각에서 돈 각
const curveOf = (g, ent) => {
  if (g.k === 'line') { const d = sub2(g.b, g.a); return { ent, line: true, a: g.a, d, len: Math.hypot(...d), max: 1, at: (t) => add2(g.a, mul2(d, t)), tan: () => d, kap: 0 }; }
  const t0 = g.k === 'arc' ? angOf(g.c, g.a) : 0, max = g.k === 'arc' ? sweepOf(g.c, g.a, g.b) : TAU;
  return { ent, c: g.c, r: g.r, t0, max, full: g.k === 'circle', len: g.r * max, at: (t) => [g.c[0] + g.r * Math.cos(t0 + t), g.c[1] + g.r * Math.sin(t0 + t)], tan: (t) => [-Math.sin(t0 + t), Math.cos(t0 + t)], kap: 1 / g.r };
};
const paramAt = (q, p) => { // 곡선 위 점의 자리. 범위를 벗어나면 null
  if (q.line) { const t = dot2(sub2(p, q.a), q.d) / (q.len * q.len || 1), e = EPS / (q.len || 1); return t < -e || t > 1 + e ? null : Math.min(1, Math.max(0, t)); }
  let t = Math.atan2(p[1] - q.c[1], p[0] - q.c[0]) - q.t0; const e = EPS / q.r;
  while (t < -e) t += TAU;
  while (t >= TAU - (q.full ? e : 0)) t -= TAU;
  if (t > q.max + e) return t - TAU > -e ? 0 : null;
  return Math.min(q.max, Math.max(0, t));
};
function meet(p, q) {
  const out = [];
  if (p.line && q.line) {
    const k = cross2(p.d, q.d);
    if (Math.abs(k) < 1e-9 * p.len * q.len) return out; // 나란한 선은 끝점으로 나눈다 (아래에서)
    const t = cross2(sub2(q.a, p.a), q.d) / k;
    return [p.at(t)];
  }
  if (p.line || q.line) {
    const [l, c] = p.line ? [p, q] : [q, p], u = mul2(l.d, 1 / l.len), w = sub2(l.a, c.c), b = dot2(w, u), h2 = dot2(w, w) - b * b, k = c.r * c.r - h2;
    if (k < -2 * c.r * 1e-6) return out;
    const s = Math.sqrt(Math.max(0, k));
    return s < 1e-4 ? [add2(l.a, mul2(u, -b))] : [add2(l.a, mul2(u, -b - s)), add2(l.a, mul2(u, -b + s))];
  }
  const d = dist2(p.c, q.c);
  if (d < 1e-6 || d > p.r + q.r + 1e-6 || d < Math.abs(p.r - q.r) - 1e-6) return out;
  const x = (d * d + p.r * p.r - q.r * q.r) / (2 * d), s = Math.sqrt(Math.max(0, p.r * p.r - x * x)), u = mul2(sub2(q.c, p.c), 1 / d), m = add2(p.c, mul2(u, x));
  return s < 1e-4 ? [m] : [[m[0] - u[1] * s, m[1] + u[0] * s], [m[0] + u[1] * s, m[1] - u[0] * s]];
}

/** 점을 모아 같은 자리를 하나로 */
function gather() {
  const list = [], cells = new Map(), S = EPS * 4;
  return { list, id: (p) => {
    const cx = Math.floor(p[0] / S), cy = Math.floor(p[1] / S);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of cells.get(`${cx + i},${cy + j}`) || []) if (dist2(list[k], p) < EPS) return k;
    const k = list.push(p) - 1, key = `${cx},${cy}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(k);
    return k;
  } };
}

const areaOf = (poly) => { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - a[1] * b[0]; } return s / 2; };
export function inside(poly, p) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; }
  return c;
}
/** 다각형 안쪽의 한 점 */
function innerPoint(poly, holes = []) {
  let best = poly[0], bd = -1;
  const ys = [...poly.map((p) => p[1]), ...holes.flat().map((p) => p[1])].sort((a, b) => a - b), cuts = new Set();
  for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] > 1e-6) cuts.add((ys[i] + ys[i - 1]) / 2);
  for (const y of [...cuts].sort((a, b) => Math.abs(a - ys[ys.length >> 1]) - Math.abs(b - ys[ys.length >> 1])).slice(0, 24)) {
    const xs = [];
    for (const q of [poly, ...holes]) for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if ((a[1] > y) !== (b[1] > y)) xs.push(((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]); }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > bd) { bd = xs[i + 1] - xs[i]; best = [(xs[i] + xs[i + 1]) / 2, y]; }
  }
  return best;
}

/** 반쪽 선들을 따라 고리로 잇는다. 왼쪽이 안쪽이다 */
function trace(half, out) {
  const seen = new Set(), loops = [];
  for (const h0 of half) {
    if (seen.has(h0)) continue;
    const loop = [];
    let h = h0;
    for (let guard = 0; guard <= half.length && !seen.has(h); guard++) {
      seen.add(h); loop.push(h);
      const list = out.get(h.v), back = h.twin, i = list.indexOf(back);
      // 온 길에서 시계 방향으로 바로 다음 갈래. 온 길이 목록에 없으면(지운 쪽) 각도로 찾는다
      if (i >= 0) h = list[(i - 1 + list.length) % list.length]; else { let j = list.length - 1; while (j >= 0 && list[j].ang >= back.ang) j--; h = list[(j + list.length) % list.length]; }
    }
    loops.push(loop);
  }
  return loops;
}
const fan = (half) => { const m = new Map(); for (const h of half) { if (!m.has(h.u)) m.set(h.u, []); m.get(h.u).push(h); } for (const l of m.values()) l.sort((a, b) => a.ang - b.ang); return m; };
const polyLoop = (loop) => loop.flatMap((h) => h.poly.slice(0, -1));

/**
 * @returns {{ regions: [{ key, on, area, at, outer, holes, poly, hpoly }], open: [[u, v]], tangled }}
 *   on: 칠할 칸인지 · at: 칸 안쪽의 한 점 · open: 끊긴 곳
 */
export function findRegions(sk) {
  const curves = [];
  for (const [id, e] of Object.entries(sk.ents)) { if (e.aux) continue; const c = curveOf(geoOf(sk, e), id); if (c.len > EPS) curves.push(c); }
  if (!curves.length) return { regions: [], open: [], faces: null };
  const V = gather(), box = curves.map((q) => (q.line ? [Math.min(q.a[0], q.a[0] + q.d[0]), Math.min(q.a[1], q.a[1] + q.d[1]), Math.max(q.a[0], q.a[0] + q.d[0]), Math.max(q.a[1], q.a[1] + q.d[1])] : [q.c[0] - q.r, q.c[1] - q.r, q.c[0] + q.r, q.c[1] + q.r]));
  const cuts = curves.map((q) => (q.full ? [0, Math.PI] : [0, q.max])), order = curves.map((_, i) => i).sort((a, b) => box[a][0] - box[b][0]);
  for (let i = 0; i < order.length; i++) {
    const a = order[i], p = curves[a];
    for (let j = i + 1; j < order.length; j++) {
      const b = order[j], q = curves[b];
      if (box[b][0] > box[a][2] + EPS) break;
      if (box[b][1] > box[a][3] + EPS || box[a][1] > box[b][3] + EPS) continue;
      const pts = meet(p, q);
      // 끝이 다른 곡선에 닿은 자리 (나란한 선·같은 원이 겹친 때도 여기서 나뉜다)
      for (const [m, n] of [[p, q], [q, p]]) if (!m.full) for (const t of [0, m.max]) pts.push(m.at(t));
      for (const x of pts) {
        const s = paramAt(p, x), t = paramAt(q, x);
        if (s === null || t === null || dist2(p.at(s), x) > EPS || dist2(q.at(t), x) > EPS) continue;
        cuts[a].push(s); cuts[b].push(t);
      }
    }
  }
  let edges = [];
  const same = new Map();
  curves.forEach((q, i) => {
    const ts = [...new Set(cuts[i])].sort((x, y) => x - y);
    if (q.full) ts.push(ts[0] + TAU);
    for (let k = 0; k + 1 < ts.length; k++) {
      const t = ts[k], s = ts[k + 1];
      if ((s - t) * (q.len / q.max) < EPS / 2) continue;
      const u = V.id(q.at(t)), v = V.id(q.at(s));
      if (u === v && (s - t) * (q.len / q.max) < EPS * 4) continue;
      const m = q.at((t + s) / 2), tag = `${Math.min(u, v)}_${Math.max(u, v)}_${Math.round(m[0] * 200)}_${Math.round(m[1] * 200)}`;
      if (same.has(tag)) continue; // 똑같이 겹쳐 그린 선은 하나만
      same.set(tag, true);
      const n = q.line ? 1 : Math.max(2, Math.ceil((s - t) / 0.12)), poly = [];
      for (let z = 0; z <= n; z++) poly.push(q.at(t + ((s - t) * z) / n));
      poly[0] = V.list[u]; poly[n] = V.list[v];
      edges.push({ q, t, s, u, v, poly });
    }
  });
  // 막다른 선은 걷어 내고 그 끝을 알려 준다
  const open = [];
  for (let first = true; ; first = false) {
    const deg = new Map();
    for (const e of edges) { deg.set(e.u, (deg.get(e.u) || 0) + 1); deg.set(e.v, (deg.get(e.v) || 0) + 1); }
    if (first) for (const [k, n] of deg) if (n === 1) open.push(V.list[k]);
    const next = edges.filter((e) => deg.get(e.u) > 1 && deg.get(e.v) > 1);
    if (next.length === edges.length) break;
    edges = next;
  }
  const ang = (q, t, dir) => { const d = q.tan(t); return Math.atan2(d[1] * dir, d[0] * dir) + dir * q.kap * 5e-4; };
  let faces;
  for (;;) {
    const half = [];
    for (const e of edges) {
      const f = { e, u: e.u, v: e.v, dir: 1, ang: ang(e.q, e.t, 1), poly: e.poly }, b = { e, u: e.v, v: e.u, dir: -1, ang: ang(e.q, e.s, -1), poly: [...e.poly].reverse() };
      f.twin = b; b.twin = f; half.push(f, b);
    }
    const loops = trace(half, fan(half));
    loops.forEach((l, i) => l.forEach((h) => { h.face = i; }));
    const bridge = new Set(half.filter((h) => h.face === h.twin.face).map((h) => h.e)); // 두 고리를 잇기만 하는 선
    if (!bridge.size) { faces = loops.map((loop) => { const poly = polyLoop(loop); return { loop, poly, area: areaOf(poly) }; }); break; }
    edges = edges.filter((e) => !bridge.has(e));
  }
  const inner = faces.filter((f) => f.area > 1e-6), outer = faces.filter((f) => f.area <= 1e-6);
  // 이어진 묶음마다 바깥 테두리 하나. 다른 묶음 안에 들어 있으면 그 칸의 구멍이다
  const root = new Map(), find = (v) => { while (root.has(v) && root.get(v) !== v) v = root.get(v); return v; };
  for (const e of edges) { if (!root.has(e.u)) root.set(e.u, e.u); if (!root.has(e.v)) root.set(e.v, e.v); root.set(find(e.u), find(e.v)); }
  for (const f of faces) f.grp = find(f.loop[0].u);
  for (const f of inner) f.holes = [];
  const depth = new Map();
  for (const o of outer) {
    const p = o.poly[0], around = outer.filter((x) => x.grp !== o.grp && inside(x.poly, p)); // 다른 묶음과 닿지 않으므로 테두리의 한 점이면 된다
    depth.set(o.grp, 1 + around.length);
    const home = inner.filter((f) => f.grp !== o.grp && inside(f.poly, p)).sort((a, b) => a.area - b.area)[0];
    if (home) home.holes.push(o);
  }
  const flip = new Set(sk.flip || []);
  const regions = inner.map((f) => {
    const key = [...new Set(f.loop.map((h) => `${h.e.q.ent}${h.dir > 0 ? '+' : '-'}`))].sort().join(''), auto = depth.get(f.grp) % 2 === 1, hpoly = f.holes.map((h) => h.poly);
    return { key, on: flip.has(key) ? !auto : auto, area: f.area + f.holes.reduce((s, h) => s + h.area, 0), at: innerPoint(f.poly, hpoly), poly: f.poly, hpoly, face: f };
  });
  return { regions, open };
}
export const regionAt = (regions, p) => regions.filter((r) => inside(r.poly, p) && !r.hpoly.some((h) => inside(h, p))).sort((a, b) => a.area - b.area)[0] || null;

const r6 = (p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6];
/** 이어진 반쪽 선 → 도형 조각. 같은 직선·같은 원이 이어지면 하나로 붙인다 */
function segs(loop) {
  const same = (a, b) => a.e.q === b.e.q || (a.e.q.line && b.e.q.line ? Math.abs(cross2(a.e.q.d, b.e.q.d)) < 1e-9 * a.e.q.len * b.e.q.len : !a.e.q.line && !b.e.q.line && dist2(a.e.q.c, b.e.q.c) < 1e-6 && Math.abs(a.e.q.r - b.e.q.r) < 1e-6);
  let i0 = loop.findIndex((h, i) => !same(loop[(i - 1 + loop.length) % loop.length], h));
  if (i0 < 0) { const { q } = loop[0].e; return { circle: { c: r6(q.c), r: q.r }, ccw: loop[0].dir > 0 }; }
  const list = [...loop.slice(i0), ...loop.slice(0, i0)], runs = [];
  for (const h of list) { const l = runs[runs.length - 1]; if (l && same(l[0], h)) l.push(h); else runs.push([h]); }
  return { from: r6(list[0].poly[0]), to: runs.map((run) => {
    const { q } = run[0].e, end = r6(run[run.length - 1].poly.at(-1));
    if (q.line) return { p: end };
    const dir = run[0].dir, a = run[0].poly[0], sw = run.reduce((s, h) => s + h.e.s - h.e.t, 0), t = angOf(q.c, a) + (dir * sw) / 2;
    return { p: end, m: r6([q.c[0] + q.r * Math.cos(t), q.c[1] + q.r * Math.sin(t)]), c: r6(q.c), r: q.r, ccw: dir > 0 };
  }) };
}
/** 칠한 칸을 합친 테두리: [{ outer, holes }]. 테두리는 { circle } 또는 { from, to: [{ p, m? }] } */
export function profileOf(regions) {
  const on = regions.filter((r) => r.on), half = new Set(on.flatMap((r) => [r.face, ...r.face.holes].flatMap((f) => f.loop)));
  for (const h of [...half]) if (half.has(h.twin)) { half.delete(h); half.delete(h.twin); }
  const list = [...half];
  if (!list.length) return [];
  const loops = trace(list, fan(list)).map((loop) => { const poly = polyLoop(loop); return { loop, poly, area: areaOf(poly) }; });
  const outs = loops.filter((l) => l.area > 0).map((l) => ({ ...l, holes: [] }));
  for (const h of loops.filter((l) => l.area < 0)) {
    const p = mid2(h.poly[0], h.poly[1]), home = outs.filter((o) => inside(o.poly, p)).sort((a, b) => a.area - b.area)[0];
    if (home) home.holes.push(h);
  }
  return outs.map((o) => ({ outer: segs(o.loop), holes: o.holes.map((h) => segs(h.loop)), poly: o.poly, hpoly: o.holes.map((h) => h.poly), area: o.area + o.holes.reduce((s, h) => s + h.area, 0) }));
}
