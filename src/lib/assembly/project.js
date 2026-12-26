// 3면도용 정투영: 실제 솔리드에서 보이는 선과 숨은 선을 뽑아 직선·호·원·꺾은선으로 돌려준다 (워커·Node 검산 공용).
// 좌표는 mm, v 가 위쪽. w 는 보는 사람 쪽, u 는 화면 오른쪽.
export const VIEWS = {
  top: { label: '평면도', zh: '俯视图', u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] },
  front: { label: '정면도', zh: '主视图', u: [1, 0, 0], v: [0, 0, 1], w: [0, -1, 0] },
  right: { label: '우측면도', zh: '右视图', u: [0, 1, 0], v: [0, 0, 1], w: [1, 0, 0] },
  left: { label: '좌측면도', zh: '左视图', u: [0, -1, 0], v: [0, 0, 1], w: [-1, 0, 0] },
  back: { label: '배면도', zh: '后视图', u: [-1, 0, 0], v: [0, 0, 1], w: [0, 1, 0] },
  bottom: { label: '저면도', zh: '仰视图', u: [1, 0, 0], v: [0, -1, 0], w: [0, 0, -1] },
  iso: { label: '입체도', zh: '轴测图', iso: true, u: [Math.SQRT1_2, Math.SQRT1_2, 0], v: [-1 / Math.sqrt(6), 1 / Math.sqrt(6), 2 / Math.sqrt(6)], w: [1 / Math.sqrt(3), -1 / Math.sqrt(3), 1 / Math.sqrt(3)] },
};
const r4 = (v) => Math.round(v * 1e4) / 1e4, p2 = (v) => [r4(v.x), r4(v.y)], d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 투영된 모서리 하나 → 도형 */
function geoOfEdge(oc, e) {
  const c = new oc.BRepAdaptor_Curve(e.wrapped), t0 = c.FirstParameter(), t1 = c.LastParameter(), at = (t) => { const p = c.Value(t), q = [r4(p.X()), r4(p.Y())]; p.delete(); return q; };
  try {
    const type = c.GetType(), a = at(t0), b = at(t1);
    if (type === oc.GeomAbs_CurveType.GeomAbs_Line) return d2(a, b) < 1e-3 ? null : { k: 'line', a, b };
    if (type === oc.GeomAbs_CurveType.GeomAbs_Circle) {
      const k = c.Circle(), o = k.Location(), g = { c: [r4(o.X()), r4(o.Y())], r: r4(k.Radius()) };
      if (t1 - t0 > Math.PI * 2 - 1e-6) return { k: 'circle', ...g };
      const m = at((t0 + t1) / 2), ccw = (a[0] - g.c[0]) * (m[1] - g.c[1]) - (a[1] - g.c[1]) * (m[0] - g.c[0]) > 0 === t1 - t0 < Math.PI * 2;
      const turn = (Math.atan2(m[1] - g.c[1], m[0] - g.c[0]) - Math.atan2(a[1] - g.c[1], a[0] - g.c[0]) + Math.PI * 4) % (Math.PI * 2), left = t1 - t0 > Math.PI ? Math.abs(turn - (t1 - t0) / 2) < 0.01 : ccw;
      return { k: 'arc', ...g, a: left ? a : b, b: left ? b : a };
    }
    const n = 24, pts = Array.from({ length: n + 1 }, (_, i) => at(t0 + ((t1 - t0) * i) / n));
    const L = d2(a, b), flat = L > 1e-3 && pts.every((p) => Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / L < 0.002);
    if (flat) return { k: 'line', a, b };
    return pts.every((p) => d2(p, a) < 2e-3) ? null : { k: 'poly', pts };
  } finally { c.delete(); }
}

// ── 선 정리: 이어진 직선·호는 하나로, 보이는 선과 겹친 숨은 선은 뺀다
const TAU = Math.PI * 2, EPS = 0.004;
/** 같은 직선 위의 선끼리 모으는 열쇠와 그 위에서의 범위 */
function lineKey(g) {
  let u = [g.b[0] - g.a[0], g.b[1] - g.a[1]]; const l = Math.hypot(...u); u = [u[0] / l, u[1] / l];
  if (u[0] < -1e-6 || (Math.abs(u[0]) <= 1e-6 && u[1] < 0)) u = [-u[0], -u[1]];
  const s = [g.a, g.b].map((p) => p[0] * u[0] + p[1] * u[1]).sort((x, y) => x - y);
  return { u, h: g.a[1] * u[0] - g.a[0] * u[1], s };
}
/** 구간 합치기·빼기 */
const join = (list) => { const out = []; for (const [a, b] of [...list].sort((x, y) => x[0] - y[0])) { const l = out[out.length - 1]; if (l && a <= l[1] + EPS) l[1] = Math.max(l[1], b); else out.push([a, b]); } return out; };
const minus = (list, cut) => { let out = list; for (const [a, b] of cut) out = out.flatMap(([x, y]) => (b <= x + EPS || a >= y - EPS ? [[x, y]] : [...(a > x + EPS ? [[x, a]] : []), ...(b < y - EPS ? [[b, y]] : [])])); return out.filter(([x, y]) => y - x > 0.01); };
function groups(list) {
  const lines = [], rounds = [], polys = [];
  for (const g of list) {
    if (g.k === 'poly') { polys.push(g); continue; }
    if (g.k === 'line') { const k = lineKey(g); let r = lines.find((x) => Math.abs(x.u[0] * k.u[1] - x.u[1] * k.u[0]) < 1e-5 && Math.abs(x.h - k.h) < EPS); if (!r) lines.push(r = { u: k.u, h: k.h, s: [] }); r.s.push(k.s); continue; }
    let r = rounds.find((x) => d2(x.c, g.c) < EPS && Math.abs(x.r - g.r) < EPS);
    if (!r) rounds.push(r = { c: g.c, r: g.r, s: [] });
    if (g.k === 'circle') { r.s.push([0, TAU]); continue; }
    const t0 = (Math.atan2(g.a[1] - g.c[1], g.a[0] - g.c[0]) + TAU) % TAU; let w = Math.atan2(g.b[1] - g.c[1], g.b[0] - g.c[0]) - t0; while (w <= 1e-9) w += TAU; while (w > TAU + 1e-9) w -= TAU;
    if (t0 + w > TAU) r.s.push([t0, TAU], [0, t0 + w - TAU]); else r.s.push([t0, t0 + w]);
  }
  for (const r of [...lines, ...rounds]) r.s = join(r.s);
  return { lines, rounds, polys };
}
const polyKey = (g) => { const f = (p) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`; return [f(g.pts[0]), f(g.pts[g.pts.length - 1]), f(g.pts[12])].sort().join(); };
function toGeo({ lines, rounds, polys }) {
  const out = [], seen = new Set();
  for (const { u, h, s } of lines) for (const [a, b] of s) { const at = (t) => [r4(t * u[0] - h * u[1]), r4(t * u[1] + h * u[0])]; out.push({ k: 'line', a: at(a), b: at(b) }); }
  for (const { c, r, s } of rounds) {
    const at = (t) => [r4(c[0] + r * Math.cos(t)), r4(c[1] + r * Math.sin(t))], l = [...s];
    if (l.length === 1 && l[0][1] - l[0][0] > TAU - 0.01) { out.push({ k: 'circle', c, r }); continue; }
    if (l.length > 1 && l[0][0] < 1e-3 && l[l.length - 1][1] > TAU - 1e-3) { const z = l.pop(); l[0] = [z[0], l[0][1] + TAU]; } // 0° 를 지나는 호
    for (const [a, b] of l) if ((b - a) * r > 0.005) out.push({ k: 'arc', c, r, a: at(a), b: at(b) });
  }
  for (const g of polys) { const k = polyKey(g); if (!seen.has(k)) { seen.add(k); out.push(g); } }
  return out;
}
/** 앞에 나온 묶음이 먼저다: 굵은 선 → 매끄러운 경계 → 숨은 선 */
export function tidy(...sets) {
  const done = [], had = new Set(), out = [];
  for (const list of sets) {
    const g = groups(list);
    for (const p of done) {
      for (const l of g.lines) { const k = p.lines.find((x) => Math.abs(x.u[0] * l.u[1] - x.u[1] * l.u[0]) < 1e-5 && Math.abs(x.h - l.h) < EPS); if (k) l.s = minus(l.s, k.s); }
      for (const l of g.rounds) { const k = p.rounds.find((x) => d2(x.c, l.c) < EPS && Math.abs(x.r - l.r) < EPS); if (k) l.s = minus(l.s, k.s); }
    }
    g.polys = g.polys.filter((x) => !had.has(polyKey(x)));
    for (const x of g.polys) had.add(polyKey(x));
    done.push(g); out.push(toGeo(g));
  }
  return out;
}

/**
 * @param shapes 자리에 놓인 솔리드들
 * @returns {{ [보기]: { vis: [도형], soft: [도형], hid: [도형] } }} soft: 둥글게 이어지는 면의 경계(가는 선)
 */
export function projectViews(R, shapes, keys, progress = () => {}) {
  const oc = R.getOC(), all = shapes.length === 1 ? shapes[0].clone() : R.makeCompound(shapes.map((s) => s.clone())), out = {};
  for (const k of keys) {
    progress(`${VIEWS[k].label} 선 뽑는 중`);
    const cam = new R.ProjectionCamera([0, 0, 0], VIEWS[k].w, VIEWS[k].u), algo = new oc.HLRBRep_Algo(), proj = new oc.HLRAlgo_Projector(cam.wrapped);
    algo.Add(all.wrapped, 0); algo.Projector(proj); algo.Update(); algo.Hide();
    const res = new oc.HLRBRep_HLRToShape(algo);
    const take = (...cs) => cs.flatMap((c) => { if (c.IsNull()) return []; oc.BRepLib.BuildCurves3d(c); return R.cast(c).edges.map((e) => { const g = geoOfEdge(oc, e); e.delete(); return g; }).filter(Boolean); });
    const [vis, soft, hid] = tidy(take(res.VCompound(), res.OutLineVCompound()), take(res.Rg1LineVCompound()), take(res.HCompound(), res.OutLineHCompound()));
    out[k] = { vis, soft, hid };
    for (const x of [res, proj, algo]) x.delete();
  }
  return out;
}

/** 부품마다 번호 줄이 가리킬 점: 전체 그림에서 그 부품의 선이 보이는 곳. 안에 들어 있어 안 보이면 부품 가운데 */
export function pinPoints(R, shapes, geo, view) {
  const { u, v } = VIEWS[view], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], TA = (c, p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
  const mid = (g) => { if (g.k === 'line') return [0.3, 0.5, 0.7].map((t) => [g.a[0] + (g.b[0] - g.a[0]) * t, g.a[1] + (g.b[1] - g.a[1]) * t]); if (g.k === 'poly') return [g.pts[8], g.pts[12], g.pts[16]]; const t0 = g.k === 'arc' ? TA(g.c, g.a) : 0, w = g.k === 'arc' ? (TA(g.c, g.b) - t0 + TAU * 2) % TAU || TAU : TAU; return [0.3, 0.5, 0.7].map((t) => [g.c[0] + g.r * Math.cos(t0 + w * t), g.c[1] + g.r * Math.sin(t0 + w * t)]); };
  const seg = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l = d[0] ** 2 + d[1] ** 2, t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l)) : 0; return d2(p, [a[0] + d[0] * t, a[1] + d[1] * t]); };
  const lies = (p) => geo.vis.some((g) => (g.k === 'line' ? seg(p, g.a, g.b) < 0.01 : g.k === 'poly' ? g.pts.some((q, i) => i && seg(p, g.pts[i - 1], q) < 0.02) : Math.abs(d2(p, g.c) - g.r) < 0.01 && (g.k === 'circle' || (TA(g.c, p) - TA(g.c, g.a) + TAU * 2) % TAU <= (TA(g.c, g.b) - TA(g.c, g.a) + TAU * 2) % TAU + 1e-6)));
  return shapes.map((s) => {
    const [a, b] = s.boundingBox.bounds, c = [0, 1, 2].map((k) => (a[k] + b[k]) / 2), o = [dot(c, u), dot(c, v)];
    const seen = projectViews(R, [s], [view])[view].vis.flatMap(mid).filter(lies);
    return seen.length ? seen.sort((p, q) => Math.abs(q[0] - o[0]) - Math.abs(p[0] - o[0]))[0] : o;
  });
}
