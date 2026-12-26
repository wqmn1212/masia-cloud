// 그림의 치수·구속 풀기. 구속을 어긴 만큼을 0 으로 만들되 지금 모양에서 가장 조금 움직인다 (최소 이동 뉴턴법).
// 직원용 화면에 필요한 구속만 다룬다. 공개 엔진 planegcs(LGPL)와 결과를 맞춰 보고, 받을 파일이 늘지 않게 직접 만들었다.
import { dist2, edit, isRound, sweepOf } from './model.js';

const DEG = Math.PI / 180;
const wrap = (a) => { let t = a; while (t > Math.PI) t -= 2 * Math.PI; while (t <= -Math.PI) t += 2 * Math.PI; return t; };

/** 식 세우기: 값 배열 x 와 식 목록 { on: [값 번호], f(x) } */
function system(sk) {
  const at = new Map(), x = [], free = [], name = [], fixed = new Set(sk.fix);
  for (const [id, p] of Object.entries(sk.pts)) { at.set(id, x.length); x.push(p[0], p[1]); free.push(!fixed.has(id), !fixed.has(id)); name.push(id, id); }
  for (const [id, e] of Object.entries(sk.ents)) if (isRound(e)) { at.set(id, x.length); x.push(e.r); free.push(!e.ref && !e.fix); name.push(id); }
  const eqs = [];
  const P = (id) => at.get(id);
  const put = (on, f, c) => eqs.push({ on, f, c });
  const lineOf = (id) => { const e = sk.ents[id]; return [P(e.a), P(e.b)]; };
  const L = (v, a, b) => Math.hypot(v[b] - v[a], v[b + 1] - v[a + 1]);
  // 점 p 가 직선 ab 에서 떨어진 거리 (왼쪽이 +)
  const side = (v, p, a, b) => ((v[b] - v[a]) * (v[p + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[p] - v[a])) / (L(v, a, b) || 1e-9);
  for (const [id, e] of Object.entries(sk.ents)) {
    if (e.k !== 'arc' || e.fix) continue;
    const c = P(e.c), r = P(id);
    for (const q of [P(e.a), P(e.b)]) put([c, c + 1, q, q + 1, r], (v) => Math.hypot(v[q] - v[c], v[q + 1] - v[c + 1]) - v[r], null);
  }
  for (const c of sk.cons) {
    if (c.drv) continue;
    const pp = c.p?.map(P), k = c.k;
    if (k === 'h' || k === 'v') { const [a, b] = pp || lineOf(c.e[0]), o = k === 'h' ? 1 : 0; put([a + o, b + o], (v) => v[b + o] - v[a + o], c); continue; }
    if (k === 'par' || k === 'perp') {
      const [a, b] = lineOf(c.e[0]), [p, q] = lineOf(c.e[1]);
      put([a, a + 1, b, b + 1, p, p + 1, q, q + 1], (v) => {
        const dx = v[b] - v[a], dy = v[b + 1] - v[a + 1], ex = v[q] - v[p], ey = v[q + 1] - v[p + 1], l = Math.hypot(dx, dy) || 1e-9, m = Math.hypot(ex, ey) || 1e-9;
        return ((k === 'par' ? dx * ey - dy * ex : dx * ex + dy * ey) / (l * m)) * 10;
      }, c);
      continue;
    }
    if (k === 'eq') {
      if (isRound(sk.ents[c.e[0]])) { const a = P(c.e[0]), b = P(c.e[1]); put([a, b], (v) => v[a] - v[b], c); } else {
        const [a, b] = lineOf(c.e[0]), [p, q] = lineOf(c.e[1]);
        put([a, a + 1, b, b + 1, p, p + 1, q, q + 1], (v) => L(v, a, b) - L(v, p, q), c);
      }
      continue;
    }
    if (k === 'tan') {
      const [i, j] = sk.ents[c.e[0]].k === 'line' ? c.e : [c.e[1], c.e[0]], e = sk.ents[i], g = sk.ents[j], o = P(g.c), r = P(j), s = c.s || 1;
      // 끝점에서 이어지는 접선은 "반지름과 직각" 으로 푼다. 거리로 풀면 끝점이 원 위라는 식과 겹쳐 정해진 것이 없는 것처럼 된다
      const ends = (x, n) => (n.k === 'line' ? [n.a, n.b] : n.k === 'arc' ? [n.a, n.b] : []).filter((p) => p === x.a || p === x.b || sk.cons.some((q) => q.k === 'on' && q.e[0] === (x === g ? j : i) && q.p[0] === p));
      const joint = (g.k === 'arc' || e.k === 'line' ? ends(g, e)[0] : null) || (e.k !== 'line' ? ends(e, g)[0] : null);
      if (joint) {
        const p = P(joint);
        if (e.k === 'line') { const m = P(e.a === joint ? e.b : e.a); put([p, p + 1, m, m + 1, o, o + 1], (v) => (((v[m] - v[p]) * (v[o] - v[p]) + (v[m + 1] - v[p + 1]) * (v[o + 1] - v[p + 1])) / ((L(v, p, m) || 1e-9) * (L(v, p, o) || 1e-9))) * 10, c); } else {
          const q = P(e.c);
          put([p, p + 1, q, q + 1, o, o + 1], (v) => (((v[q] - v[p]) * (v[o + 1] - v[p + 1]) - (v[q + 1] - v[p + 1]) * (v[o] - v[p])) / ((L(v, p, q) || 1e-9) * (L(v, p, o) || 1e-9))) * 10, c);
        }
        continue;
      }
      if (e.k === 'line') { const [a, b] = lineOf(i); put([a, a + 1, b, b + 1, o, o + 1, r], (v) => side(v, o, a, b) * s - v[r], c); } else {
        const q = P(e.c), t = P(i); // f: 안쪽으로 접함
        put([o, o + 1, q, q + 1, r, t], (v) => L(v, o, q) - (c.f ? s * (v[r] - v[t]) : v[r] + v[t]), c);
      }
      continue;
    }
    if (k === 'on') {
      const p = pp[0], e = sk.ents[c.e[0]];
      if (e.k === 'line') { const [a, b] = lineOf(c.e[0]); put([p, p + 1, a, a + 1, b, b + 1], (v) => side(v, p, a, b), c); } else { const o = P(e.c), r = P(c.e[0]); put([p, p + 1, o, o + 1, r], (v) => L(v, o, p) - v[r], c); }
      continue;
    }
    if (k === 'mid') { const [a, b] = pp.length === 3 ? [pp[1], pp[2]] : lineOf(c.e[0]), p = pp[0]; for (const o of [0, 1]) put([p + o, a + o, b + o], (v) => v[p + o] - (v[a + o] + v[b + o]) / 2, c); continue; }
    if (k === 'sym') {
      const [p, q] = pp, [a, b] = lineOf(c.e[0]), on = [p, p + 1, q, q + 1, a, a + 1, b, b + 1];
      put(on, (v) => side(v, p, a, b) + side(v, q, a, b), c);
      put(on, (v) => ((v[b] - v[a]) * (v[q] - v[p]) + (v[b + 1] - v[a + 1]) * (v[q + 1] - v[p + 1])) / (L(v, a, b) || 1e-9), c);
      continue;
    }
    if (k === 'd') { const [a, b] = pp; put([a, a + 1, b, b + 1], (v) => L(v, a, b) - c.v, c); continue; }
    if (k === 'dx' || k === 'dy') { const o = k === 'dx' ? 0 : 1, [a, b] = pp, s = c.s || 1; put([a + o, b + o], (v) => (v[b + o] - v[a + o]) * s - c.v, c); continue; }
    if (k === 'pl') { const p = pp[0], [a, b] = lineOf(c.e[0]), s = c.s || 1; put([p, p + 1, a, a + 1, b, b + 1], (v) => side(v, p, a, b) * s - c.v, c); continue; }
    if (k === 'r' || k === 'dia') { const r = P(c.e[0]), m = k === 'dia' ? 2 : 1; put([r], (v) => v[r] * m - c.v, c); continue; }
    if (k === 'ang') {
      const [a, b] = lineOf(c.e[0]), [p, q] = lineOf(c.e[1]), t = (c.s || 1) * (c.f ? 180 - c.v : c.v) * DEG;
      put([a, a + 1, b, b + 1, p, p + 1, q, q + 1], (v) => wrap(Math.atan2(v[q + 1] - v[p + 1], v[q] - v[p]) - Math.atan2(v[b + 1] - v[a + 1], v[b] - v[a]) - t) * 10, c);
    }
  }
  let n = 0;
  return { x: Float64Array.from(x), col: free.map((f) => (f ? n++ : -1)), n: free.filter(Boolean).length, eqs, at, name, free };
}

/** 서로 얽힌 식끼리 묶는다. 따로 떨어진 그림은 따로 풀어야 빠르다 */
function islands(S) {
  const up = Array.from({ length: S.n }, (_, i) => i), find = (i) => { let r = i; while (up[r] !== r) r = up[r]; while (up[i] !== r) [up[i], i] = [r, up[i]]; return r; };
  for (const q of S.eqs) { let f = -1; for (const j of q.on) { const c = S.col[j]; if (c < 0) continue; if (f < 0) f = find(c); else up[find(c)] = f; } }
  const by = new Map(), dead = [];
  for (const q of S.eqs) { const j = q.on.find((i) => S.col[i] >= 0); if (j === undefined) { dead.push(q); continue; } const k = find(S.col[j]); if (!by.has(k)) by.set(k, []); by.get(k).push(q); }
  const out = [...by.values()].map((eqs) => {
    const col = new Map();
    for (const q of eqs) for (const j of q.on) if (S.col[j] >= 0 && !col.has(j)) col.set(j, col.size);
    return { x: S.x, eqs, n: col.size, at: [...col.keys()], col: { get: (j) => col.get(j) ?? -1 } };
  });
  return { out, dead };
}

/** 야코비안 (행마다 길이 1 로 맞춘다). 움직일 수 없는 값만 쓰는 식은 빈 행이 된다 */
function jacobian(I, x) {
  const rows = [], r = new Float64Array(I.eqs.length);
  I.eqs.forEach((q, i) => {
    const row = [];
    let s = 0;
    for (const j of q.on) {
      const c = I.col.get(j);
      if (c < 0 || row.some((v) => v[0] === c)) continue;
      const h = 1e-6 * Math.max(1, Math.abs(x[j])), o = x[j];
      x[j] = o + h; const up = q.f(x); x[j] = o - h; const dn = q.f(x); x[j] = o;
      const g = (up - dn) / (2 * h);
      if (Math.abs(g) > 1e-9) { row.push([c, g]); s += g * g; }
    }
    const l = Math.sqrt(s) || 1;
    for (const c of row) c[1] /= l;
    rows.push(row); r[i] = q.f(x) / l;
  });
  return { rows, r };
}
const worst = (I, x) => { let m = 0; for (const q of I.eqs) m = Math.max(m, Math.abs(q.f(x))); return m; };

/** (A + 작은 값) y = b, A 는 대칭 */
function cholesky(A, b, n) {
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i * n + j];
      for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k];
      if (i === j) { if (s <= 1e-14) s = 1e-14; A[i * n + i] = Math.sqrt(s); } else A[i * n + j] = s / A[j * n + j];
    }
  }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i * n + k] * b[k]; b[i] = s / A[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[k * n + i] * b[k]; b[i] = s / A[i * n + i]; }
  return b;
}

/** 묶음 하나 풀기: I.x 를 그 자리에서 고친다 */
function run(I, weight, limit = 60) {
  const { x, eqs: { length: m } } = I;
  let err = worst(I, x), mu = 1e-11;
  for (let it = 0; it < limit && err > 1e-10; it++) {
    const { rows, r } = jacobian(I, x);
    // y = (J W Jᵀ)⁻¹ r,  dx = −W Jᵀ y
    const byCol = Array.from({ length: I.n }, () => []), w = I.at.map((j) => weight?.get(j) ?? 1);
    rows.forEach((row, i) => { for (const [c, g] of row) byCol[c].push([i, g]); });
    const keep = I.at.map((j) => x[j]);
    let done = false;
    for (let tries = 0; tries < 8 && !done; tries++) {
      const A = new Float64Array(m * m);
      byCol.forEach((list, c) => { for (const [i, g] of list) for (const [j, h] of list) if (j <= i) A[i * m + j] += g * h * w[c]; });
      for (let i = 0; i < m; i++) A[i * m + i] += rows[i].length ? mu : 1;
      const y = cholesky(A, Float64Array.from(r), m), dx = new Float64Array(I.n);
      rows.forEach((row, i) => { for (const [c, g] of row) dx[c] -= g * y[i] * w[c]; });
      for (let k = 1; k > 0.02; k /= 2) {
        I.at.forEach((j, c) => { x[j] = keep[c] + dx[c] * k; });
        const e = worst(I, x);
        if (Number.isFinite(e) && e < err * (1 - 1e-4 * k)) { err = e; done = true; mu = Math.max(1e-12, mu / 10); break; }
      }
      if (!done) { I.at.forEach((j, c) => { x[j] = keep[c]; }); mu = Math.max(mu * 100, 1e-8); }
    }
    if (!done) break;
  }
  return err;
}

function back(sk, S, x) {
  const pts = {}, ents = {};
  for (const id of Object.keys(sk.pts)) { const i = S.at.get(id); pts[id] = S.free[i] ? [x[i], x[i + 1]] : sk.pts[id]; }
  for (const [id, e] of Object.entries(sk.ents)) ents[id] = isRound(e) ? { ...e, r: x[S.at.get(id)] } : e;
  return { ...sk, pts, ents };
}
/** 모양이 말이 되는지: 반지름이 음수이거나, 선이 점으로 줄거나, 호가 갑자기 반대쪽으로 넘어가면 안 된다 */
function sane(before, after) {
  for (const [id, e] of Object.entries(after.ents)) {
    if (isRound(e) && !(e.r > 1e-3)) return false;
    if (e.k === 'line' && dist2(after.pts[e.a], after.pts[e.b]) < 1e-4) return false;
    if (e.k === 'arc' && before.ents[id]) {
      const s0 = sweepOf(before.pts[e.c], before.pts[e.a], before.pts[e.b]), s1 = sweepOf(after.pts[e.c], after.pts[e.a], after.pts[e.b]);
      if (Math.abs(s0 - s1) > Math.PI * 1.2) return false;
    }
  }
  return true;
}

export const TOL = 1e-6;
/**
 * 구속에 맞게 푼다
 * @param drag { pts: { [점]: [u, v] }, r: { [도형]: 값 } } 끄는 중인 것. 되도록 그 자리에 두고 나머지를 움직인다
 * @returns {{ ok, sk, err }} ok 가 아니면 sk 는 처음 그대로
 */
export function solve(sk, { drag } = {}) {
  const S = system(sk), weight = new Map();
  for (const [id, to] of Object.entries(drag?.pts || {})) { const i = S.at.get(id); if (i === undefined || !S.free[i]) continue; S.x[i] = to[0]; S.x[i + 1] = to[1]; weight.set(i, 1e-3).set(i + 1, 1e-3); }
  for (const [id, r] of Object.entries(drag?.r || {})) { const i = S.at.get(id); if (i === undefined || !S.free[i]) continue; S.x[i] = Math.max(0.05, r); weight.set(i, 1e-3); }
  const { out: list, dead } = islands(S);
  let err = worst({ eqs: dead }, S.x);
  for (const I of list) { if (err >= TOL) break; err = Math.max(err, run(I, weight)); }
  if (!(err < TOL)) return { ok: false, sk, err };
  const out = back(sk, S, S.x);
  return sane(sk, out) ? { ok: true, sk: out, err } : { ok: false, sk, err: 1 };
}

/** 남은 자유도와 아직 움직일 수 있는 점·도형 */
export function analyse(sk) {
  const S = system(sk), loose = new Set(), tied = new Set();
  let rank = 0;
  for (const I of islands(S).out) {
    const { rows } = jacobian(I, S.x), m = rows.length, { n } = I, pivot = [], usedCol = new Uint8Array(n);
    const A = rows.map((row) => { const a = new Float64Array(n); for (const [c, g] of row) a[c] = g; return a; });
    let k = 0;
    while (k < m) { // 가장 큰 값을 축으로 하는 소거
      let bi = -1, bj = -1, bv = 1e-6;
      for (let i = k; i < m; i++) { const a = A[i]; for (let j = 0; j < n; j++) { const v = Math.abs(a[j]); if (v > bv) { bv = v; bi = i; bj = j; } } }
      if (bi < 0) break;
      [A[k], A[bi]] = [A[bi], A[k]];
      const p = A[k], d = p[bj];
      for (let j = 0; j < n; j++) p[j] /= d;
      for (let i = 0; i < m; i++) { if (i === k) continue; const f = A[i][bj]; if (Math.abs(f) > 1e-14) { const a = A[i]; for (let j = 0; j < n; j++) a[j] -= f * p[j]; } }
      pivot.push(bj); usedCol[bj] = 1; k++;
    }
    rank += k;
    pivot.forEach((c, i) => { let free = false; for (let j = 0; j < n && !free; j++) free = !usedCol[j] && Math.abs(A[i][j]) > 1e-6; if (!free) tied.add(I.at[c]); });
  }
  for (let i = 0; i < S.x.length; i++) if (S.free[i] && !tied.has(i)) loose.add(S.name[i]);
  const free = new Set(loose);
  for (const [id, e] of Object.entries(sk.ents)) if (!e.ref && !e.fix && (e.k === 'line' ? [e.a, e.b] : e.k === 'arc' ? [e.c, e.a, e.b, id] : [e.c, id]).some((p) => loose.has(p))) free.add(id);
  return { dof: S.free.filter(Boolean).length - rank, rank, eqs: S.eqs.length, free };
}

/** 지금 모양에서 잰 치수 값 */
export function measure(sk, c) {
  const p = c.p?.map((i) => sk.pts[i]), e = c.e?.map((i) => sk.ents[i]);
  if (c.k === 'd') return dist2(p[0], p[1]);
  if (c.k === 'dx') return Math.abs(p[1][0] - p[0][0]);
  if (c.k === 'dy') return Math.abs(p[1][1] - p[0][1]);
  if (c.k === 'r') return e[0].r;
  if (c.k === 'dia') return e[0].r * 2;
  const a = sk.pts[e[0].a], b = sk.pts[e[0].b];
  if (c.k === 'pl') return Math.abs(((b[0] - a[0]) * (p[0][1] - a[1]) - (b[1] - a[1]) * (p[0][0] - a[0])) / (dist2(a, b) || 1e-9));
  const q = sk.pts[e[1].a], r = sk.pts[e[1].b], t = Math.abs(wrap(Math.atan2(r[1] - q[1], r[0] - q[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]))) / DEG;
  return c.f ? 180 - t : t;
}
/** 치수·접하기의 방향(부호)을 지금 모양에 맞춘다 */
export function orient(sk, c) {
  const p = c.p?.map((i) => sk.pts[i]), e = c.e?.map((i) => sk.ents[i]);
  if (c.k === 'dx' || c.k === 'dy') { const o = c.k === 'dx' ? 0 : 1; return { ...c, s: p[1][o] >= p[0][o] ? 1 : -1 }; }
  const side = (q, a, b) => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
  if (c.k === 'pl') return { ...c, s: side(p[0], sk.pts[e[0].a], sk.pts[e[0].b]) >= 0 ? 1 : -1 };
  if (c.k === 'tan') {
    const [l, g] = e[0].k === 'line' ? e : [e[1], e[0]];
    if (l.k === 'line') return { ...c, s: side(sk.pts[g.c], sk.pts[l.a], sk.pts[l.b]) >= 0 ? 1 : -1 };
    const d = dist2(sk.pts[l.c], sk.pts[g.c]), out = Math.abs(d - (l.r + g.r)), inn = Math.abs(d - Math.abs(l.r - g.r));
    return inn < out ? { ...c, f: true, s: g.r >= l.r ? 1 : -1 } : c;
  }
  if (c.k === 'ang') { const d = (i) => { const a = sk.pts[e[i].a], b = sk.pts[e[i].b]; return Math.atan2(b[1] - a[1], b[0] - a[0]); }; return { ...c, s: wrap(d(1) - d(0)) >= 0 ? 1 : -1 }; }
  return c;
}

/**
 * 구속·치수 하나 더하기
 * @returns {{ ok, sk, reason }} reason: 'conflict' 다른 치수와 어긋남 · 'extra' 이미 정해진 것 (치수는 참고용으로 넣는다)
 */
export function addCon(sk, con) {
  const c = orient(sk, con), e = edit(sk), before = analyse(sk);
  const id = e.con(c), r = solveTo(sk, e.sk, id);
  if (!r.ok) return { ok: false, sk, reason: 'conflict', id };
  if (analyse(r.sk).rank === before.rank) {
    if (c.v === undefined) return { ok: false, sk, reason: 'extra', id };
    const s = edit(sk); s.con({ ...c, drv: true, v: measure(sk, c) });
    return { ok: true, sk: s.sk, reason: 'extra', id };
  }
  return { ok: true, sk: r.sk, id };
}
/** 치수가 크게 바뀌면 조금씩 나눠 풀어 모양이 뒤집히지 않게 한다 */
function solveTo(old, next, id) {
  const c = next.cons.find((x) => x.id === id);
  if (c.v === undefined) return solve(next);
  const from = measure(old, c), to = c.v, big = Math.abs(to - from) > 0.35 * Math.max(Math.abs(from), 1e-3), steps = big ? 12 : 1;
  let cur = next;
  for (let i = 1; i <= steps; i++) {
    const v = from + ((to - from) * i) / steps, r = solve({ ...cur, cons: cur.cons.map((x) => (x.id === id ? { ...x, v } : x)) });
    if (!r.ok) return i === steps ? solve({ ...next }) : r.err > 0.5 ? solve({ ...next }) : { ok: false, sk: old, err: r.err };
    cur = r.sk;
  }
  return { ok: true, sk: cur, err: 0 };
}
/** 치수 값 바꾸기 */
export function setDim(sk, id, v) {
  const c = sk.cons.find((x) => x.id === id);
  if (!c || !Number.isFinite(v) || v < 0 || (v === 0 && !['dx', 'dy', 'pl'].includes(c.k))) return { ok: false, sk, reason: 'value' };
  if (c.drv) return { ok: false, sk, reason: 'driven' };
  const r = solveTo(sk, { ...sk, cons: sk.cons.map((x) => (x.id === id ? { ...x, v } : x)) }, id);
  return r.ok ? r : { ok: false, sk, reason: 'conflict' };
}
/** 참고용 치수는 잰 값으로 다시 적는다 */
export const refresh = (sk) => (sk.cons.some((c) => c.drv) ? { ...sk, cons: sk.cons.map((c) => (c.drv ? { ...c, v: measure(sk, c) } : c)) } : sk);
