// 면 위에 그리는 2D 그림(스케치)의 자료 구조. 좌표는 면 위의 (u, v) mm, 화면을 쓰지 않아 워커와 Node 검산에서도 돈다.
// sk = {
//   n,                                  // 다음 번호
//   pts:  { p1: [u, v], ... },          // 점. 선 끝이 만나는 곳은 같은 점을 함께 쓴다
//   fix:  ['p3', ...],                  // 움직이지 않는 점 (면 모서리·구멍 가운데·도면에서 가져온 점)
//   ents: { e1: { k: 'line', a, b } | { k: 'circle', c, r } | { k: 'arc', c, a, b, r } }  // 호는 a 에서 b 로 시계 반대 방향
//           aux: 보조선 (모양에는 안 들어감) · ref: 면 테두리 등 기준선 (보조선이고 움직이지 않음) · fix: 도면에서 가져와 고정한 선
//   cons: [{ id, k, p?: [점], e?: [도형], v?, s?, f?, at?, drv? }]   // 구속과 치수
//   flip: ['영역 열쇠', ...]            // 저절로 정한 칠할 칸을 사용자가 뒤집은 것
// }
export const emptySketch = () => ({ n: 1, pts: {}, fix: [], ents: {}, cons: [], flip: [] });

export const MAX_ENTS = 2500;
export const GEO = { h: '수평', v: '수직', par: '나란히', perp: '직각', eq: '같게', tan: '접하게', on: '위에 있음', mid: '가운데', sym: '대칭' };
export const DIMS = { d: '길이', dx: '가로 거리', dy: '세로 거리', pl: '선까지 거리', r: '반지름', dia: '지름', ang: '각도' };
export const isDim = (c) => c.k in DIMS;

export const r4 = (v) => Math.round(v * 1e4) / 1e4;
export const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const add2 = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const mul2 = (a, k) => [a[0] * k, a[1] * k];
export const len2 = (a) => Math.hypot(a[0], a[1]);
export const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];
export const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1];
export const mid2 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const unit2 = (a) => { const l = len2(a) || 1; return [a[0] / l, a[1] / l]; };
const TAU = Math.PI * 2;

export const isRound = (e) => e?.k === 'circle' || e?.k === 'arc';
/** 도형이 쓰는 점 */
export const entPts = (e) => (e.k === 'line' ? [e.a, e.b] : e.k === 'arc' ? [e.c, e.a, e.b] : [e.c]);
export const angOf = (c, p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
/** 호가 도는 각 (0 ~ 2π) */
export function sweepOf(c, a, b) { let s = angOf(c, b) - angOf(c, a); while (s <= 1e-9) s += TAU; return s; }
export const arcMid = (c, a, b, r) => { const t = angOf(c, a) + sweepOf(c, a, b) / 2; return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]; };

/** 좌표가 들어간 도형 { k, a, b, c, r } */
export function geoOf(sk, e) {
  if (!e) return null;
  if (e.k === 'line') return { k: 'line', a: sk.pts[e.a], b: sk.pts[e.b] };
  if (e.k === 'circle') return { k: 'circle', c: sk.pts[e.c], r: e.r };
  return { k: 'arc', c: sk.pts[e.c], a: sk.pts[e.a], b: sk.pts[e.b], r: e.r };
}
/** 도형 → 꺾은선 점들 (화면·영역 계산용) */
export function polyOf(g, step = 0.12) {
  if (g.k === 'line') return [g.a, g.b];
  const t0 = g.k === 'arc' ? angOf(g.c, g.a) : 0, sw = g.k === 'arc' ? sweepOf(g.c, g.a, g.b) : TAU, n = Math.max(g.k === 'arc' ? 4 : 24, Math.ceil(sw / step));
  const out = [];
  for (let i = 0; i <= n; i++) { const t = t0 + (sw * i) / n; out.push([g.c[0] + g.r * Math.cos(t), g.c[1] + g.r * Math.sin(t)]); }
  if (g.k === 'arc') { out[0] = g.a; out[n] = g.b; }
  return out;
}
/** 점 q 에서 가장 가까운 도형 위의 점. 직선은 inf 면 끝을 넘어서도 찾는다 */
export function nearestOn(g, q, inf = false) {
  if (g.k === 'line') {
    const d = sub2(g.b, g.a), l = dot2(d, d);
    if (l < 1e-12) return g.a;
    let t = dot2(sub2(q, g.a), d) / l;
    if (!inf) t = Math.min(1, Math.max(0, t));
    return add2(g.a, mul2(d, t));
  }
  const u = unit2(sub2(q, g.c)), p = add2(g.c, mul2(u, g.r));
  if (g.k === 'circle') return p;
  let t = Math.atan2(u[1], u[0]) - angOf(g.c, g.a);
  while (t < 0) t += TAU;
  return t <= sweepOf(g.c, g.a, g.b) ? p : dist2(q, g.a) < dist2(q, g.b) ? g.a : g.b;
}

// ── 더하기·지우기 (sk 를 고치지 않고 새로 돌려준다)
export const copySketch = (sk) => ({ n: sk.n, pts: { ...sk.pts }, fix: [...sk.fix], ents: Object.fromEntries(Object.entries(sk.ents).map(([k, e]) => [k, { ...e }])), cons: sk.cons.map((c) => ({ ...c })), flip: [...(sk.flip || [])] });
/** 고칠 수 있는 사본에 점·도형·구속을 넣는 도우미 */
export function edit(sk) {
  const s = copySketch(sk);
  const api = {
    sk: s,
    pt: (xy, fixed = false) => { const id = `p${s.n++}`; s.pts[id] = [r4(xy[0]), r4(xy[1])]; if (fixed) { s.pts[id] = [xy[0], xy[1]]; s.fix.push(id); } return id; },
    /** 움직이지 않는 점: 같은 자리에 이미 있으면 그것을 쓴다 */
    fixed: (xy) => s.fix.find((id) => s.pts[id] && dist2(s.pts[id], xy) < 1e-3) || api.pt(xy, true),
    ent: (e) => { const id = `e${s.n++}`; s.ents[id] = e; return id; },
    line: (a, b, more) => api.ent({ k: 'line', a, b, ...more }),
    circle: (c, r, more) => api.ent({ k: 'circle', c, r, ...more }),
    arc: (c, a, b, r, more) => api.ent({ k: 'arc', c, a, b, r, ...more }),
    con: (c) => { const id = `c${s.n++}`; s.cons.push({ id, ...c }); return id; },
    /** 면 테두리 같은 기준선: 같은 선이 있으면 그것을 쓴다 */
    refLine: (a, b) => {
      const p = api.fixed(a), q = api.fixed(b);
      return Object.keys(s.ents).find((k) => { const e = s.ents[k]; return e.k === 'line' && e.ref && ((e.a === p && e.b === q) || (e.a === q && e.b === p)); }) || api.line(p, q, { aux: true, ref: true });
    },
    refCircle: (c, r) => { const p = api.fixed(c); return Object.keys(s.ents).find((k) => { const e = s.ents[k]; return e.k === 'circle' && e.ref && e.c === p && Math.abs(e.r - r) < 1e-3; }) || api.circle(p, r, { aux: true, ref: true }); },
  };
  return api;
}

/** 쓰지 않는 점과 끊긴 구속을 걷어 낸다 */
export function prune(sk) {
  const s = copySketch(sk);
  s.cons = s.cons.filter((c) => (c.e || []).every((e) => s.ents[e]) && (c.p || []).every((p) => s.pts[p]));
  for (let again = true; again;) {
    again = false;
    const used = new Set([...Object.values(s.ents).flatMap(entPts)]);
    // 점끼리 재는 치수·가운데 점 같은 구속만 남은 점은 치우지 않는다. 다만 도형 위에 얹기만 한 점은 남길 까닭이 없다
    const tied = new Map();
    for (const c of s.cons) for (const p of c.p || []) if (!used.has(p)) { if (!tied.has(p)) tied.set(p, []); tied.get(p).push(c); }
    for (const id of Object.keys(s.pts)) {
      if (used.has(id)) continue;
      const list = tied.get(id) || [];
      if (list.some((c) => isDim(c) || (c.k === 'mid' && c.p.length === 3 && c.p[0] !== id) || c.k === 'sym' || ((c.k === 'h' || c.k === 'v') && c.p))) continue;
      delete s.pts[id];
      const before = s.cons.length;
      s.cons = s.cons.filter((c) => !(c.p || []).includes(id));
      if (s.cons.length !== before) again = true;
    }
  }
  // 아무 치수도 쓰지 않는 기준선은 치운다
  const asked = new Set(s.cons.flatMap((c) => c.e || []));
  for (const [k, e] of Object.entries(s.ents)) if (e.ref && !asked.has(k)) delete s.ents[k];
  const live = new Set([...Object.values(s.ents).flatMap(entPts), ...s.cons.flatMap((c) => c.p || [])]);
  for (const id of Object.keys(s.pts)) if (!live.has(id)) delete s.pts[id];
  s.fix = s.fix.filter((id) => s.pts[id]);
  return s;
}

/** 고른 것 지우기: ids 는 점·도형·구속 번호가 섞여도 된다. 점을 지우면 그 점을 쓰는 도형도 지운다 */
export function removeIds(sk, ids) {
  const s = copySketch(sk), set = new Set(ids);
  for (const [k, e] of Object.entries(s.ents)) if (set.has(k) || entPts(e).some((p) => set.has(p))) delete s.ents[k];
  s.cons = s.cons.filter((c) => !set.has(c.id) && !(c.p || []).some((p) => set.has(p)));
  for (const p of set) delete s.pts[p];
  s.fix = s.fix.filter((p) => s.pts[p]);
  return prune(s);
}

/** 점 q 를 점 p 와 하나로 합친다. 선의 두 끝이 겹치게 되면 null */
export function mergePts(sk, keep, drop) {
  let p = keep, q = drop;
  if (p === q) return sk;
  if (sk.fix.includes(q)) { if (sk.fix.includes(p)) return null; [p, q] = [q, p]; }
  const s = copySketch(sk), to = (x) => (x === q ? p : x);
  for (const [k, e] of Object.entries(s.ents)) {
    const n = { ...e };
    for (const f of ['a', 'b', 'c']) if (n[f]) n[f] = to(n[f]);
    const u = entPts(n);
    if (new Set(u).size < u.length) return null;
    s.ents[k] = n;
  }
  s.cons = s.cons.map((c) => (c.p ? { ...c, p: c.p.map(to) } : c)).filter((c) => !c.p || new Set(c.p).size === c.p.length);
  s.cons = s.cons.filter((c) => !(c.k === 'on' && s.ents[c.e[0]] && entPts(s.ents[c.e[0]]).includes(c.p[0]) && s.ents[c.e[0]].c !== c.p[0]));
  delete s.pts[q];
  return s;
}

const num = (v) => Number.isFinite(Number(v));
const uv = (v) => Array.isArray(v) && v.length === 2 && v.every(num);
/** 저장된 그림 정리: 끊긴 도형·모르는 구속을 걷어 낸다 */
export function cleanSketch(raw) {
  const s = emptySketch();
  for (const [k, v] of Object.entries(raw?.pts || {})) if (/^p\d+$/.test(k) && uv(v)) s.pts[k] = v.map((x) => Math.round(Number(x) * 1e6) / 1e6);
  s.fix = (Array.isArray(raw?.fix) ? raw.fix : []).filter((p) => s.pts[p]);
  for (const [k, e] of Object.entries(raw?.ents || {}).slice(0, MAX_ENTS)) {
    if (!/^e\d+$/.test(k) || !['line', 'circle', 'arc'].includes(e?.k)) continue;
    const keep = e.k === 'line' ? { k: 'line', a: e.a, b: e.b } : e.k === 'circle' ? { k: 'circle', c: e.c, r: Number(e.r) } : { k: 'arc', c: e.c, a: e.a, b: e.b, r: Number(e.r) };
    if (!entPts(keep).every((p) => s.pts[p]) || (keep.k !== 'line' && !(keep.r > 0))) continue;
    s.ents[k] = { ...keep, ...(e.aux ? { aux: true } : {}), ...(e.ref ? { ref: true } : {}), ...(e.fix ? { fix: true } : {}) };
  }
  for (const c of Array.isArray(raw?.cons) ? raw.cons : []) {
    if (!(c?.k in GEO) && !(c?.k in DIMS)) continue;
    const p = Array.isArray(c.p) ? c.p : null, e = Array.isArray(c.e) ? c.e : null;
    if ((!p && !e) || (p && !p.every((x) => s.pts[x])) || (e && !e.every((x) => s.ents[x])) || (isDim(c) && !num(c.v))) continue;
    s.cons.push({ id: String(c.id), k: c.k, ...(p ? { p: [...p] } : {}), ...(e ? { e: [...e] } : {}), ...(isDim(c) ? { v: Number(c.v) } : {}), ...(c.s ? { s: c.s < 0 ? -1 : 1 } : {}), ...(c.f ? { f: true } : {}), ...(uv(c.at) ? { at: c.at.map(Number) } : {}), ...(c.drv ? { drv: true } : {}) });
  }
  s.flip = (Array.isArray(raw?.flip) ? raw.flip : []).map(String).slice(0, 200);
  const top = Math.max(0, ...[...Object.keys(s.pts), ...Object.keys(s.ents), ...s.cons.map((c) => c.id)].map((k) => Number(k.slice(1)) || 0));
  s.n = Math.max(top + 1, Number(raw?.n) || 1);
  return s;
}
