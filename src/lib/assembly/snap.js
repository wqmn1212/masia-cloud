// 끌어다 붙이기: 화면에서 쏜 선이 닿은 면을 찾고(pickRay), 그 면에 부품을 어떻게 놓을지 정한다(placeOn).
// three.js 없이 계산하므로 화면과 Node 검산이 같은 답을 낸다.
import { raycast } from '../moldReview/geometry.js';
import { add, sub, mul, dot, cross, norm, qRot, qMul, qInv, qFromTo, qFromBasis, qAxis, apply, applyInv, boxOf } from './math.js';

const fix = (v) => (Math.abs(v) < 1e-9 ? (v < 0 ? -1e-9 : 1e-9) : v);

/** 선이 상자를 지나는 범위 [들어감, 나감] (안 지나면 null) */
function boxSpan(b, o, d, limit) {
  let t0 = 0, t1 = limit;
  for (let k = 0; k < 3; k++) {
    const a = (b[k] - o[k]) / d[k], c = (b[k + 3] - o[k]) / d[k];
    t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
  }
  return t0 <= t1 ? [t0, t1] : null;
}

/**
 * @param items  [{ id, p, q, shape }]  shape = analyzeMesh 결과
 * @param ray    { o, d } 세계 좌표, d 는 단위 벡터
 * @param opt    { skip:Set, clip:{ n, c } }  clip: n·점 ≥ c 인 쪽만 보인다 (단면)
 * @returns { id, t, point, n, face, item } | null   n 은 보는 쪽을 향한 면 방향(세계)
 */
export function pickRay(items, ray, { skip, clip } = {}) {
  const d = ray.d.map(fix);
  let from = 0, to = Infinity;
  if (clip) {
    const nd = dot(clip.n, d), h = clip.c - dot(clip.n, ray.o);
    if (nd > 0) from = Math.max(0, h / nd); else to = h / nd;
    if (to <= from) return null;
  }
  let best = null, bt = to;
  for (const it of items) {
    if (!it.shape || skip?.has(it.id)) continue;
    const o = applyInv(it.p, it.q, add(ray.o, mul(d, from))), ld = qRot(qInv(it.q), d).map(fix);
    if (!boxSpan(it.shape.bbox, o, ld, bt - from)) continue;
    const t = raycast(it.shape.bvh, o[0], o[1], o[2], ld[0], ld[1], ld[2]);
    if (!(t + from < bt)) continue;
    bt = t + from; best = { it, tri: it.shape.bvh.lastHit };
  }
  if (!best) return null;
  const { it, tri } = best, face = it.shape.faces[it.shape.reg[tri]];
  let n = qRot(it.q, face.n);
  if (dot(n, d) > 0) n = mul(n, -1);
  return { id: it.id, t: bt, point: add(ray.o, mul(d, bt)), n, face, item: it, tri };
}

/** 세계 좌표로 옮긴 면 테두리·구멍 */
export function worldFace(hit) {
  const { p, q } = hit.item, f = hit.face;
  return {
    x: qRot(q, f.x), y: qRot(q, f.y), n: hit.n,
    o: apply(p, q, add(add(mul(f.x, (f.box[0] + f.box[2]) / 2), mul(f.y, (f.box[1] + f.box[3]) / 2)), mul(f.n, f.d))),
    hw: (f.box[2] - f.box[0]) / 2, hh: (f.box[3] - f.box[1]) / 2,
  };
}
const holesOf = (it) => it.shape.faces.flatMap((f) => f.holes.map((h) => ({ c: apply(it.p, it.q, h.c), n: qRot(it.q, f.n), r: h.r, hole: h.hole })));

/** 커서에서 가장 가까운 구멍. 거리는 화면에서 보이는 만큼(시선에서 벗어난 거리)으로 재고, 다른 면에 가려진 구멍은 뺀다 */
function holeUnder(targets, ray, tMax, tol, { maxR = 20, reach = 1, clip, headR = 0 } = {}) {
  const found = [];
  for (const it of targets) {
    const w = boxOf(it.shape.bbox, it.p, it.q).map((v, i) => (i < 3 ? v - tol : v + tol));
    if (!boxSpan(w, ray.o, ray.d.map(fix), 1e6)) continue;
    for (const h of holesOf(it)) {
      const v = sub(h.c, ray.o), t = dot(v, ray.d);
      if (t < 0 || h.r > maxR || dot(h.n, ray.d) > -0.15 || (clip && dot(clip.n, h.c) < clip.c)) continue;
      const off = Math.hypot(...sub(v, mul(ray.d, t)));
      if (off <= Math.max(tol, h.r * reach)) found.push({ ...h, id: it.id, t, score: off + (h.hole ? 0 : h.r) + (tMax - t > 60 ? 0 : (tMax - t) * 0.001) });
    }
  }
  const best = found.sort((a, b) => a.score - b.score).slice(0, 8).find((h) => {
    const v = sub(add(h.c, mul(h.n, 0.05)), ray.o), len = Math.hypot(...v), front = pickRay(targets, { o: ray.o, d: mul(v, 1 / len) }, { clip });
    return !front || front.t > len - 0.1;
  });
  // 구멍 안쪽 턱을 골랐는데 그 위 입구로 머리(headR)가 못 들어가면 입구에 앉힌다
  const above = (h) => dot(sub(h.c, best.c), best.n);
  const mouth = best && headR ? found.filter((h) => h.id === best.id && h.r < headR && dot(h.n, best.n) > 0.999 && above(h) > 0.05 && Math.hypot(...sub(sub(h.c, best.c), mul(best.n, above(h)))) < 0.3).sort((a, b) => above(b) - above(a))[0] : null;
  return mouth || best || null;
}
/** 앉는 면 위로 나오는 머리의 반지름 (인서트·너트처럼 머리가 없으면 0) */
function headRadius(shape) {
  if (shape.headR === undefined) { let r = 0; const V = shape.V; for (let i = 0; i < V.length; i += 3) if (V[i + 2] > 0.05) r = Math.max(r, Math.hypot(V[i], V[i + 1])); shape.headR = r; }
  return shape.headR;
}

/** 부품의 (u, v, n) 방향 범위 */
function extents(shape, q, x, y, n) {
  const lx = qRot(qInv(q), x), ly = qRot(qInv(q), y), ln = qRot(qInv(q), n), V = shape.V;
  const r = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += 3) {
    const a = V[i], b = V[i + 1], c = V[i + 2];
    const u = a * lx[0] + b * lx[1] + c * lx[2], v = a * ly[0] + b * ly[1] + c * ly[2], w = a * ln[0] + b * ln[1] + c * ln[2];
    if (u < r[0]) r[0] = u; if (v < r[1]) r[1] = v; if (w < r[2]) r[2] = w;
    if (u > r[3]) r[3] = u; if (v > r[4]) r[4] = v; if (w > r[5]) r[5] = w;
  }
  return r;
}

/** 로컬 (up, fwd) 를 세계 (n, x) 에 맞추는 회전 */
const frame = (up, fwd, n, x) => qMul(qFromBasis(x, cross(n, x), n), qInv(qFromBasis(fwd, cross(up, fwd), up)));

/**
 * 닿은 면에 부품 놓기
 * @param part { shape, seat, q?, on? }  q·on 이 있으면(이미 놓인 부품) 자세를 이어 간다
 * @param opt  { targets, ray, tol, step, turns, grab:[x,y,z], gap, magnet }
 *   grab: 부품 가운데에서 잡은 점까지(세계). turns: 90° 돌린 횟수
 * @returns { p, q, on, parent, label, guides, margin }
 */
export function placeOn(hit, part, opt = {}) {
  const { targets = [], ray, tol = 1.5, step = 0.5, turns = 0, gap = 0, magnet = true, clip } = opt;
  const { shape, seat } = part;
  let n = hit.n, base = hit.point, parent = hit.id, ring = null, face = hit.face ? worldFace(hit) : null;
  // 1) 나사·인서트·자석 같은 둥근 부품은 구멍 가운데로
  if (magnet && ray && seat.into) {
    const h = holeUnder(targets, ray, hit.t, tol * 1.8, { maxR: 8, reach: 1.15, clip, headR: headRadius(shape) });
    if (h) { ring = h; n = h.n; base = h.c; parent = h.id; face = null; }
  }
  if (hit.far && !ring) return null;
  // 2) 자세
  const x0 = face?.x || norm(Math.abs(n[2]) < 0.9 ? cross([0, 0, 1], n) : [1, 0, 0]);
  const x = norm(sub(x0, mul(n, dot(x0, n)))), y = cross(n, x);
  let q;
  if (part.q) {
    q = part.on ? qMul(qFromTo(norm(part.on), n), part.q) : part.q;
  } else if (!face) {
    q = qFromTo(seat.up, n); // 바닥이나 빈 곳: 적은 치수 방향 그대로
  } else {
    let f = face.hh > face.hw * 1.05 ? y : x; // 부품의 긴 쪽을 면의 긴 쪽으로
    if (seat.edge) { // 입구를 가장 가까운 테두리 쪽으로
      const r = sub(base, face.o), u = dot(r, face.x), v = dot(r, face.y);
      const side = [[face.hw - u, face.x], [face.hw + u, mul(face.x, -1)], [face.hh - v, face.y], [face.hh + v, mul(face.y, -1)]].sort((a, b) => a[0] - b[0])[0];
      f = side[1];
    }
    q = frame(seat.up, seat.fwd, n, f);
  }
  if (turns) q = qMul(qAxis(n, 90 * turns), q);
  // 3) 면 위 자리: 가운데가 커서(잡은 점 보정)에 오게
  const e = extents(shape, q, x, y, n);
  const mid = seat.into ? [0, 0] : [(e[0] + e[3]) / 2, (e[1] + e[4]) / 2];
  const low = seat.into ? 0 : e[2];
  const want = opt.grab && !ring ? sub(base, sub(opt.grab, mul(n, dot(opt.grab, n)))) : base;
  let cu = dot(want, x), cv = dot(want, y);
  const cn = dot(base, n);
  const label = [], guides = [];
  let snapped = !!ring;
  if (ring) { label.push(`Ø${(ring.r * 2).toFixed(1)} ${ring.hole ? '구멍' : '기둥'} 가운데`); guides.push({ kind: 'ring', c: ring.c, n, r: ring.r }); }
  if (magnet && !ring) {
    // 3-1) 부품의 구멍 ↔ 상대 부품의 구멍·보스
    const mine = shape.faces.flatMap((f) => f.holes.filter((h) => h.r < 12).map((h) => ({ u: dot(qRot(q, h.c), x) - mid[0], v: dot(qRot(q, h.c), y) - mid[1], n: qRot(q, f.n), r: h.r, hole: h.hole }))).filter((h) => h.hole && Math.abs(dot(h.n, n)) > 0.999);
    if (mine.length) {
      const near = targets.filter((t) => t.id !== part.id).flatMap(holesOf).filter((h) => dot(h.n, n) > 0.999 && h.r < 12 && Math.abs(dot(h.c, n) - cn) < 6).map((h) => ({ u: dot(h.c, x), v: dot(h.c, y), r: h.r, c: h.c }));
      let best = null;
      const tried = new Set();
      for (const a of mine) for (const b of near) {
        const du = b.u - a.u - cu, dv = b.v - a.v - cv, off = Math.hypot(du, dv);
        if (off > tol * 1.6) continue;
        const k = `${du.toFixed(2)}|${dv.toFixed(2)}`;
        if (tried.has(k)) continue;
        tried.add(k);
        const seen = new Set();
        for (const m of mine) for (const t of near) if (Math.hypot(m.u + cu + du - t.u, m.v + cv + dv - t.v) < 0.15) seen.add(`${t.u.toFixed(1)}|${t.v.toFixed(1)}`);
        if (!best || seen.size > best.count || (seen.size === best.count && off < best.off)) best = { du, dv, off, count: seen.size, at: near.filter((t) => seen.has(`${t.u.toFixed(1)}|${t.v.toFixed(1)}`)) };
      }
      if (best) {
        cu += best.du; cv += best.dv; snapped = true;
        label.push(`구멍 ${best.count}곳 맞음`);
        const done = new Set();
        for (const t of best.at) { const k = `${t.u.toFixed(1)}|${t.v.toFixed(1)}`; if (done.has(k)) continue; done.add(k); guides.push({ kind: 'ring', c: t.c, n, r: t.r }); }
      }
    }
    // 3-2) 면의 가운데·끝에 맞추기
    if (!snapped && face) {
      const fu = dot(face.o, x), fv = dot(face.o, y);
      const half = [(e[3] - e[0]) / 2, (e[4] - e[1]) / 2];
      const along = Math.abs(dot(face.x, x)) > 0.999;
      const span = along ? [face.hw, face.hh] : null;
      const axis = (c, f, h, s) => {
        const list = [[f - c, '가운데']];
        if (s !== undefined) list.push([f - s + h - c, '끝'], [f + s - h - c, '끝']);
        return list.filter(([v]) => Math.abs(v) <= tol).sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]))[0];
      };
      const su = axis(cu, fu, half[0], span?.[0]), sv = axis(cv, fv, half[1], span?.[1]);
      const at = (u, v) => add(add(mul(x, u), mul(y, v)), mul(n, cn));
      const L = span || [half[0] * 2, half[1] * 2];
      if (su) { cu += su[0]; const g = su[1] === '가운데' ? fu : fu + Math.sign(cu - fu) * L[0]; guides.push({ kind: 'line', a: at(g, fv - L[1]), b: at(g, fv + L[1]) }); }
      if (sv) { cv += sv[0]; const g = sv[1] === '가운데' ? fv : fv + Math.sign(cv - fv) * L[1]; guides.push({ kind: 'line', a: at(fu - L[0], g), b: at(fu + L[0], g) }); }
      if (su && sv && su[1] === '가운데' && sv[1] === '가운데') label.push('면 가운데');
      else { if (su) label.push(`가로 ${su[1]}`); if (sv) label.push(`세로 ${sv[1]}`); }
      if (!su) cu = fu + Math.round((cu - fu) / step) * step;
      if (!sv) cv = fv + Math.round((cv - fv) / step) * step;
      snapped = true;
    }
  }
  if (!snapped && step > 0) { cu = Math.round(cu / step) * step; cv = Math.round(cv / step) * step; }
  const p = add(add(mul(x, cu - mid[0]), mul(y, cv - mid[1])), mul(n, cn + gap - low));
  // 면 끝까지 남은 거리 [왼쪽, 오른쪽, 아래, 위]
  let margin = null;
  if (face && !seat.into && Math.abs(dot(face.x, x)) > 0.999) {
    const u = cu - dot(face.o, x), v = cv - dot(face.o, y), hu = (e[3] - e[0]) / 2, hv = (e[4] - e[1]) / 2;
    margin = [u - hu + face.hw, face.hw - u - hu, v - hv + face.hh, face.hh - v - hv].map((m) => Math.round(m * 10) / 10);
  }
  return { p, q, on: n, parent, label, guides, margin, hole: ring ? ring.r * 2 : null };
}

/** 바닥(격자)에 놓기 */
export function floorHit(ray, z) {
  if (Math.abs(ray.d[2]) < 1e-6) return null;
  const t = (z - ray.o[2]) / ray.d[2];
  if (!(t > 0) || t > 1e5) return null;
  return { id: null, t, point: add(ray.o, mul(ray.d, t)), n: [0, 0, 1], face: null, item: null };
}
/** 아무것도 닿지 않을 때: 뚫린 구멍에는 놓을 수 있게 먼 곳을 가리킨다 (구멍이 없으면 placeOn 이 null) */
export const farHit = (ray, t = 1e5) => ({ id: null, t, point: add(ray.o, mul(ray.d, t)), n: mul(ray.d, -1), face: null, item: null, far: true });
/** 지금 붙은 면 안에서만 움직이기 (평면: n·점 = c) */
export function planeHit(ray, n, c, id = null) {
  const nd = dot(n, ray.d);
  if (Math.abs(nd) < 0.03) return null;
  const t = (c - dot(n, ray.o)) / nd;
  return t > 0 ? { id, t, point: add(ray.o, mul(ray.d, t)), n, face: null, item: null } : null;
}

/** 놓일 면의 크기로 본 부품 바닥 [짧은 쪽, 긴 쪽] */
function footOf(part) {
  const up = part.q && part.on ? qRot(qInv(part.q), part.on) : part.seat.up, b = part.shape.bbox;
  const k = up.reduce((m, v, i) => (Math.abs(v) > Math.abs(up[m]) ? i : m), 0);
  return [0, 1, 2].filter((i) => i !== k).map((i) => b[i + 3] - b[i]).sort((a, c) => a - c);
}
/**
 * 큰 부품을 끌 때 얇은 옆면(전지 옆, 보스 옆)에 붙어 벌떡 서지 않게, 지나가는 동안은 놓던 면을 그대로 따라간다.
 * @param rest 마지막으로 놓았던 면 { n, c, id, face, item } (없으면 그 부품을 비켜 뒤에 있는 면, 그것도 없으면 바닥 floor)
 */
export function steadyHit(hit, part, { targets, ray, clip, rest, floor }) {
  if (!hit?.face || part.seat.into) return hit;
  const ref = rest?.n || [0, 0, 1];
  if (dot(hit.n, ref) > 0.9) return hit;
  const f = [hit.face.box[2] - hit.face.box[0], hit.face.box[3] - hit.face.box[1]].sort((a, b) => a - b), w = footOf(part);
  if (f[0] >= w[0] * 0.5 && f[1] >= w[1] * 0.5) return hit;
  if (rest) { const at = planeHit(ray, rest.n, rest.c, rest.id); return at ? { ...at, face: rest.face, item: rest.item } : hit; }
  const skip = new Set([hit.id]);
  for (let k = 0; k < 6; k++) {
    const next = pickRay(targets, ray, { clip, skip });
    if (!next) break;
    if (dot(next.n, ref) > 0.9) return next;
    skip.add(next.id);
  }
  return (floor !== undefined && floorHit(ray, floor)) || hit;
}

/** 두 곳 재기: 구멍·면·점 사이 거리 */
export function measurePick(hit, ray, targets, tol, clip) {
  const h = holeUnder(targets, ray, hit.t, tol * 0.6, { maxR: 60, reach: 0, clip });
  if (h) return { kind: 'hole', p: h.c, n: h.n, r: h.r, id: h.id, text: `${h.hole ? '구멍' : '원'} Ø${(h.r * 2).toFixed(2)}` };
  // 가까운 꼭짓점이 있으면 그 점
  const { item, face } = hit, V = item.shape.V, F = item.shape.F, lp = applyInv(item.p, item.q, hit.point);
  let bi = -1, bd = tol * tol;
  const t = Math.max(0, hit.tri ?? 0);
  for (let k = 0; k < 3; k++) { const i = F[t * 3 + k] * 3, d2 = (V[i] - lp[0]) ** 2 + (V[i + 1] - lp[1]) ** 2 + (V[i + 2] - lp[2]) ** 2; if (d2 < bd) { bd = d2; bi = i; } }
  if (bi >= 0) return { kind: 'point', p: apply(item.p, item.q, [V[bi], V[bi + 1], V[bi + 2]]), n: hit.n, id: hit.id, text: '모서리 점' };
  return { kind: 'face', p: hit.point, n: hit.n, id: hit.id, text: face ? `면 ${(face.box[2] - face.box[0]).toFixed(1)} × ${(face.box[3] - face.box[1]).toFixed(1)}` : '면' };
}
export function measureBetween(a, b) {
  const v = sub(b.p, a.p), dist = Math.hypot(...v);
  const flat = a.kind === 'face' && b.kind === 'face' && Math.abs(dot(a.n, b.n)) > 0.9999;
  const plane = flat ? Math.abs(dot(v, a.n)) : null;
  return { dist: plane ?? dist, plane: plane !== null, delta: v.map((k) => Math.abs(k)), direct: dist };
}
