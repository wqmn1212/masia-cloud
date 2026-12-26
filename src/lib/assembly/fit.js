// 들어가는지 검사: 부품끼리 겹친 곳, 좁은 틈, 나사 구멍. 형상마다 한 번만 준비해 두고 자리(p, q)만 바꿔 다시 잰다.
// 워커와 Node 검산에서 같이 돈다 (DOM·three.js 없음).
import { weldVertices, refineLongEdges, buildBvh, countHits, nearestPoint, raycast } from '../moldReview/geometry.js';
import { qMul, qInv, qRot, sub, apply, boxOf, meshBox } from './math.js';

export const TOL = 0.1; // 화면용 메시 오차. 이보다 얕게 겹친 곳은 맞닿은 것으로 본다
export const GAP_LIMIT = 1; // 이 안쪽만 틈을 잰다
export const TIGHT = 0.3; // 이보다 좁으면 알린다
const RAYS = [[0.3713, 0.5571, 0.7428], [-0.6017, 0.4799, -0.6384]];

export function prepShape(V0, F0) {
  const w = weldVertices(V0, F0);
  const { V, F } = refineLongEdges(w.V, w.F, Math.max(3, w.diag / 50), 120000);
  const bvh = buildBvh(Float64Array.from(V), Uint32Array.from(F));
  const nv = V.length / 3, nt = F.length / 3, S = new Float64Array((nv + nt) * 3);
  S.set(V);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) S[(nv + t) * 3 + k] = (V[F[t * 3] * 3 + k] + V[F[t * 3 + 1] * 3 + k] + V[F[t * 3 + 2] * 3 + k]) / 3;
  return { bvh, S, bbox: w.bbox, inner: innerPoints(bvh, V, F) };
}
const inBox = (b, x, y, z, m) => x >= b[0] - m && x <= b[3] + m && y >= b[1] - m && y <= b[4] + m && z >= b[2] - m && z <= b[5] + m;
const near = (a, b, m) => a[0] - m <= b[3] && b[0] - m <= a[3] && a[1] - m <= b[4] && b[1] - m <= a[4] && a[2] - m <= b[5] && b[2] - m <= a[5];
function inside(bvh, x, y, z) {
  for (const d of RAYS) if (countHits(bvh, x, y, z, d[0], d[1], d[2]) % 2 === 0) return false;
  return true;
}
/** 살 한가운데 점 몇 개. 똑같은 자리에 포개진 두 부품은 표면끼리만 닿아 보이므로 이 점으로 가려낸다 */
function innerPoints(bvh, V, F) {
  const nt = F.length / 3, step = Math.max(1, Math.floor(nt / 60)), found = [], out = [0, 0, 0];
  for (let t = 0; t < nt; t += step) {
    const [a, b, c] = [0, 1, 2].map((k) => F[t * 3 + k] * 3), u = [0, 1, 2].map((k) => V[b + k] - V[a + k]), v = [0, 1, 2].map((k) => V[c + k] - V[a + k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
    if (l < 1e-6) continue;
    const m = [0, 1, 2].map((k) => (V[a + k] + V[b + k] + V[c + k]) / 3), d = n.map((k) => -k / l + 1e-7), o = m.map((k, i) => k + d[i] * 0.01);
    const len = raycast(bvh, o[0], o[1], o[2], d[0], d[1], d[2]);
    if (!Number.isFinite(len) || len < 0.3) continue;
    const p = o.map((k, i) => k + (d[i] * len) / 2);
    if (inside(bvh, p[0], p[1], p[2])) found.push({ p, d: nearestPoint(bvh, p[0], p[1], p[2], 60, out) });
  }
  return found.sort((x, y) => y.d - x.d).slice(0, 4);
}
/** A 의 살 속 점이 B 의 살 속에도 있는가 */
function stacked(A, B, r) {
  const out = [0, 0, 0];
  let best = null;
  for (const i of A.inner) {
    const p = apply(r.p, r.q, i.p);
    if (!inBox(B.bbox, p[0], p[1], p[2], 0) || !inside(B.bvh, p[0], p[1], p[2])) continue;
    const d = Math.min(i.d, nearestPoint(B.bvh, p[0], p[1], p[2], 60, out));
    if (!best || d > best.d) best = { d, p };
  }
  return best;
}
const relative = (A, B) => ({ q: qMul(qInv(B.q), A.q), p: qRot(qInv(B.q), sub(A.p, B.p)) }); // A 좌표 → B 좌표

/** A 의 표본점을 B 에 넣어 가장 깊이 파고든 곳과 가장 좁은 틈을 찾는다 (B 좌표) */
function probe(A, B, r, gapLimit) {
  const [x, y, z, w] = r.q, M = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
  const S = A.S, m = Math.max(TOL, gapLimit), out = [0, 0, 0];
  let depth = 0, dAt = null, gap = Infinity, gAt = null;
  for (let i = 0; i < S.length; i += 3) {
    const a = S[i], b = S[i + 1], c = S[i + 2];
    const px = M[0] * a + M[1] * b + M[2] * c + r.p[0], py = M[3] * a + M[4] * b + M[5] * c + r.p[1], pz = M[6] * a + M[7] * b + M[8] * c + r.p[2];
    if (!inBox(B.bbox, px, py, pz, m)) continue;
    if (inBox(B.bbox, px, py, pz, 0) && inside(B.bvh, px, py, pz)) {
      const d = nearestPoint(B.bvh, px, py, pz, 60, out);
      if (d > depth) { depth = d; dAt = [px, py, pz]; }
      if (d <= TOL) gap = 0;
      continue;
    }
    if (gapLimit > 0) { const d = nearestPoint(B.bvh, px, py, pz, Math.min(gapLimit, gap), out); if (d < gap) { gap = d; gAt = [px, py, pz]; } }
  }
  return { depth, dAt, gap, gAt };
}

/** 나사·인서트 축이 지나는 살: 구멍이 없거나 얕으면 축 위의 점이 부품 속에 들어간다 */
function boltCheck(bolt, B) {
  const [z0, z1] = bolt.axis, step = 0.25, r = relative(bolt, B);
  let len = 0, first = null, total = 0;
  for (let z = z1 - step / 2; z > z0; z -= step) {
    const p = apply(r.p, r.q, [0, 0, z]);
    total++;
    const hit = inBox(B.shape.bbox, p[0], p[1], p[2], 0) && inside(B.shape.bvh, p[0], p[1], p[2]);
    if (hit) { len += step; first ??= { p, z }; }
  }
  if (len < 0.4) return null;
  return { len, at: first.p, tip: first.z < z1 - 1, all: len >= (total - 1) * step };
}

const round = (v, k) => Math.round(v * k) / k;
const relKey = (A, B) => { const r = relative(A, B); return `${A.key}|${B.key}|${r.p.map((v) => round(v, 200)).join()}|${r.q.map((v) => round(v, 2000)).join()}|${A.axis ? 1 : 0}${B.axis ? 1 : 0}`; };

/** 검사기: 형상을 넣어 두고(add) 조립을 검사한다(run). 형상 준비는 처음 닿을 때 한다 */
export function createFit() {
  const shapes = new Map(), cache = new Map();
  const ready = (i) => { const s = shapes.get(i.key); s.prep ||= prepShape(s.V, s.F); return { ...i, shape: s.prep }; };
  const pair = (A0, B0, gapLimit) => {
    const key = `${relKey(A0, B0)}|${gapLimit}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const A = ready(A0), B = ready(B0);
    let res;
    if (A.axis || B.axis) {
      const [bolt, part] = A.axis ? [A, B] : [B, A];
      const b = boltCheck(bolt, part);
      res = b ? { kind: 'bolt', ...b, in: part === A ? 'a' : 'b' } : { kind: 'ok' };
    } else {
      const ab = probe(A.shape, B.shape, relative(A, B), gapLimit), ba = probe(B.shape, A.shape, relative(B, A), gapLimit);
      let depth = Math.max(ab.depth, ba.depth);
      if (depth <= TOL && (ab.gap <= TOL || ba.gap <= TOL || gapLimit === 0)) {
        const s = stacked(A.shape, B.shape, relative(A, B)), o = s && s.d > TOL ? null : stacked(B.shape, A.shape, relative(B, A));
        if (s && s.d > TOL) { depth = ab.depth = s.d; ab.dAt = s.p; } else if (o && o.d > TOL) { depth = ba.depth = o.d; ba.dAt = o.p; }
      }
      if (depth > TOL) res = ab.depth >= ba.depth ? { kind: 'overlap', depth, at: ab.dAt, in: 'b' } : { kind: 'overlap', depth, at: ba.dAt, in: 'a' };
      else {
        const gap = Math.min(ab.gap, ba.gap);
        res = gap <= TOL || !Number.isFinite(gap) ? { kind: gap <= TOL ? 'touch' : 'ok' } : ab.gap <= ba.gap ? { kind: 'gap', gap, at: ab.gAt, in: 'b' } : { kind: 'gap', gap, at: ba.gAt, in: 'a' };
      }
    }
    if (cache.size > 20000) cache.clear();
    cache.set(key, res);
    return res;
  };
  /**
   * 쌍을 하나씩 보며 진행을 알리는 검사 (워커가 틈틈이 다른 요청을 받을 수 있게)
   * @param list [{ id, key, p, q, axis?, nut?, base?, host? }]  base: 원본 자리 그대로인 부품 묶음 이름. 같은 묶음끼리는 withBase 일 때만 본다
   * @param opt  { moving?: Set, withBase?, gaps? }
   */
  function* walk(list, { moving, withBase = false, gaps = true } = {}) {
    const t0 = Date.now();
    const P = list.filter((i) => shapes.has(i.key)).map((i) => ({ ...i, box: boxOf(shapes.get(i.key).bbox, i.p, i.q) }));
    const overlaps = [], tight = [], bolts = [], todo = [];
    let min = null, touch = 0, done = 0;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const A = P[i], B = P[j];
      if (moving && moving.has(A.id) === moving.has(B.id)) continue;
      if ((A.axis || A.nut) && (B.axis || B.nut)) continue; // 나사 ↔ 인서트·너트
      const both = !!A.base && A.base === B.base;
      if (both && !withBase) continue;
      if (!near(A.box, B.box, gaps && !both ? GAP_LIMIT : TOL)) continue;
      // 핀이 있는 부품과 그 부품이 꽂힌 기판: 핀을 뺀 본체(열쇠#b)로 잰다
      const bare = (X, Y) => (X.host === Y.id && shapes.has(`${X.key}#b`) ? { ...X, key: `${X.key}#b` } : X);
      todo.push([bare(A, B), bare(B, A), both]);
    }
    for (const [A, B, both] of todo) {
      const r = pair(A, B, gaps && !both ? GAP_LIMIT : 0);
      yield [++done, todo.length];
      if (r.kind === 'ok') continue;
      if (r.kind === 'touch') { touch++; continue; }
      const host = r.in === 'a' ? A : B, row = { a: A.id, b: B.id, at: r.at ? apply(host.p, host.q, r.at) : null };
      if (r.kind === 'overlap') overlaps.push({ ...row, depth: round(r.depth, 100), ...(both ? { base: true } : {}) });
      else if (r.kind === 'bolt') bolts.push({ ...row, bolt: A.axis ? A.id : B.id, part: A.axis ? B.id : A.id, len: round(r.len, 10), tip: r.tip, all: r.all, ...(both ? { base: true } : {}) });
      else { const g = { ...row, gap: round(r.gap, 100) }; if (!min || g.gap < min.gap) min = g; if (r.gap < TIGHT) tight.push(g); }
    }
    overlaps.sort((x, y) => y.depth - x.depth); tight.sort((x, y) => x.gap - y.gap);
    return { overlaps, tight, bolts, min, touch, pairs: todo.length, ms: Date.now() - t0 };
  }
  const run = (list, opt) => { const g = walk(list, opt); for (;;) { const s = g.next(); if (s.done) return s.value; } };
  return {
    add: (key, V, F) => { if (!shapes.has(key)) shapes.set(key, { V, F, bbox: meshBox(V), prep: null }); },
    has: (key) => shapes.has(key),
    /** 형상을 바꿀 때: 그 형상으로 잰 결과도 버린다 */
    drop: (key) => { shapes.delete(key); for (const k of cache.keys()) if (k.startsWith(`${key}|`) || k.includes(`|${key}|`)) cache.delete(k); },
    walk, run,
    /** 놓아 볼 자리(poses)를 차례로 넣어 보고, 아무것도 겹치지 않는 첫 자리의 번호를 돌려준다. 없거나 시간이 다 되면 -1 */
    free(list, item, poses, ms = 4000) {
      const end = Date.now() + ms, moving = new Set([item.id]);
      for (let i = 0; i < poses.length && Date.now() < end; i++) {
        const r = run([...list, { ...item, ...poses[i] }], { moving, gaps: false });
        if (!r.overlaps.length && !r.bolts.length) return i;
      }
      return -1;
    },
  };
}
