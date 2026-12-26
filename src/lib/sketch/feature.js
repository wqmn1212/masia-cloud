// 그린 모양(피처) 하나: 면 위의 그림 + 두께 주기(더하기) 또는 파내기. 부품의 src.feats 에 차례로 담는다. 원본 형상은 고치지 않는다.
// { id, name, op: 'add'|'cut', off?, pl: { o, x, n }, sk, ext: { t: 'd'|'mid'|'all', d, rev?, deg? }, rep?: { nx, dx, ny, dy }, under? }
//   pl: 부품 좌표의 평면. 그림의 (u, v) = o + u·x + v·(n × x),  n 은 살 바깥쪽
//   pl.edge: [축, -1|1, 거리]  치수를 바꿀 수 있는 기본 케이스에 그렸을 때, 부품의 어느 끝에서 얼마 떨어졌는지. 케이스가 커지면 그 끝을 따라간다
//   ext.t: d 두께 · mid 양쪽으로 반씩 · all 끝까지 뚫기.  rev: 반대쪽으로.  deg: 빼기 구배(도)
//   under: 따라 그릴 때 깔아 둔 도면 { file, page, s, rot, at, op }
import { add, cross, dot, mul, norm, sub } from '../assembly/math.js';
import { cleanSketch, dist2 } from './model.js';
import { findRegions, profileOf } from './regions.js';

export const MAX_FEATS = 80, MAX_REP = 400;
const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const vec = (v) => (Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(Number(x))) ? v.map(Number) : null);
const r6 = (v) => Math.round(v * 1e6) / 1e6;

/** 평면 정리: x 는 n 과 직각으로 */
export function cleanPlane(raw) {
  const o = vec(raw?.o), n0 = vec(raw?.n), x0 = vec(raw?.x);
  if (!o || !n0 || !x0 || Math.hypot(...n0) < 1e-6) return null;
  const n = norm(n0), x = sub(x0, mul(n, dot(x0, n)));
  if (Math.hypot(...x) < 1e-6) return null;
  const e = raw.edge, edge = Array.isArray(e) && [0, 1, 2].includes(e[0]) && Math.abs(e[1]) === 1 && Number.isFinite(e[2]) ? { edge: [e[0], e[1], r6(e[2])] } : {};
  return { o: o.map(r6), x: norm(x).map(r6), n: n.map(r6), ...edge };
}
export const yOf = (pl) => cross(pl.n, pl.x);
export const toPlane = (pl, p) => { const d = sub(p, pl.o); return [dot(d, pl.x), dot(d, yOf(pl))]; };
export const fromPlane = (pl, q, h = 0) => add(add(add(pl.o, mul(pl.x, q[0])), mul(yOf(pl), q[1])), mul(pl.n, h));
/** 면(부품 좌표) → 그릴 평면. (u, v) 가 면의 가로·세로와 같다 */
export const planeOfFace = (f) => cleanPlane({ o: mul(f.n, f.d / dot(f.n, f.n)), x: f.x, n: f.n });

export function cleanFeat(raw) {
  const pl = cleanPlane(raw?.pl);
  if (!pl || !raw?.id) return null;
  const e = raw.ext || {}, op = raw.op === 'cut' ? 'cut' : 'add', t = e.t === 'mid' ? 'mid' : e.t === 'all' && op === 'cut' ? 'all' : 'd', deg = num(e.deg, 0, 0, 30);
  const rep = raw.rep && { nx: Math.round(num(raw.rep.nx, 1, 1, 100)), dx: num(raw.rep.dx, 10, -1000, 1000), ny: Math.round(num(raw.rep.ny, 1, 1, 100)), dy: num(raw.rep.dy, 10, -1000, 1000) };
  const u = raw.under;
  return {
    id: String(raw.id).slice(0, 40), name: String(raw.name || '').trim().slice(0, 40) || (op === 'cut' ? '파낸 곳' : '더한 살'), op, ...(raw.off ? { off: true } : {}), pl, sk: cleanSketch(raw.sk),
    ext: { t, d: num(e.d, 2, 0.05, 2000), ...(e.rev ? { rev: true } : {}), ...(deg ? { deg } : {}) },
    ...(rep && rep.nx * rep.ny > 1 && rep.nx * rep.ny <= MAX_REP ? { rep } : {}),
    ...(u?.file ? { under: { file: String(u.file), page: Math.max(1, Math.round(num(u.page, 1, 1, 9999))), s: num(u.s, 1, 1e-5, 1e4), rot: num(u.rot, 0, -360, 360), at: Array.isArray(u.at) && u.at.length === 2 ? u.at.map((v) => num(v, 0, -1e5, 1e5)) : [0, 0], op: num(u.op, 0.5, 0.05, 1) } } : {}),
  };
}
export const cleanFeats = (list) => { const ids = new Set(); return (Array.isArray(list) ? list : []).map(cleanFeat).filter((f) => f && !ids.has(f.id) && ids.add(f.id)).slice(0, MAX_FEATS); };

/** 치수로 만든 부품의 크기를 바꾸면 그 면에 그린 것도 면을 따라간다 */
export function sizeFeats(feats, from, to) {
  const lo = (s) => [-s[0] / 2, -s[1] / 2, 0], hi = (s) => [s[0] / 2, s[1] / 2, s[2]];
  return feats.map((f) => {
    const k = f.pl.n.findIndex((v) => Math.abs(v) > 0.9999);
    if (k < 0) return f;
    const at = f.pl.o[k], side = Math.abs(at - hi(from)[k]) < 0.01 ? hi : Math.abs(at - lo(from)[k]) < 0.01 ? lo : null;
    return side ? { ...f, pl: { ...f.pl, o: f.pl.o.map((v, i) => (i === k ? r6(side(to)[k]) : v)) } } : f;
  });
}

/** 축에 나란한 평면이 부품의 어느 끝에 가까운지 적어 둔다. bbox: [x0, y0, z0, x1, y1, z1] */
export function holdEdge(pl, bbox) {
  const { edge: _, ...rest } = pl, k = pl.n.findIndex((v) => Math.abs(v) > 0.9999);
  if (k < 0 || !bbox) return rest;
  const lo = pl.o[k] - bbox[k], hi = pl.o[k] - bbox[k + 3], s = Math.abs(hi) <= Math.abs(lo) ? 1 : -1;
  return { ...rest, edge: [k, s, r6(s > 0 ? hi : lo)] };
}
/** 기본 케이스의 치수가 바뀐 뒤 그린 면을 새 끝에 맞춘다. 바뀔 것이 없으면 받은 것을 그대로 돌려준다 */
export function seatFeats(feats, bbox) {
  let moved = false;
  const out = (feats || []).map((f) => {
    const e = f.pl.edge; if (!e || !bbox) return f;
    const at = r6(bbox[e[0] + (e[1] > 0 ? 3 : 0)] + e[2]);
    if (Math.abs(at - f.pl.o[e[0]]) < 2e-3) return f;
    moved = true; return { ...f, pl: { ...f.pl, o: f.pl.o.map((v, i) => (i === e[0] ? at : v)) } };
  });
  return moved ? out : feats;
}

const keys = new WeakMap();
/** 형상에 영향을 주는 값만 모은 짧은 열쇠. 이름·치수 글자 자리·깔아 둔 도면은 넣지 않는다 */
export function featsKey(feats) {
  if (!feats?.length) return '';
  if (keys.has(feats)) return keys.get(feats);
  const live = feats.filter((f) => !f.off).map((f) => [f.op, f.pl.o, f.pl.x, f.pl.n, f.ext, f.rep || 0, f.sk.pts, Object.entries(f.sk.ents).filter(([, e]) => !e.aux), f.sk.flip]);
  let k = '';
  if (live.length) { // cyrb53
    const s = JSON.stringify(live); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    k = (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + live.length.toString(36);
  }
  keys.set(feats, k);
  return k;
}

/** 두께 방향의 시작과 끝 (평면에서 바깥쪽이 +). reach: 끝까지 뚫을 때의 길이 */
export function spanOf(f, reach = 1000) {
  const { t, d, rev } = f.ext;
  if (t === 'mid') return [-d / 2, d / 2];
  const out = (f.op === 'add') !== !!rev, l = t === 'all' ? reach : d;
  return out ? [0, l] : [0, -l];
}
export const repsOf = (f) => { const r = f.rep; if (!r) return [[0, 0]]; const out = []; for (let j = 0; j < r.ny; j++) for (let i = 0; i < r.nx; i++) out.push([i * r.dx, j * r.dy]); return out; };

/** 그림이 두께를 줄 수 있는 상태인지. 문제가 있으면 말로 */
export function sketchProblem(sk) {
  if (!Object.values(sk.ents).some((e) => !e.aux)) return '아직 그린 것이 없습니다';
  const { regions, open } = findRegions(sk);
  if (!regions.length) return open.length ? `선이 끊긴 곳이 ${open.length}곳 있습니다. 끝점을 이어 닫힌 모양으로 만드세요` : '닫힌 모양이 없습니다';
  return regions.some((r) => r.on) ? '' : '칠한 칸이 없습니다. 두께를 줄 칸을 누르세요';
}

// ── 3D 엔진(replicad)에서
const MSG = { empty: '닫힌 모양이 없습니다', miss: '부품에 닿지 않아 떨어진 조각이 되었습니다', none: '파낼 살이 없습니다', gone: '부품이 다 없어져서 이 모양은 뺐습니다', split: '부품이 여러 조각으로 나뉘었습니다', fail: '이 치수로는 만들 수 없습니다. 치수를 조금 바꿔 보세요', draft: '이 모양에는 구배를 줄 수 없어 곧게 만들었습니다', first: '먼저 살을 더해야 파낼 수 있습니다' };

function drawLoop(R, l) {
  if (l.circle) return R.drawCircle(l.circle.r).translate(l.circle.c[0], l.circle.c[1]);
  const pen = R.draw(l.from);
  l.to.forEach((s, i) => { const last = i === l.to.length - 1, p = last ? l.from : s.p; if (s.m) pen.threePointsArcTo(p, s.m); else if (!last || dist2(l.to[i - 1]?.p || l.from, l.from) > 1e-7) pen.lineTo(p); });
  return pen.close();
}
/** 옆면에 구배: 두께 방향으로 갈수록 살이 얇아지고 구멍은 넓어진다 (금형에서 빠지는 방향) */
function drafted(R, solid, pl, dir, deg) {
  const oc = R.getOC(), n = mul(pl.n, dir), made = new oc.BRepOffsetAPI_DraftAngle(solid.wrapped);
  const d = new oc.gp_Dir(n[0], n[1], n[2]), p = new oc.gp_Pnt(...pl.o), base = new oc.gp_Pln(p, d);
  let k = 0;
  for (const f of solid.faces) {
    const v = f.normalAt(), a = Math.abs(v.x * n[0] + v.y * n[1] + v.z * n[2]);
    if (a > 0.01) continue;
    made.Add(f.wrapped, d, (deg * Math.PI) / 180, base, true);
    if (!made.AddDone()) throw new Error('draft');
    k++;
  }
  if (!k) return solid;
  made.Build(new oc.Message_ProgressRange());
  if (!made.IsDone()) throw new Error('draft');
  return R.cast(made.Shape());
}
const vol = (R, s) => { try { return R.measureVolume(s); } catch { return 0; } };
const bits = (s) => (s.solids?.length ?? 1);

/** 피처의 덩어리 (자르거나 붙일 도구) */
export function toolOf(R, f, reach) {
  const list = profileOf(findRegions(f.sk).regions);
  if (!list.length) return null;
  const [a, b] = spanOf(f, reach), dir = b >= a ? 1 : -1, notes = [], y = yOf(f.pl), solids = [];
  const base = a ? { ...f.pl, o: add(f.pl.o, mul(f.pl.n, a)) } : f.pl;
  for (const pr of list) {
    let d = drawLoop(R, pr.outer);
    for (const h of pr.holes) d = d.cut(drawLoop(R, h));
    let s = d.sketchOnPlane(new R.Plane(base.o, base.x, base.n)).extrude(b - a);
    if (f.ext.deg) {
      try {
        const v0 = vol(R, s), t = drafted(R, s, base, dir, f.ext.deg), v1 = vol(R, t);
        if (!(v1 > 0) || v1 > v0 * 1.0001) throw new Error('draft');
        s = t;
      } catch { notes.push(MSG.draft); }
    }
    solids.push(s);
  }
  const reps = repsOf(f), all = reps.flatMap(([i, j]) => (i || j ? solids.map((s) => s.clone().translate(add(mul(f.pl.x, i), mul(y, j)))) : solids));
  if (all.length === 1) return { shape: all[0], notes };
  // 서로 떨어져 있으면 묶고, 겹치면 하나로 붙인다
  const bb = all.map((s) => s.boundingBox.bounds.flat()), hit = bb.some((p, i) => bb.slice(i + 1).some((q) => p[0] < q[3] && q[0] < p[3] && p[1] < q[4] && q[1] < p[4] && p[2] < q[5] && q[2] < p[5]));
  return { shape: !hit || solids.length === all.length ? R.makeCompound(all) : all.reduce((m, s) => m.fuse(s)), notes };
}

/**
 * 형상에 피처를 차례로 더하고 뺀다. 안 되는 피처는 건너뛰고 까닭을 남긴다
 * @returns {{ shape, info: { [피처]: { note } | { error } } }}
 */
export function applyFeats(R, base, feats, info = {}) {
  let cur = base;
  for (const f of feats) {
    if (f.off) continue;
    try {
      const [p, q] = cur ? cur.boundingBox.bounds : [[0, 0, 0], [0, 0, 0]], reach = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) + Math.abs(dot(sub(f.pl.o, p), f.pl.n)) + 10;
      if (!cur && f.op === 'cut') { info[f.id] = { error: MSG.first }; continue; }
      const t = toolOf(R, f, reach);
      if (!t) { info[f.id] = { error: MSG.empty }; continue; }
      if (!cur) { cur = t.shape; if (t.notes.length) info[f.id] = { note: t.notes[0] }; continue; }
      const v0 = vol(R, cur), n0 = bits(cur), next = f.op === 'cut' ? cur.cut(t.shape) : cur.fuse(t.shape), v1 = vol(R, next), n1 = bits(next);
      if (!(v1 > 1e-6)) { info[f.id] = { error: f.op === 'cut' ? MSG.gone : MSG.fail }; continue; }
      if (f.op === 'add' && v1 < v0 * 0.999) { info[f.id] = { error: MSG.fail }; continue; }
      if (f.op === 'cut' && v0 - v1 < 1e-6 * Math.max(1, v0)) { info[f.id] = { error: MSG.none }; continue; }
      const note = t.notes[0] || (n1 > n0 ? (f.op === 'cut' ? MSG.split : MSG.miss) : '');
      if (note) info[f.id] = { note };
      cur = next;
    } catch (e) { info[f.id] = { error: MSG.fail }; if (typeof e !== 'number') console.warn('applyFeats', e?.message || e); }
  }
  return { shape: cur, info };
}
