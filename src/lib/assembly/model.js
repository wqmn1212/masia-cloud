// 공통 조립 파일: 어디서 온 부품이든(표준 부품·치수로 만든 블록·올린 STEP·기본 케이스·데이터시트로 만든 팀 부품) 한 목록에 자리와 함께 담는다.
// 좌표는 CAD 와 같다 (mm, Z 위, 앞쪽 = −Y). 부품의 p·q 는 세계 좌표이고, 붙은 부품(parent)을 옮기면 아래 부품도 같이 옮긴다.
// { v: 1, items: [{ id, name, src, p, q, parent, on, hidden, locked, color }], designs: { [id]: { template, params, program, std, label, drop?: 뺀 부품 } }, parts: { [부품@판]: 팀 부품 사본 }, sheets?: { all | [부품 id]: 도면 설정 (sheet.js) }, run?: 전기값·작동 묶음·움직임 (live.js) }
//   src: { kind: 'std', std } · { kind: 'block', shape: 'box'|'cyl'|'board', size: [x, y, z] } · { kind: 'step', file, index } · { kind: 'design', design, part } · { kind: 'part', part, rev } · { kind: 'draw' } · { kind: 'group', file? }
//        src.feats: 면 위에 그려 더하거나 파낸 것 (src/lib/sketch/feature.js). 올린 STEP 도 원본은 그대로 두고 바꾼 내용만 여기에 담는다
//   parts: 넣을 때의 팀 부품을 그대로 담아 둔다. 부품함에서 값을 고쳐도 이미 만든 조립은 저절로 바뀌지 않는다
//   hidden 숨김 · ghost 비침(뒤가 보이고, 끌 때 붙지 않는다) · locked 고정(실수로 안 끌린다)
//   on: 붙은 면의 바깥 방향(세계 좌표). 다른 면으로 끌어 옮길 때 자세를 이어 가는 데 쓴다
import { STD_PARTS } from '../cad/stdParts.js';
import { cleanFeats, featsKey } from '../sketch/feature.js';
import { cleanSnapshot } from './partData.js';
import { cleanRun } from './live.js';
import { cleanSheets } from './sheet.js';
import { cleanMake } from './make.js';
import { QI, add, qMul, qNorm, qRot, sub, qInv } from './math.js';

export const MAX_ITEMS = 600;
export const BLOCKS = {
  board: { label: '기판 (PCB)', hint: '가로 × 세로 × 두께', size: [50, 30, 1.6], color: '#1f7a4d', material: '기판' },
  box: { label: '상자 부품', hint: '치수만 아는 부품을 상자로', size: [20, 15, 8], color: '#9aa3b2', material: '부품' },
  cyl: { label: '원통 부품', hint: '지름 × 높이', size: [12, 12, 10], color: '#9aa3b2', material: '부품' },
};
const KINDS = ['std', 'block', 'step', 'design', 'part', 'draw', 'group'];
/** 면 위에 그려 고칠 수 있는 부품. 규격품과 데이터시트 부품은 모양을 바꾸지 않는다 */
export const DRAWABLE = ['block', 'step', 'design', 'draw'];

export const uid = (prefix = 'p') => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const finite = (a, n) => Array.isArray(a) && a.length === n && a.every((v) => Number.isFinite(Number(v)));
const text = (v, n) => String(v ?? '').trim().slice(0, n);

export const emptyAssembly = () => ({ v: 1, items: [], designs: {}, parts: {} });

/** 블록 치수 정리: 0.2 ~ 1000 mm, 원통은 가로 = 세로 */
export function cleanSize(shape, size) {
  const d = BLOCKS[shape]?.size || BLOCKS.box.size;
  const s = [0, 1, 2].map((k) => { const v = Number(size?.[k]); return Number.isFinite(v) && v > 0 ? r3(Math.min(1000, Math.max(0.2, v))) : d[k]; });
  return shape === 'cyl' ? [s[0], s[0], s[2]] : s;
}

function cleanSrc(s) {
  const base = baseSrc(s), feats = base && DRAWABLE.includes(base.kind) ? cleanFeats(s.feats) : [];
  if (!base || (base.kind === 'draw' && !feats.length)) return null;
  return feats.length ? { ...base, feats } : base;
}
function baseSrc(s) {
  if (!KINDS.includes(s?.kind)) return null;
  if (s.kind === 'draw') return { kind: 'draw' };
  if (s.kind === 'std') return STD_PARTS[s.std] ? { kind: 'std', std: s.std } : null;
  if (s.kind === 'block') return BLOCKS[s.shape] ? { kind: 'block', shape: s.shape, size: cleanSize(s.shape, s.size) } : null;
  if (s.kind === 'step') return s.file && Number.isInteger(s.index) && s.index >= 0 ? { kind: 'step', file: String(s.file), index: s.index } : null;
  if (s.kind === 'design') return s.design && s.part ? { kind: 'design', design: String(s.design), part: String(s.part) } : null;
  if (s.kind === 'part') return s.part && Number.isInteger(s.rev) && s.rev > 0 ? { kind: 'part', part: String(s.part), rev: s.rev } : null;
  return { kind: 'group', ...(s.file ? { file: String(s.file) } : {}) };
}

/** 저장된 조립 정리: 모르는 부품·끊긴 연결·돌고 도는 연결을 걷어 낸다 */
export function cleanAssembly(raw) {
  const out = emptyAssembly();
  const ids = new Set();
  for (const it of (Array.isArray(raw?.items) ? raw.items : []).slice(0, MAX_ITEMS)) {
    const src = cleanSrc(it?.src);
    const id = text(it?.id, 40);
    if (!src || !id || ids.has(id)) continue;
    ids.add(id);
    out.items.push({
      id, src, name: text(it.name, 60) || defaultName(src),
      p: finite(it.p, 3) ? it.p.map((v) => r3(Number(v))) : [0, 0, 0],
      q: finite(it.q, 4) ? qNorm(it.q.map(Number)).map(r6) : [...QI],
      parent: text(it.parent, 40) || null,
      ...(finite(it.on, 3) ? { on: it.on.map((v) => r6(Number(v))) } : {}),
      ...(it.hidden ? { hidden: true } : {}), ...(it.ghost ? { ghost: true } : {}), ...(it.locked ? { locked: true } : {}),
      ...(/^#[0-9a-f]{6}$/i.test(it.color || '') ? { color: it.color } : {}),
    });
  }
  for (const it of out.items) if (it.parent && (!ids.has(it.parent) || it.parent === it.id)) it.parent = null;
  const by = new Map(out.items.map((i) => [i.id, i]));
  for (const it of out.items) {
    const seen = new Set([it.id]);
    for (let p = it.parent; p; p = by.get(p).parent) { if (seen.has(p)) { it.parent = null; break; } seen.add(p); }
  }
  const used = new Set(out.items.filter((i) => i.src.kind === 'design').map((i) => i.src.design));
  for (const [k, d] of Object.entries(raw?.designs || {})) if (used.has(k) && d?.template) out.designs[k] = { template: d.template, params: d.params || {}, ...(d.program ? { program: d.program } : {}), ...(d.std?.length ? { std: d.std } : {}), ...(Array.isArray(d.drop) && d.drop.length ? { drop: [...new Set(d.drop.map((x) => text(x, 60)).filter(Boolean))].slice(0, 60) } : {}), label: text(d.label, 60) };
  for (const it of out.items) { const k = partKey(it.src); if (k && !out.parts[k]) { const s = cleanSnapshot(raw?.parts?.[k]); if (s) out.parts[k] = s; } }
  out.items = out.items.filter((i) => (i.src.kind !== 'design' || out.designs[i.src.design]) && (i.src.kind !== 'part' || out.parts[partKey(i.src)]));
  for (const it of out.items) if (it.parent && !out.items.some((i) => i.id === it.parent)) it.parent = null;
  if (raw?.sheets) out.sheets = cleanSheets(raw.sheets, new Set(out.items.map((i) => i.id)));
  const run = cleanRun(raw?.run, new Set(out.items.map((i) => i.id)));
  if (run) out.run = run;
  const make = cleanMake(raw?.make, out.items);
  if (make) out.make = make;
  return out;
}

export function defaultName(src) {
  if (src.kind === 'std') return STD_PARTS[src.std]?.label || '표준 부품';
  if (src.kind === 'block') return BLOCKS[src.shape]?.label || '부품';
  return src.kind === 'group' ? '묶음' : src.kind === 'draw' ? '그린 부품' : '부품';
}
/** 같은 이름이 있으면 번호를 붙인다 */
export function freeName(items, base) {
  const names = new Set(items.map((i) => i.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
export const isFastener = (it) => it?.src.kind === 'std' && !!STD_PARTS[it.src.std]?.fastener;
export const itemColor = (it) => it.color || (it.src.kind === 'std' ? STD_PARTS[it.src.std]?.color : it.src.kind === 'block' ? BLOCKS[it.src.shape]?.color : null) || '#c9ced8';
/** 조립에 담긴 팀 부품 사본의 열쇠 */
export const partKey = (src) => (src?.kind === 'part' ? `${src.part}@${src.rev}` : null);
/** 그려서 고치기 전의 형상 열쇠 */
export function baseKey(src) {
  if (src.kind === 'std') return `std:${src.std}`;
  if (src.kind === 'block') return `block:${src.shape}:${src.size.join('x')}`;
  if (src.kind === 'step') return `step:${src.file}:${src.index}`;
  if (src.kind === 'design') return `design:${src.design}:${src.part}`;
  if (src.kind === 'part') return `part:${partKey(src)}`;
  return src.kind === 'draw' ? 'draw:' : null;
}
/** 형상이 같은 부품끼리 메시를 나눠 쓰는 열쇠 */
export function shapeKey(src) {
  const b = baseKey(src), k = featsKey(src.feats);
  return b && k ? `${b}~${k}` : src.kind === 'draw' ? null : b;
}
/** 그려서 바꾼 것이 있는지 (꺼 둔 것은 세지 않는다) */
export const isEdited = (src) => !!featsKey(src?.feats);

export const childrenOf = (items, id) => items.filter((i) => i.parent === id);
/** 이 부품과 그 위에 붙은 부품 전부 */
export function withChildren(items, id) {
  const out = new Set([id]);
  for (let grew = true; grew;) { grew = false; for (const i of items) if (i.parent && out.has(i.parent) && !out.has(i.id)) { out.add(i.id); grew = true; } }
  return out;
}

const patch = (asm, fn) => ({ ...asm, items: asm.items.map(fn) });
export const updateItem = (asm, id, change) => patch(asm, (i) => (i.id === id ? { ...i, ...change } : i));
/** 그린 모양 목록 바꾸기 */
export const setFeats = (asm, id, feats) => patch(asm, (i) => { if (i.id !== id) return i; const { feats: _, ...src } = i.src; return { ...i, src: feats.length ? { ...src, feats } : src }; });

/** 부품 하나를 (p, q) 로 옮긴다. 붙어 있던 부품도 같은 만큼 옮기고 돌린다 */
export function moveItem(asm, id, p, q, extra = {}) {
  const cur = asm.items.find((i) => i.id === id);
  if (!cur) return asm;
  const dq = qMul(q, qInv(cur.q)), group = withChildren(asm.items, id);
  return patch(asm, (i) => {
    if (i.id === id) return { ...i, p: p.map(r3), q: qNorm(q).map(r6), ...extra };
    if (!group.has(i.id)) return i;
    return { ...i, p: add(qRot(dq, sub(i.p, cur.p)), p).map(r3), q: qNorm(qMul(dq, i.q)).map(r6), ...(i.on ? { on: qRot(dq, i.on).map(r6) } : {}) };
  });
}
/** 점 c 를 중심으로 돌린다. 붙은 면(on)은 받침 부품의 것이라 그대로 둔다 */
export function rotateItem(asm, id, dq, c) {
  const it = asm.items.find((i) => i.id === id);
  return it ? moveItem(asm, id, add(qRot(dq, sub(it.p, c)), c), qMul(dq, it.q)) : asm;
}

export function addItems(asm, list, designs, parts) {
  if (asm.items.length + list.length > MAX_ITEMS) throw new Error(`부품은 ${MAX_ITEMS}개까지 넣을 수 있습니다`);
  return { ...asm, items: [...asm.items, ...list], designs: { ...asm.designs, ...(designs || {}) }, ...(parts ? { parts: { ...asm.parts, ...parts } } : {}) };
}
/** 지우기: 위에 붙은 부품은 남기고 한 단계 위에 잇는다. 묶음은 안에 든 부품까지 지운다 */
export function removeItem(asm, id) {
  const it = asm.items.find((i) => i.id === id);
  if (!it) return asm;
  const drop = it.src.kind === 'group' ? withChildren(asm.items, id) : new Set([id]);
  const items = asm.items.filter((i) => !drop.has(i.id)).map((i) => (i.parent && drop.has(i.parent) ? { ...i, parent: it.parent } : i));
  return { ...asm, items, designs: dropParts(asm.designs, asm.items.filter((i) => drop.has(i.id)), items) };
}
/** 케이스 설계에서 뺀 부품을 적어 둔다. 치수를 바꾸거나 다시 열 때 되살아나지 않게 */
function dropParts(designs, gone, left) {
  let out = designs;
  for (const { src } of gone) if (src.kind === 'design' && out[src.design] && left.some((i) => i.src.design === src.design) && !left.some((i) => i.src.design === src.design && i.src.part === src.part)) out = { ...out, [src.design]: { ...out[src.design], drop: [...new Set([...(out[src.design].drop || []), src.part])] } };
  return out;
}

/** 팀 부품을 다른 판으로 바꾼다 (이 조립에 든 같은 부품 모두). 자리는 그대로 둔다 */
export function swapPart(asm, part, rev, snapshot) {
  return { ...patch(asm, (i) => (i.src.kind === 'part' && i.src.part === part ? { ...i, src: { ...i.src, rev } } : i)), parts: { ...asm.parts, [`${part}@${rev}`]: snapshot } };
}

/** 부품과 위에 붙은 부품을 통째로 복사한다. step 만큼씩 떨어뜨려 count 벌 */
export function copyItems(asm, id, step, count = 1) {
  const group = withChildren(asm.items, id), src = asm.items.filter((i) => group.has(i.id));
  const made = [], roots = [];
  let all = asm.items;
  const elec = { ...asm.run?.elec };
  for (let n = 1; n <= count; n++) {
    const map = new Map(src.map((i) => [i.id, uid()]));
    const set = src.map((i) => ({ ...i, id: map.get(i.id), parent: map.get(i.parent) || i.parent, p: add(i.p, step.map((v) => v * n)).map(r3), locked: undefined }));
    for (const c of set) { c.name = freeName(all, c.name.replace(/ \d+$/, '')); delete c.locked; all = [...all, c]; }
    for (const [a, b] of map) if (elec[a]) { const { cap, turns, ...e } = elec[a]; elec[b] = { ...e, ...(map.has(cap) ? { cap: map.get(cap) } : {}), ...(turns ? { turns: turns.map((t) => map.get(t)).filter(Boolean) } : {}) }; } // 직접 넣은 전기값도 같이 복사한다
    made.push(...set); roots.push(map.get(id));
  }
  const next = addItems(asm, made);
  return { asm: Object.keys(elec).length ? { ...next, run: { ...asm.run, elec } } : next, ids: roots };
}

/** 트리 순서: 묶음·받침 아래에 붙은 부품을 들여쓴다 */
export function treeRows(items, closed = new Set()) {
  const kids = new Map();
  for (const i of items) { const k = i.parent || ''; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(i); }
  const out = [];
  const walk = (list, depth) => { for (const i of list || []) { const c = kids.get(i.id); out.push({ item: i, depth, children: c?.length || 0 }); if (c && !closed.has(i.id)) walk(c, depth + 1); } };
  walk(kids.get(''), 0);
  return out;
}
/** 화면에서 숨은 부품: 자기나 위쪽 묶음이 숨겨졌으면 숨는다 (받침 부품을 숨겨도 위에 붙은 부품은 남는다) */
export function hiddenIds(items) {
  const by = new Map(items.map((i) => [i.id, i])), out = new Set();
  for (const i of items) {
    if (i.hidden) { out.add(i.id); continue; }
    for (let p = by.get(i.parent); p; p = by.get(p.parent)) if (p.hidden && p.src.kind === 'group') { out.add(i.id); break; }
  }
  return out;
}
/** 위쪽 묶음까지 따져 어떤 표시(ghost·locked)가 켜져 있는지 */
export function flagIds(items, flag) {
  const by = new Map(items.map((i) => [i.id, i])), out = new Set();
  for (const i of items) { let on = !!i[flag]; for (let p = by.get(i.parent); p && !on; p = by.get(p.parent)) on = p.src.kind === 'group' && !!p[flag]; if (on) out.add(i.id); }
  return out;
}
/** 부품표: 같은 형상끼리 묶어 개수를 센다 */
export function partCounts(items) {
  const m = new Map();
  for (const i of items) { const k = shapeKey(i.src); if (!k) continue; const r = m.get(k) || { key: k, name: i.name.replace(/ \d+$/, ''), kind: i.src.kind, count: 0 }; r.count++; m.set(k, r); }
  return [...m.values()];
}

/**
 * 겹침 검사에 넘길 목록. base: 처음 자리 그대로인 원본 부품끼리는 따로 본다
 * host: 핀이 있는 부품이 붙은 곳. 핀은 그 부품에 꽂힌 것으로 보고, 둘 사이는 핀을 뺀 본체로 잰다
 */
export function fitList(items, { hidden = new Set(), pins = () => false } = {}, axisOf = () => null) {
  return items.filter((i) => shapeKey(i.src) && !hidden.has(i.id)).map((i) => {
    const pose = `${i.p.map((v) => v.toFixed(2)).join()}|${i.q.map((v) => v.toFixed(4)).join()}`;
    // 살을 더한 부품은 같은 파일의 다른 부품과도 새로 검사한다. 파내기만 했으면 원래보다 가까워질 수 없다
    const base = i.src.feats?.some((f) => !f.off && f.op === 'add') ? null : i.src.kind === 'step' ? `${i.src.file}|${pose}` : i.src.kind === 'design' ? `${i.src.design}|${pose}` : null;
    const axis = axisOf(i.src);
    return { id: i.id, key: shapeKey(i.src), p: i.p, q: i.q, ...(base ? { base } : {}), ...(axis ? { axis } : {}), ...(i.src.kind === 'std' && /^nut_/.test(i.src.std) ? { nut: true } : {}), ...(i.src.kind === 'part' && i.parent && pins(i.src) ? { host: i.parent } : {}) };
  });
}
