// 놓을 자리 찾기: 면 위의 점, 케이스 속 바닥, 맞는 구멍, 기판 위와 제품 옆의 빈자리.
// 채팅과 부품표로 넣는 부품은 사람이 끌어 놓지 않으므로 여기서 자리를 정한다. 겹치는지는 검사 엔진(fit)이 마지막에 본다.
import { raycast } from '../moldReview/geometry.js';
import { STD_PARTS } from '../cad/stdParts.js';
import { SIDES } from '../../../base44/shared/studioChat.ts';
import { add, applyInv, apply, boxCenter, boxOf, boxSize, boxUnion, cross, dot, mul, norm, qFromBasis, qFromTo, qInv, qMul, qRot, sub } from './math.js';
import { isFastener, shapeKey, withChildren } from './model.js';
import { seatOf } from './seat.js';
import { placeOn } from './snap.js';

const fix = (v) => (Math.abs(v) < 1e-9 ? (v < 0 ? -1e-9 : 1e-9) : v);
const axisOf = (n) => (Math.abs(n[0]) > 0.5 ? 0 : Math.abs(n[1]) > 0.5 ? 1 : 2);
export const SIDE_KEYS = Object.keys(SIDES);
export const sideOf = (n) => SIDE_KEYS.find((k) => dot(SIDES[k].n, n) > 0.98) || null;

/** 형상이 준비된 부품만 { id, item, p, q, shape, box } 로. ids 를 주면 그 부품(묶음이면 속까지)만 */
export function solids(asm, of, ids = null) {
  const want = ids && new Set(ids.flatMap((id) => [...(asm.items.find((i) => i.id === id)?.src.kind === 'group' ? withChildren(asm.items, id) : [id])]));
  return asm.items.filter((i) => shapeKey(i.src) && (!want || want.has(i.id))).map((i) => { const shape = of(i.src); return shape && { id: i.id, item: i, p: i.p, q: i.q, shape, box: boxOf(shape.bbox, i.p, i.q) }; }).filter(Boolean);
}
export const boxOfIds = (asm, of, ids) => { const l = solids(asm, of, ids); return l.length ? boxUnion(l.map((s) => s.box)) : null; };

/** 선이 지나는 면을 모두: [{ t, id, into, n, face, point, item }]. into: 살 속으로 들어가는 면 */
export function hitsAlong(list, o, d0) {
  const d = d0.map(fix), out = [];
  for (const s of list) {
    let t0 = 0, t1 = Infinity;
    for (let k = 0; k < 3; k++) { const a = (s.box[k] - 0.01 - o[k]) / d[k], b = (s.box[k + 3] + 0.01 - o[k]) / d[k]; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    if (t0 > t1) continue;
    const lo = applyInv(s.p, s.q, o), ld = qRot(qInv(s.q), d).map(fix), { bvh, faces, reg } = s.shape;
    let from = 0, last = null;
    for (let k = 0; k < 80; k++) {
      const t = raycast(bvh, lo[0] + ld[0] * from, lo[1] + ld[1] * from, lo[2] + ld[2] * from, ld[0], ld[1], ld[2]);
      if (!Number.isFinite(t)) break;
      const at = from + t, face = faces[reg[bvh.lastHit]], into = dot(face.n, ld) < 0;
      if (!last || last.into !== into || at - last.t > 2e-3) { last = { t: at, id: s.id, into, n: qRot(s.q, face.n), face, point: add(o, mul(d, at)), item: s }; out.push(last); }
      from = at + 1e-3;
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** 가운데에서 바깥으로 도는 점들 [du, dv] */
function around(hu, hv, step) {
  const out = [];
  for (let u = -Math.ceil(hu / step); u <= Math.ceil(hu / step); u++) for (let v = -Math.ceil(hv / step); v <= Math.ceil(hv / step); v++) out.push([u * step, v * step]);
  return out.filter(([u, v]) => Math.abs(u) <= hu && Math.abs(v) <= hv).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
}

/**
 * 부품의 한쪽 면에서 점 찾기
 * @param at     세계 좌표 { x?, y?, z? }. 적지 않은 축은 부품 가운데
 * @param inside 겉면이 아니라 속이 빈 부품의 안쪽 바닥
 * @returns { hit, off } off: 원하는 점에서 벗어난 거리. 면이 없으면 null
 */
export function surfaceAt(list, side, at = null, inside = false) {
  if (!list.length) return null;
  const n = SIDES[side].n, k = axisOf(n), s = n[k], box = boxUnion(list.map((l) => l.box)), c = boxCenter(box), size = boxSize(box);
  for (const [i, a] of ['x', 'y', 'z'].entries()) if (i !== k && at?.[a] !== undefined) c[i] = at[a];
  const [u, v] = [0, 1, 2].filter((i) => i !== k), free = [u, v].every((i) => at?.['xyz'[i]] === undefined);
  const probe = (du, dv) => {
    const o = [...c]; o[u] += du; o[v] += dv; o[k] = box[s > 0 ? k + 3 : k] + s * 5;
    const hits = hitsAlong(list, o, mul(n, -1)), up = hits.filter((h) => h.into && dot(h.n, n) > 0.3);
    if (!up.length) return null;
    if (!inside) return up[0].t <= hits[0].t + 1e-6 ? up[0] : null;
    const open = up.filter((h) => { const i = hits.indexOf(h), above = i > 0 ? hits[i - 1].t : 0; return h.t - above > 1; });
    return open.at(-1) || null;
  };
  const step = Math.max(0.5, Math.min(size[u], size[v]) / 14);
  for (const [du, dv] of around(free ? size[u] / 2 : Math.min(6, size[u] / 2), free ? size[v] / 2 : Math.min(6, size[v] / 2), step)) { const hit = probe(du, dv); if (hit) return { hit, off: Math.hypot(du, dv) }; }
  return null;
}
/** 찾은 점에 부품 놓기 → { p, q, on, parent } */
export const seatAt = (hit, part) => { const { p, q, on, parent } = placeOn(hit, part, { step: 0, magnet: false }); return { p, q, on, parent }; };

// ── 구멍
const LED_FLANGE = { led_5mm: 7.6, led_3mm: 4.3 }; // 둥근 끝에서 턱까지. 벽 구멍에 안쪽에서 끼우면 턱이 안쪽 벽에 닿는다
/** 이 부품이 들어갈 구멍 지름의 범위 */
export function holeRange(src, shape) {
  const std = src.kind === 'std' ? src.std : '', m = std.match(/^screw_m([\d_]+)x/);
  if (m) { const d = Number(m[1].replace('_', '.')); return [0.7 * d, 1.3 * d + 0.3]; }
  if (/^insert_/.test(std)) { const d = STD_PARTS[std].size[0]; return [d - 0.8, d + 0.2]; }
  if (LED_FLANGE[std]) { const d = Number(std.match(/\d/)[0]); return [d - 0.05, d + 0.75]; }
  const s = boxSize(shape.bbox), d = Math.min(s[0], s[1]);
  return [d - 0.1, d * 1.2 + 0.5];
}
/**
 * 맞는 빈 구멍을 같은 면·같은 크기끼리 묶는다. 끼웠을 때 막히지 않고, 바깥에서 들어가고, 개수가 맞는 묶음이 앞에 온다
 * @returns [{ holes: [{ c, n, r, id }], ok }]
 */
export function holeSets(asm, of, targets, src, shape, want = null) {
  const [lo, hi] = holeRange(src, shape), list = solids(asm, of, targets), all = solids(asm, of), whole = boxUnion(all.map((s) => s.box)), mid = boxCenter(whole);
  const taken = asm.items.filter((i) => i.src.kind === 'std' || i.src.kind === 'part').map((i) => i.p), len = seatOf(src).into ? -seatOf(src).axis[0] : 0, sets = new Map();
  for (const s of list) for (const f of s.shape.faces) for (const h of f.holes) {
    if (!h.hole || h.r * 2 < lo || h.r * 2 > hi) continue;
    const c = apply(s.p, s.q, h.c), n = qRot(s.q, f.n);
    if (taken.some((p) => { const d = sub(p, c); return Math.hypot(...sub(d, mul(n, dot(d, n)))) < 0.5 && Math.abs(dot(d, n)) < 9; })) continue;
    const key = [s.id, ...n.map((v) => v.toFixed(2)), dot(c, n).toFixed(1), h.r.toFixed(1)].join('|');
    if (!sets.has(key)) sets.set(key, { holes: [], n });
    if (!sets.get(key).holes.some((x) => Math.hypot(...sub(x.c, c)) < 0.3)) sets.get(key).holes.push({ c, n, r: h.r, id: s.id });
  }
  return [...sets.values()].map((g) => {
    const depth = len ? Math.min(...g.holes.slice(0, 6).map((h) => hitsAlong(all, add(h.c, mul(g.n, 0.01)), mul(g.n, -1)).find((x) => x.into && x.t > 0.02)?.t ?? 999)) : 999;
    const ok = depth >= len - 0.4, out = dot(sub(boxCenter(boxUnion(g.holes.map((h) => [...h.c, ...h.c]))), mid), g.n) > 0;
    return { holes: g.holes, ok, score: (ok ? 100 : 0) + Math.min(12, g.holes.length) * 2 + (out ? 5 : 0) + (want && g.holes.length === want ? 20 : 0) };
  }).sort((a, b) => b.score - a.score);
}
/** 구멍에 끼운 자세. 표준 부품은 원점이 닿는 면이고 몸통이 속으로 뻗는다 */
export function holePose(src, shape, hole, targets) {
  const q = qFromTo(seatOf(src).into || src.kind === 'std' ? [0, 0, 1] : seatOf(src).up, hole.n), flange = src.kind === 'std' && LED_FLANGE[src.std];
  let lift = 0;
  if (flange) { // 턱이 닿는 구멍 둘레의 살 두께만큼 물린다. 리브가 걸치면 리브에 닿는 데까지만 올라간다
    const x = norm(Math.abs(hole.n[2]) < 0.9 ? cross([0, 0, 1], hole.n) : [1, 0, 0]), y = cross(hole.n, x), walls = [];
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, beside = hitsAlong(targets, add(add(hole.c, mul(add(mul(x, Math.cos(a)), mul(y, Math.sin(a))), hole.r + 0.25)), mul(hole.n, 0.5)), mul(hole.n, -1)), i = beside.findIndex((h) => h.into);
      if (i >= 0 && beside[i + 1]) walls.push(beside[i + 1].t - beside[i].t);
    }
    const thin = walls.length ? Math.min(...walls) : 2;
    lift = flange - Math.min(flange, Math.max(thin, ...walls.filter((w) => w <= Math.max(thin * 3.6, flange))));
  } else if (src.kind !== 'std') lift = -(shape.bbox[5] - Math.max(0, shape.bbox[2]));
  return { p: add(hole.c, mul(hole.n, lift)), q, on: hole.n, parent: hole.id };
}

// ── 빈자리
/** 직사각형 칸 채우기: 이미 놓인 상자(occ)를 피해 w × h 를 넣을 왼쪽 아래 점. 없으면 null */
export function packRect([x0, y0, x1, y1], occ, w, h, gap = 0.5, byX = false, from = 0) {
  const near = occ.filter((o) => o[2] > x0 - gap && o[0] < x1 + gap && o[3] > y0 - gap && o[1] < y1 + gap);
  const xs = [...new Set([x0, ...near.map((o) => o[2] + gap)])].filter((x) => x >= x0 - 1e-6 && x + w <= x1 + 1e-6).sort((a, b) => a - b), ys = [...new Set([y0, ...near.map((o) => o[3] + gap)])].filter((y) => y >= y0 - 1e-6 && y + h <= y1 + 1e-6).sort((a, b) => a - b);
  const [outer, inner] = byX ? [xs, ys] : [ys, xs];
  let n = 0;
  for (const a of outer) for (const b of inner) {
    const [x, y] = byX ? [a, b] : [b, a];
    if (near.some((o) => x < o[2] + gap - 1e-6 && x + w > o[0] - gap + 1e-6 && y < o[3] + gap - 1e-6 && y + h > o[1] - gap + 1e-6)) continue;
    if (n++ === from) return [x, y];
  }
  return null;
}
const frame = (up, fwd, n, x) => qMul(qFromBasis(x, cross(n, x), n), qInv(qFromBasis(fwd, cross(up, fwd), up)));
/** 눕힌 자세 두 가지 (가로로, 세로로) */
function flatPoses(src, n = [0, 0, 1], x = [1, 0, 0]) {
  const s = seatOf(src), up = src.kind === 'std' && s.into ? [0, 0, 1] : s.up;
  return [frame(up, s.fwd, n, x), frame(up, s.fwd, n, cross(n, x))];
}

/** 기판으로 보이는 부품: 얇고 넓은 판 */
export function findBoard(asm, of) {
  const list = solids(asm, of).filter((s) => {
    const { src, name } = s.item, z = boxSize(s.box).sort((a, b) => a - b);
    if (src.kind === 'std') return false;
    const said = (src.kind === 'block' && src.shape === 'board') || (src.kind === 'part' && asm.parts[`${src.part}@${src.rev}`]?.recipe.shape === 'board') || /기판|회로|PCB|보드|board/i.test(name);
    return said && z[0] <= 12 && z[1] >= 8;
  });
  return list.sort((a, b) => Math.max(...boxSize(b.box)) - Math.max(...boxSize(a.box)))[0] || null;
}
/** 기판 위 빈자리들 (앞에서부터). 기판이 비스듬하면 빈 목록 */
export function boardPoses(asm, of, board, src, shape, max = 10) {
  const size = boxSize(board.box), k = size.indexOf(Math.min(...size)), others = solids(asm, of).filter((s) => s.id !== board.id), rest = [0, 1, 2].filter((i) => i !== k);
  const room = (s) => { const c = boxCenter(board.box), n = [0, 0, 0]; n[k] = s; c[k] = board.box[s > 0 ? k + 3 : k] + s * 0.05; return hitsAlong(others, c, n)[0]?.t ?? 1e6; };
  const s = k === 2 || room(1) >= room(-1) ? 1 : -1, n = [0, 0, 0]; n[k] = s;
  const face = board.shape.faces.filter((f) => dot(qRot(board.q, f.n), n) > 0.999).sort((a, b) => b.area - a.area)[0];
  if (!face) return [];
  const level = dot(apply(board.p, board.q, mul(face.n, face.d)), n), x = [0, 0, 0]; x[rest[0]] = 1;
  const [q] = flatPoses(src, n, x), b = boxOf(shape.bbox, [0, 0, 0], q), low = s > 0 ? b[k] : -b[k + 3], w = b[rest[0] + 3] - b[rest[0]], h = b[rest[1] + 3] - b[rest[1]], tall = b[k + 3] - b[k];
  const covers = (o) => rest.every((i) => o.box[i] <= board.box[i] + 1 && o.box[i + 3] >= board.box[i + 3] - 1); // 기판을 통째로 감싼 케이스는 겹침 검사로 본다
  const occ = others.filter((o) => !covers(o) && (s > 0 ? o.box[k] < level + tall && o.box[k + 3] > level + 0.05 : o.box[k + 3] > -level - tall && o.box[k] < -level - 0.05)).map((o) => [o.box[rest[0]], o.box[rest[1]], o.box[rest[0] + 3], o.box[rest[1] + 3]]);
  const area = [board.box[rest[0]] + 1, board.box[rest[1]] + 1, board.box[rest[0] + 3] - 1, board.box[rest[1] + 3] - 1], out = [];
  for (let i = 0; i < max; i++) {
    const at = packRect(area, occ, w, h, 0.6, false, i);
    if (!at) break;
    const p = [0, 0, 0]; p[rest[0]] = at[0] - b[rest[0]]; p[rest[1]] = at[1] - b[rest[1]]; p[k] = s * (level - low);
    out.push({ p, q, on: n, parent: board.id });
  }
  return out;
}

/** 케이스로 보이는 부품들: 올린 STEP·기본 케이스·그린 부품 가운데 큰 것 */
export function shellsOf(asm, of) {
  const list = solids(asm, of).filter((s) => ['step', 'design', 'draw'].includes(s.item.src.kind)), vol = (s) => boxSize(s.box).reduce((a, b) => a * b, 1), top = Math.max(0, ...list.map(vol));
  return list.filter((s) => vol(s) >= top * 0.2);
}
/** 케이스 속에서 놓아 볼 자리들: 낮은 데부터, 가운데부터. 옆이 세 방향 넘게 막힌 곳만 속으로 본다. over: 위에 더 비워 둘 높이 (기판에 얹을 부품) */
export function insidePoses(asm, of, src, shape, { over = 0, max = 260 } = {}) {
  const shells = shellsOf(asm, of);
  if (!shells.length) return [];
  const all = solids(asm, of).filter((s) => !isFastener(s.item)), B = boxUnion(shells.map((s) => s.box)), c = boxCenter(B), out = [], levels = new Set();
  const wide = B[3] - B[0] >= B[4] - B[1];
  for (const q of flatPoses(src).sort((a, b) => { const w = (x) => { const s = boxSize(boxOf(shape.bbox, [0, 0, 0], x)); return (s[0] >= s[1]) === wide ? 0 : 1; }; return w(a) - w(b); })) {
    const b = boxOf(shape.bbox, [0, 0, 0], q), [w, d, tall] = boxSize(b), h = tall + over, W = B[3] - B[0] - w - 1, D = B[4] - B[1] - d - 1;
    if (W < 0 || D < 0 || h > B[5] - B[2]) continue;
    const nx = Math.min(13, Math.max(1, Math.round(W / 4))) | 1, ny = Math.min(13, Math.max(1, Math.round(D / 4))) | 1, spots = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const x = c[0] + (nx > 1 ? (i / (nx - 1) - 0.5) * W : 0), y = c[1] + (ny > 1 ? (j / (ny - 1) - 0.5) * D : 0), hits = hitsAlong(all, [x, y, B[5] + 5], [0, 0, -1]);
      const gaps = hits.filter((t, m) => t.into && t.n[2] > 0.3 && t.t - (m ? hits[m - 1].t : 0) >= h + 0.15).map((t) => ({ z: t.point[2], top: hits[hits.indexOf(t) - 1]?.point[2] ?? Infinity }));
      for (const g of gaps) {
        const mid = [x, y, g.z + h / 2], shut = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]].filter((v) => hitsAlong(shells, mid, v).length).length;
        if (shut < 3 || (g.top === Infinity && g.z + h > B[5])) continue;
        spots.push({ x, y, ...g }); levels.add(Math.round(g.z * 5) / 5);
      }
    }
    // 기판처럼 넓은 부품은 바닥이 아니라 기둥 위에 앉는다: 다른 자리에서 찾은 높이도 넣어 본다
    for (const z of [...levels].sort((a, e) => a - e).slice(0, 8)) {
      const here = spots.filter((s) => s.z <= z + 0.1 && z + h <= s.top - 0.1).sort((a, e) => Math.hypot(a.x - c[0], a.y - c[1]) - Math.hypot(e.x - c[0], e.y - c[1])).slice(0, 26);
      for (const s of here) out.push({ p: [s.x - (b[0] + b[3]) / 2, s.y - (b[1] + b[4]) / 2, z + 0.02 - b[2]], q, on: [0, 0, 1], z, far: Math.hypot(s.x - c[0], s.y - c[1]) });
    }
  }
  return out.sort((a, b) => a.z - b.z || a.far - b.far).slice(0, max).map(({ p, q, on }) => ({ p, q, on, parent: null }));
}
/** 제품 오른쪽 옆 바닥에 가지런히 */
export function besidePose(asm, of, src, shape, skip = new Set()) {
  const all = solids(asm, of), core = all.filter((s) => !skip.has(s.id)), B = core.length ? boxUnion(core.map((s) => s.box)) : [0, 0, 0, 0, 0, 0], [q] = flatPoses(src), b = boxOf(shape.bbox, [0, 0, 0], q), [w, d] = boxSize(b);
  const x0 = core.length ? B[3] + 10 : 0, y0 = B[1], room = Math.max(d, 60, B[4] - B[1]);
  const at = packRect([x0, y0, x0 + 1e5, y0 + room], all.filter((s) => s.box[3] > x0).map((s) => [s.box[0], s.box[1], s.box[3], s.box[4]]), w, d, 2, true);
  return { p: [at[0] - b[0], at[1] - b[1], B[2] - b[2]], q, on: [0, 0, 1], parent: null };
}
/** 단자 입구를 기판 테두리에 맞춘 자세 네 가지 (앞·뒤·오른쪽·왼쪽 테두리 가운데) */
export function edgePoses(board, src, shape) {
  const { box } = board, c = boxCenter(box), s = seatOf(src), z = box[5];
  if (boxSize(box)[2] > 12) return [];
  return [[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0]].map((f) => {
    const q = frame(s.up, s.fwd, [0, 0, 1], f), b = boxOf(shape.bbox, [0, 0, 0], q), k = axisOf(f), p = [c[0] - (b[0] + b[3]) / 2, c[1] - (b[1] + b[4]) / 2, z - b[2]];
    p[k] = f[k] > 0 ? box[k + 3] - b[k + 3] : box[k] - b[k];
    return { p, q, on: [0, 0, 1], parent: board.id };
  });
}
const AROUND = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z]))).filter((d) => Math.hypot(...d)).map(norm); // 사방 26 방향
/** 부품을 감싸서 가리는 겉 부품들 (위·아래 케이스). 부품 가운데에서 사방으로 쏘아 맞는 것 가운데 제품만큼 넓은 것만 고른다. 밑에서 받치기만 하는 판(기판)은 뺀다 */
export function coversOf(asm, of, ids, hidden = new Set()) {
  const list = solids(asm, of).filter((s) => !hidden.has(s.id)), mine = list.filter((s) => ids.includes(s.id)), rest = list.filter((s) => !ids.includes(s.id));
  if (!mine.length || !rest.length) return [];
  const W = boxSize(boxUnion(rest.map((s) => s.box))), wide = [0, 1, 2].sort((a, b) => W[b] - W[a]).slice(0, 2);
  const skins = rest.filter((s) => ['step', 'design', 'draw'].includes(s.item.src.kind) && wide.every((k) => boxSize(s.box)[k] >= W[k] * 0.6));
  if (!skins.length) return [];
  const hull = boxUnion(skins.map((s) => s.box)), within = (c) => c.every((v, k) => v > hull[k] && v < hull[k + 3]);
  const out = new Set(), jump = Math.max(1, Math.ceil(mine.length / 24));
  for (let n = 0; n < mine.length && out.size < skins.length; n += jump) {
    const { item, box } = mine[n], up = item.on || [0, 0, 1];
    if (!within(boxCenter(box))) continue; // 겉에 붙이거나 밖에 놓은 부품은 가려지지 않는다
    for (const d of AROUND) for (const h of hitsAlong(skins.filter((s) => !out.has(s.id)), boxCenter(box), d)) if (h.id !== item.parent || dot(d, up) > -0.01) out.add(h.id);
  }
  return [...out];
}
