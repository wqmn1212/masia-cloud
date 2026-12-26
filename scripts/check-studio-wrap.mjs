// 통합 설계실 채팅 검산: 부품을 먼저 넣고 "이 부품들이 들어갈 케이스"를 만들 때. 케이스 크기, 겹침, 나사, 견본 부품이 되살아나지 않는지를 진짜 3D 엔진으로 본다.
// 실행: npm run check:studio-wrap
import assert from 'node:assert/strict';
import { cleanFile, cleanOps } from '../base44/shared/studioChat.ts';
import { describe, placeParts, runOps } from '../src/lib/assembly/chat.js';
import { boxSize } from '../src/lib/assembly/math.js';
import { cleanAssembly, emptyAssembly, partKey, removeItem } from '../src/lib/assembly/model.js';
import { boxOfIds } from '../src/lib/assembly/room.js';
import { openCad, studioEnv } from './lib/studioEnv.mjs';
const R = await openCad(), env = studioEnv(R); let asm = emptyAssembly();
const id = (name) => asm.items.find((i) => i.name === name)?.id, n = (name) => String(asm.items.findIndex((i) => i.name === name) + 1);
const saved = (a) => { const c = cleanAssembly(JSON.parse(JSON.stringify(a))); assert.deepEqual([c.items.map((i) => [i.id, i.parent, i.src.kind, i.src.feats?.length || 0]), Object.keys(c.parts).sort()], [a.items.map((i) => [i.id, i.parent, i.src.kind, i.src.feats?.length || 0]), a.items.map((i) => partKey(i.src)).filter((k, n, l) => k && l.indexOf(k) === n).sort()], '저장했다 열어도 부품과 모양이 그대로'); assert.deepEqual(cleanAssembly(JSON.parse(JSON.stringify(c))), c); };
const say = async (list, { fail = false, team = new Map() } = {}) => {
  const d = describe(asm, env.of), clean = cleanOps(list, new Set(d.items.map((i) => i.n)), new Set(team.keys())); assert.equal(clean.length, list.length, `거르기에서 빠짐 ${JSON.stringify(list)}`);
  const before = JSON.stringify(asm), src = asm, out = await runOps(asm, clean, { ...env, team }, d.ids); assert.equal(JSON.stringify(src), before, '원래 조립은 그대로 둔다 (되돌리기 한 번으로 돌아간다)');
  assert.equal(out.failed.length > 0, fail, `${out.failed.join()} / ${out.done.join()}`); asm = out.asm; await env.load(asm); saved(asm); return out;
};
const hits = () => env.check(asm).overlaps.map((o) => [o.a, o.b].map((x) => asm.items.find((i) => i.id === x).name).join('×'));
let r;

// 부품을 먼저 넣고 나중에 케이스: 케이스가 부품을 감싸고, 견본 기판·배터리는 넣지 않으며, 치수를 바꿔도 되살아나지 않는다
const start = async () => { asm = emptyAssembly(); await say([{ do: 'add', from: 'size', shape: 'board', kind: 'other', name: '메인 기판', size: { x: 45, y: 30, z: 1.6 } }]); await say([{ do: 'add', from: 'size', shape: 'box', kind: 'ic', name: '칩', size: { x: 6, y: 5, z: 1.8 }, on: n('메인 기판'), side: 'top' }, { do: 'add', from: 'size', shape: 'box', kind: 'battery', name: '전지', size: { x: 40, y: 30, z: 5 } }, { do: 'add', from: 'std', key: 'screw_m2x6', count: 4 }]); };
for (const [template, more] of [['box', {}], ['handheld', {}], ['cylinder', {}], ['box', { params: [{ key: 'height', value: '40' }, { key: 'buttons', value: '2' }] }]]) {
  await start(); const all = asm.items.filter((i) => !i.parent).map((i) => n(i.name)); r = await say([{ do: 'case', template, ids: all, ...more, params: more.params || [] }]); assert.deepEqual(r.failed, [], `${template}: ${r.failed}`); if (process.env.SHOW) console.log(r.done[0]);
  assert.deepEqual(hits(), [], `${template}: 감싼 뒤 겹침 없음`); assert.ok(!asm.items.some((i) => i.src.kind === 'design' && /기판|배터리|USB|스위치/.test(i.name)), '견본 부품은 넣지 않는다');
  const shell = boxOfIds(asm, env.of, asm.items.filter((i) => i.src.kind === 'design' && !/버튼/.test(i.name)).map((i) => i.id)), kept = boxOfIds(asm, env.of, [id('메인 기판'), id('전지'), id('칩')]); assert.ok([0, 1, 2].every((k) => kept[k] > shell[k] && kept[k + 3] < shell[k + 3]), `${template}: 부품이 케이스 안에`);
  if (more.params) { assert.ok(Math.abs(boxSize(shell)[2] - 40) < 0.05, '말한 높이는 그대로'); assert.equal(asm.items.filter((i) => /^버튼/.test(i.name)).length, 2); } else assert.ok(boxSize(shell)[2] < (template === 'cylinder' ? 31 : 26), `${template}: 지나치게 크지 않다 ${boxSize(shell)}`);
  const did = asm.items.find((i) => i.src.kind === 'design').src.design, k = asm.items.length; await say([{ do: 'param', ids: [n(asm.items.find((i) => i.src.kind === 'design').name)], params: [{ key: 'wall', value: '2.2' }] }]); assert.equal(asm.items.length, k, '치수를 바꿔도 뺀 견본 부품이 돌아오지 않는다'); assert.deepEqual(cleanAssembly(asm).designs[did].drop, asm.designs[did].drop);
}
r = await say([{ do: 'case', template: 'box', params: [] }]); assert.ok(asm.items.some((i) => i.src.kind === 'design' && /기판/.test(i.name)), '감쌀 부품을 말하지 않으면 지금처럼 견본까지');

{ // 화면에서 견본 부품을 빼도 되살아나지 않게 적어 둔다. 하나라도 남아 있으면 적지 않는다
  const it = asm.items.find((i) => i.src.kind === 'design' && /기판/.test(i.name)), out = removeItem(asm, it.id); assert.ok(out.designs[it.src.design].drop.includes(it.src.part)); assert.equal(asm.designs[it.src.design].drop, undefined, '되돌리기를 위해 앞 상태는 그대로');
  const two = { ...asm, items: [...asm.items, { ...it, id: 'copy1' }] }; assert.equal(removeItem(two, it.id).designs, two.designs); }
{ // 부품표로 넣은 묶음을 감싸면 묶음 안의 나사도 케이스 구멍에 들어간다
  asm = emptyAssembly(); const L = (row, name, qty, kind, o) => ({ row, name, part_no: '', qty, kind, use: 'add', shape: 'box', size_from: 'printed', where: 'inside', ...o });
  const { parts } = cleanFile({ kind: 'bom', parts: [L(1, '메인 기판', 1, 'other', { shape: 'board', l: 45, w: 30, h: 1.6 }), L(2, '전지', 1, 'battery', { l: 40, w: 30, h: 5 }), L(3, '나사 M2x6', 4, 'other', { use: 'std', key: 'screw_m2x6' })] }, { rows: '[1] 메인 기판 | 45 x 30 x 1.6 | 1\n[2] 전지 | 40 x 30 x 5 | 1\n[3] 나사 M2x6 | 4', shots: [], items: [], team: [] });
  const put = await placeParts(asm, { name: '예시.csv', parts }, env); asm = put.asm; assert.equal(put.made, 6); assert.ok(put.rows.every((x) => !/제품 옆/.test(x.where) || x.name !== '메인 기판'), '아직 제품이 없으면 옆이라고 하지 않는다'); await env.load(asm);
  r = await say([{ do: 'case', template: 'box', ids: asm.items.filter((i) => !i.parent).map((i) => n(i.name)), params: [] }]); assert.match(r.done[0], /나사 4개는 케이스 구멍에/); assert.deepEqual(hits(), []); }
console.log('✓ 감싸는 케이스: 사각·손잡이·원통, 겹침 없음, 나사는 케이스 구멍에, 말한 치수는 그대로, 뺀 견본 부품은 돌아오지 않음');
process.exit(0);
