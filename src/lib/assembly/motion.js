// 움직임: 뚜껑이 열리고, 서랍이 밀리고, 모터에 붙은 부품이 돈다. 원래 조립 자리는 바꾸지 않고 보이는 자리만 계산한다.
// 돌아가는 축은 부품의 겉 상자에서 고른다: 어느 쪽 모서리를 잡고 어느 쪽으로 도는지. 부품을 옮기면 축도 같이 옮겨진다.
import { add, apply, boxCenter, boxOf, mul, qAxis, qInv, qMul, qRot, sub } from './math.js';
import { partKey, withChildren } from './model.js';

export const KINDS = { swing: '여닫기 (경첩)', slide: '밀기' };
/** 경첩이 있는 쪽: [방향, 열리는 회전축]. 위로 열리게 도는 방향을 맞췄다 (앞 = −Y) */
export const HINGES = { back: ['뒤쪽', [0, 1, 0], [-1, 0, 0]], front: ['앞쪽', [0, -1, 0], [1, 0, 0]], left: ['왼쪽', [-1, 0, 0], [0, -1, 0]], right: ['오른쪽', [1, 0, 0], [0, 1, 0]] };
export const SLIDES = { up: ['위로', [0, 0, 1]], down: ['아래로', [0, 0, -1]], front: ['앞으로', [0, -1, 0]], back: ['뒤로', [0, 1, 0]], left: ['왼쪽으로', [-1, 0, 0]], right: ['오른쪽으로', [1, 0, 0]] };
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const vec = (a) => Array.isArray(a) && a.length === 3 && a.every((v) => Number.isFinite(Number(v)));

/** 저장된 움직임 정리 [{ id, item, kind, side, low, dir, at, to }]. dir·at 은 부품 안 좌표 */
export function cleanMoves(raw, ids) {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).filter((m) => m && ids.has(m.item) && !seen.has(m.item) && seen.add(m.item) && KINDS[m.kind] && vec(m.dir) && Math.hypot(...m.dir.map(Number)) > 1e-6 && (m.kind === 'slide' || vec(m.at)) && Number.isFinite(Number(m.to))).slice(0, 30).map((m) => ({
    id: String(m.id || `m_${m.item}`).slice(0, 40), item: m.item, kind: m.kind, side: String(m.side || '').slice(0, 10), ...(m.high ? { high: true } : {}), dir: m.dir.map((v) => r6(Number(v))), ...(m.kind === 'swing' ? { at: m.at.map((v) => Math.round(Number(v) * 1000) / 1000) } : {}),
    to: m.kind === 'swing' ? Math.min(350, Math.max(-350, Number(m.to))) : Math.min(1000, Math.max(0.1, Number(m.to))),
  }));
}
/** 고른 부품과 쪽 → 저장할 움직임. box: 붙은 부품까지 함께 감싼 세계 좌표 상자 */
export function makeMove(item, box, { kind = 'swing', side = kind === 'swing' ? 'back' : 'up', high = false, to = kind === 'swing' ? 100 : 20 } = {}) {
  const c = boxCenter(box), local = (v) => qRot(qInv(item.q), v);
  if (kind === 'slide') return { id: `m_${item.id}`, item: item.id, kind, side, dir: local(SLIDES[side][1]).map(r6), to };
  const [, n, axis] = HINGES[side], at = [0, 1, 2].map((k) => (n[k] > 0 ? box[k + 3] : n[k] < 0 ? box[k] : c[k]));
  at[2] = high ? box[5] : box[2];
  return { id: `m_${item.id}`, item: item.id, kind, side, ...(high ? { high: true } : {}), dir: local(axis).map(r6), at: local(sub(at, item.p)).map((v) => Math.round(v * 1000) / 1000), to };
}

/** 무리(ids)를 점 c 둘레로 dq 만큼 돌리고 d 만큼 옮긴다. pos: 부품 id → { p, q } */
export function shift(pos, ids, dq, c, d) { for (const id of ids) { const o = pos.get(id); if (o) pos.set(id, { p: add(add(qRot(dq, sub(o.p, c)), c), d), q: qMul(dq, o.q) }); } }

/** 모터의 도는 축 (부품 안 좌표): 축이 따로 솟은 데이터시트 부품은 그 자리, 아니면 가운데 */
export function motorAxis(item, asm, bbox) {
  const hand = asm.run?.elec?.[item.id]?.axis, part = asm.parts?.[partKey(item.src)], size = [0, 1, 2].map((k) => bbox[k + 3] - bbox[k]), long = ['x', 'y', 'z'][size.indexOf(Math.max(...size))];
  const k = hand || (['std', 'part'].includes(item.src.kind) || (item.src.kind === 'block' && item.src.shape === 'cyl') ? 'z' : long), c = boxCenter(bbox), d = part?.recipe.dims || {};
  if (k === 'z' && (d.top_x || d.top_y)) { c[0] = d.top_x || 0; c[1] = d.top_y || 0; }
  return { axis: { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[k], at: c, key: k };
}
/** 모터가 돌리는 부품: 따로 고른 것이 없으면 모터 위에 붙은 것 */
export const turnedBy = (asm, id) => { const pick = asm.run?.elec?.[id]?.turns, roots = pick || asm.items.filter((i) => i.parent === id).map((i) => i.id); const out = new Set(); for (const r of roots) for (const x of withChildren(asm.items, r)) out.add(x); out.delete(id); return out; };

/**
 * 지금 보일 자리
 * @param st { open: { [움직임 id]: 0~1 }, turn: { [모터 부품 id]: 도 }, sink: { [부품 id]: 세계 좌표 [x, y, z] } }
 * @param bboxOf 부품 → 부품 안 좌표 상자
 * @returns Map 부품 id → { p, q } (움직인 것만)
 */
export function posesOf(asm, st, bboxOf) {
  const pos = new Map(asm.items.map((i) => [i.id, { p: i.p, q: i.q }])), hit = new Set(), mark = (ids) => { for (const i of ids) hit.add(i); };
  for (const [id, deg] of Object.entries(st.turn || {})) { // 돌고 있는 것을 먼저 돌리고, 그것이 든 뚜껑을 나중에 연다
    const it = asm.items.find((i) => i.id === id), bb = it && bboxOf(it);
    if (!bb || !deg) continue;
    const ids = turnedBy(asm, id), m = motorAxis(it, asm, bb), o = pos.get(id);
    if (ids.size) { shift(pos, ids, qAxis(qRot(o.q, m.axis), deg), apply(o.p, o.q, m.at), [0, 0, 0]); mark(ids); }
  }
  for (const [id, d] of Object.entries(st.sink || {})) if (pos.has(id)) { shift(pos, [id], [0, 0, 0, 1], [0, 0, 0], d); mark([id]); }
  for (const m of asm.run?.moves || []) {
    const k = st.open?.[m.id] || 0, o = pos.get(m.item);
    if (!k || !o) continue;
    const ids = withChildren(asm.items, m.item), dir = qRot(o.q, m.dir);
    if (m.kind === 'slide') shift(pos, ids, [0, 0, 0, 1], [0, 0, 0], mul(dir, (m.to * k) / Math.hypot(...m.dir))); else shift(pos, ids, qAxis(dir, m.to * k), apply(o.p, o.q, m.at), [0, 0, 0]);
    mark(ids);
  }
  return new Map([...pos].filter(([id]) => hit.has(id)));
}
/** 여닫기를 dt 초만큼 진행한다 (0.6초쯤에 다 열린다). 끝을 지나치지 않는다 */
export const ease = (now, to, dt) => { const by = Math.min(dt, 0.1) * 1.6; return Math.abs(to - now) <= by ? to : now + Math.sign(to - now) * by; };
/** 여닫는 동안의 조립: 겹침 검사에 넘길 부품 목록 */
export const posedItems = (asm, st, bboxOf) => { const pos = posesOf(asm, st, bboxOf); return asm.items.map((i) => (pos.has(i.id) ? { ...i, ...pos.get(i.id) } : i)); };
/** 처음부터 닿아 있던 것을 빼고, 움직이면서 새로 겹친 것만 */
export function newOverlaps(rest, now) { const was = new Map((rest?.overlaps || []).map((o) => [[o.a, o.b].sort().join(), o.depth])); return (now?.overlaps || []).filter((o) => o.depth > (was.get([o.a, o.b].sort().join()) ?? 0) + 0.1); }
export const boxAt = (bbox, pose) => boxOf(bbox, pose.p, pose.q);
