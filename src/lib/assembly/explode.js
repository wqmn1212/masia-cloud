// 분해 보기: 조립하는 방향(가장 큰 두 부품이 맞물린 축)으로 층층이 벌린다.
// 붙인 부품은 붙은 면 쪽으로, 옆면에 붙은 부품은 그 면 바깥으로 뺀다. 결과는 id → 옮길 거리(벌리기 1일 때)
import { boxCenter, boxSize } from './math.js';

const volume = (b) => boxSize(b).reduce((v, s) => v * Math.max(s, 0.1), 1);
const hits = (a, b, k) => [0, 1, 2].every((i) => i === k || (a[i] < b[i + 3] - 0.2 && b[i] < a[i + 3] - 0.2));

export function explodeOffsets(items, boxOf) {
  const out = new Map(), boxes = new Map(), kind = new Map(items.map((i) => [i.id, i.src.kind]));
  for (const i of items) { const b = i.src.kind === 'group' ? null : boxOf(i); if (b) boxes.set(i.id, b); }
  const list = items.filter((i) => boxes.has(i.id)), held = (i) => i.parent && boxes.has(i.parent) && kind.get(i.parent) !== 'group' && i.on;
  const roots = list.filter((i) => !held(i)), kids = new Map();
  for (const i of list) if (held(i)) kids.set(i.parent, [...(kids.get(i.parent) || []), i]);
  if (list.length < 2) return out;

  let k = 2;
  const [a, b] = [...roots].sort((x, y) => volume(boxes.get(y.id)) - volume(boxes.get(x.id)));
  if (a && b) {
    const d = boxCenter(boxes.get(a.id)).map((v, i) => Math.abs(v - boxCenter(boxes.get(b.id))[i])), s = Math.max(...boxSize(boxes.get(a.id)));
    if (Math.max(...d) > s * 0.03) k = d.indexOf(Math.max(...d));
  }
  const lo = (id) => boxes.get(id)[k], hi = (id) => boxes.get(id)[k + 3], side = [];
  /** 서로 가리지 않는 층은 한 층으로 합친다 */
  const pile = (stacks) => {
    const layers = [];
    for (const s of stacks) {
      const from = layers.findLastIndex((l) => s.some((t) => t.some((x) => l.some((y) => hits(boxes.get(x), boxes.get(y), k))))) + 1;
      s.forEach((t, i) => { (layers[from + i] ||= []).push(...t); });
    }
    return layers;
  };
  const stack = (it) => {
    const mine = kids.get(it.id) || [], up = [], down = [];
    for (const c of mine) { const n = c.on[k]; if (n > 0.5) up.push(c); else if (n < -0.5) down.push(c); else { side.push([c, it]); } }
    up.sort((x, y) => lo(x.id) - lo(y.id)); down.sort((x, y) => hi(y.id) - hi(x.id));
    return [...pile(down.map((c) => stack(c).reverse())).reverse(), [it.id], ...pile(up.map(stack))];
  };
  const layers = pile(roots.sort((x, y) => boxCenter(boxes.get(x.id))[k] - boxCenter(boxes.get(y.id))[k]).map(stack));
  const all = [...boxes.values()], size = Math.hypot(...[0, 1, 2].map((i) => Math.max(...all.map((x) => x[i + 3])) - Math.min(...all.map((x) => x[i])))), gap = size * 0.07;
  let top = null, off = 0;
  const steps = layers.map((l) => {
    const low = Math.min(...l.map(lo)), high = Math.max(...l.map(hi));
    if (top !== null) off = Math.max(off, top + gap - low);
    top = high + off;
    return off;
  });
  const mid = off / 2;
  layers.forEach((l, i) => l.forEach((id) => out.set(id, [0, 1, 2].map((j) => (j === k ? steps[i] - mid : 0)))));
  const push = (c, p) => {
    const base = out.get(p.id) || [0, 0, 0], j = [0, 1, 2].reduce((m, i) => (Math.abs(c.on[i]) > Math.abs(c.on[m]) ? i : m), 0), far = boxSize(boxes.get(c.id))[j] + gap;
    out.set(c.id, base.map((v, i) => v + c.on[i] * far));
    for (const n of kids.get(c.id) || []) push(n, c);
  };
  for (const [c, p] of side) push(c, p);
  return out;
}
