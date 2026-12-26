// 도면 한 장 짜기 (A3 가로, 3각법): 뽑아 둔 투영 선을 종이에 놓고 치수·구멍 표시·부품표·표제란을 붙인다. 화면을 쓰지 않는다.
// 결과는 종이 좌표(mm, y 가 위쪽)의 그림 조각 목록이고, SVG·DXF·PDF 는 sheetOut.js 가 같은 목록으로 만든다.
//   { t: 'line', a, b, l } · { t: 'poly', pts, l } · { t: 'circle', c, r, l } · { t: 'arc', c, r, a, b, l } · { t: 'head', at, u } · { t: 'dot', at } · { t: 'text', at, s, h, al, rot, b, l }
//   l(선 종류): vis 외형 · soft 둥근 경계 · hid 숨은 선 · cen 중심선 · dim 치수 · frame 테두리 · thin 표
import { generalTol, shrinkOf } from '../devkit/partDrawing.js';
import { add2, dist2, dot2, isDim, mul2, nearestOn, polyOf, sub2, sweepOf, unit2 } from '../sketch/model.js';
import { fromPlane, repsOf, yOf } from '../sketch/feature.js';
import { dimShape } from '../sketch/tools.js';
import { add, dot, qRot } from './math.js';
import { VIEWS } from './project.js';

export const PAPER = { w: 420, h: 297 };
export const SCALES = [[10, '10:1'], [5, '5:1'], [2, '2:1'], [1, '1:1'], [0.5, '1:2'], [0.4, '1:2.5'], [0.25, '1:4'], [0.2, '1:5'], [0.1, '1:10'], [0.05, '1:20'], [0.02, '1:50']];
export const VIEW_KEYS = ['front', 'top', 'right', 'left', 'back', 'bottom'];
const TITLE = { x: 236, y: 10, w: 174, h: 54 }, LIST_W = 116, H = 3.2;
const f2 = (v) => String(Math.round(v * 100) / 100), near = (a, b, e = 0.01) => Math.abs(a - b) < e;
/** 글자 폭 어림 (한글·한자는 높이만큼, 영문·숫자는 반쯤) */
export const textW = (s, h = H) => [...String(s)].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e80 ? 0.96 : /[MW]/.test(c) ? 0.85 : /[ .,:·|]/.test(c) ? 0.33 : 0.64), 0) * h;
const fitText = (s, w, h) => { let t = String(s ?? ''); if (textW(t, h) <= w) return t; while (t && textW(`${t}…`, h) > w) t = t.slice(0, -1); return `${t}…`; };

export const boundsOfGeo = (list) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity], put = (p) => { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); };
  for (const g of list) { if (g.k === 'circle') { put([g.c[0] - g.r, g.c[1] - g.r]); put([g.c[0] + g.r, g.c[1] + g.r]); } else (g.k === 'poly' ? g.pts : polyOf(g, 0.05)).forEach(put); }
  return b;
};

// ── 한 보기에 붙는 것들 (원점 = 보기 왼쪽 아래, 종이 mm)
/** 치수선 하나 → 그림 조각. s 는 dimShape 결과, M 은 그 좌표를 종이로 옮기는 함수 */
function dimPrims(s, M, D, kind, lead = '') {
  const out = s.lines.map(([a, b]) => ({ t: 'line', a: M(a), b: M(b), l: 'dim' }));
  if (s.arc) out.push({ t: 'poly', pts: s.arc.map(M), l: 'dim' });
  for (const [p, u] of s.arrows) out.push({ t: 'head', at: M(p), u: D(u) });
  const at = M(s.at), str = lead + s.text;
  if (kind === 'dia' || kind === 'r') { const u = D(unit2(sub2(s.lines[0][1], s.lines[0][0]))), r = u[0] >= 0; out.push({ t: 'text', at: add2(at, [r ? 1 : -1, -1.1]), s: str, h: H, al: r ? 'l' : 'r', l: 'dim' }); return out; }
  if (kind === 'ang') { out.push({ t: 'text', at: add2(at, [0, 1]), s: str, h: H, al: 'c', l: 'dim' }); return out; }
  let u = s.arrows.length ? D(s.arrows[0][1]) : [1, 0];
  if (u[0] < -1e-6 || (Math.abs(u[0]) <= 1e-6 && u[1] < 0)) u = mul2(u, -1);
  out.push({ t: 'text', at: add2(at, mul2([-u[1], u[0]], 1)), s: str, h: H, al: 'c', rot: (Math.atan2(u[1], u[0]) * 180) / Math.PI, l: 'dim' });
  return out;
}
const isWide = (w, str) => w > textW(str) * 0.75 + 5;
const flatDim = (a, b, off, str, up) => { // 가로(up=false)·세로(up=true) 치수. off 는 치수선 자리. 좁으면 화살표와 글자를 밖으로 뺀다
  const wide = isWide(b.v - a.v, str);
  const p = up ? [off, a.v] : [a.v, off], q = up ? [off, b.v] : [b.v, off], ext = (x) => { const s = Math.sign(off - x.e) || 1; return { t: 'line', l: 'dim', a: up ? [x.e + s, x.v] : [x.v, x.e + s], b: up ? [off + s * 1.4, x.v] : [x.v, off + s * 1.4] }; };
  const u = up ? [0, -1] : [-1, 0], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  if (!wide) { const o = mul2(u, 6), end = add2(q, mul2(u, -(6 + textW(str)))); return [ext(a), ext(b), { t: 'line', a: add2(p, o), b: end, l: 'dim' }, { t: 'head', at: p, u: mul2(u, -1) }, { t: 'head', at: q, u }, { t: 'text', at: up ? [end[0] - 1, q[1] + 5] : [q[0] + 5, end[1] + 1], s: str, h: H, al: 'l', rot: up ? 90 : 0, l: 'dim' }]; }
  return [ext(a), ext(b), { t: 'line', a: p, b: q, l: 'dim' }, { t: 'head', at: p, u }, { t: 'head', at: q, u: mul2(u, -1) }, { t: 'text', at: up ? [m[0] - 1, m[1]] : [m[0], m[1] + 1], s: str, h: H, al: 'c', rot: up ? 90 : 0, l: 'dim' }];
};
/** 구멍 자리: 자리가 넉넉하면 이어지는 치수, 좁거나 많으면 끝을 0 으로 한 좌표 치수 */
function placeDims(vals, lo, size, k, edge, up, start) {
  const list = [{ x: 0, e: edge }, ...vals.map((v) => ({ x: (v.x - lo) * k, e: v.e, mm: v.x - lo }))], dir = up ? -1 : 1, prims = [], off = edge + dir * start;
  if (!vals.length) return { prims, use: 0 };
  const gaps = list.slice(1).map((p, i) => ({ w: p.x - list[i].x, s: f2(p.mm - (list[i].mm || 0)) }));
  if (vals.length <= 4 && gaps.every((g) => g.w >= textW(g.s) + 3.4)) {
    gaps.forEach((g, i) => prims.push(...flatDim({ v: list[i].x, e: list[i].e }, { v: list[i + 1].x, e: list[i + 1].e }, off, g.s, up)));
    return { prims, use: start + 5 };
  }
  const step = 4.2; if (list.length * step > size + 36 || list.length > 40) return { prims, use: 0, skip: true };
  const at = list.map((p) => p.x); // 글자가 겹치지 않게 벌린다
  for (let n = 0; n < 200; n++) { let moved = false; for (let i = 1; i < at.length; i++) { const d = step - (at[i] - at[i - 1]); if (d > 1e-3) { at[i] += d / 2; at[i - 1] -= d / 2; moved = true; } } if (!moved) break; }
  list.forEach((p, i) => {
    const P = (q, o) => (up ? [o, q] : [q, o]), a = edge + dir * (start - 5), b = edge + dir * (start - 1.5);
    prims.push({ t: 'line', a: P(p.x, p.e + dir), b: P(p.x, a), l: 'dim' }, { t: 'line', a: P(p.x, a), b: P(at[i], b), l: 'dim' }, { t: 'line', a: P(at[i], b), b: P(at[i], off), l: 'dim' });
    prims.push({ t: 'text', at: up ? [off - 0.8, at[i] - 1.1] : [at[i] + 1.1, off + 0.8], s: i ? f2(p.mm) : '0', h: H, al: up ? 'r' : 'l', rot: up ? 0 : 90, l: 'dim' });
  });
  return { prims, use: start + 1 + Math.max(...list.map((p) => textW(f2(p.mm || 0)))) + 1 };
}

const flatKey = (view, c, r) => { // 마주 보는 두 보기(위·아래 등)에서 같은 구멍을 두 번 적지 않게
  const { u, v } = VIEWS[view], P = add(u.map((x) => x * c[0]), v.map((x) => x * c[1]));
  return `${u.map((x, i) => (Math.abs(x) + Math.abs(v[i]) > 0.5 ? Math.round(P[i] * 50) : '-')).join()}:${Math.round(r * 100)}`;
};

/** 다른 선과 만나지 않는 닫힌 고리 가운데 네모·긴 구멍 { c, w, h, r?, ents }. 모서리가 수직·수평인 것만. 구배 때문에 생긴 짧은 빗금은 없는 것으로 본다 */
export function windowsOf(vis) {
  const nodes = [], at = (p) => { let i = nodes.findIndex((x) => dist2(x.p, p) < 0.02); if (i < 0) i = nodes.push({ p, e: [] }) - 1; return i; }, skew = (e) => Math.min(Math.abs(e.a[0] - e.b[0]), Math.abs(e.a[1] - e.b[1])) > 0.01, list = vis.filter((e) => e.k === 'arc' || (e.k === 'line' && !(skew(e) && dist2(e.a, e.b) < 1.5))), seen = new Set(), out = [];
  if (list.length > 1500) return out;
  const ends = list.map((e, i) => { const q = [at(e.a), at(e.b)]; for (const x of q) nodes[x].e.push(i); return q; });
  for (let i = 0; i < list.length; i++) {
    if (seen.has(i)) continue;
    const set = [], todo = [i]; let ok = true;
    while (todo.length) { const j = todo.pop(); if (seen.has(j)) continue; seen.add(j); set.push(list[j]); for (const x of ends[j]) { if (nodes[x].e.length !== 2) ok = false; todo.push(...nodes[x].e); } }
    if (!ok || set.length < 4 || set.length > 8) continue;
    const lines = set.filter((e) => e.k === 'line'), arcs = set.filter((e) => e.k === 'arc'), r = arcs[0]?.r, b = boundsOfGeo(set), w = b[2] - b[0], h = b[3] - b[1];
    if (lines.length !== 4 && !(lines.length === 2 && arcs.length === 2)) continue;
    if (lines.some(skew) || arcs.some((e) => !near(e.r, r)) || ![0, 2, 4].includes(arcs.length)) continue;
    out.push({ c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], w, h, r, ents: set });
  }
  return out;
}
/** 테두리에 걸치지 않은 창만 (큰 것부터) */
function innerWins(vis, bb) {
  return windowsOf(vis).filter((w) => w.c[0] - w.w / 2 > bb[0] + 0.05 && w.c[0] + w.w / 2 < bb[2] - 0.05 && w.c[1] - w.h / 2 > bb[1] + 0.05 && w.c[1] + w.h / 2 < bb[3] - 0.05).sort((a, b) => b.w * b.h - a.w * a.h);
}
/** 창 크기 글. 모서리를 끝까지 둥글려 원과 0.06 mm 안으로 같은 구멍은 지름으로 적는다 */
const winText = (w) => (w.r && near(w.w, w.h, 0.02) && (w.w / 2 - w.r) * (Math.SQRT2 - 1) < 0.06 ? `Ø${f2(w.w)}` : `${f2(w.w)}×${f2(w.h)}${w.r && !near(w.r * 2, Math.min(w.w, w.h), 0.02) ? ` (R${f2(w.r)})` : ''}`);
/** 구멍·둥근 모서리 묶음: 크기가 같은 것을 "4-Ø3.2", "2-9×20 (R2)" 로. 기울기(구배) 때문에 살짝 다른 겹친 테두리는 큰 쪽만 */
function roundsOf(view, g, done) {
  const by = new Map(), { bb } = g, full = g.vis.filter((e) => e.k === 'circle'), like = (a, b) => Math.abs(a - b) <= Math.min(0.31, Math.max(a, b) * 0.05);
  const wins = innerWins(g.vis, bb), used = new Set(wins.flatMap((w) => w.ents)), kept = [];
  const add1 = (key, e, me, extra) => { if (done.has(me)) return; if (!by.has(key)) by.set(key, { ...extra, list: [], ids: new Set() }); const s = by.get(key); if (!s.ids.has(me)) { s.ids.add(me); s.list.push(e); } };
  for (const w of wins) {
    const me = flatKey(view, w.c, w.w * 7 + w.h * 1000), same = kept.find((x) => dist2(x.c, w.c) < 0.05 && x.w && x.w - w.w < 0.62 && x.h - w.h < 0.62);
    if (same) continue; kept.push(w);
    add1(`w${Math.round(w.w * 50)}:${Math.round(w.h * 50)}:${Math.round((w.r || 0) * 50)}`, { k: 'win', c: w.c, r: Math.min(w.w, w.h) / 2, w: w.w, h: w.h }, me, { dia: true, r: Math.max(w.w, w.h) / 2, text: winText(w) });
  }
  for (const e of [...g.vis].filter((x) => x.r && !used.has(x)).sort((a, b) => b.r - a.r)) {
    const dia = e.k === 'circle' || sweepOf(e.c, e.a, e.b) > Math.PI + 0.02, me = flatKey(view, e.c, e.r);
    if (!dia && full.some((c) => dist2(c.c, e.c) < 0.01 && near(c.r, e.r))) continue;
    const twin = kept.find((x) => x.one === dia && dist2(x.c, e.c) < 0.15 && like(x.r, e.r) && !near(x.r, e.r)); if (twin) continue;
    kept.push({ c: e.c, r: e.r, one: dia });
    add1(`${dia ? 'd' : 'r'}${Math.round(e.r * 100)}`, e, me, { dia, r: e.r, text: `${dia ? 'Ø' : 'R'}${f2(dia ? e.r * 2 : e.r)}` });
  }
  return [...by.values()].sort((a, b) => b.dia - a.dia || b.r - a.r);
}

/** 그림·손 치수 하나를 종이 조각으로 */
export function markPrims(d, k, T) {
  const s = dimShape({ pts: Object.fromEntries(Object.entries(d.sk.pts).map(([i, p]) => [i, mul2(p, k)])), ents: Object.fromEntries(Object.entries(d.sk.ents).map(([i, e]) => [i, e.r ? { ...e, r: e.r * k } : e])) }, { ...d.c, ...(d.c.at ? { at: mul2(d.c.at, k) } : {}) }, 7);
  const D = (v) => [v[0] * d.ex[0] + v[1] * d.ey[0], v[0] * d.ex[1] + v[1] * d.ey[1]], O = T(d.o), M = (p) => add2(O, D(p));
  return [...s.lines.flat(), s.at].every((p) => p.every(Number.isFinite)) ? dimPrims(s, M, D, d.c.k, d.lead).map((x) => ({ ...x, id: d.id || `s:${d.key}` })) : [];
}
function decorate(view, g, k, o, done) {
  const { bb } = g, W = (bb[2] - bb[0]) * k, Hh = (bb[3] - bb[1]) * k, T = (p) => [(p[0] - bb[0]) * k, (p[1] - bb[1]) * k], prims = [], notes = [], off = new Set(o.hide);
  const pad = { l: 3, r: 3, t: 3, b: 3 }, iso = !!VIEWS[view].iso;
  const put = (list, l) => { for (const e of list) prims.push(e.k === 'line' ? { t: 'line', a: T(e.a), b: T(e.b), l } : e.k === 'poly' ? { t: 'poly', pts: e.pts.map(T), l } : { t: e.k, c: T(e.c), r: e.r * k, ...(e.k === 'arc' ? { a: T(e.a), b: T(e.b) } : {}), l }); };
  if (o.hidden && !iso) put(g.hid, 'hid');
  if (o.soft) put(g.soft, 'soft');
  put(g.vis, 'vis');
  const dims = [];
  if (!iso) {
    // 손으로 넣은 치수와 그림에서 정한 치수
    for (const d of o.marks[view] || []) if (!off.has(d.id || `s:${d.key}`)) dims.push(...markPrims(d, k, T));
    const ends = dims.flatMap((x) => (x.t === 'line' ? [x.a, x.b] : x.t === 'text' ? [add2(x.at, [-3, -2]), add2(x.at, [3, 4])] : [])), over = { l: Math.max(0, ...ends.map((p) => -p[0])), r: Math.max(0, ...ends.map((p) => p[0] - W)), t: Math.max(0, ...ends.map((p) => p[1] - Hh)), b: Math.max(0, ...ends.map((p) => -p[1])) };
    for (const s of ['l', 'r', 't', 'b']) pad[s] = Math.max(3, over[s] + 1);
    const gapOf = (s) => (over[s] > 0.5 ? over[s] + 6 : 8);
    // 구멍·둥근 모서리
    const rounds = o.show.hole || o.show.pos ? roundsOf(view, g, done) : [], holes = rounds.filter((s) => s.dia).flatMap((s) => s.list).filter((e) => !(near(e.c[0], (bb[0] + bb[2]) / 2) && near(e.c[1], (bb[1] + bb[3]) / 2) && e.r * 2 > Math.min(bb[2] - bb[0], bb[3] - bb[1]) / 2)); // 한가운데 큰 구멍·바깥 테두리는 자리를 적지 않는다
    rounds.forEach((s) => s.ids.forEach((i) => done.add(i)));
    for (const s of rounds.filter((x) => x.dia)) for (const e of s.list) { const c = T(e.c), m = e.k === 'win' ? 1.2 : Math.min(e.r * k + 1.5, e.r * k * 1.3 + 0.8); prims.push({ t: 'line', a: [c[0] - m, c[1]], b: [c[0] + m, c[1]], l: 'cen' }, { t: 'line', a: [c[0], c[1] - m], b: [c[0], c[1] + m], l: 'cen' }); }
    const named = rounds.filter((s) => !off.has(`h:${view}:${s.text}`));
    if (o.show.hole && named.length) {
      const list = named.slice(0, 9), x = W + Math.max(6, over.r + 3), step = 5.4;
      if (named.length > list.length) notes.push(`${VIEWS[view].label}: 그 밖의 둥근 곳 ${named.length - list.length}종은 3D 파일 기준`);
      const rows = list.map((s) => { const e = [...s.list].sort((a, b) => b.c[0] + b.r - (a.c[0] + a.r) || b.c[1] - a.c[1])[0], n = s.list.length; return { e, s: `${n > 1 ? `${n}-` : ''}${s.text}`, id: `h:${view}:${s.text}`, y: T(e.c)[1] }; }).sort((a, b) => a.y - b.y);
      const y = rows.map((r) => r.y + 3); for (let n = 0; n < 200; n++) { let m = false; for (let i = 1; i < y.length; i++) { const d = step - (y[i] - y[i - 1]); if (d > 1e-3) { y[i] += d / 2; y[i - 1] -= d / 2; m = true; } } if (!m) break; }
      rows.forEach((r, i) => {
        const c = T(r.e.c), R = r.e.r * k, el = [x, y[i]];
        let u = unit2(sub2(el, c));
        if (r.e.k === 'arc') { const m = mul2(add2(sub2(r.e.a, r.e.c), sub2(r.e.b, r.e.c)), 1); u = Math.hypot(...m) > 1e-6 ? unit2(m) : u; }
        const p = r.e.k === 'win' ? add2(c, mul2(u, Math.min(Math.abs(r.e.w * k / 2 / (u[0] || 1e-9)), Math.abs(r.e.h * k / 2 / (u[1] || 1e-9))))) : add2(c, mul2(u, R)), inward = dot2(sub2(el, p), u) < 0;
        dims.push({ t: 'line', a: p, b: el, l: 'dim', id: r.id }, { t: 'line', a: el, b: [x + 1.5 + textW(r.s), y[i]], l: 'dim', id: r.id }, { t: 'head', id: r.id, at: p, u: r.e.k === 'arc' ? unit2(sub2(p, el)) : mul2(u, inward ? 1 : -1) }, { t: 'text', at: [x + 1, y[i] + 1], s: r.s, h: H, al: 'l', l: 'dim', id: r.id });
      });
      pad.r = Math.max(pad.r, x - W + 3 + Math.max(...rows.map((r) => textW(r.s)))); pad.t = Math.max(pad.t, Math.max(...y) - Hh + 5); pad.b = Math.max(pad.b, 2 - Math.min(...y));
    }
    // 구멍 자리 (왼쪽 끝·아래 끝에서)
    let left = gapOf('l'), top = gapOf('t');
    if (o.show.pos && holes.length) {
      const uniq = (ax) => { const m = new Map(); for (const e of holes) { const key = Math.round(e.c[ax] * 50), far = (ax ? Math.min : Math.max); m.set(key, { x: e.c[ax], e: far(m.get(key)?.e ?? T(e.c)[1 - ax], T(e.c)[1 - ax]) }); } return [...m.values()].sort((a, b) => a.x - b.x); };
      const ix = `p:${view}:x`, iy = `p:${view}:y`, px = placeDims(off.has(ix) ? [] : uniq(0), bb[0], W, k, Hh, false, top), py = placeDims(off.has(iy) ? [] : uniq(1), bb[1], Hh, k, 0, true, left);
      dims.push(...px.prims.map((x) => ({ ...x, id: ix })), ...py.prims.map((x) => ({ ...x, id: iy })));
      if (px.skip || py.skip) notes.push(`${VIEWS[view].label}: 구멍이 많아 자리 치수는 3D 파일 기준`);
      if (px.use) pad.t = Math.max(pad.t, px.use + 1);
      if (py.use) { pad.l = Math.max(pad.l, py.use + 1); left = py.use + 5; }
    }
    // 전체 치수: 아직 적지 않은 방향만
    const axis = (v) => v.findIndex((x) => Math.abs(x) > 0.5), tol = (v) => `${f2(v)}${o.show.tol && generalTol(v) ? ` ±${generalTol(v)}` : ''}`;
    if (o.show.all) {
      const au = `a${axis(VIEWS[view].u)}`, av = `a${axis(VIEWS[view].v)}`, below = gapOf('b');
      const tag = (list, id) => list.map((x) => ({ ...x, id })), free = (a) => !done.has(a) && done.add(a) && !off.has(`a:${a}`);
      if (free(au)) { dims.push(...tag(flatDim({ v: 0, e: 0 }, { v: W, e: 0 }, -below - 1, tol(bb[2] - bb[0]), false), `a:${au}`)); pad.b = Math.max(pad.b, below + 3); if (!isWide(W, tol(bb[2] - bb[0]))) pad.r = Math.max(pad.r, textW(tol(bb[2] - bb[0])) + 8); }
      if (free(av)) { dims.push(...tag(flatDim({ v: 0, e: 0 }, { v: Hh, e: 0 }, -left - 1, tol(bb[3] - bb[1]), true), `a:${av}`)); pad.l = Math.max(pad.l, left + 7); if (!isWide(Hh, tol(bb[3] - bb[1]))) pad.t = Math.max(pad.t, textW(tol(bb[3] - bb[1])) + 7); }
    }
  }
  // 부품 번호
  const pins = o.pins?.view === view ? o.pins.list : [];
  if (pins.length) {
    const col = { l: [], r: [] };
    for (const p of pins) { const at = T(p.at); (at[0] < W / 2 ? col.l : col.r).push({ ...p, at }); }
    for (const s of ['l', 'r']) {
      const list = col[s].sort((a, b) => a.at[1] - b.at[1]), y = list.map((p) => p.at[1]), x = s === 'l' ? -9 : W + 9;
      for (let n = 0; n < 300; n++) { let m = false; for (let i = 1; i < y.length; i++) { const d = 8.4 - (y[i] - y[i - 1]); if (d > 1e-3) { y[i] += d / 2; y[i - 1] -= d / 2; m = true; } } if (!m) break; }
      list.forEach((p, i) => { const c = [x, y[i]], u = unit2(sub2(p.at, c)); dims.push({ t: 'line', a: add2(c, mul2(u, 3.4)), b: p.at, l: 'dim' }, { t: 'dot', at: p.at }, { t: 'circle', c, r: 3.4, l: 'dim' }, { t: 'text', at: [x, y[i] - 1.15], s: String(p.no), h: 3.2, al: 'c', l: 'dim' }); });
      if (list.length) { pad[s] = Math.max(pad[s], 14); pad.t = Math.max(pad.t, Math.max(...y) - Hh + 5); pad.b = Math.max(pad.b, 5 - Math.min(...y)); }
    }
  }
  // 보기 이름
  const name = `${VIEWS[view].label} · ${VIEWS[view].zh}`;
  prims.push(...dims, { t: 'text', at: [W / 2, -pad.b - 4], s: name, h: 3.2, al: 'c', b: true, l: 'thin' });
  const half = Math.max(0, textW(name) / 2 - W / 2 + 1);
  pad.l = Math.max(pad.l, half); pad.r = Math.max(pad.r, half); pad.b += 6;
  return { prims, pad, W, H: Hh, notes };
}

// ── 종이에 놓기
const COL = { left: 0, front: 1, top: 1, bottom: 1, right: 2, back: 3 }, ROW = { top: 0, left: 1, front: 1, right: 1, back: 1, bottom: 2 };
function arrange(views, k, o) {
  const keys = VIEW_KEYS.filter((v) => views[v]), done = new Set(), cells = {}, cols = [0, 1, 2, 3].map(() => ({ l: 0, w: 0, r: 0 })), rows = [0, 1, 2].map(() => ({ t: 0, h: 0, b: 0 }));
  for (const v of keys) {
    const c = decorate(v, views[v], k, o, done), C = cols[COL[v]], R = rows[ROW[v]];
    cells[v] = c; C.l = Math.max(C.l, c.pad.l); C.w = Math.max(C.w, c.W); C.r = Math.max(C.r, c.pad.r); R.t = Math.max(R.t, c.pad.t); R.h = Math.max(R.h, c.H); R.b = Math.max(R.b, c.pad.b);
  }
  return { cells, cols, rows, w: cols.reduce((m, c) => m + c.l + c.w + c.r, 0), h: rows.reduce((m, r) => m + r.t + r.h + r.b, 0) };
}

/**
 * 도면 한 장
 * @param o { views: { [보기]: { vis, soft, hid } }, scale?: 0(맞춤)|배율, hidden, soft, show: { all, hole, pos, tol }, marks: { [보기]: [치수] }, pins?: { view, list: [{ no, at }] },
 *            list?: [{ no, name, mat, qty, size }], info: { name, no, rev, mat, by, date, note, sheet }, notes: [글] }
 * @returns { prims, k, label, at: { [보기]: { o: [x, y], k, bb } }, small }  small: 고른 척도로는 종이를 넘는다
 */
export function makeSheet(o) {
  const views = Object.fromEntries(Object.entries(o.views).map(([v, g]) => [v, { ...g, bb: boundsOfGeo([...g.vis, ...g.soft, ...(o.hidden ? g.hid : [])]) }]).filter(([, g]) => Number.isFinite(g.bb[0])));
  const opt = { hidden: true, soft: true, show: {}, marks: {}, hide: [], ...o }, area = { x: 14, y: TITLE.y + TITLE.h + 4, w: 392 - (o.list?.length ? LIST_W + 2 : 0), h: 297 - 14 - (TITLE.y + TITLE.h + 4) };
  const isoRoom = (a) => { // 입체도 자리: 오른쪽 위 빈칸, 없으면 맨 오른쪽
    if (!views.iso) return null;
    const hasTop = a.rows[0].h > 0, x = hasTop ? a.cols[0].l + a.cols[0].w + a.cols[0].r + a.cols[1].l + a.cols[1].w + a.cols[1].r : a.w, top = a.rows[0].t + a.rows[0].h + a.rows[0].b;
    return { x, w: area.w - x, h: hasTop ? Math.max(top, area.h - (a.h - top)) : area.h };
  };
  const fits = (a) => { const r = isoRoom(a); return a.w <= area.w && a.h <= area.h && (!r || (r.w >= 62 && r.h >= 52)); };
  let k = o.scale || 0, a = k ? arrange(views, k, opt) : null, small = false;
  if (!k) for (const [s] of SCALES) { k = s; a = arrange(views, s, opt); if (fits(a)) break; }
  small = !fits(a) && !(a.w <= area.w && a.h <= area.h);
  const label = SCALES.find(([s]) => s === k)?.[1] || `${k}:1`, prims = [], at = {}, notes = [];
  const room = isoRoom(a), spareX = Math.max(0, area.w - a.w - (room && !(a.rows[0].h > 0) ? 80 : 0)) / 2, spareY = Math.max(0, area.h - a.h) / 2, X = [], Y = [];
  const x0 = area.x + (room ? Math.min(spareX, 12) : spareX), yTop = area.y + area.h - Math.min(spareY, 14);
  a.cols.reduce((x, c, i) => { X[i] = x + c.l; return x + c.l + c.w + c.r; }, x0);
  a.rows.reduce((y, r, i) => { Y[i] = y - r.t - r.h; return y - r.t - r.h - r.b; }, yTop);
  const place = (list, d) => { const m = (p) => add2(p, d); for (const p of list) prims.push({ ...p, ...(p.a ? { a: m(p.a), b: m(p.b) } : {}), ...(p.c ? { c: m(p.c) } : {}), ...(p.at ? { at: m(p.at) } : {}), ...(p.pts ? { pts: p.pts.map(m) } : {}) }); };
  for (const [v, c] of Object.entries(a.cells)) { const d = [X[COL[v]], Y[ROW[v]]]; place(c.prims, d); at[v] = { o: d, k, bb: views[v].bb }; notes.push(...c.notes); }
  if (room) {
    const bb = views.iso.bb, w = bb[2] - bb[0], h = bb[3] - bb[1], x = x0 + room.x, W = area.x + area.w - x, hasTop = a.rows[0].h > 0, Hh = hasTop ? yTop - (Y[1] + a.rows[1].h + a.rows[1].t) : area.h, pin = o.pins?.view === 'iso' ? 34 : 14;
    const ki = Math.min(k, (W - pin) / w, (Hh - 24) / h);
    if (ki > 0) { const c = decorate('iso', views.iso, ki, opt, new Set()), d = [x + (W - c.W) / 2, yTop - (Hh - c.H) / 2 - c.H + 2]; place(c.prims, d); at.iso = { o: d, k: ki, bb }; }
  }
  frame(prims, o, label, [...(o.notes || []), ...notes]);
  if (o.list?.length) partsTable(prims, o.list);
  return { prims, k, label, at, small };
}

function frame(P, o, label, notes) {
  const { info = {} } = o, line = (a, b, l = 'thin') => P.push({ t: 'line', a, b, l }), box = (x, y, w, h, l) => { line([x, y], [x + w, y], l); line([x + w, y], [x + w, y + h], l); line([x + w, y + h], [x, y + h], l); line([x, y + h], [x, y], l); };
  const text = (x, y, s, h, extra = {}) => P.push({ t: 'text', at: [x, y], s: String(s), h, al: 'l', l: 'thin', ...extra });
  box(10, 10, PAPER.w - 20, PAPER.h - 20, 'frame');
  const t = TITLE; box(t.x, t.y, t.w, t.h, 'frame');
  const top = t.y + t.h, mid = t.x + t.w / 2;
  for (const y of [14, 24, 34, 44]) line([t.x, top - y], [t.x + t.w, top - y]);
  line([mid, t.y], [mid, top - 14]);
  text(t.x + 2, top - 4, '품명 · 名称', 2.4); text(t.x + 2, top - 11, fitText(info.name || '-', t.w - 6, 4.6), 4.6, { b: true });
  const cell = (r, c, l, v) => { const x = t.x + (c * t.w) / 2, y = top - 14 - r * 10; text(x + 2, y - 3.6, l, 2.4); text(x + 2, y - 8.4, fitText(v || '-', t.w / 2 - 5, 3.4), 3.4); };
  cell(0, 0, '도번 · 图号', info.no); cell(0, 1, '척도 · 比例', `${label} (A3)`);
  cell(1, 0, '재질 · 材料', info.mat); cell(1, 1, '단위 · 单位', 'mm');
  cell(2, 0, '투상법 · 投影', '3각법 · 第三角'); cell(2, 1, '판 · 版本', info.rev);
  cell(3, 0, '작성 · 制图', [info.by, info.date].filter(Boolean).join(' · ')); cell(3, 1, '시트 · 页', info.sheet || '1 / 1');
  // 3각법 기호
  const sx = t.x + 56, sy = top - 39; P.push({ t: 'circle', c: [sx, sy], r: 2.9, l: 'thin' }, { t: 'circle', c: [sx, sy], r: 1.5, l: 'thin' }); line([sx + 7, sy + 1.5], [sx + 7, sy - 1.5]); line([sx + 7, sy + 1.5], [sx + 15, sy + 2.9]); line([sx + 15, sy + 2.9], [sx + 15, sy - 2.9]); line([sx + 15, sy - 2.9], [sx + 7, sy - 1.5]);
  P.push({ t: 'line', a: [sx - 4, sy], b: [sx + 17, sy], l: 'cen' }, { t: 'line', a: [sx, sy - 4], b: [sx, sy + 4], l: 'cen' });
  // 주기
  const sh = info.mat ? shrinkOf(info.mat) : null;
  const rows = ['지시 없는 치수 공차는 KS B ISO 2768-m · 未注公差按 ISO 2768-m', ...(sh ? [`재질 ${info.mat}, 수축률 약 ${sh} % · 收缩率约 ${sh}%`] : []), ...String(info.note || '').split('\n').map((s) => s.trim()).filter(Boolean), ...notes, '3D(STEP) 파일이 기준이며, 다르면 3D 를 따릅니다 · 以 3D(STEP) 文件为准'].slice(0, 9);
  text(16, top - 6, '주기 · 技术要求', 3.4, { b: true });
  rows.forEach((s, i) => text(16, top - 12 - i * 4.7, fitText(`${i + 1}. ${s}`, 214, 2.7), 2.7));
}

function partsTable(P, list) {
  const x = PAPER.w - 10 - LIST_W, top = PAPER.h - 10, cols = [0, 9, 53, 75, 84, LIST_W], h = 6.2, max = Math.floor((top - TITLE.y - TITLE.h - 4) / h) - 1, rows = list.length > max ? list.slice(0, max - 1) : list, n = rows.length + 1 + (rows.length < list.length ? 1 : 0);
  const text = (c, i, s, al = 'l', b = false) => { const w = cols[c + 1] - cols[c], hh = 2.7; P.push({ t: 'text', at: [x + cols[c] + (al === 'c' ? w / 2 : 1.5), top - (i + 1) * h + 1.9], s: fitText(s, w - 2, hh), h: hh, al, b, l: 'thin' }); };
  for (let i = 1; i <= n; i++) P.push({ t: 'line', a: [x, top - i * h], b: [x + LIST_W, top - i * h], l: 'thin' });
  for (const c of cols.slice(0, -1)) P.push({ t: 'line', a: [x + c, top], b: [x + c, top - n * h], l: c ? 'thin' : 'frame' });
  ['번호', '품명 · 名称', '재질', '수량', '크기 mm'].forEach((s, c) => text(c, 0, s, c === 0 || c === 3 ? 'c' : 'l', true));
  rows.forEach((r, i) => { text(0, i + 1, String(r.no), 'c'); text(1, i + 1, r.name); text(2, i + 1, r.mat || '-'); text(3, i + 1, String(r.qty), 'c'); text(4, i + 1, r.size || ''); });
  if (rows.length < list.length) text(1, n - 1, `그 밖에 ${list.length - rows.length}종`);
}

// ── 그림(스케치)에서 정한 치수를 보기로 옮기기
const flatOn = (a, b) => Math.abs(dot(a, b));
/**
 * 부품에 그린 모양의 치수 → 보기별 치수 목록. 구멍 지름·자리처럼 도면이 이미 적는 것은 뺀다
 * @param it { p, q, src }  @param views 이 도면에 있는 보기 이름들  @param show { hole, pos, all }
 */
export function marksOf(it, views, show, bounds, geos) {
  const out = {}, wins = {};
  // 이 부품 도면에 있는 선이나 원 가운데인가. 다른 부품에서 잡은 기준까지의 거리는 허공을 가리키므로 넣지 않는다
  const drawn = (g, p) => [...g.vis, ...g.hid].some((e) => (e.r && dist2(e.c, p) < 0.05) || (e.k === 'poly' ? e.pts.slice(1).some((q, i) => dist2(nearestOn({ k: 'line', a: e.pts[i], b: q }, p), p) < 0.05) : dist2(nearestOn(e, p), p) < 0.05));
  const inWin = (view, g, c, ps) => show.hole && ['d', 'dx', 'dy', 'pl'].includes(c.k) && (wins[view] ||= innerWins(g.vis, bounds?.[view] || boundsOfGeo(g.vis))).some((w) => (near(c.v, w.w) || near(c.v, w.h)) && ps.every((p) => { const x = Math.abs(p[0] - w.c[0]) - w.w / 2, y = Math.abs(p[1] - w.c[1]) - w.h / 2; return Math.abs(Math.max(x, y)) < 0.02; }));
  for (const f of it.src.feats || []) {
    if (f.off) continue;
    const w = qRot(it.q, f.pl.n), keys = views.filter((v) => !VIEWS[v].iso && flatOn(w, VIEWS[v].w) > 0.99999).sort((a, b) => dot(w, VIEWS[b].w) - dot(w, VIEWS[a].w)), view = keys[0];
    if (!view) continue;
    const { u, v } = VIEWS[view], O = add(it.p, qRot(it.q, fromPlane(f.pl, [0, 0]))), X = qRot(it.q, f.pl.x), Y = qRot(it.q, yOf(f.pl)), V = (P) => [dot(P, u), dot(P, v)], o = V(O), ex = V(X), ey = V(Y);
    const at = (p) => [o[0] + p[0] * ex[0] + p[1] * ey[0], o[1] + p[0] * ex[1] + p[1] * ey[1]], centers = new Set(Object.values(f.sk.ents).filter((e) => e.k === 'circle' && !e.aux).map((e) => e.c)), bb = bounds?.[view], n = repsOf(f).length;
    for (const c of f.sk.cons) {
      if (!isDim(c) || c.drv || (show.hole && (c.k === 'dia' || c.k === 'r')) || (show.pos && c.p?.some((p) => centers.has(p)))) continue;
      if (show.all && bb && ['d', 'dx', 'dy'].includes(c.k)) { const [a, b] = c.p.map((p) => at(f.sk.pts[p])), d = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])]; if ([0, 1].some((i) => near(c.v, bb[2 + i] - bb[i]) && near(d[i], c.v) && (c.k !== 'd' || d[1 - i] < 0.01))) continue; }
      const g = geos?.[view], held = g ? [...(c.p || []).filter((p) => f.sk.fix.includes(p)), ...(c.e || []).flatMap((e) => { const x = f.sk.ents[e]; return x.ref ? [x.a, x.b, x.c].filter(Boolean) : []; })].map((p) => at(f.sk.pts[p])) : [];
      if (g && (held.some((p) => !drawn(g, p)) || inWin(view, g, c, [...(c.p || []), ...(c.e || []).flatMap((e) => [f.sk.ents[e].a, f.sk.ents[e].b].filter(Boolean))].map((p) => at(f.sk.pts[p]))))) continue;
      const key = `${c.k}:${[...(c.p || []).map((p) => at(f.sk.pts[p])), ...(c.e || []).flatMap((e) => { const g = f.sk.ents[e]; return [g.a, g.b, g.c].filter(Boolean).map((p) => at(f.sk.pts[p])); })].map((p) => p.map((x) => Math.round(x * 20))).sort().join('/')}`;
      if ((out[view] ||= []).some((x) => x.key === key)) continue;
      out[view].push({ key, sk: f.sk, c, o, ex, ey, lead: n > 1 ? `${n}-` : '' });
    }
  }
  return out;
}

// ── 도면 화면에서 손으로 넣는 치수: { id, v: 보기, k: 'd'|'dx'|'dy'|'dia'|'r', a, b?, r?, at }  좌표는 보기의 mm
export const DIM_KINDS = ['d', 'dx', 'dy', 'dia', 'r'];
export function handMark(d) {
  const round = d.k === 'dia' || d.k === 'r', sk = round ? { pts: { a: d.a, b: d.b || d.a }, ents: { e: d.k === 'dia' ? { k: 'circle', c: 'a', r: d.r } : { k: 'arc', c: 'a', a: 'b', b: 'b', r: d.r } } } : { pts: { a: d.a, b: d.b }, ents: {} };
  const v = round ? (d.k === 'dia' ? d.r * 2 : d.r) : d.k === 'dx' ? Math.abs(d.a[0] - d.b[0]) : d.k === 'dy' ? Math.abs(d.a[1] - d.b[1]) : dist2(d.a, d.b);
  return { id: d.id, sk, c: { k: d.k, v, at: d.at, ...(round ? { e: ['e'] } : { p: ['a', 'b'] }) }, o: [0, 0], ex: [1, 0], ey: [0, 1] };
}
/** 치수를 잡을 수 있는 점 */
export function anchorsOf(g) {
  const pts = [], add1 = (p) => { if (!pts.some((q) => dist2(p, q) < 0.005)) pts.push(p); };
  for (const e of [...g.vis, ...g.hid]) { if (e.k === 'line') { add1(e.a); add1(e.b); } else if (e.k === 'poly') { add1(e.pts[0]); add1(e.pts[e.pts.length - 1]); } else { add1(e.c); if (e.k === 'arc') { add1(e.a); add1(e.b); } } }
  return pts;
}
/** 모양이 바뀌어 더는 맞지 않는 손 치수를 가려낸다 */
export function liveDims(list, views) {
  const cache = {};
  return (list || []).filter((d) => {
    const g = views[d.v]; if (!g) return true;
    if (d.k === 'dia' || d.k === 'r') return [...g.vis, ...g.hid].some((e) => e.r && near(e.r, d.r) && dist2(e.c, d.a) < 0.01);
    const p = (cache[d.v] ||= anchorsOf(g)); return [d.a, d.b].every((q) => p.some((x) => dist2(x, q) < 0.01));
  });
}

// ── 조립안에 담아 두는 도면 설정: asm.sheets = { all | [부품 id]: 설정 }
const str = (v, n) => String(v ?? '').slice(0, n), nums = (v) => Array.isArray(v) && v.length === 2 && v.every((x) => Number.isFinite(Number(x)));
export const SHOWS = [['all', '전체 크기'], ['hole', '구멍·둥근 모서리 크기'], ['pos', '구멍 자리'], ['sketch', '그림에서 정한 치수'], ['tol', '전체 크기에 공차']];
export const sheetDefaults = (whole) => ({ views: ['front', 'top', 'right', 'iso'], scale: 0, hidden: true, soft: true, show: { all: true, hole: !whole, pos: !whole, sketch: !whole, tol: !whole }, name: '', no: '', rev: 'A', mat: '', by: '', note: '', dims: [], hide: [] });
export function cleanSheet(raw, whole) {
  const d = sheetDefaults(whole); if (!raw || typeof raw !== 'object') return d;
  const views = (Array.isArray(raw.views) ? raw.views : []).filter((v, i, l) => VIEWS[v] && l.indexOf(v) === i);
  return {
    views: views.length ? views : d.views, scale: SCALES.some(([k]) => k === raw.scale) ? raw.scale : 0, hidden: raw.hidden !== false, soft: raw.soft !== false, show: Object.fromEntries(SHOWS.map(([k]) => [k, typeof raw.show?.[k] === 'boolean' ? raw.show[k] : d.show[k]])),
    name: str(raw.name, 60), no: str(raw.no, 40), rev: str(raw.rev ?? 'A', 12), mat: str(raw.mat, 40), by: str(raw.by, 40), note: str(raw.note, 400),
    dims: (Array.isArray(raw.dims) ? raw.dims : []).filter((x) => x?.id && VIEWS[x.v] && DIM_KINDS.includes(x.k) && nums(x.a) && nums(x.at) && (x.r > 0 || nums(x.b))).slice(0, 200).map((x) => ({ id: str(x.id, 20), v: x.v, k: x.k, a: x.a.map(Number), ...(nums(x.b) ? { b: x.b.map(Number) } : {}), ...(x.r > 0 ? { r: Number(x.r) } : {}), at: x.at.map(Number) })),
    hide: (Array.isArray(raw.hide) ? raw.hide : []).filter((x) => typeof x === 'string').slice(0, 300).map((x) => x.slice(0, 400)),
  };
}
export const cleanSheets = (raw, ids) => Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(([k]) => k === 'all' || ids.has(k)).slice(0, 200).map(([k, v]) => [k, cleanSheet(v, k === 'all')]));
