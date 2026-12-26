// 작동 설정 고치기. 조립(asm)을 받아 run 만 바꾼 새 조립을 돌려준다. 부품 자리와 모양은 건드리지 않는다
import { cleanRun } from './live.js';
import { makeMove } from './motion.js';

/** run 을 고친다. 남는 설정이 없으면 run 칸도 없앤다 */
export function withRun(asm, patch) {
  const { run: cur = {}, ...rest } = asm, run = cleanRun({ ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) }, new Set(asm.items.map((i) => i.id)));
  return run ? { ...rest, run } : rest;
}
/** 부품들의 전기값을 고친다. v 는 합치고, null 을 주면 그 값을 지운다 (데이터시트나 흔한 값으로 돌아간다) */
export function withElec(asm, ids, patch) {
  return withRun(asm, (run) => {
    const elec = { ...run.elec };
    for (const id of ids) {
      const { v, ...more } = patch, cur = elec[id] || {}, next = { ...cur, ...more };
      if (v) next.v = Object.fromEntries(Object.entries({ ...cur.v, ...v }).filter(([, x]) => x !== null && x !== undefined && x !== ''));
      if (more.role && more.role !== cur.role && !v) delete next.v; // 역할을 바꾸면 앞 역할의 값은 쓰지 않는다
      for (const k of Object.keys(next)) if (next[k] === null) delete next[k];
      elec[id] = next;
    }
    return { elec };
  });
}
const bare = ({ id, items, name, sw, act, how, r, ma, ser, duty }) => ({ id, items, name, sw, act, how, r, ma, ser, duty });
/** 자동으로 묶인 것도 저장할 모양으로 꺼낸다 */
const kept = (asm, o) => ({ ...bare((asm.run?.outs || []).find((x) => x.id === o.id) || {}), id: o.id, items: o.items });
/** 작동 묶음을 고친다. null 을 준 값은 자동으로 돌아간다 (sw 의 null 은 '버튼 없이 늘 켜짐') */
export function withOut(asm, plan, id, patch) {
  const o = plan.outs.find((x) => x.id === id);
  if (!o) return asm;
  const next = { ...kept(asm, o), ...patch };
  for (const k of Object.keys(next)) if (next[k] === null && k !== 'sw') delete next[k];
  if (patch.sw === 'auto') delete next.sw;
  return withRun(asm, (run) => ({ outs: [...(run.outs || []).filter((x) => x.id !== id), next] }));
}
/** 부품 하나를 다른 묶음으로 옮긴다. to 가 없으면 따로 켠다 */
export function moveToOut(asm, plan, item, to = null) {
  const from = plan.outs.find((o) => o.items.includes(item)), dest = to && plan.outs.find((o) => o.id === to);
  if (!from || (to && (!dest || dest.role !== from.role || dest === from)) || (!to && from.n < 2)) return asm;
  const rest = { ...kept(asm, from), items: from.items.filter((i) => i !== item) }, touched = new Set([from.id, dest?.id]);
  const made = dest ? { ...kept(asm, dest), items: [...dest.items, item] } : { ...kept(asm, from), id: `o_${item}`, items: [item], name: undefined, ser: undefined, sw: from.sw };
  if (!dest && plan.outs.some((o) => o.id === made.id)) { if (from.id === made.id) rest.id = `o_${rest.items[0]}`; else made.id = `o_${item}_`; } // 묶음 이름표가 겹치지 않게
  return withRun(asm, (run) => ({ outs: [...(run.outs || []).filter((o) => !touched.has(o.id)), ...(rest.items.length ? [rest] : []), made] }));
}
/** 움직임을 넣거나 고치거나(opt) 뺀다(null) */
export function withMove(asm, item, box, opt) {
  return withRun(asm, (run) => ({ moves: [...(run.moves || []).filter((m) => m.item !== item.id), ...(opt && box ? [makeMove(item, box, opt)] : [])] }));
}
