// 채팅·부품표·데이터시트로 받은 일을 조립에 적용한다. AI 는 무엇을 할지만 적고(base44/shared/studioChat.ts), 자리와 모양은 여기서 계산한다.
// 화면과 Node 검산이 같이 쓴다. 형상을 만드는 일(env)만 밖에서 받는다:
//   env.of(src) → 면·구멍을 찾아 둔 형상 (없으면 null) · env.load(asm) → 형상이 다 될 때까지 기다린다 · env.free(asm, item, poses) → 겹치지 않는 첫 자리 번호 (-1 없음)
//   env.build(id, design) → 케이스를 만들고 부품 목록 · env.info(src) → 그려서 고친 결과 { [피처]: { error | note } } · env.fail(src) → 형상을 못 만든 까닭 · env.team: Map(id → { name, rev, part })
import { cleanAnyParams, defaultParams, templateOf, TEMPLATES } from '../cad/catalog.js';
import { STD_PARTS } from '../cad/stdParts.js';
import { cleanRecipe, recipeColor, recipeProblems, recipeSize } from '../cad/partRecipe.js';
import { DIMS, PART_KINDS } from '../../../base44/shared/datasheet.ts';
import { SIDES } from '../../../base44/shared/studioChat.ts';
import { holdEdge, planeOfFace, cleanPlane, sizeFeats, toPlane } from '../sketch/feature.js';
import { emptySketch } from '../sketch/model.js';
import { addCircle, addFillet, addRect, addSlot } from '../sketch/tools.js';
import { flatFace } from './flat.js';
import { designItems, syncDesign, turnItem } from './importers.js';
import { QI, add, applyInv, boxCenter, boxOf, boxSize, dot, mul, qAxis, qFromTo, qInv, qRot, sub } from './math.js';
import { addItems, BLOCKS, cleanSize, copyItems, DRAWABLE, freeName, isFastener, MAX_ITEMS, moveItem, partKey, removeItem, setFeats, shapeKey, uid, updateItem, withChildren } from './model.js';
import { cleanSnapshot, isLocal, LOCAL, SIZE_FROM } from './partData.js';
import { besidePose, boardPoses, boxOfIds, edgePoses, findBoard, hitsAlong, holePose, holeSets, insidePoses, seatAt, shellsOf, sideOf, SIDE_KEYS, solids, surfaceAt } from './room.js';
import { seatOf } from './seat.js';

const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const mm = (v) => `${r2(v)}`, XYZ = ['x', 'y', 'z'];
const KO = Object.fromEntries(Object.entries(SIDES).map(([k, s]) => [k, s.ko]));
/** 받침에 맞춘 '로·으로' (숫자와 영문은 읽는 소리로) */
export const ro = (word) => {
  const c = String(word).replace(/[^가-힣0-9a-zA-Z]+$/g, '').at(-1) || '', k = c.charCodeAt(0) - 0xac00;
  return k >= 0 && k < 11172 ? (k % 28 && k % 28 !== 8 ? '으로' : '로') : /[036mnMN]/.test(c) ? '으로' : '로';
};
export const sizeText = (s) => s.map((v) => mm(v)).join(' × ');

// ── 1. 지금 조립을 AI 에게 알려 줄 만큼만
const WHAT = { std: 'standard part', block: 'block', step: 'uploaded STEP', design: 'case part', draw: 'drawn part', group: 'group' };
/** 조립 → AI 가 볼 목록. ids: 보낸 번호 → 부품 id */
export function describe(asm, of, { sel = null, hidden = new Set(), limit = 160 } = {}) {
  const num = new Map(asm.items.map((i, k) => [i.id, k + 1])), box = new Map(asm.items.map((i) => [i.id, boxOfIds(asm, of, [i.id])])), vol = (i) => (box.get(i.id) ? boxSize(box.get(i.id)).reduce((a, b) => a * b, 1) : 0);
  const rank = (i) => (i.id === sel ? 1e15 : 0) + (i.src.kind === 'group' ? 1e12 : 0) + vol(i), keep = new Set(asm.items.length > limit ? [...asm.items].sort((a, b) => rank(b) - rank(a)).slice(0, limit).map((i) => i.id) : asm.items.map((i) => i.id));
  const dids = [...new Set(asm.items.filter((i) => i.src.kind === 'design').map((i) => i.src.design))].slice(0, 4);
  let room = 200;
  const items = asm.items.filter((i) => keep.has(i.id)).map((i) => {
    const part = asm.parts[partKey(i.src)], s = of(i.src), b = box.get(i.id), size = i.src.kind === 'block' ? i.src.size : part ? recipeSize(part.recipe) : null, did = i.src.design || (i.src.kind === 'group' && asm.items.find((c) => c.parent === i.id && c.src.kind === 'design')?.src.design), holes = [];
    if (s && room > 0 && i.src.kind !== 'std') {
      const seen = new Set(), c = b && boxCenter(b);
      for (const f of s.faces) { const n = qRot(i.q, f.n), side = sideOf(n); if (side) for (const h of f.holes) if (h.hole && h.r >= 0.4 && h.r <= 30) { const p = add(qRot(i.q, h.c), i.p); holes.push([r1(h.r * 2), ...p.map(r1), SIDE_KEYS.indexOf(side), dot(sub(p, c), n) > 0 ? 0 : 1]); } }
      holes.sort((a, e) => a[5] - e[5] || e[0] - a[0]);
      const list = holes.filter((h) => { const k = `${h[0]}|${[1, 2, 3].filter((j) => j !== (h[4] < 2 ? 3 : h[4] < 4 ? 2 : 1)).map((j) => h[j]).join()}`; return !seen.has(k) && seen.add(k); }).slice(0, Math.min(10, room)).map((h) => h.slice(0, 5)); // 같은 자리의 앞뒤 구멍은 바깥쪽 하나만
      room -= list.length; holes.splice(0, holes.length, ...list);
    }
    return {
      n: num.get(i.id), name: part?.part_no && !i.name.includes(part.part_no) ? `${i.name} (${part.part_no})` : i.name, what: isLocal(i.src) ? 'unconfirmed part' : i.src.kind === 'part' ? 'team part' : WHAT[i.src.kind], box: b ? b.map(r1) : null, on: num.get(i.parent) || null, ...(size ? { size: size.map(r2) } : {}),
      flags: [hidden.has(i.id) && 'hidden', i.ghost && 'see-through', i.locked && 'locked', isFastener(i) && 'fastener'].filter(Boolean), feats: (i.src.feats || []).map((f) => `${f.name}${f.off ? ' (off)' : ''}`), holes, ...(did && dids.includes(did) ? { case: dids.indexOf(did) + 1 } : {}),
    };
  });
  const whole = boxOfIds(asm, of, asm.items.map((i) => i.id));
  return { items, total: asm.items.length, selected: num.get(sel) || null, whole: whole ? whole.map(r1) : null, cases: dids.map((d, k) => ({ n: k + 1, template: asm.designs[d].template, params: asm.designs[d].params })), ids: new Map([...num].map(([id, n]) => [String(n), id])) };
}
export const describeTeam = (team) => [...team].slice(0, 120).map(([id, t]) => ({ id, name: t.name, part_no: t.part.part_no, kind: t.part.recipe.kind, size: recipeSize(t.part.recipe).map(r2).join('x') }));

// ── 2. 넣을 부품 하나의 자료
/** 이름에 적힌 용량·전압 (배터리). 확인하지 않은 값으로 넣는다 */
export function elecIn(kind, text) {
  if (kind !== 'battery') return [];
  const c = String(text).match(/(\d+(?:[.,]\d+)?)\s*(m?)Ah\b/i), v = String(text).match(/(\d+(?:[.,]\d+)?)\s*V\b/), n = (s) => Number(s.replace(',', '.'));
  return [...(v ? [{ key: 'v_typ', v: n(v[1]), ok: false }] : []), ...(c ? [{ key: 'capacity', v: n(c[1]) * (c[2] ? 1 : 1000), ok: false }] : [])];
}
/** 조립에만 담는 부품 사본. 쓸 수 있는 치수가 없으면 null */
export function localPart({ name, maker, part_no, kind = 'other', shape = 'box', dims, from, elec, source }) {
  const key = `${uid(LOCAL.slice(0, -1))}`, part = cleanSnapshot({ name, maker, part_no, recipe: { shape, kind, dims }, elec: elec || elecIn(kind, name), from, source });
  return part && { src: { kind: 'part', part: key, rev: 1 }, name: part.name, color: recipeColor(part.recipe), part };
}
const dimsOf = (shape, s) => (shape === 'cyl' ? { d: s.x, h: s.z } : { l: s.x, w: s.y, h: s.z });
/** 작업(add·swap)에 적힌 부품 → { src, name, color, part } */
export function specOf(op, team) {
  if (op.from === 'std') return STD_PARTS[op.key] ? { src: { kind: 'std', std: op.key }, name: op.name || STD_PARTS[op.key].label } : null;
  if (op.from === 'team') { const t = team.get(op.key); return t ? { src: { kind: 'part', part: op.key, rev: t.rev }, name: t.name, color: recipeColor(t.part.recipe), part: t.part } : null; }
  const { shape, size, kind = 'other' } = op;
  // 무엇인지 모르는 모양과 기판은 치수 칸에서 바로 고치고 구멍도 뚫을 수 있는 블록으로 넣는다
  if (kind === 'other') return { src: { kind: 'block', shape, size: cleanSize(shape, [size.x, size.y, size.z]) }, name: `${op.name || BLOCKS[shape].label}${op.guess && !/어림/.test(op.name || '') ? ' (어림 크기)' : ''}`.slice(0, 60) };
  return localPart({ name: op.name || PART_KINDS[kind].label, kind, shape, dims: dimsOf(shape, size), from: op.guess ? 'guess' : null });
}

// ── 3. 조립을 고치는 손
/** 실패한 까닭을 사람에게 보일 말로 */
export class Cannot extends Error {}
const stop = (t) => { throw new Cannot(t); };
const ON_BOARD = ['module', 'sensor', 'ic', 'connector', 'led', 'switch'];
export const partSize = (part) => recipeSize(part.recipe);
const partsOf = (spec) => (spec.part ? { [partKey(spec.src)]: spec.part } : null);

class Hand {
  constructor(asm, env) { this.asm = asm; this.env = env; this.refs = new Map(); this.touched = new Set(); this.aside = new Set(); this.full = []; this.main = null; }
  item(id) { return this.asm.items.find((i) => i.id === id); }
  name(id) { return this.item(id)?.name || '부품'; }
  names(ids) { return ids.length > 3 ? `${this.name(ids[0])} 외 ${ids.length - 1}개` : ids.map((i) => this.name(i)).join(', '); }
  of = (src) => this.env.of(src);
  /** 부품을 얹을 기판. 방금 넣은 부품표의 기판이 있으면 그것부터 */
  boards() { const a = this.main && solids(this.asm, this.of, [this.main])[0], b = findBoard(this.asm, this.of); return [a, b?.id !== a?.id && b].filter(Boolean); }
  box(id) { return boxOfIds(this.asm, this.of, [id]); }
  /** AI 가 적은 번호·이름표 → 부품 id */
  ids(list = []) { return [...new Set(list.flatMap((r) => this.refs.get(String(r)) || []))].filter((id) => this.item(id)); }
  one(ref) { return this.ids([ref])[0] || null; }
  /** 위쪽 부품이 같이 움직이는 것은 뺀다 */
  roots(ids) { return ids.filter((id) => !ids.some((o) => o !== id && withChildren(this.asm.items, o).has(id))); }
  free(ids) { const l = ids.filter((id) => { for (let i = this.item(id); i; i = this.item(i.parent)) if (i.locked) return false; return true; }); if (!l.length) stop(`${this.names(ids)}: 고정되어 있어 움직이지 않았습니다`); return l; }
  async ready() { await this.env.load(this.asm); }
  shape(src, name) { return this.of(src) || stop(`${name}: 형상을 만들지 못했습니다${this.env.fail?.(src) ? ` (${this.env.fail(src)})` : ''}`); }

  put(spec, at, name = spec.name) {
    const id = uid(), parts = partsOf(spec);
    this.asm = addItems(this.asm, [{ id, name: freeName(this.asm.items, name), src: spec.src, p: at.p.map((v) => Math.round(v * 1000) / 1000), q: at.q, parent: at.parent || null, ...(at.on ? { on: at.on } : {}), ...(spec.color ? { color: spec.color } : {}) }], null, parts);
    this.touched.add(id);
    return id;
  }
  /** 자리를 정해 주지 않은 부품: 기판 위 → 케이스 속 → 제품 옆. over: 위에 비워 둘 높이 */
  async findSpot(spec, want = 'auto', over = 0) {
    const shape = this.shape(spec.src, spec.name), src = spec.src, kind = spec.part?.recipe.kind, size = boxSize(shape.bbox), long = Math.max(...size), std = src.kind === 'std' ? STD_PARTS[src.std] : null;
    const probe = { id: '__try', src, p: [0, 0, 0], q: QI, parent: null }, asm = spec.part ? { ...this.asm, parts: { ...this.asm.parts, ...partsOf(spec) } } : this.asm;
    const first = async (poses) => { if (!poses.length) return null; const i = await this.env.free(asm, probe, poses); return i < 0 ? null : poses[i]; };
    const small = std ? std.group === '전자' && long <= 16 : spec.part?.recipe.shape !== 'board' && (ON_BOARD.includes(kind) ? long <= 26 : !!kind && kind !== 'battery' && long <= 16);
    if (want === 'board' || (want === 'auto' && small)) for (const board of this.boards()) {
      if (seatOf(src).edge) { const at = await first(edgePoses(board, src, shape)); if (at) return { ...at, where: `${board.item.name} 테두리` }; }
      const at = await first(boardPoses(this.asm, this.of, board, src, shape));
      if (at) return { ...at, where: `${board.item.name} 위` };
    }
    if (want === 'board') return this.beside(spec, shape);
    const dims = [...size].sort((a, b) => a - b), hopeless = this.full.some((f) => dims.every((v, i) => v >= f[i] - 0.01)); // 이미 못 넣은 것보다 크면 찾지 않는다
    if (want !== 'beside' && !std?.fastener && !hopeless) {
      for (const up of over ? [over, 0] : [0]) { const at = await first(insidePoses(this.asm, this.of, src, shape, { over: up })); if (at) return { ...at, where: '케이스 속' }; }
      this.full.push(dims);
    }
    return this.beside(spec, shape);
  }
  beside(spec, shape) { return { ...besidePose(this.asm, this.of, spec.src, shape, this.aside), where: this.asm.items.some((i) => i.src.kind !== 'group' && !this.aside.has(i.id)) ? '제품 옆' : '바닥 위', out: this.asm.items.length > 0 }; }
  /** 구멍 묶음 하나 고르기 */
  holes(spec, targets, want = null) { const shape = this.shape(spec.src, spec.name); return holeSets(this.asm, this.of, targets, spec.src, shape, want)[0] || null; }
  /** 케이스와 기판을 통틀어 이 나사가 끝까지 들어가는 구멍 묶음 */
  anyHoles(spec, want = null) { const ids = [...shellsOf(this.asm, this.of).map((s) => s.id), ...this.boards().map((b) => b.id)].filter(Boolean), set = ids.length ? this.holes(spec, ids, want) : null; return set?.ok ? set : null; }
  holeAt(spec, hole) { return holePose(spec.src, this.shape(spec.src, spec.name), hole, solids(this.asm, this.of, [hole.id])); }
  /** 면 위에 놓을 자리 */
  seat(spec, on, op) {
    const list = solids(this.asm, this.of, [on]), side = op.side || 'top', s = surfaceAt(list, side, op.to || null, !!op.inside);
    if (!s) stop(`${this.name(on)}: ${op.inside ? '속이 빈 바닥' : KO[side]}을 찾지 못했습니다`);
    return { ...seatAt(s.hit, { shape: this.shape(spec.src, spec.name), seat: seatOf(spec.src), ...(spec.q && spec.on ? { q: spec.q, on: spec.on } : {}) }), where: `${this.name(on)} ${op.inside ? '속' : KO[side]}` };
  }
  /** 부품의 가운데를 그 점으로 */
  centre(spec, to, base = null) {
    const shape = this.shape(spec.src, spec.name), s = seatOf(spec.src), q = spec.q || (s.into ? QI : qFromTo(s.up, [0, 0, 1])), c = boxCenter(boxOf(shape.bbox, [0, 0, 0], q)), at = XYZ.map((k, i) => to[k] ?? base?.[i] ?? 0);
    return { p: sub(at, c), q, on: null, parent: null };
  }
}

// ── 4. 구멍 뚫기·살 더하기
const CUT_NAME = { circle: '구멍', rect: '네모 창', slot: '긴 구멍' };
/** 그림에 모양 하나. (u, v) 가운데, w 는 그림의 가로 */
function drawOne(sk, op, [u, v]) {
  const c = { p: [u, v] };
  if (op.shape === 'circle') return addCircle(sk, c, null, { dia: op.dia })?.sk;
  if (op.shape === 'slot' && Math.abs(op.w - op.h) > 0.05) { const wide = op.w > op.h, L = Math.abs(op.w - op.h), W = Math.min(op.w, op.h), a = wide ? [u - L / 2, v] : [u, v - L / 2], b = wide ? [u + L / 2, v] : [u, v + L / 2]; return addSlot(sk, { p: a }, { p: b, hv: wide ? 'h' : 'v' }, null, { w: W, len: L })?.sk; }
  if (op.shape === 'slot') return addCircle(sk, c, null, { dia: op.w })?.sk;
  let out = addRect(sk, c, { p: [u + op.w / 2, v + op.h / 2] }, { w: op.w, h: op.h, center: true })?.sk;
  const r = Math.min(op.r || 0, Math.min(op.w, op.h) / 2 - 0.05);
  if (out && r > 0.05) {
    const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-3; let same = null;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const at = [u + (sx * op.w) / 2, v + (sy * op.h) / 2], pid = Object.keys(out.pts).find((k) => near(out.pts[k], at)), f = pid && addFillet(out, pid, r, same);
      if (f?.sk) { same ||= f.ent || Object.keys(f.sk.ents).find((k) => !out.ents[k] && f.sk.ents[k].k === 'arc'); out = f.sk; }
    }
  }
  return out;
}
/** 겉면의 점들과 모양 → 부품에 더할 피처 목록. 벽 두께는 그 자리에서 선을 쏘아 잰다 */
export function featsFor(item, shape, op, { bbox } = {}) {
  const host = { id: item.id, item, p: item.p, q: item.q, shape, box: boxOf(shape.bbox, item.p, item.q) }, n = SIDES[op.side].n, k = [0, 1, 2].find((i) => n[i] !== 0), s = n[k];
  const across = k === 0 ? [0, 1, 0] : [1, 0, 0], up = k === 2 ? [0, 1, 0] : [0, 0, 1], groups = [], cut = op.do === 'cut';
  const hw = (op.shape === 'circle' ? op.dia : op.w) / 2, hh = (op.shape === 'circle' ? op.dia : op.h) / 2;
  for (const at of op.at) {
    const found = surfaceAt([host], op.side, at) || stop(`${item.name}: ${KO[op.side]}에서 그 자리를 찾지 못했습니다`), { hit } = found;
    const c = [...hit.point]; for (const [i, a] of XYZ.entries()) if (i !== k && at[a] !== undefined && found.off > 0) c[i] = at[a];
    // 모양 안쪽 여러 점에서 첫 벽의 두께를 잰다. 이미 뚫린 곳을 지나는 점은 뺀다
    const probe = [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9], [0.65, 0.65], [-0.65, 0.65], [0.65, -0.65], [-0.65, -0.65]].map(([a, b]) => {
      const o = add(add([...c], mul(across, a * hw)), mul(up, b * hh)); o[k] = host.box[s > 0 ? k + 3 : k] + s * 5;
      const h = hitsAlong([host], o, mul(n, -1)); return h.length > 1 && h[0].into ? { in: h[0].t - 5, out: h.find((x) => !x.into)?.t - 5, last: h.at(-1).t - 5 } : null;
    }).filter((x) => x && Number.isFinite(x.out));
    if (!probe.length) stop(`${item.name}: ${KO[op.side]}에 닿는 살이 없습니다`);
    const top = Math.min(...probe.map((x) => x.in)), first = probe[0], wall = first.out - first.in, near = probe.filter((x) => x.in - top < Math.max(3, wall * 1.5)), flat = flatFace(shape, shape.faces.indexOf(hit.face)) && dot(hit.n, n) > 0.9999;
    // 평평한 면은 그 면에, 굽거나 기운 면은 가장 튀어나온 높이의 곧은 평면에 그린다
    const level = flat ? hit.point[k] : host.box[s > 0 ? k + 3 : k] - s * (cut ? top : Math.max(...near.map((x) => x.in)));
    const deep = cut ? (op.depth === 'mm' ? (flat ? 0 : first.in - top) + op.mm : Math.max(...near.map((x) => Math.min(x.out, x.in + wall * 1.8))) - (flat ? first.in : top) + 0.3) : op.mm + (flat ? 0 : Math.max(0, Math.max(...near.map((x) => x.in)) - first.in));
    const key = `${level.toFixed(2)}|${flat}`; let g = groups.find((x) => x.key === key);
    if (!g) groups.push(g = { key, level, deep: 0, at: [], flat, hit });
    g.deep = Math.max(g.deep, deep); g.at.push(c);
  }
  return groups.map((g) => {
    const o = [0, 0, 0]; o[k] = g.level;
    const face = g.flat ? planeOfFace(g.hit.face) : null, inv = qInv(item.q), ln = qRot(inv, n), lo = applyInv(item.p, item.q, o);
    let pl = cleanPlane({ o: face ? face.o : mul(ln, dot(lo, ln)), x: qRot(inv, across), n: face ? face.n : ln });
    let sk = emptySketch();
    for (const c of g.at) { const p = [...c]; p[k] = g.level; const uv = toPlane(pl, applyInv(item.p, item.q, p)), next = drawOne(sk, op, uv); if (!next) stop('이 치수로는 그림을 만들 수 없습니다'); sk = next; }
    if (item.src.kind === 'design') pl = holdEdge(pl, bbox || shape.bbox);
    return { id: uid('f'), name: op.name || (cut ? CUT_NAME[op.shape] : '더한 살'), op: cut ? 'cut' : 'add', pl, sk, ext: cut && op.depth === 'all' ? { t: 'all', d: 10 } : { t: 'd', d: r2(Math.max(0.1, g.deep)) } };
  });
}
const shapeText = (op) => (op.shape === 'circle' ? `Ø${mm(op.dia)}` : `${mm(op.w)} × ${mm(op.h)}`);

// ── 5. 놓인 부품을 감싸는 케이스
const asPlaced = (i) => ({ src: i.src, name: i.name, q: i.q, on: i.on });
/** 부품들을 구멍 묶음의 가까운 구멍에 하나씩 */
function toHoles(h, ids, set) {
  const left = [...set.holes], done = [];
  for (const id of ids) {
    const c = boxCenter(h.box(id)), hole = left.sort((a, b) => Math.hypot(...sub(a.c, c)) - Math.hypot(...sub(b.c, c))).shift(); if (!hole) break;
    const at = h.holeAt(asPlaced(h.item(id)), hole); h.asm = moveItem(h.asm, id, at.p, at.q, { on: at.on, parent: at.parent }); h.touched.add(id); done.push(id);
  }
  return done;
}
/** 감쌀 부품: 케이스는 빼고, 부품표로 넣은 묶음은 풀어서 하나씩 (나사를 케이스 구멍에 넣으려고). 올린 STEP 묶음은 한 덩어리로 둔다 */
function looseOf(h, refs) {
  const kids = (id) => h.asm.items.filter((i) => i.parent === id), open = (id) => (h.item(id).src.kind === 'group' && !kids(id).some((i) => ['step', 'draw'].includes(i.src.kind)) ? kids(id).flatMap((i) => open(i.id)) : [id]);
  const ids = h.roots([...new Set(h.roots(h.ids(refs)).flatMap(open))]).filter((id) => h.item(id).src.kind !== 'design');
  return ids.length ? h.free(ids) : [];
}
const RAD = Math.PI / 180, POST = 3.5; // 귀퉁이 나사 기둥 반지름 (src/lib/cad/builders.js 와 같은 값)
/** 사각 케이스의 겉에서 나사 기둥 안쪽 끝까지. rc: 평면 모서리 R */
const postAt = (rc, dw, lean) => { const off = rc - dw - 1.2 - POST; return (off >= 0 ? rc - off * Math.SQRT1_2 + POST : dw + 1.2 + 2 * POST + lean) + 1; };
/** 속에 들어갈 크기 [가로, 세로, 높이] → 케이스 치수. 견본 배터리·버튼·USB 는 없이 만든다. 넉넉한 틈: g */
const WRAP = {
  box([x, y, z], p, g) {
    const H = z + 2 * p.wall + 6.5 + g, lean = H * Math.tan(p.draft * RAD), dw = p.wall / Math.cos(p.draft * RAD), side = dw + lean + 1 + g / 2, post = Math.max(side, postAt(p.corner, dw, lean)) + g / 2;
    return { height: H, width: x + 2 * (x >= y ? post : side), depth: y + 2 * (x >= y ? side : post), pcb_w: 10, pcb_d: 10 };
  },
  handheld([x, y, z], p, g) {
    const H = z + 2 * p.wall + 6.5 + g, lean = H * Math.tan(p.draft * RAD), dw = p.wall / Math.cos(p.draft * RAD), W = Math.max(25, x + 2 * (dw + lean + 1 + g / 2)), rc = Math.max(2, Math.min(W / 2 - 1, 40)), e = Math.max(0, x / 2 - (W / 2 - rc)), r = rc - dw - lean;
    return { height: H, width: W, length: y + 2 * (Math.max(postAt(rc, dw, lean), rc - Math.sqrt(Math.max(0, r * r - e * e)) + 1) + g / 2) };
  },
  cylinder([x, y, z], p, g) { const H = z + 2 * p.wall + 9 + g; return { height: H, dia: 2 * (Math.hypot(x, y) / 2 + p.wall + 1.2 + 2 * POST + H * Math.tan(p.draft * RAD) + 1.5 + g / 2), cap_h: Math.max(10, H * 0.3), outlet_d: 0, pcb_d: 10 }; },
};
const SHELL_PART = /^(upper_case|lower_case|body|cap|button_\d+)$/, OUTER = ['width', 'depth', 'height', 'length', 'dia'];
/** 이미 놓은 부품(load)을 감싸는 케이스. 사람이 정한 치수는 그대로 두고 나머지 치수만 부품에 맞춘다. 견본 기판과 배터리는 넣지 않는다 */
async function wrapCase(h, op, load, bolts) {
  const T = TEMPLATES[op.template], before = h.asm, did = uid('d'), B = boxOfIds(before, h.of, load) || stop('감쌀 부품의 형상을 아직 만들지 못했습니다'), S = boxSize(B), c = boxCenter(B), turn = op.template === 'handheld' && S[0] > S[1], need = turn ? [S[1], S[0], S[2]] : S;
  const leaves = [...new Set(load.flatMap((id) => [...withChildren(before.items, id)]))].map((id) => before.items.find((i) => i.id === id)).filter((i) => i.src.kind !== 'group' && !isFastener(i)).slice(0, 60), free = OUTER.some((k) => T.params.some((p) => p.key === k) && op.params[k] === undefined);
  let lift = null, d, err = '';
  for (const g of free ? [0, 5, 12] : [0]) {
    const base = { ...defaultParams(op.template), buttons: 0, usb: 'none', battery: 0, ...op.params }, fit = Object.fromEntries(Object.entries(WRAP[op.template](need, cleanAnyParams(op.template, base), g)).map(([k, v]) => [k, Math.ceil(v)]));
    d = { template: op.template, params: cleanAnyParams(op.template, { ...base, ...fit, ...op.params }), label: T.label };
    const parts = await h.env.build(did, d).catch((e) => { err = e?.message || '계산 실패'; return null; });
    if (!parts) continue;
    d.drop = parts.filter((p) => !SHELL_PART.test(p.id)).map((p) => p.id);
    const made = designItems(did, T.label, parts.filter((p) => SHELL_PART.test(p.id)), before.items), only = moveItem({ ...before, items: made, designs: { [did]: d } }, made[0].id, [c[0], c[1], B[2]], turn ? qAxis([0, 0, 1], 90) : QI);
    h.asm = addItems(before, only.items, { [did]: d }); await h.ready();
    // 바닥에서 조금씩 띄워 보며 모든 부품이 닿지 않는 첫 높이를 찾는다 (원통 바닥에는 리브가 있다)
    const lifts = [0.3, 1, 2, 3.5, 5.4, 8].map((v) => v + d.params.wall); let k = 0;
    for (let n = 0; n < leaves.length && k >= 0; n++) { const i = leaves[n], at = await h.env.free(only, { ...i, parent: null }, lifts.slice(k).map((v) => ({ p: add(i.p, [0, 0, v]), q: i.q }))); if (at < 0) k = -1; else if (at > 0) { k += at; n = -1; } }
    if (k >= 0) { lift = lifts[k]; break; }
  }
  if (h.asm === before) stop(`케이스를 만들지 못했습니다 (${err})`);
  for (const id of load) { const i = h.item(id); h.asm = moveItem(h.asm, id, add(i.p, [0, 0, lift ?? d.params.wall + 0.3]), i.q); h.touched.add(id); }
  const mine = h.asm.items.filter((i) => i.src.design === did).map((i) => i.id), size = boxSize(boxOfIds(h.asm, h.of, mine.filter((id) => !/^button_/.test(h.item(id).src.part)))), set = new Map(); mine.forEach((id) => h.touched.add(id));
  for (const id of bolts) { const k = shapeKey(h.item(id).src); set.set(k, [...(set.get(k) || []), id]); }
  let fixed = 0, aside = 0;
  for (const ids of set.values()) { const holes = h.holes(asPlaced(h.item(ids[0])), mine, ids.length); const done = holes?.ok ? toHoles(h, ids, holes) : []; fixed += done.length;
    for (const id of ids.filter((x) => !done.includes(x))) { const s = asPlaced(h.item(id)), at = h.beside(s, h.shape(s.src, s.name)); h.asm = moveItem(h.asm, id, at.p, at.q, { on: at.on, parent: null }); h.aside.add(id); h.touched.add(id); aside++; } // 케이스 벽에 걸리지 않게 옆으로
  }
  return `${T.label} ${sizeText(size.map(r1))} mm: ${h.names(load)}${ro(h.names(load)) === '로' ? '를' : '을'} 감싸게 만듦${lift === null ? '. 다 들어가지 않아 겹친 곳이 있습니다' : ''}${fixed ? `, 나사 ${fixed}개는 케이스 구멍에` : ''}${aside ? `. 나사 ${aside}개는 맞는 구멍이 없어 옆에 두었습니다` : ''}`;
}

// ── 6. 작업 하나씩
const WORK = {
  move(h, op) {
    const ids = h.free(h.roots(h.ids(op.ids)));
    for (const id of ids) { const i = h.item(id), b = h.box(id); if (op.to && !b) continue; const d = XYZ.map((k, a) => (op.to ? (op.to[k] === undefined ? 0 : op.to[k] - boxCenter(b)[a]) : op.by[k] || 0)); h.asm = moveItem(h.asm, id, add(i.p, d), i.q); h.touched.add(id); }
    const say = (v) => [['오른쪽', '왼쪽'], ['뒤', '앞'], ['위', '아래']].map(([a, b], i) => { const x = v[XYZ[i]]; return x ? `${x > 0 ? a : b}${ro(x > 0 ? a : b)} ${mm(Math.abs(x))} mm` : ''; }).filter(Boolean).join(', ');
    return `${h.names(ids)}: ${op.to ? '말한 자리로 옮김' : `${say(op.by) || '0 mm'} 옮김`}`;
  },
  place(h, op) {
    const ids = h.free(h.roots(h.ids(op.ids))), done = [];
    const spec = asPlaced;
    if (op.holes_of) {
      const target = h.one(op.holes_of) || stop('구멍이 있는 부품을 찾지 못했습니다'), set = h.holes(spec(h.item(ids[0])), [target], ids.length) || stop(`${h.name(target)}: 맞는 크기의 빈 구멍이 없습니다`);
      return `${h.names(toHoles(h, ids, set))}: ${h.name(target)}의 구멍에 맞춤`;
    }
    const on = h.one(op.on) || stop('놓을 부품을 찾지 못했습니다'); let where = '';
    for (const id of ids) {
      if (id === on || withChildren(h.asm.items, id).has(on)) continue;
      const i = h.item(id);
      if (i.src.kind === 'group') { const s = surfaceAt(solids(h.asm, h.of, [on]), op.side || 'top', op.to || null, !!op.inside) || stop(`${h.name(on)}: 놓을 면을 찾지 못했습니다`), b = h.box(id), c = boxCenter(b), n = SIDES[op.side || 'top'].n, k = n.findIndex((v) => v); const to = [...s.hit.point]; to[k] += (n[k] * (b[k + 3] - b[k])) / 2; h.asm = moveItem(h.asm, id, add(i.p, sub(to, c)), i.q); where = `${h.name(on)} ${op.inside ? '속' : KO[op.side || 'top']}`; } else {
        const at = h.seat(spec(i), on, op); where = at.where; h.asm = moveItem(h.asm, id, at.p, at.q, { on: at.on, parent: at.parent });
      }
      h.touched.add(id); done.push(id);
    }
    if (!done.length) stop('자기 위에는 놓을 수 없습니다');
    return `${h.names(done)}: ${where}에 놓음`;
  },
  turn(h, op) {
    const ids = h.free(h.roots(h.ids(op.ids))), ax = SIDES[{ x: 'right', y: 'back', z: 'top' }[op.axis]].n;
    for (const id of ids) { const b = h.box(id), i = h.item(id); if (!b) continue; h.asm = turnItem(h.asm, id, qAxis(ax, op.deg), boxCenter(b), i.src.kind === 'group' || seatOf(i.src).into ? null : h.of(i.src)?.V || null); h.touched.add(id); }
    return `${h.names(ids)}: ${Math.abs(op.deg)}° 돌림`;
  },
  async add(h, op) {
    const spec = specOf(op, h.env.team) || stop('넣을 부품의 크기를 알 수 없습니다'), count = op.count || 1, made = [], where = new Map();
    if (h.asm.items.length + count > MAX_ITEMS) stop(`부품은 ${MAX_ITEMS}개까지 넣을 수 있습니다`);
    await h.env.load({ ...h.asm, items: [...h.asm.items, { id: '__new', src: spec.src }], parts: { ...h.asm.parts, ...partsOf(spec) } });
    h.shape(spec.src, spec.name);
    const put = (at) => { const id = h.put(spec, at); if (at.out) h.aside.add(id); made.push(id); where.set(at.where, (where.get(at.where) || 0) + 1); };
    const bolt = spec.src.kind === 'std' && STD_PARTS[spec.src.std].fastener, auto = bolt && !op.holes_of && !op.on && !op.to ? h.anyHoles(spec, op.count || null) : null;
    if (auto) for (const hole of auto.holes.slice(0, op.count || auto.holes.length)) put({ ...h.holeAt(spec, hole), where: `${h.name(hole.id)}의 구멍` });
    if (made.length) for (let i = made.length; i < count; i++) put(h.beside(spec, h.of(spec.src)));
    else if (op.holes_of) {
      const target = h.one(op.holes_of) || stop('구멍이 있는 부품을 찾지 못했습니다'), set = h.holes(spec, [target], op.count || null);
      if (!set) stop(`${h.name(target)}: ${spec.name}에 맞는 빈 구멍이 없어 넣지 않았습니다`);
      const at = op.to, l = at ? [...set.holes].sort((a, b) => Math.hypot(...XYZ.map((k, i) => (at[k] ?? a.c[i]) - a.c[i])) - Math.hypot(...XYZ.map((k, i) => (at[k] ?? b.c[i]) - b.c[i]))) : set.holes;
      for (const hole of l.slice(0, op.count || l.length)) put({ ...h.holeAt(spec, hole), where: `${h.name(target)}의 구멍` });
    } else if (op.on && h.one(op.on)) {
      const on = h.one(op.on), first = h.seat(spec, on, op);
      put(first);
      if (count > 1) { // 같은 면에 한 줄로, 가운데 맞춤
        const b = h.box(made[0]), n = first.on, k = [0, 1, 2].filter((i) => Math.abs(n[i]) < 0.5).sort((a, e) => (h.box(on)[e + 3] - h.box(on)[e]) - (h.box(on)[a + 3] - h.box(on)[a]))[0], room = h.box(on)[k + 3] - h.box(on)[k], w = b[k + 3] - b[k], pitch = Math.max(w + 0.5, Math.min(w * 2.2, room / count));
        const c = boxCenter(b), to = Object.fromEntries(XYZ.map((x, i) => [x, c[i]]));
        h.asm = removeItem(h.asm, made.pop()); where.clear();
        for (let i = 0; i < count; i++) put(h.seat(spec, on, { ...op, to: { ...to, [XYZ[k]]: c[k] + (i - (count - 1) / 2) * pitch } }));
      }
    } else if (op.to) {
      const at = h.centre(spec, op.to, h.asm.items.length ? boxCenter(boxOfIds(h.asm, h.of, h.asm.items.map((i) => i.id)) || [0, 0, 0, 0, 0, 0]) : null), w = boxSize(boxOf(h.of(spec.src).bbox, [0, 0, 0], at.q))[0] + 1;
      for (let i = 0; i < count; i++) put({ ...at, p: add(at.p, [w * i, 0, 0]), where: '말한 자리' });
    } else for (let i = 0; i < count; i++) put(await h.findSpot(spec));
    if (op.as) h.refs.set(op.as, made);
    const rough = spec.part && SIZE_FROM[spec.part.from]?.rough, size = spec.src.kind === 'std' ? '' : ` (${sizeText(spec.src.kind === 'block' ? spec.src.size : recipeSize(spec.part.recipe))} mm${rough ? ', 어림 크기' : ''})`;
    return `${spec.name}${size} ${made.length}개: ${[...where].map(([w, n]) => (where.size > 1 ? `${w} ${n}개` : `${w}에 놓음`)).join(', ')}`;
  },
  async swap(h, op) {
    const ids = h.ids(op.ids).filter((id) => h.item(id).src.kind !== 'group'), spec = specOf(op, h.env.team) || stop('바꿀 부품의 크기를 알 수 없습니다'), before = h.names(ids);
    if (!ids.length) stop('바꿀 부품을 찾지 못했습니다');
    await h.env.load({ ...h.asm, items: [...h.asm.items, { id: '__new', src: spec.src }], parts: { ...h.asm.parts, ...partsOf(spec) } });
    const shape = h.shape(spec.src, spec.name), same = (s) => (s.kind === 'std' ? 'std' : ['block', 'part'].includes(s.kind) ? 'base' : 'free');
    for (const id of ids) {
      const i = h.item(id), old = h.box(id), { color: _, ...rest } = i;
      let { p, q } = i;
      if (same(i.src) !== same(spec.src) || same(i.src) === 'free' || seatOf(i.src).into !== seatOf(spec.src).into) { q = seatOf(spec.src).into ? QI : qFromTo(seatOf(spec.src).up, [0, 0, 1]); const b = boxOf(shape.bbox, [0, 0, 0], q), c = boxCenter(b); p = [boxCenter(old)[0] - c[0], boxCenter(old)[1] - c[1], old[2] - b[2]]; }
      h.asm = { ...h.asm, items: h.asm.items.map((x) => (x.id === id ? { ...rest, p, q, src: spec.src, name: freeName(h.asm.items.filter((y) => y.id !== id), spec.name), ...(spec.color ? { color: spec.color } : {}) } : x)), parts: { ...h.asm.parts, ...partsOf(spec) } };
      h.touched.add(id);
    }
    return `${before}: ${spec.name}${ro(spec.name)} 바꿈`;
  },
  remove(h, op) { const ids = h.ids(op.ids), text = h.names(ids); for (const id of ids) h.asm = removeItem(h.asm, id); return `${text}: 뺌`; },
  copy(h, op) {
    const ids = h.roots(h.ids(op.ids)), text = h.names(ids), made = [];
    for (const id of ids) { const r = copyItems(h.asm, id, XYZ.map((k) => op.by[k] || 0), op.count); h.asm = r.asm; made.push(...r.ids); }
    made.forEach((id) => h.touched.add(id));
    return `${text}: ${made.length}개 복사`;
  },
  show(h, op) {
    const ids = op.ids ? h.ids(op.ids) : h.asm.items.filter((i) => !i.parent).map((i) => i.id), all = !op.ids, set = (id, c) => { h.asm = updateItem(h.asm, id, c); };
    const deep = new Set(ids.flatMap((id) => (h.item(id).src.kind === 'group' ? [...withChildren(h.asm.items, id)] : [id]))), above = (id) => { for (let i = h.item(h.item(id).parent); i; i = h.item(i.parent)) if (i.src.kind === 'group' && i.hidden) set(i.id, { hidden: false }); };
    if (op.how === 'only') { for (const i of h.asm.items) if (shapeKey(i.src)) set(i.id, { hidden: !deep.has(i.id) }); for (const i of h.asm.items) if (i.src.kind === 'group') set(i.id, { hidden: false }); return `${h.names(ids)}: 이것만 보이게 함`; }
    const flag = { hide: { hidden: true, ghost: false }, show: { hidden: false }, see_through: { ghost: true, hidden: false }, solid: { ghost: false }, lock: { locked: true }, unlock: { locked: false } }[op.how];
    for (const id of all && op.how !== 'hide' ? h.asm.items.map((i) => i.id) : ids) { set(id, flag); if (op.how === 'show' || op.how === 'see_through') above(id); }
    if (op.how === 'show' || op.how === 'solid' || op.how === 'unlock') for (const id of deep) set(id, flag);
    return `${all ? '모든 부품' : h.names(ids)}: ${{ hide: '숨김', show: '보이게 함', see_through: '비치게 함', solid: '비침을 끔', lock: '고정함', unlock: '고정을 풂' }[op.how]}`;
  },
  name(h, op) { const [id] = h.ids(op.ids), was = h.name(id); h.asm = updateItem(h.asm, id, { name: op.name }); return `${was}: 이름을 '${op.name}'${ro(op.name)} 바꿈`; },
  color(h, op) { const ids = h.ids(op.ids), deep = new Set(ids.flatMap((id) => (h.item(id).src.kind === 'group' ? [...withChildren(h.asm.items, id)] : [id]))); for (const id of deep) if (shapeKey(h.item(id).src)) h.asm = updateItem(h.asm, id, { color: op.color }); return `${h.names(ids)}: 색을 바꿈`; },
  size(h, op) {
    const done = [];
    for (const id of h.ids(op.ids)) {
      const i = h.item(id), part = h.asm.parts[partKey(i.src)], made = i.src.kind === 'group' ? h.asm.items.find((c) => c.parent === id && c.src.kind !== 'group')?.src.kind : i.src.kind;
      if (i.src.kind === 'block') {
        const size = cleanSize(i.src.shape, i.src.size.map((v, k) => op.size[XYZ[k]] ?? (i.src.shape === 'cyl' && k < 2 ? op.size.x ?? op.size.y : undefined) ?? v));
        h.asm = updateItem(h.asm, id, { name: i.name.replace(' (어림 크기)', ''), src: { ...i.src, size, ...(i.src.feats ? { feats: sizeFeats(i.src.feats, i.src.size, size) } : {}) } }); done.push(`${h.name(id)} ${sizeText(size)} mm`);
      } else if (isLocal(i.src)) { const next = resizePart(part, op.size) || stop(`${i.name}: 이 크기로는 만들 수 없습니다`); if (h.asm.parts[partKey(i.src)] === part) h.asm = retype(h.asm, i.src, next); done.push(`${i.name} ${sizeText(recipeSize(next.recipe))} mm`); } else stop(`${i.name}: ${made === 'step' ? '올린 STEP 은 크기를 바꿀 수 없습니다. 구멍을 뚫거나 살을 더하는 것은 됩니다' : made === 'design' ? '케이스는 치수 이름으로 바꿔 주세요 (예: 폭을 130 으로)' : '확인된 부품이나 규격품은 크기를 바꾸지 않습니다'}`);
      h.touched.add(id);
    }
    return `크기를 바꿈: ${done.join(', ')}`;
  },
  async param(h, op) {
    const id = h.ids(op.ids)[0], own = h.item(id), did = own?.src.design || h.asm.items.find((i) => withChildren(h.asm.items, id).has(i.id) && i.src.kind === 'design')?.src.design, d = h.asm.designs[did] || stop(`${h.name(id)}: 치수로 바꿀 수 있는 케이스가 아닙니다`);
    const T = templateOf(d), next = cleanAnyParams(d.template, { ...d.params, ...op.params }, d.program), named = (k) => T?.params.find((p) => p.key === k), show = (k, v) => named(k)?.options?.find(([o]) => String(o) === String(v))?.[1] ?? `${v}${named(k)?.unit ? ` ${named(k).unit}` : ''}`;
    const keys = Object.keys(next).filter((k) => String(next[k]) !== String(d.params[k])), off = Object.keys(op.params).filter((k) => named(k) && String(next[k]) !== String(op.params[k]));
    if (!Object.keys(op.params).some(named)) stop(`${T?.label || '케이스'}: 말한 치수를 찾지 못했습니다`);
    if (!keys.length) stop(off.length ? `${named(off[0]).label}: ${named(off[0]).min}에서 ${named(off[0]).max} 사이로만 바꿀 수 있습니다` : '이미 그 치수입니다');
    const parts = await h.env.build(did, { ...d, params: next }).catch((e) => stop(`이 치수로는 케이스를 만들 수 없습니다 (${e?.message || '계산 실패'})`));
    h.asm = syncDesign({ ...h.asm, designs: { ...h.asm.designs, [did]: { ...d, params: next } } }, did, parts);
    h.asm.items.filter((i) => i.src.design === did).forEach((i) => h.touched.add(i.id));
    await h.ready();
    return `${T?.label || '케이스'}: ${keys.map((k) => `${named(k)?.label || k} ${show(k, d.params[k])} → ${show(k, next[k])}`).join(', ')}${off.length ? ` (${off.map((k) => named(k).label).join(', ')}은 넣을 수 있는 범위로 맞춤)` : ''}`;
  },
  async case(h, op) {
    const T = TEMPLATES[op.template], inside = op.ids ? looseOf(h, op.ids) : [], load = inside.filter((id) => !isFastener(h.item(id)));
    if (load.length && WRAP[op.template]) return wrapCase(h, op, load, inside.filter((id) => !load.includes(id)));
    const d = { template: op.template, params: cleanAnyParams(op.template, { ...defaultParams(op.template), ...op.params }), label: T.label }, did = uid('d');
    const parts = await h.env.build(did, d).catch((e) => stop(`케이스를 만들지 못했습니다 (${e?.message || '계산 실패'})`)), made = designItems(did, T.label, parts, h.asm.items);
    h.asm = addItems(h.asm, made, { [did]: d }); made.forEach((i) => h.touched.add(i.id));
    await h.ready();
    return `${T.label}: 새로 만듦`;
  },
  async cut(h, op) {
    let [id] = h.ids(op.ids);
    if (h.item(id)?.src.kind === 'group') id = surfaceAt(solids(h.asm, h.of, [id]).filter((s) => !isFastener(s.item)), op.side, op.at[0])?.hit.id; // 묶음이면 그 면에 있는 부품
    const it = h.item(id) || stop('고칠 부품을 찾지 못했습니다');
    if (!DRAWABLE.includes(it.src.kind)) stop(`${it.name}: ${it.src.kind === 'std' ? '규격품' : '부품'}은 모양을 바꾸지 않습니다`);
    const feats = featsFor(it, h.shape(it.src, it.name), op, { bbox: h.env.base?.(it.src) }), list = [...(it.src.feats || [])], before = h.asm;
    for (const f of feats) list.push({ ...f, name: freeName(list, f.name) });
    h.asm = setFeats(h.asm, id, list);
    await h.ready();
    const info = h.env.info?.(h.item(id).src) || {}, bad = list.slice(-feats.length).find((f) => info[f.id]?.error), broken = !h.of(h.item(id).src);
    if (bad || broken) { h.asm = before; stop(`${it.name}: ${bad ? info[bad.id].error : `모양을 만들지 못했습니다${h.env.fail?.(h.item(id).src) ? ` (${h.env.fail(h.item(id).src)})` : ''}`}`); }
    h.touched.add(id);
    const note = list.slice(-feats.length).map((f) => info[f.id]?.note).find(Boolean), k = op.at.length;
    return `${it.name} ${KO[op.side]}: ${op.do === 'cut' ? `${shapeText(op)} ${CUT_NAME[op.shape]}${k > 1 ? ` ${k}개` : ''} ${op.depth === 'mm' ? `깊이 ${mm(op.mm)} mm 파냄` : op.depth === 'all' ? '끝까지 뚫음' : '뚫음'}` : `${shapeText(op)} 높이 ${mm(op.mm)} mm 살${k > 1 ? ` ${k}곳` : ''} 더함`}${note ? ` (${note})` : ''}`;
  },
  boss: (h, op) => WORK.cut(h, op),
  async feature(h, op) {
    const it = h.item(h.ids(op.ids)[0]), list = it?.src.feats || [], f = list.find((x) => x.name === op.name) || list.find((x) => x.name.includes(op.name) || op.name.includes(x.name)) || stop(`${it?.name || '부품'}: '${op.name}' 모양을 찾지 못했습니다`);
    const next = op.how === 'remove' ? list.filter((x) => x !== f) : list.map((x) => { if (x !== f) return x; const { off, ...y } = x; return op.how === 'off' ? { ...y, off: true } : y; });
    h.asm = it.src.kind === 'draw' && !next.length ? removeItem(h.asm, it.id) : setFeats(h.asm, it.id, next);
    await h.ready(); if (h.item(it.id)) h.touched.add(it.id);
    return `${it.name}: '${f.name}' ${{ remove: '지움', off: '꺼 둠', on: '다시 켬' }[op.how]}`;
  },
};

/** 조립에만 담은 부품의 사본을 바꾼다 (같은 부품은 모두). 판을 올려 새 모양을 만든다 */
export function retype(asm, src, part, to = null) {
  const next = to || { ...src, rev: src.rev + 1 }, key = partKey(src);
  return { ...asm, items: asm.items.map((i) => (partKey(i.src) === key ? { ...i, src: next, ...(i.color === recipeColor(asm.parts[key].recipe) ? { color: recipeColor(part.recipe) } : {}) } : i)), parts: { ...asm.parts, [partKey(next)]: part } };
}
/** 확인 안 된 부품의 겉 크기 바꾸기. 사람이 적은 크기이므로 어림 표시를 뗀다 */
export function resizePart(part, size) {
  const { from: _, ...rest } = part, cyl = part.recipe.shape === 'cyl', d = part.recipe.dims, put = Object.fromEntries(Object.entries(cyl ? { d: size.x ?? size.y, h: size.z } : { l: size.x, w: size.y, h: size.z }).filter(([, v]) => v > 0));
  const full = cleanRecipe({ ...part.recipe, dims: { ...d, ...put } }), plain = cleanRecipe({ ...part.recipe, dims: Object.fromEntries((cyl ? ['d', 'h'] : ['l', 'w', 'h']).map((k) => [k, put[k] ?? d[k]])) });
  const recipe = [full, plain].find((r) => !recipeProblems(r).length);
  return recipe ? { ...rest, recipe } : null;
}

/**
 * 작업 목록을 차례로 적용한다. 하나가 안 되어도 나머지는 한다
 * @param refs AI 에게 알려 준 번호 → 부품 id (describe 의 ids)
 * @returns { asm, done: [글], failed: [글], ids: 바뀐 부품, view: 화면만 바꾸는 일, undo }
 */
export async function runOps(asm, ops, env, refs) {
  const h = new Hand(asm, env), done = [], failed = [], view = {};
  for (const [k, id] of refs) h.refs.set(k, [id]);
  await h.ready();
  if (ops.some((o) => o.do === 'undo')) return { asm, done: [], failed: [], ids: [], view, undo: true };
  for (const op of ops) {
    if (op.do === 'view') { const { do: _, ids, ...v } = op; Object.assign(view, v, ids ? { ids: h.ids(ids) } : {}); continue; }
    if (op.ids && !h.ids(op.ids).length) { failed.push('말한 부품을 찾지 못했습니다'); continue; }
    try { done.push(await WORK[op.do](h, op)); await h.ready(); } catch (e) { if (!(e instanceof Cannot)) console.error('studio chat', op.do, e); failed.push(e instanceof Cannot ? e.message : `${e?.message && /[가-힣]/.test(e.message) ? e.message : '계산하지 못해 건너뛴 일이 있습니다'}`); }
  }
  if (view.ids?.length === 0) delete view.ids;
  return { asm: h.asm, done, failed, ids: [...h.touched].filter((id) => h.item(id)), view, undo: false };
}

// ── 7. 부품표 → 부품
export const MAX_ROW = 60, MAX_FILE = 250;
const byArea = (a, b) => b.area - a.area;
/**
 * 읽은 부품표를 조립에 넣는다
 * @param file { name, parts } parts: cleanFile 이 준 줄
 * @returns { asm, rows: [{ ...줄, placed, ids, size, from, where, note }], ids, made: 넣은 개수, board: 새로 만든 기판 이름 | null }
 */
export async function placeParts(asm, file, env, onStep = () => {}) {
  const h = new Hand(asm, env), rows = file.parts.map((p) => ({ ...p, placed: 0, ids: [], where: '', note: '' })), todo = [];
  let left = Math.min(MAX_FILE, MAX_ITEMS - 2 - asm.items.length);
  for (const r of rows) {
    if (r.use === 'skip') { r.note = r.why || '제품 속 부품이 아님'; continue; }
    if (r.use === 'have') { r.note = '이미 도면에 있음'; continue; }
    const board = r.use === 'add' && (r.shape === 'board') && r.kind === 'other';
    const spec = r.use !== 'add' ? specOf({ from: r.use, key: r.key, ...(r.use === 'std' ? { name: STD_PARTS[r.key]?.label } : {}) }, env.team) : board ? { src: { kind: 'block', shape: 'board', size: cleanSize('board', [r.dims.l, r.dims.w, r.dims.h]) }, name: `${r.name}${r.from === 'guess' ? ' (어림 크기)' : ''}` } : localPart({ name: r.name, maker: r.maker, part_no: r.part_no, kind: r.kind, shape: r.shape, dims: r.dims, from: r.from, elec: elecIn(r.kind, `${r.name} ${r.part_no}`) });
    if (!spec) { r.use = 'skip'; r.note = '이 크기로는 모양을 만들 수 없음'; continue; }
    const n = Math.max(0, Math.min(r.qty, MAX_ROW, left)); left -= n;
    if (n < r.qty) r.note = n ? `${r.qty}개 가운데 ${n}개만 넣음` : '부품이 너무 많아 넣지 않음';
    const size = spec.src.kind === 'std' ? STD_PARTS[spec.src.std].size : spec.src.kind === 'block' ? spec.src.size : recipeSize(spec.part.recipe);
    r.size = size; r.from = spec.src.kind === 'std' || r.use === 'team' ? null : r.from;
    if (n) todo.push({ r, spec, n, area: size[0] * size[1], board: board || (spec.part?.recipe.shape === 'board'), bolt: spec.src.kind === 'std' && STD_PARTS[spec.src.std].fastener, want: file.parts[rows.indexOf(r)].where });
  }
  onStep('부품 모양 만드는 중');
  await env.load({ ...asm, items: [...asm.items, ...todo.map((t, i) => ({ id: `__${i}`, src: t.spec.src }))], parts: { ...asm.parts, ...Object.assign({}, ...todo.map((t) => partsOf(t.spec))) } });
  let made = 0, newBoard = null;
  const total = todo.reduce((n, t) => n + t.n, 0), group = uid('g');
  const place = async (t, at) => { const id = h.put(t.spec, at); if (at.out) { h.aside.add(id); h.asm = updateItem(h.asm, id, { parent: group }); } t.r.ids.push(id); t.r.placed++; t.r.spots = { ...t.r.spots, [at.where]: (t.r.spots?.[at.where] || 0) + 1 }; made++; if (made % 10 === 0) onStep(`부품 놓는 중 ${made}/${total}`); };
  const base = (items) => ({ ...h.asm, items });
  h.asm = base([...h.asm.items, { id: group, name: freeName(h.asm.items, `${file.name.replace(/\.[^.]+$/, '').slice(0, 40)} (자리 정할 부품)`), src: { kind: 'group' }, p: [0, 0, 0], q: [...QI], parent: null }]);
  const run = async (t, want) => { try { h.shape(t.spec.src, t.spec.name); for (let i = 0; i < t.n; i++) await place(t, await h.findSpot(t.spec, want)); } catch (e) { t.r.note = e instanceof Cannot ? '모양을 만들지 못함' : '놓지 못함'; if (!(e instanceof Cannot)) console.error('placeParts', e); } };
  // 속에 드는 큰 부품(배터리)과 기판부터. 어느 쪽을 먼저 넣느냐에 따라 자리가 나기도 하므로 둘 다 해 보고 더 많이 들어간 쪽을 쓴다
  const small = todo.filter((t) => !t.board && !t.bolt && t.want === 'board').sort(byArea), over = Math.min(12, Math.max(0, ...small.map((t) => t.r.size[2])));
  const big = todo.filter((x) => !x.board && !x.bolt && x.want === 'inside').sort(byArea), boards = todo.filter((x) => x.board).sort(byArea);
  if (small.length >= 3 && !boards.length && !h.boards().length) {
    // 기판이 없는데 기판에 얹을 부품이 많다: 넉넉한 어림 기판을 만들어 그 위에 놓는다
    const area = small.reduce((s, t) => s + (t.r.size[0] + 1.2) * (t.r.size[1] + 1.2) * t.n, 0) * 1.5, shells = shellsOf(h.asm, h.of), S = shells.length ? boxSize(boxOfIds(h.asm, h.of, shells.map((x) => x.id))) : null;
    let w = Math.max(20, Math.sqrt(area * 1.5)), d = Math.max(15, area / w); if (S && S[1] > S[0]) [w, d] = [d, w]; if (S) { w = Math.min(w, Math.max(10, S[0] - 8)); d = Math.min(d, Math.max(10, S[1] - 8)); }
    const size = cleanSize('board', [Math.ceil(w), Math.ceil(d), 1.6]), t = { r: { ids: [], placed: 0, size, own: true }, spec: { src: { kind: 'block', shape: 'board', size }, name: '기판 (어림 크기)' }, n: 1, area: size[0] * size[1], board: true };
    await env.load(base([...h.asm.items, { id: '__board', src: t.spec.src }])); boards.push(t);
  }
  const plan = async (order) => {
    const keep = h.asm, got = []; h.full = [];
    for (const t of order) try { for (let i = 0; i < t.n; i++) { const at = await h.findSpot(t.spec, 'inside', t.board ? over : 0); h.put(t.spec, at); got.push([t, at]); } } catch (e) { t.r.note = e instanceof Cannot ? '모양을 만들지 못함' : '놓지 못함'; if (!(e instanceof Cannot)) console.error('placeParts', e); }
    h.asm = keep; return got;
  };
  const inside = (l) => l.filter(([, at]) => !at.out).length;
  if (big.length || boards.length) {
    onStep('큰 부품 자리 찾는 중');
    let best = await plan([...big, ...boards]);
    if (big.length && boards.length && inside(best) < best.length && shellsOf(h.asm, h.of).length) { const other = await plan([...boards, ...big]); if (inside(other) > inside(best)) best = other; }
    // 못 넣은 부품은 하나씩 다시 나란히 놓는다 (시험 삼아 놓은 자리끼리 겹치지 않게)
    for (const [t, at] of best) { await place(t, at.out ? h.beside(t.spec, h.of(t.spec.src)) : at); if (t.board) h.main ||= t.r.ids[0]; if (t.r.own) newBoard = h.name(t.r.ids[0]); }
  }
  for (const t of todo.filter((x) => x.bolt)) {
    let n = t.n;
    try { for (const hole of h.anyHoles(t.spec, t.n)?.holes.slice(0, n) || []) { await place(t, { ...h.holeAt(t.spec, hole), where: `${h.name(hole.id)}의 구멍` }); n--; } } catch { /* 맞는 구멍이 없으면 옆에 둔다 */ }
    for (; n > 0; n--) await place(t, h.beside(t.spec, h.of(t.spec.src)));
  }
  for (const t of small) await run(t, 'board');
  for (const t of todo.filter((x) => !x.board && !x.bolt && !['board', 'inside'].includes(x.want)).sort(byArea)) await run(t, 'beside');
  if (!h.asm.items.some((i) => i.parent === group)) h.asm = base(h.asm.items.filter((i) => i.id !== group));
  for (const r of rows) r.where = Object.entries(r.spots || {}).map(([w, n], _, l) => (l.length > 1 ? `${w} ${n}개` : w)).join(', ');
  return { asm: made || newBoard ? h.asm : asm, rows, ids: [...h.touched].filter((id) => h.item(id)), made, board: newBoard };
}

// ── 8. 데이터시트 → 부품
const EXTRA = [['pin', /^pin_/], ['hole', /^hole_/], ['flange', /^fl_/], ['top', /^(top_|total_h)/], ['comp', /^comp_/]];
/**
 * 두 번 읽은 결과(mergeReads) → 조립에 넣을 부품 사본. 두 값이 다르면 앞의 값을 쓰고 고를 수 있게 남긴다
 * @returns { part, choices: [{ key, label, options: [숫자] }], left: 빼고 만든 부분, missing: 없는 치수 이름 }
 */
export function partFromRead(read, source = null, picked = {}) {
  const value = (k, m) => picked[k] ?? m.options[0].v, dims = Object.fromEntries(Object.entries(read.dims).map(([k, m]) => [k, value(k, m)])), label = (k) => DIMS.find((d) => d.key === k).label;
  const choices = Object.entries(read.dims).filter(([k, m]) => m.state === 'differ' && picked[k] === undefined).map(([key, m]) => ({ key, label: label(key), options: m.options.map((o) => o.v) }));
  let recipe = cleanRecipe({ shape: read.shape, kind: read.kind, dome: read.dome, fl_at: read.flange_at, dims }), left = [];
  const groups = { pin: '핀', hole: '나사 구멍', flange: '턱', top: '윗부분', comp: '아랫면 부품' };
  // 윗부분이나 핀 치수가 모자라면 그 부분만 빼고 본체는 만든다
  for (let i = 0; i < 6; i++) {
    const bad = recipeProblems(recipe).find((p) => p.keys.some((k) => EXTRA.some(([, re]) => re.test(k)))), g = bad && EXTRA.find(([, re]) => bad.keys.some((k) => re.test(k)));
    if (!g) break;
    left.push(groups[g[0]]); recipe = cleanRecipe({ ...recipe, dims: Object.fromEntries(Object.entries(recipe.dims).filter(([k]) => !g[1].test(k))) });
  }
  if (recipe.dims.h === undefined && dims.total_h && recipe.shape !== 'board') recipe = cleanRecipe({ ...recipe, dims: { ...recipe.dims, h: dims.total_h } });
  const missing = recipeProblems(recipe).flatMap((p) => p.keys).map(label), elec = Object.entries(read.elec).map(([key, m]) => ({ key, v: m.options[0].v, ok: false, page: m.options[0].page, cond: m.options[0].cond, bound: m.options[0].bound }));
  const page = Object.values(read.dims).find((m) => m.options[0].page)?.options[0].page;
  return { part: missing.length ? null : cleanSnapshot({ name: read.name || read.model, maker: read.maker, part_no: read.model, recipe, elec, from: 'sheet', source: source ? { ...source, page } : null }), choices, left: [...new Set(left)], missing: [...new Set(missing)] };
}
const plain = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9가-힣]/g, '');
/** 데이터시트 부품을 넣는다. 같은 품번의 확인 안 된 부품이 이미 있으면 그 자리에서 새 치수로 바꾼다 */
export async function placeSheet(asm, part, env) {
  const h = new Hand(asm, env), no = plain(part.part_no), old = no.length >= 3 && asm.items.find((i) => isLocal(i.src) && plain(asm.parts[partKey(i.src)]?.part_no) === no);
  if (old) {
    const ids = asm.items.filter((i) => i.src.part === old.src.part).map((i) => i.id), next = retype(asm, old.src, part);
    await env.load(next); h.asm = next; h.shape(next.items.find((i) => i.id === old.id).src, part.name);
    return { asm: next, ids, where: '', same: ids.length };
  }
  const spec = { src: { kind: 'part', part: uid(LOCAL.slice(0, -1)), rev: 1 }, name: part.name, color: recipeColor(part.recipe), part };
  await env.load({ ...asm, items: [...asm.items, { id: '__new', src: spec.src }], parts: { ...asm.parts, ...partsOf(spec) } });
  const at = await h.findSpot(spec), id = h.put(spec, at);
  return { asm: h.asm, ids: [id], where: at.where, same: 0 };
}
/** 되돌리라는 짧은 말. 이런 말은 AI 를 부르지 않고 바로 한다 */
export const wantsUndo = (t) => /^(방금|바로|아까|이전|마지막|다시|그거|이거|한\s*것|것|거|한|전|으로|로|을|를|꺼|전에|\s)*(되돌려|되돌리|취소|원래대로|실행\s*취소|undo)(\s*(줘|해\s*줘|해|주세요|해\s*주세요|기|놔|놔\s*줘|요))?[.!~\s]*$/i.test(String(t).trim()) && String(t).trim().length <= 24;
