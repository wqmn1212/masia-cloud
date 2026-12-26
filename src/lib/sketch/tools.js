// 그리기 도구: 커서가 달라붙을 자리 찾기, 도형 넣기, 모서리 둥글게, 치수·구속 후보. 모두 새 그림을 돌려주고 원래 그림은 고치지 않는다.
import { angOf, arcMid, cross2, dist2, dot2, edit, entPts, geoOf, isRound, len2, mergePts, mid2, mul2, nearestOn, polyOf, prune, sub2, sweepOf, unit2, add2, copySketch } from './model.js';
import { addCon, orient, solve } from './solve.js';
import { circleOf } from './refs.js';

const snapTo = (v, g) => (g ? Math.round(Math.round(v / g) * g * 1e4) / 1e4 : v);

/**
 * 커서 자리 → 달라붙은 자리
 * @param refs { geo, pts } 면 테두리와 다른 부품 윤곽
 * @param o { tol, grid, from, off, skip:Set, magnet } from: 앞에 찍은 점(수평·수직 맞춤)
 * @returns { p, t, pid?, ent?, mid?, ref?, hv?, guides:[[a, b]] }  t: 보여 줄 말
 */
export function snapAt(sk, refs, q, { tol = 1, grid = 0, from = null, skip = new Set(), magnet = true } = {}) {
  const none = { p: [snapTo(q[0], grid), snapTo(q[1], grid)], t: '', guides: [] };
  if (!magnet) return { ...none, p: q };
  let best = null;
  const near = (p, more, w = 1) => { const d = dist2(p, q) * w; if (d < tol && (!best || d < best.d - 1e-9)) best = { d, p, guides: [], ...more }; };
  for (const [id, p] of Object.entries(sk.pts)) if (!skip.has(id)) near(p, { pid: id, t: '점' }, 0.8);
  for (const r of refs?.pts || []) near(r.p, { ref: { p: r.p }, t: r.t }, 0.95);
  for (const [id, e] of Object.entries(sk.ents)) if (e.k === 'line' && !skip.has(id) && !e.ref) near(mid2(sk.pts[e.a], sk.pts[e.b]), { mid: id, t: '선 가운데' }, 1.1);
  if (best) return best;
  // 선 위. 앞에 찍은 점과 수평·수직이 되는 자리가 가까우면 그쪽으로
  const curves = [...Object.entries(sk.ents).filter(([id, e]) => !skip.has(id) && !e.ref).map(([id, e]) => ({ g: geoOf(sk, e), ent: id })), ...(refs?.geo || []).map((g) => ({ g, ref: { g } }))];
  for (const c of curves) {
    const p = nearestOn(c.g, q), d = dist2(p, q);
    if (d >= tol * 0.7 || (best && d >= best.d)) continue;
    let hv = '', at = p;
    if (from && c.g.k === 'line') {
      const v = sub2(c.g.b, c.g.a);
      if (Math.abs(p[1] - from[1]) < tol && Math.abs(v[1]) > 1e-6) { const x = c.g.a[0] + (v[0] * (from[1] - c.g.a[1])) / v[1]; if (Math.abs(x - p[0]) < tol) { at = [x, from[1]]; hv = 'h'; } } else if (Math.abs(p[0] - from[0]) < tol && Math.abs(v[0]) > 1e-6) { const y = c.g.a[1] + (v[1] * (from[0] - c.g.a[0])) / v[0]; if (Math.abs(y - p[1]) < tol) { at = [from[0], y]; hv = 'v'; } }
    }
    best = { d, p: at, t: c.ref ? `${c.g.of} ${c.g.k === 'line' ? '선' : '원'} 위` : '선 위', ...(c.ent ? { ent: c.ent } : { ref: c.ref }), ...(hv ? { hv } : {}), guides: [] };
  }
  if (best) return best;
  // 다른 점과 가로·세로 줄 맞춤
  const out = { ...none }, lines = [...(from ? [{ p: from, own: true }] : []), ...Object.entries(sk.pts).filter(([id]) => !skip.has(id)).map(([, p]) => ({ p })), ...(refs?.pts || []).filter((r) => !/선 가운데|둥근/.test(r.t)).map((r) => ({ p: r.p }))];
  const line = (k) => { let b = null; for (const l of lines) { const d = Math.abs(l.p[k] - q[k]) * (l.own ? 0.6 : 1); if (d < tol * 0.6 && (!b || d < b.d)) b = { ...l, d }; } return b; };
  const vx = line(0), hy = line(1);
  if (vx) { out.p = [vx.p[0], out.p[1]]; if (vx.own) out.hv = 'v'; }
  if (hy) { out.p = [out.p[0], hy.p[1]]; if (hy.own) out.hv = 'h'; }
  if (vx) out.guides.push([vx.p, out.p]);
  if (hy) out.guides.push([hy.p, out.p]);
  out.t = out.hv === 'h' ? '수평' : out.hv === 'v' ? '수직' : vx || hy ? '줄 맞춤' : '';
  return out;
}

/** 기준선을 그림에 넣고 번호를 받는다 */
const refEnt = (e, g) => (g.k === 'line' ? e.refLine(g.a, g.b) : e.refCircle(g.c, g.r));
/** 달라붙은 자리에 점을 만든다. 이미 있는 점이면 그 점, 선 위라면 "선 위" 구속도 건다 */
function put(e, s) {
  if (s.pid) return s.pid;
  if (s.ref?.p) return e.fixed(s.ref.p);
  const id = e.pt(s.p);
  if (s.mid) e.con({ k: 'mid', p: [id], e: [s.mid] });
  else if (s.ent) e.con({ k: 'on', p: [id], e: [s.ent] });
  else if (s.ref?.g) e.con({ k: 'on', p: [id], e: [refEnt(e, s.ref.g)] });
  return id;
}
/** 구속을 하나씩 걸어 본다. 이미 정해진 것이나 어긋나는 것은 조용히 건너뛴다 */
const settle = (sk, cons) => { let s = sk; for (const c of cons) { const r = addCon(s, c); if (r.ok && r.reason !== 'extra') s = r.sk; } return s; };
const done = (e, cons, dims = []) => {
  let sk = settle(e.sk, cons), bad = '';
  for (const d of dims) { const r = addCon(sk, d); if (r.ok && r.reason !== 'extra') sk = r.sk; else bad = '넣은 치수가 다른 치수와 맞지 않아 뺐습니다'; }
  return { sk, bad };
};

export function addLine(sk, s1, s2, { len } = {}) {
  let to = s2;
  if (len) { const u = unit2(sub2(s2.p, s1.p)); to = { p: add2(s1.p, mul2(u, len)), hv: s2.hv, guides: [] }; }
  if (dist2(s1.p, to.p) < 0.02) return null;
  const e = edit(sk), a = put(e, s1), b = put(e, to);
  if (a === b || Object.values(sk.ents).some((x) => x.k === 'line' && !x.ref && ((x.a === a && x.b === b) || (x.a === b && x.b === a)))) return null;
  const l = e.line(a, b), hv = to.hv || (Math.abs(sk.pts[a]?.[1] - to.p[1]) < 1e-6 ? 'h' : Math.abs(sk.pts[a]?.[0] - to.p[0]) < 1e-6 ? 'v' : '');
  const r = done(e, hv ? [{ k: hv, e: [l] }] : [], len ? [{ k: 'd', p: [a, b], v: len }] : []);
  return { ...r, last: b, ent: l };
}

/** 사각형. center 면 s1 이 가운데 */
export function addRect(sk, s1, s2, { w, h, center } = {}) {
  const k = center ? 2 : 1, sx = s2.p[0] >= s1.p[0] ? 1 : -1, sy = s2.p[1] >= s1.p[1] ? 1 : -1;
  const free = !w && !h, far = free ? s2 : { p: [w ? s1.p[0] + (sx * w) / k : s2.p[0], h ? s1.p[1] + (sy * h) / k : s2.p[1]], guides: [] }, near = center ? { p: [2 * s1.p[0] - far.p[0], 2 * s1.p[1] - far.p[1]], guides: [] } : s1;
  if (Math.abs(far.p[0] - near.p[0]) < 0.02 || Math.abs(far.p[1] - near.p[1]) < 0.02) return null;
  const e = edit(sk), a = put(e, near), c = put(e, far), b = e.pt([far.p[0], near.p[1]]), d = e.pt([near.p[0], far.p[1]]);
  const l = [e.line(a, b), e.line(b, c), e.line(c, d), e.line(d, a)], cons = [{ k: 'h', e: [l[0]] }, { k: 'v', e: [l[1]] }, { k: 'h', e: [l[2]] }, { k: 'v', e: [l[3]] }];
  if (center) cons.push({ k: 'mid', p: [put(e, s1), a, c] });
  return done(e, cons, [...(w ? [{ k: 'd', p: [a, b], v: w }] : []), ...(h ? [{ k: 'd', p: [b, c], v: h }] : [])]);
}

export function addCircle(sk, s1, s2, { dia } = {}) {
  const r = dia ? dia / 2 : dist2(s1.p, s2.p);
  if (r < 0.02) return null;
  const e = edit(sk), c = put(e, s1), o = e.circle(c, r), cons = [];
  if (!dia && (s2.pid || s2.ref?.p)) cons.push({ k: 'on', p: [put(e, s2)], e: [o] });
  else if (!dia && (s2.ent || s2.ref?.g)) { const id = s2.ent || refEnt(e, s2.ref.g), x = e.sk.ents[id]; if (Math.abs(dist2(nearestOn(geoOf(e.sk, x), s1.p, true), s1.p) - r) < 0.02 * r) cons.push({ k: 'tan', e: [id, o] }); }
  return done(e, cons, dia ? [{ k: 'dia', e: [o], v: dia }] : []);
}

/** 세 점을 지나는 호: 시작, 끝, 지나는 점 */
export function addArc(sk, s1, s2, s3, { r } = {}) {
  let c = circleOf(s1.p, s2.p, s3.p);
  if (!c || c.r > 1e4) return null;
  if (r) { // 반지름을 적었으면 가운데를 같은 쪽으로 옮긴다
    const m = mid2(s1.p, s2.p), half = dist2(s1.p, s2.p) / 2, d = sub2(s2.p, s1.p), side = sub2(c.c, m);
    if (r < half) return null;
    c = { c: add2(m, mul2(unit2(len2(side) > 1e-6 ? side : [-d[1], d[0]]), Math.sqrt(r * r - half * half))), r };
  }
  const ccw = cross2(sub2(s3.p, s1.p), sub2(s2.p, s3.p)) > 0, e = edit(sk), a = put(e, s1), b = put(e, s2);
  if (a === b) return null;
  const o = e.arc(e.pt(c.c), ccw ? a : b, ccw ? b : a, c.r), cons = [];
  // 이어진 선과 매끄럽게 만나면 접하게 한다
  for (const [id, x] of Object.entries(sk.ents)) for (const p of [a, b]) {
    if (x.k !== 'line' || x.ref || (x.a !== p && x.b !== p)) continue;
    const u = unit2(sub2(sk.pts[x.b], sk.pts[x.a])), w = unit2(sub2(e.sk.pts[p], c.c));
    if (Math.abs(dot2(u, w)) < 0.05) cons.push({ k: 'tan', e: [id, o] });
  }
  return { ...done(e, cons, r ? [{ k: 'r', e: [o], v: r }] : []), last: b };
}

/** 긴 구멍: 두 끝 원의 가운데와 반지름 */
export function addSlot(sk, s1, s2, r, { w, len } = {}) {
  const R = w ? w / 2 : r;
  if (!(R > 0.02)) return null;
  const to = len ? { p: add2(s1.p, mul2(unit2(sub2(s2.p, s1.p)), len)), hv: s2.hv, guides: [] } : s2;
  if (dist2(s1.p, to.p) < 0.02) return null;
  const e = edit(sk), c = put(e, s1), d = put(e, to), u = unit2(sub2(to.p, s1.p)), n = [-u[1] * R, u[0] * R];
  if (c === d) return null;
  const p = [sub2(s1.p, n), sub2(to.p, n), add2(to.p, n), add2(s1.p, n)].map((x) => e.pt(x));
  const l1 = e.line(p[0], p[1]), a1 = e.arc(d, p[1], p[2], R), l2 = e.line(p[2], p[3]), a2 = e.arc(c, p[3], p[0], R);
  const cons = [{ k: 'tan', e: [l1, a1] }, { k: 'tan', e: [l2, a1] }, { k: 'tan', e: [l2, a2] }, { k: 'tan', e: [l1, a2] }, { k: 'eq', e: [a1, a2] }];
  if (to.hv) cons.push({ k: to.hv, e: [l1] });
  return done(e, cons, [...(len ? [{ k: 'd', p: [c, d], v: len }] : []), ...(w ? [{ k: 'r', e: [a1], v: R }] : [])]);
}

/** 모서리 둥글게: 두 선이 만나는 점. same: 이 호와 같은 크기로 */
export function addFillet(sk, pid, r, same) {
  const ls = Object.entries(sk.ents).filter(([, e]) => e.k === 'line' && !e.aux && (e.a === pid || e.b === pid));
  if (ls.length !== 2 || sk.fix.includes(pid) || Object.values(sk.ents).some((e) => e.k !== 'line' && !e.aux && entPts(e).includes(pid))) return { error: '두 선이 만나는 모서리를 누르세요' };
  const P = sk.pts[pid], far = ls.map(([, e]) => sk.pts[e.a === pid ? e.b : e.a]), u = far.map((q) => unit2(sub2(q, P))), th = Math.acos(Math.max(-1, Math.min(1, dot2(u[0], u[1]))));
  if (th < 0.02 || th > Math.PI - 0.02) return { error: '나란한 두 선은 둥글게 할 수 없습니다' };
  const t = r / Math.tan(th / 2);
  if (far.some((q) => dist2(q, P) <= t + 0.01)) return { error: '선보다 큰 반지름입니다. 더 작게 넣으세요' };
  const e = edit(sk), T = u.map((v) => e.pt(add2(P, mul2(v, t)))), C = e.pt(add2(P, mul2(unit2(add2(u[0], u[1])), r / Math.sin(th / 2))));
  ls.forEach(([id], i) => { const x = e.sk.ents[id]; if (x.a === pid) x.a = T[i]; else x.b = T[i]; });
  const c = e.sk.pts[C], ccw = cross2(sub2(e.sk.pts[T[0]], c), sub2(e.sk.pts[T[1]], c)) > 0, o = e.arc(C, ccw ? T[0] : T[1], ccw ? T[1] : T[0], r);
  const asked = sk.cons.some((x) => x.p?.includes(pid)), cons = [{ k: 'tan', e: [ls[0][0], o] }, { k: 'tan', e: [ls[1][0], o] }];
  // 모서리 점에 건 치수는 살려 둔다: 둥글게 하기 전 두 선이 만나던 자리로 남는다
  if (asked) cons.unshift({ k: 'on', p: [pid], e: [ls[0][0]] }, { k: 'on', p: [pid], e: [ls[1][0]] }); else delete e.sk.pts[pid];
  if (same && sk.ents[same]) cons.push({ k: 'eq', e: [same, o] });
  const out = done(e, cons, same && sk.ents[same] ? [] : [{ k: 'r', e: [o], v: r }]);
  return { ...out, ent: o };
}

// ── 고르기
/** 커서 아래의 점·도형. refs 를 주면 기준선도 고른다 */
export function pickAt(sk, q, tol, refs = null) {
  let best = null;
  const near = (d, x, w = 1) => { if (d * w < tol && (!best || d * w < best.d)) best = { ...x, d: d * w }; };
  for (const [id, p] of Object.entries(sk.pts)) near(dist2(p, q), { type: 'pt', id }, 0.75);
  if (refs) for (const r of refs.pts) near(dist2(r.p, q), { type: 'pt', ref: { p: r.p }, t: r.t }, 0.85);
  if (best) return best;
  for (const [id, e] of Object.entries(sk.ents)) { const g = geoOf(sk, e); near(dist2(nearestOn(g, q), q), { type: isRound(e) ? 'round' : 'line', id }, 1); }
  if (!best && refs) for (const g of refs.geo) near(dist2(nearestOn(g, q), q), { type: g.k === 'line' ? 'line' : 'round', ref: { g } }, 1);
  return best;
}
/** 고른 것(기준선 포함)을 그림 번호로 바꾼다 */
function own(e, x) { return x.id || (x.ref.p ? e.fixed(x.ref.p) : refEnt(e, x.ref.g)); }

/** 치수 도구: 고른 것과 놓을 자리로 어떤 치수인지 정한다. { con, ask } */
export function dimFrom(sk, picks, at) {
  const e = edit(sk), id = picks.map((x) => own(e, x)), s = e.sk, [x, y] = picks;
  const make = (con) => ({ sk: s, con: { ...orient(s, con), at } });
  const span = (a, b) => { // 두 점 사이: 글자를 놓는 자리에 따라 똑바로·가로·세로
    const p = s.pts[a], q = s.pts[b], dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]), inX = at[0] > Math.min(p[0], q[0]) && at[0] < Math.max(p[0], q[0]), inY = at[1] > Math.min(p[1], q[1]) && at[1] < Math.max(p[1], q[1]);
    if (dx < 1e-6 || dy < 1e-6) return make({ k: 'd', p: [a, b] });
    return make({ k: inX && !inY ? 'dx' : inY && !inX ? 'dy' : 'd', p: [a, b] });
  };
  if (!y) {
    if (x.type === 'line') { const l = s.ents[id[0]]; return span(l.a, l.b); }
    if (x.type === 'round') return make({ k: s.ents[id[0]].k === 'arc' ? 'r' : 'dia', e: [id[0]] });
    return null;
  }
  const pt = (i) => (picks[i].type === 'round' ? s.ents[id[i]].c : id[i]), li = picks.findIndex((z) => z.type === 'line');
  if (li < 0) return pt(0) === pt(1) ? null : span(pt(0), pt(1));
  const oi = 1 - li;
  if (picks[oi].type !== 'line') return entPts(s.ents[id[li]]).includes(pt(oi)) ? null : make({ k: 'pl', p: [pt(oi)], e: [id[li]] });
  if (id[0] === id[1]) return null;
  const [l, m] = id.map((i) => s.ents[i]), u = unit2(sub2(s.pts[l.b], s.pts[l.a])), v = unit2(sub2(s.pts[m.b], s.pts[m.a]));
  if (Math.abs(cross2(u, v)) < 0.0087) return make({ k: 'pl', p: [m.a], e: [id[0]] });
  // 각도: 글자가 놓인 쪽이 예각·둔각 가운데 어느 쪽인지
  const X = crossing(s, l, m), w = unit2(sub2(at, X)), same = (cross2(u, w) > 0) === (cross2(w, v) > 0) ? 1 : -1;
  return make({ k: 'ang', e: [id[0], id[1]], ...(same < 0 ? { f: true } : {}) });
}
export function crossing(sk, l, m) {
  const a = sk.pts[l.a], u = sub2(sk.pts[l.b], a), c = sk.pts[m.a], v = sub2(sk.pts[m.b], c), k = cross2(u, v);
  return Math.abs(k) < 1e-9 ? mid2(a, c) : add2(a, mul2(u, cross2(sub2(c, a), v) / k));
}

/** 고른 것에 걸 수 있는 구속 [{ k, t, cons }] */
export function conOptions(sk, sel) {
  const pts = sel.filter((i) => sk.pts[i]), es = sel.filter((i) => sk.ents[i]), ls = es.filter((i) => sk.ents[i].k === 'line'), rs = es.filter((i) => isRound(sk.ents[i])), out = [];
  const add = (k, t, cons) => out.push({ k, t, cons });
  if (ls.length && !pts.length && !rs.length) { add('h', '수평', ls.map((e) => ({ k: 'h', e: [e] }))); add('v', '수직', ls.map((e) => ({ k: 'v', e: [e] }))); }
  if (pts.length === 2 && !es.length) { add('h', '같은 높이', [{ k: 'h', p: pts }]); add('v', '같은 세로줄', [{ k: 'v', p: pts }]); if (!pts.every((p) => sk.fix.includes(p))) add('merge', '한 점으로', pts); }
  if (ls.length === 2 && !pts.length && !rs.length) { add('par', '나란히', [{ k: 'par', e: ls }]); add('perp', '직각', [{ k: 'perp', e: ls }]); }
  if (ls.length > 1 && !pts.length && !rs.length) add('eq', '같은 길이', ls.slice(1).map((e) => ({ k: 'eq', e: [ls[0], e] })));
  if (rs.length > 1 && !pts.length && !ls.length) add('eq', '같은 크기', rs.slice(1).map((e) => ({ k: 'eq', e: [rs[0], e] })));
  if ((ls.length === 1 && rs.length === 1) || (rs.length === 2 && !ls.length)) if (!pts.length) add('tan', '접하게', [{ k: 'tan', e: ls.length ? [ls[0], rs[0]] : rs }]);
  if (rs.length === 2 && !ls.length && !pts.length && sk.ents[rs[0]].c !== sk.ents[rs[1]].c) add('merge', '가운데 맞춤', rs.map((e) => sk.ents[e].c));
  if (pts.length === 1 && es.length === 1 && !entPts(sk.ents[es[0]]).includes(pts[0])) { add('on', '선 위에', [{ k: 'on', p: pts, e: es }]); if (ls.length) add('mid', '선 가운데에', [{ k: 'mid', p: pts, e: ls }]); }
  if (pts.length === 2 && ls.length === 1 && !rs.length) add('sym', '대칭', [{ k: 'sym', p: pts, e: ls }]);
  return out;
}
/** 구속 걸기. 하나라도 어긋나면 그림을 바꾸지 않고 까닭을 돌려준다 */
export function applyOption(sk, opt) {
  if (opt.k === 'merge') { const m = mergePts(sk, opt.cons[0], opt.cons[1]), r = m && solve(m); return r?.ok ? { ok: true, sk: prune(r.sk) } : { ok: false, sk, reason: 'conflict' }; }
  let s = sk, n = 0;
  for (const c of opt.cons) { const r = addCon(s, c); if (!r.ok && r.reason === 'conflict') return { ok: false, sk, reason: 'conflict' }; if (r.ok) { s = r.sk; n++; } }
  return n ? { ok: true, sk: s } : { ok: false, sk, reason: 'extra' };
}

/** 끌기: 점·선·원을 (from → to) 로. 못 움직이면 null */
export function dragTo(sk, pick, from, to) {
  const d = sub2(to, from);
  let drag;
  if (pick.type === 'pt') drag = { pts: { [pick.id]: to } };
  else {
    const e = sk.ents[pick.id];
    if (e.ref || e.fix) return null;
    if (e.k === 'line') drag = { pts: { [e.a]: add2(sk.pts[e.a], d), [e.b]: add2(sk.pts[e.b], d) } };
    else drag = { r: { [pick.id]: dist2(to, sk.pts[e.c]) } };
  }
  const r = solve(sk, { drag });
  return r.ok ? r.sk : null;
}

/** 보조선 켜고 끄기 */
export function toggleAux(sk, ids) {
  const s = copySketch(sk), list = ids.filter((i) => s.ents[i] && !s.ents[i].ref), on = list.some((i) => !s.ents[i].aux);
  for (const i of list) { if (on) s.ents[i].aux = true; else delete s.ents[i].aux; }
  return list.length ? s : sk;
}

/** 다른 곳에서 온 선(도면 DXF)을 고정된 선으로 넣는다 */
export function addFixed(sk, geos, limit = 1500) {
  const e = edit(sk), cells = new Map(), near = (p) => {
    const cx = Math.round(p[0] / 0.05), cy = Math.round(p[1] / 0.05);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const id = cells.get(`${cx + i},${cy + j}`); if (id && dist2(e.sk.pts[id], p) < 0.02) return id; }
    const id = e.pt(p, true);
    cells.set(`${cx},${cy}`, id);
    return id;
  };
  let n = 0;
  for (const g of geos.slice(0, limit)) {
    if (g.k === 'circle') { e.circle(e.pt(g.c, true), g.r, { fix: true }); n++; continue; }
    const a = near(g.a), b = near(g.b);
    if (a === b) continue;
    if (g.k === 'line') e.line(a, b, { fix: true }); else e.arc(e.pt(g.c, true), a, b, g.r, { fix: true });
    n++;
  }
  return { sk: e.sk, count: n, left: Math.max(0, geos.length - limit) };
}

// ── 치수 그리기 (화면과 도면이 같이 쓴다)
const f2 = (v) => String(Math.round(v * 100) / 100), mids = new WeakMap();
/** 그림의 가운데. 자리를 정하지 않은 치수는 여기서 먼 쪽에 놓는다 */
function middle(sk) {
  if (!mids.has(sk)) { const b = [Infinity, Infinity, -Infinity, -Infinity], used = Object.values(sk.ents).filter((e) => !e.ref).flatMap(entPts); for (const i of used) { const p = sk.pts[i]; b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } mids.set(sk, used.length ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : [0, 0]); }
  return mids.get(sk);
}
/**
 * 치수 하나를 선·화살표·글자로. gap: 글자 자리를 정하지 않았을 때 띄울 거리(mm)
 * @returns { lines: [[a, b]], arrows: [[끝, 방향]], arc?, at, text }
 */
export function dimShape(sk, c, gap = 6) {
  const v = c.v, wrapT = (t) => (c.drv ? `(${t})` : t), P = c.p?.map((i) => sk.pts[i]), E = c.e?.map((i) => sk.ents[i]);
  if (c.k === 'dia' || c.k === 'r') {
    const o = sk.pts[E[0].c], { r } = E[0], at = c.at || (E[0].k === 'arc' ? add2(arcMid(o, sk.pts[E[0].a], sk.pts[E[0].b], r), mul2(unit2(sub2(arcMid(o, sk.pts[E[0].a], sk.pts[E[0].b], r), o)), gap)) : [o[0] + r * 0.7 + gap, o[1] + r * 0.7 + gap]);
    const u = unit2(sub2(at, o)), e = add2(o, mul2(u, r)), far = dist2(at, o) > r;
    return { lines: [[far ? (c.k === 'dia' ? sub2(o, mul2(u, r)) : e) : c.k === 'dia' ? sub2(o, mul2(u, r)) : o, far ? at : e]], arrows: [[e, far ? mul2(u, -1) : u], ...(c.k === 'dia' ? [[sub2(o, mul2(u, r)), mul2(u, -1)]] : [])], at, text: wrapT(`${c.k === 'dia' ? 'Ø' : 'R'}${f2(v)}`) };
  }
  if (c.k === 'ang') {
    const X = crossing(sk, E[0], E[1]), dir = (e) => unit2(sub2(sk.pts[e.b], sk.pts[e.a])), u = dir(E[0]), w = dir(E[1]), at = c.at || add2(X, mul2(unit2(add2(u, c.f ? mul2(w, -1) : w)), gap * 2.5)), R = dist2(at, X), d = sub2(at, X);
    // 글자 쪽을 감싸는 두 방향
    let best = null;
    for (const s of [1, -1]) for (const t of [1, -1]) { const a = mul2(u, s), b = mul2(w, t); if ((s * t < 0) !== !!c.f) continue; const k = dot2(unit2(add2(a, b)), unit2(d)); if (!best || k > best.k) best = { k, a, b }; }
    let t0 = Math.atan2(best.a[1], best.a[0]), sw = Math.atan2(best.b[1], best.b[0]) - t0;
    while (sw > Math.PI) sw -= 2 * Math.PI; while (sw < -Math.PI) sw += 2 * Math.PI;
    const poly = Array.from({ length: 25 }, (_, i) => { const t = t0 + (sw * i) / 24; return [X[0] + R * Math.cos(t), X[1] + R * Math.sin(t)]; });
    return { lines: [], arc: poly, arrows: [[poly[0], unit2(sub2(poly[0], poly[1]))], [poly[24], unit2(sub2(poly[24], poly[23]))]], at, text: wrapT(`${f2(v)}°`) };
  }
  let a, b, n;
  if (c.k === 'pl') { a = P[0]; b = nearestOn({ k: 'line', a: sk.pts[E[0].a], b: sk.pts[E[0].b] }, a, true); n = unit2(sub2(sk.pts[E[0].b], sk.pts[E[0].a])); } else { [a, b] = P; n = c.k === 'dx' ? [0, 1] : c.k === 'dy' ? [1, 0] : (() => { const u = unit2(sub2(b, a)); return [-u[1], u[0]]; })(); }
  const m = mid2(a, b), out = dot2(sub2(m, middle(sk)), n), at = c.at || add2(m, mul2(n, out < 0 ? -gap : gap)), h = dot2(sub2(at, a), n), h2 = dot2(sub2(at, b), n), a1 = add2(a, mul2(n, h)), b1 = add2(b, mul2(n, h2)), ext = (q, k) => (Math.abs(k) < 1e-6 ? null : [add2(q, mul2(n, Math.sign(k) * Math.min(0.12 * gap, Math.abs(k)))), add2(q, mul2(n, k + Math.sign(k) * 0.2 * gap))]);
  const u = unit2(sub2(b1, a1)), t = dot2(sub2(at, a1), u), L = dist2(a1, b1), lines = [ext(a, h), ext(b, h2), t < 0 ? [at, b1] : t > L ? [a1, at] : [a1, b1]].filter(Boolean), inside = L > gap * 1.1;
  return { lines, arrows: L < 1e-6 ? [] : [[a1, mul2(u, inside ? -1 : 1)], [b1, mul2(u, inside ? 1 : -1)]], at, text: wrapT(f2(v)) };
}
export { angOf, polyOf, sweepOf };
