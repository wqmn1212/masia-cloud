// 다른 곳에서 만든 형상을 조립 부품으로 바꾸기: 올린 STEP, 저장된 3D 설계(복사), 기본 케이스
import { STD_PARTS, cleanStd } from '../cad/stdParts.js';
import { QI, add, apply, dot, mul, qAxis, qRot, sub } from './math.js';
import { uid, freeName, addItems, copyItems, moveItem, rotateItem } from './model.js';
import { seatFeats } from '../sketch/feature.js';

const base = (name) => String(name || '').replace(/\.(stp|step|stl)$/i, '').slice(0, 60);

/** STEP 파일 하나 → 묶음 + 부품. 부품이 하나뿐이면 묶음 없이 */
export function stepItems(file, parts, items = []) {
  const one = parts.length === 1, gid = uid('g');
  const group = { id: gid, name: freeName(items, base(file.name) || 'STEP'), src: { kind: 'group', file: file.id }, p: [0, 0, 0], q: [...QI], parent: null };
  const hex = (c) => (Array.isArray(c) && c.length >= 3 ? `#${c.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}` : null);
  const list = parts.map((p, i) => ({ id: uid(), name: one ? group.name : String(p.part_name || `부품 ${i + 1}`).trim().slice(0, 60), src: { kind: 'step', file: file.id, index: i }, p: [0, 0, 0], q: [...QI], parent: one ? null : gid, ...(hex(p.color) ? { color: hex(p.color) } : {}) }));
  return one ? list : [group, ...list];
}

const DIR_Q = { '-z': QI, z: qAxis([1, 0, 0], 180), x: qAxis([0, 1, 0], -90), '-x': qAxis([0, 1, 0], 90), y: qAxis([1, 0, 0], 90), '-y': qAxis([1, 0, 0], -90) };
/** 저장된 설계에 붙어 있던 표준 부품 → 하나씩 끌 수 있는 부품으로 */
export function stdItems(list, items = []) {
  const out = [];
  for (const s of cleanStd(list)) for (const at of s.at) out.push({ id: uid(), name: freeName([...items, ...out], s.name || STD_PARTS[s.std].label), src: { kind: 'std', std: s.std }, p: [...at], q: [...DIR_Q[s.dir]], parent: null, on: qRot(DIR_Q[s.dir], [0, 0, 1]) });
  return out;
}

/** 설계(템플릿 + 치수)와 만들어진 부품 → 조립 부품 */
export function designItems(did, label, parts, items = []) {
  const gid = uid('g');
  const group = { id: gid, name: freeName(items, label), src: { kind: 'group' }, p: [0, 0, 0], q: [...QI], parent: null };
  return [group, ...parts.map((p) => ({ id: uid(), name: String(p.name).slice(0, 60), src: { kind: 'design', design: did, part: p.id }, p: [0, 0, 0], q: [...QI], parent: gid, ...(p.color ? { color: p.color } : {}) }))];
}
/** 설계 치수를 바꾼 뒤: 없어진 부품은 빼고 새로 생긴 부품은 넣는다. 옮겨 둔 자리는 그대로. 그려서 낸 창·기둥은 바뀐 면을 따라간다 */
export function syncDesign(before, did, parts) {
  let seated = false;
  const items = before.items.map((i) => {
    if (i.src.design !== did || !i.src.feats) return i;
    const feats = seatFeats(i.src.feats, parts.find((p) => p.id === i.src.part)?.bbox); if (feats === i.src.feats) return i;
    seated = true; return { ...i, src: { ...i.src, feats } };
  });
  return syncParts(seated ? { ...before, items } : before, did, parts);
}
function syncParts(asm, did, parts) {
  const mine = asm.items.filter((i) => i.src.kind === 'design' && i.src.design === did), have = new Set(mine.map((i) => i.src.part)), now = new Set(parts.map((p) => p.id)), skip = new Set(asm.designs?.[did]?.drop);
  const parent = asm.items.find((i) => i.id === mine[0]?.parent)?.id || null, gone = new Set(mine.filter((i) => !now.has(i.src.part)).map((i) => i.id));
  if (!mine.length || (!gone.size && parts.every((p) => have.has(p.id) || skip.has(p.id)))) return asm;
  const items = asm.items.filter((i) => !gone.has(i.id)).map((i) => (gone.has(i.parent) ? { ...i, parent } : i));
  const added = parts.filter((p) => !have.has(p.id) && !skip.has(p.id)).map((p) => ({ id: uid(), name: p.name, src: { kind: 'design', design: did, part: p.id }, p: [0, 0, 0], q: [...QI], parent, ...(p.color ? { color: p.color } : {}) }));
  return { ...asm, items: [...items, ...added] };
}

/** 가운데(c)를 축으로 돌린다. 면에 붙은 부품은 돌린 뒤에도 그 면에 닿게 높이를 맞춘다. V: 붙는 부분의 점(부품 좌표), 구멍에 끼운 부품은 null */
export function turnItem(asm, id, dq, c, V = null) {
  const item = asm.items.find((i) => i.id === id), next = rotateItem(asm, id, dq, c);
  if (!item?.parent || !item.on || !V) return next;
  const after = next.items.find((i) => i.id === id);
  const low = (i) => { let m = Infinity; for (let k = 0; k < V.length; k += 3) m = Math.min(m, dot(qRot(i.q, [V[k], V[k + 1], V[k + 2]]), item.on)); return m + dot(i.p, item.on); };
  return moveItem(next, id, add(after.p, mul(item.on, low(item) - low(after))), after.q);
}

/**
 * 나사 하나가 꽂힌 구멍과 같은 크기·같은 방향·같은 높이의 빈 구멍을 모두 찾는다
 * @returns 옮겨 놓을 거리 [[dx, dy, dz], ...]
 */
export function sameHoles(asm, id, shapeOf) {
  const it = asm.items.find((i) => i.id === id), host = it && asm.items.find((i) => i.id === it.parent), s = host && shapeOf(host);
  if (!s || !it.on) return [];
  const all = s.faces.flatMap((f) => f.holes.filter((h) => h.hole).map((h) => ({ c: apply(host.p, host.q, h.c), n: qRot(host.q, f.n), r: h.r })));
  const mine = all.find((h) => Math.hypot(...sub(h.c, it.p)) < 0.3 && dot(h.n, it.on) > 0.99);
  if (!mine) return [];
  const taken = asm.items.filter((i) => i.src.kind === 'std' && i.src.std === it.src.std).map((i) => i.p);
  const out = [];
  for (const h of all) {
    const d = sub(h.c, mine.c);
    if (h === mine || Math.abs(h.r - mine.r) > 0.06 || dot(h.n, mine.n) < 0.99 || Math.abs(dot(d, mine.n)) > 0.1) continue;
    const at = add(it.p, d);
    if (taken.some((p) => Math.hypot(...sub(p, at)) < 0.3) || out.some((o) => Math.hypot(...sub(o, d)) < 0.3)) continue;
    out.push(d);
  }
  return out;
}
export function fillHoles(asm, id, moves) {
  let next = asm;
  const src = asm.items.find((i) => i.id === id);
  if (!src || !moves.length) return asm;
  const made = moves.map((d) => copyItems({ ...asm, items: [src] }, id, d).asm.items.at(-1));
  for (const m of made) { m.parent = src.parent; m.name = freeName(next.items, src.name.replace(/ \d+$/, '')); next = addItems(next, [m]); }
  return next;
}
