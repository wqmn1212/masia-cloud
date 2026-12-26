// 통합 설계실 마무리 검산: 부품표(만드는 방법·재질·무게) · 원가와 견적 초안 · 공장 부품표 · 고객 보기 파일
// 실행: npm run check:studio-make
import assert from 'node:assert/strict';
import { estimateBom, mergeCostModel } from '../base44/shared/bomCost.ts';
import { MAGIC, meshBytes, readHead, readView, viewProblem, writeView } from '../base44/shared/viewFile.ts';
import { buildView, coversOf, openView, outsideIds, slimMesh, viewIds, viewName, viewPress, viewStart, viewStep } from '../src/lib/assembly/clientView.js';
import { analyzeMesh } from '../src/lib/assembly/features.js';
import { planOf } from '../src/lib/assembly/live.js';
import { bomParts, buyPrice, cleanMake, costOf, factorySheet, guessAs, leaksIn, makeRows, plasticOf, quoteDraft, readyList, sigOf, usedRows, withMake, withRow } from '../src/lib/assembly/make.js';
import { boxOf, meshBox } from '../src/lib/assembly/math.js';
import { cleanAssembly, shapeKey, updateItem } from '../src/lib/assembly/model.js';
import { makeMove } from '../src/lib/assembly/motion.js';
import { blockMesh } from '../src/lib/assembly/shapes.js';
import { STD_PARTS } from '../src/lib/cad/stdParts.js';
import { bookMap } from '../src/lib/devkit/partPricing.js';
import { calculateQuote } from '../src/components/quotation/quoteCurrency.js';

let groups = 0;
const done = (t) => { groups++; console.log(`✓ ${t}`); };
const near = (a, b, tol, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} (기대 ${b} ± ${tol})`);
const Q = [0, 0, 0, 1];
const it = (id, src, p = [0, 0, 0], o = {}) => ({ id, name: id, src, p, q: Q, parent: null, ...o });
const std = (id, key, p, o) => it(id, { kind: 'std', std: key }, p, o), block = (id, shape, size, p, o) => it(id, { kind: 'block', shape, size }, p, o), stepP = (id, index, p, o) => it(id, { kind: 'step', file: 'f1', index }, p, o);

/** 속이 빈 상자: 바깥 상자와 뒤집은 안쪽 상자 */
function shell(size, wall) {
  const a = blockMesh('box', size), b = blockMesh('box', size.map((v) => v - 2 * wall)), V = new Float32Array(a.V.length + b.V.length), F = new Uint32Array(a.F.length + b.F.length), n = a.V.length / 3;
  V.set(a.V); V.set(b.V.map((v, k) => (k % 3 === 2 ? v + wall : v)), a.V.length); F.set(a.F);
  for (let t = 0; t < b.F.length; t += 3) F.set([b.F[t] + n, b.F[t + 2] + n, b.F[t + 1] + n], a.F.length + t);
  return split({ V, F });
}
/** 삼각형을 넷으로 나눈다 */
function split({ V, F }) {
  const P = [...V], T = [], mid = (a, b) => { P.push(...[0, 1, 2].map((k) => (P[a * 3 + k] + P[b * 3 + k]) / 2)); return P.length / 3 - 1; };
  for (let t = 0; t < F.length; t += 3) { const [a, b, c] = F.slice(t, t + 3), x = mid(a, b), y = mid(b, c), z = mid(c, a); T.push(a, x, z, x, b, y, z, y, c, x, y, z); }
  return { V: Float32Array.from(P), F: Uint32Array.from(T) };
}
const recs = new Map(), recOf = (key, m) => { if (!recs.has(key)) recs.set(key, { key, ...m, N: null, bbox: meshBox(m.V), pick: analyzeMesh(m.V, m.F) }); return recs.get(key); };
const files = [shell([60, 40, 20], 2), blockMesh('box', [60, 40, 2]), blockMesh('cyl', [8, 8, 4]), blockMesh('box', [30, 20, 1.6])];
const of = (src) => (src.kind === 'std' ? recOf(`std:${src.std}`, blockMesh('box', STD_PARTS[src.std].size)) : src.kind === 'step' ? recOf(`s${src.index}`, files[src.index]) : recOf(JSON.stringify(src), src.kind === 'part' ? blockMesh('box', [10, 8, 3]) : blockMesh(src.shape, src.size)));
const look = { of };

// ── 1. 무엇으로 볼지: 부품 자료로 아는 것과 이름으로 짐작한 것을 나눈다
{
  assert.deepEqual(['PC/ABS', 'PC 확산 2T', 'PP', '나일론 PA6', '실리콘', '강판', 'FR-4 1.6T', '전지'].map(plasticOf), ['PC/ABS', 'PC', 'PP', 'NYLON', '실리콘', null, null, null]);
  const g = (src, o) => { const r = guessAs(src, o); return [r.as, r.mat || '', !!r.sure]; };
  assert.deepEqual(g({ kind: 'std', std: 'led_5mm' }), ['buy', '', true]); assert.deepEqual(g({ kind: 'part', part: 'a', rev: 1 }), ['buy', '', true]);
  assert.deepEqual(g({ kind: 'design' }, { mat: 'PC/ABS' }), ['mold', 'PC/ABS', true]); assert.deepEqual(g({ kind: 'design' }, { mat: 'FR-4 1.6T' }), ['board', '', true]); assert.deepEqual(g({ kind: 'design' }, { mat: '알루미늄 2T' }), ['metal', '', true]); assert.deepEqual(g({ kind: 'design' }, { mat: '전지' }), ['buy', '', true]);
  assert.deepEqual(g({ kind: 'step' }, { name: 'WINDOW', tri: 900, size: [30, 20, 2] }), ['mold', 'PMMA', false]); assert.deepEqual(g({ kind: 'step' }, { name: 'MAIN PCB', tri: 900, size: [30, 20, 2] }), ['board', '', false]); assert.deepEqual(g({ kind: 'step' }, { name: 'M2 SCREW', tri: 900, size: [4, 4, 6] }), ['buy', '', false]);
  assert.deepEqual(g({ kind: 'block', shape: 'board' }), ['board', '', true]); assert.deepEqual(g({ kind: 'draw' }), ['mold', 'ABS', false]);
}
done('만드는 방법 짐작');

// ── 2. 부품표: 같은 모양끼리 묶고, 고른 값은 저장된다
const base = cleanAssembly({ v: 1, designs: {}, parts: { 'led@1': { name: '보라 LED', maker: '예시전자', part_no: 'EX-415', recipe: { shape: 'box', kind: 'led', dims: { l: 10, w: 8, h: 3 } }, elec: [{ key: 'v_typ', v: 3.2, ok: true }, { key: 'i_typ', v: 20, ok: true }, { key: 'i_max', v: 30, ok: true }, { key: 'wave', v: 415, ok: true }] } }, items: [
  stepP('아래 케이스', 0), stepP('위 덮개', 1, [0, 0, 20], { parent: '아래 케이스' }), stepP('버튼 머리', 2, [20, 0, 22], { parent: '위 덮개' }), stepP('메인 PCB', 3, [0, 0, 3]),
  std('bat', 'lipo_503040', [0, 0, 11], { q: [0, 0, Math.SQRT1_2, Math.SQRT1_2] }), std('sw', 'tact_6x6', [20, 0, 10], { on: [0, 0, 1] }), it('보라 LED 1', { kind: 'part', part: 'led', rev: 1 }, [-15, 5, 6]), it('보라 LED 2', { kind: 'part', part: 'led', rev: 1 }, [-15, -8, 6]), std('나사', 'screw_m3x8', [200, 0, 8]),
] });
const boxes = (a) => new Map(a.items.map((i) => [i.id, boxOf(of(i.src).bbox, i.p, i.q)]));
{
  const rows = makeRows(base, look), row = (n) => rows.find((r) => r.name === n);
  assert.deepEqual(rows.map((r) => [r.name, r.qty, r.as]), [['아래 케이스', 1, 'mold'], ['위 덮개', 1, 'buy'], ['버튼 머리', 1, 'mold'], ['메인 PCB', 1, 'board'], ['bat', 1, 'buy'], ['sw', 1, 'buy'], ['보라 LED', 2, 'buy'], ['나사', 1, 'buy']]);
  near(row('아래 케이스').vol, (60 * 40 * 20 - 56 * 36 * 16) / 1000, 0.02, '부피'); near(row('아래 케이스').weight, ((60 * 40 * 20 - 56 * 36 * 16) / 1000) * 1.05, 0.03, '무게');
  assert.deepEqual([row('보라 LED').partNo, row('보라 LED').maker, row('아래 케이스').matOk], ['EX-415', '예시전자', false]);
  const k = row('위 덮개').base, asm = withRow(withRow(base, k, { as: 'mold', mat: 'PC' }), k, { cav: 2 }), r2 = makeRows(asm, look).find((r) => r.name === '위 덮개');
  assert.deepEqual([r2.as, r2.mat, r2.cav, r2.matOk, asm.make.rows[k]], ['mold', 'PC', 2, true, { as: 'mold', mat: 'PC', cav: 2 }]);
  assert.deepEqual(cleanAssembly(JSON.parse(JSON.stringify(asm))).make, asm.make, '저장했다 열어도 같다');
  const back = withRow(asm, k, { as: null, mat: null, cav: null }); assert.equal(back.make, undefined, '다 지우면 처음 값');
  assert.equal(makeRows(updateItem(base, '나사', { hidden: true }), look).length, 7, '숨긴 부품은 빠진다');
  // 모르는 값은 버린다. 빠진 부품의 값도 남기지 않는다
  assert.deepEqual(cleanMake({ qty: '3000', fit: -5, name: '  무선 조명 ', rows: { [k]: { as: '훔치기', mat: '금', unit: '1e99', fin: 'RAW', cav: 0 }, 'step:없는:0': { as: 'mold' } }, mold: { zz: { sig: 'a' } }, cost: 5 }, base.items), { name: '무선 조명', qty: 3000 });
  // 검사 요약은 모양이나 재질이 바뀌면 '다시 검사'가 된다
  const key = row('아래 케이스').key, sum = { sig: sigOf(of({ kind: 'step', index: 0 })), mat: 'ABS', hi: 1, mid: 2, slide: 2, lifter: 1, area: 24, ton: 50, wall: 2, pull: '위로', at: '2026-12-26' };
  const tested = withMake(base, { mold: { [key]: sum } }), a = makeRows(tested, look)[0], b = makeRows(withRow(tested, a.base, { mat: 'PC' }), look)[0];
  assert.deepEqual([a.mold.old, a.area, b.mold.old], [false, 24, true]); assert.equal(bomParts([a])[0].slide_count, 3); assert.equal(bomParts([b])[0].slide_count, 0, '지난 결과로 계산하지 않는다');
}
done('부품표와 저장');

// ── 3. 원가: 서버 계산(위안)과 구매 단가(원)를 환율로 더한다
{
  const rows = makeRows(withRow(base, makeRows(base, look)[1].base, { as: 'mold', mat: 'ABS' }), look), est = estimateBom(bomParts(rows), 1000, mergeCostModel(null)), book = bookMap([{ key: 'EX415', unit_krw: 320, source: 'manual' }]);
  assert.equal(est.lines.length, usedRows(rows).length);
  const buy = (n) => buyPrice(rows.find((r) => r.name === n), book); assert.deepEqual([buy('보라 LED').unit, buy('보라 LED').source, buy('메인 PCB').source], [320, 'book', 'none']);
  const c = costOf(rows, { est, book, fx: 200, make: { fit: 1000, pack: 500 }, qty: 2000 });
  near(c.cny, est.set_cost, 1e-9); near(c.moldCny, est.mold_total, 1e-9); near(c.krw, c.buys.reduce((n, b) => n + b.total, 0) + 1500, 1e-9); near(c.each, c.krw + est.set_cost * 200, 1e-6);
  assert.deepEqual(c.by.map((b) => b.qty), [500, 1000, 2000, 3000, 5000]); near(c.by[2].tool, (est.mold_total * 200) / 2000, 1e-6); assert.ok(c.unpriced.includes('메인 PCB'));
  // 원가를 볼 권한이 없거나 환율이 없으면 합계를 내지 않는다 (0원으로 보이지 않게)
  assert.deepEqual([costOf(rows, { est: null, book, fx: 200 }).each, costOf(rows, { est, book, fx: 0 }).each], [null, null]);
  // 견적 초안: 원가 그대로 넣고 마진은 비워 둔다
  const d = quoteDraft({ title: '무선 조명', rows, cost: c, qty: 2000, day: '2026-12-26' }), molds = d.quote_options.filter((o) => o.unit_label === '벌');
  assert.deepEqual([molds.length, d.quote_options.length, d.quote_options.at(-1).quantity, d.quote_options.at(-1).currency], [3, 4, 2000, 'CNY']);
  assert.ok(d.quote_options.every((o) => !('margin_percent' in o) && o.unit_price > 0) && /단가가 없어 0원/.test(d.internal_notes) && /재질을 확인하지 않은/.test(d.internal_notes));
  const usd = 1400, q = calculateQuote({ quote_options: d.quote_options.map((o) => ({ ...o, margin_percent: 40 })), exchange_rate_usd: usd, exchange_rate_usd_cny: 7, final_currency: 'KRW', masir_fee_type: 'PERCENT', masir_fee_value: 0 });
  near(q.total, (est.mold_total + (c.each / 200) * 2000) * 200 * 1.4, q.total * 0.01, '견적 화면에서 40%를 얹은 값');
  const no = quoteDraft({ title: '무선 조명', rows, cost: costOf(rows, { est, book, fx: 0 }), qty: 100, day: '2026-12-26' }); assert.deepEqual(no.quote_options.slice(-2).map((o) => o.currency), ['CNY', 'KRW'], '환율이 없으면 통화별로 나눠 넣는다');
}
done('원가와 견적 초안');

// ── 4. 공장에 보내는 것: 단가와 고객 이름이 들어가지 않는다
{
  const rows = makeRows(withRow(base, makeRows(base, look)[6].base, { unit: 98765 }), look), sheet = factorySheet(rows, { [rows[0].key]: '下壳' }), all = JSON.stringify(sheet);
  assert.ok(!/98765|단가|원가|마진|单价|价格/.test(all) && all.includes('下壳') && all.includes('待确认')); assert.equal(sheet.length, usedRows(rows).length + 1);
  assert.deepEqual(leaksIn(['새벽상사 조명 케이스', '아래 케이스', 'DawnCo_cover'], ['(주)새벽 상사', 'dawnco', '', '가']), ['새벽상사 조명 케이스', 'DawnCo_cover']);
  const l = (o) => Object.fromEntries(readyList({ rows, ...o }).map((r) => [r.key, r.ok]));
  assert.deepEqual(l({}), { fit: true, mat: false, mold: null, draw: null }); assert.equal(l({ checked: false }).fit, null, '검사 전에는 됐다고 하지 않는다'); assert.equal(l({ lost: 1 }).fit, false); assert.equal(l({ issues: [{ kind: 'overlap' }], live: { bad: 2 }, unsure: 3, drawn: true }).run, false);
}
done('공장에 보내는 부품표');

// ── 5. 고객에게 보일 부품: 밖에서 보이는 것만, 뚜껑을 열면 보이는 것까지
{
  const seen = viewIds(base, of);
  assert.deepEqual([...seen].sort(), ['나사', '버튼 머리', '아래 케이스', '위 덮개'].sort(), '속 부품은 들어가지 않는다'); assert.equal(viewIds(base, of, { deep: true }).size, 9);
  const open = cleanAssembly({ ...base, items: base.items.map((i) => (i.id === '아래 케이스' ? { ...i, src: { kind: 'step', file: 'f1', index: 1 } } : i)), run: { moves: [makeMove(base.items[1], [-30, -20, 20, 30, 20, 26], { to: 100 })] } });
  assert.ok(viewIds(open, of).has('bat')); assert.deepEqual([...outsideIds([block('큰 상자', 'box', [40, 40, 40]), block('속', 'box', [5, 5, 5], [0, 0, 10])], of)], ['큰 상자']);
}
done('밖에서 보이는 부품');

// ── 6. 고객 보기 파일: 줄인 모양, 허용한 항목만, 버튼 동작
{
  const run = { via: 'board', outs: [{ id: 'o1', items: ['보라 LED 1', '보라 LED 2'], sw: 'sw', act: 'steps' }], moves: [makeMove(base.items[1], [-30, -20, 20, 30, 20, 26], { to: 90 })], elec: { sw: { cap: '버튼 머리' } } };
  const asm = withRow(cleanAssembly({ ...base, run }), makeRows(base, look)[6].base, { unit: 98765 }), plan = planOf(asm, boxes(asm)), made = buildView(asm, of, plan, { title: '무선 조명', note: '1차 안', date: '2026-12-26', deep: true, live: true }), view = openView(made.bytes), text = new TextDecoder().decode(made.bytes);
  assert.equal(view.items.length, 9); assert.deepEqual(viewProblem(view.head), '');
  assert.deepEqual(text.match(/EX-415|예시전자|98765|v_typ|step:|tact_6x6|"(unit|maker|src|v|i_typ|mat)":\D/g), null, '부품 번호·제조사·단가·전기값이 없다');
  assert.deepEqual([viewName(asm.items[6], plan), viewName(asm.items[8], plan), viewName(asm.items[0], plan)], ['LED', '체결 부품', '아래 케이스']);
  const m = view.meshes[0], src = files[0]; near(Math.max(...m.V), Math.max(...src.V), 0.03); assert.equal(m.F.length, src.F.length, '상자는 모서리가 그대로다');
  for (let k = 0; k < m.N.length; k += 3) near(Math.hypot(m.N[k], m.N[k + 1], m.N[k + 2]), 1, 0.02);
  // 켜지는 부품을 품은 겉껍데기만 비쳐 보이게 하고, 버튼 이름에는 속 스위치 이름을 쓰지 않는다
  assert.deepEqual([...coversOf(view)], ['v0'], 'LED 를 품은 아래 케이스'); assert.equal(coversOf({ ...view, head: { ...view.head, acts: [], always: [] } }).size, 0);
  assert.ok(view.head.acts.every((x) => !/스위치/.test(x.n)), view.head.acts.map((x) => x.n).join());
  const st = viewStart(); let live = viewStep(view, st, 0.05); assert.equal(live.glow.size, 0);
  const lv = []; for (let k = 0; k < 4; k++) { viewPress(view.head, st, 0, true); live = viewStep(view, st, 0.05); if (k === 0) assert.ok(live.pose.has('v2'), '버튼 머리가 눌린다'); viewPress(view.head, st, 0, false); live = viewStep(view, st, 0.05); lv.push(live.glow.get('v6')?.k || 0); }
  assert.ok(lv[0] > 0 && lv[1] > lv[0] && lv[2] > lv[1] && lv[3] === 0, `약·중·강·끔 ${lv}`);
  st.want[0] = 1; for (let k = 0; k < 40; k++) live = viewStep(view, st, 0.05); const lid = live.pose.get('v1'); near(lid.p[1], 20, 0.6); near(lid.p[2], 40, 0.6, '뒤쪽 경첩으로 90도 열린 덮개'); assert.ok(live.pose.has('v2'), '덮개에 붙은 버튼도 같이 열린다');
  // 이름을 빼면 부품 이름이 하나도 남지 않는다. 겉모습만이면 자르기가 없고 속 부품이 빠진다
  const plain = buildView(asm, of, plan, { title: '제품', date: '2026-12-26', live: true, plain: true, moves: false }), pt = JSON.stringify(plain.head); assert.ok(!/케이스|덮개|LED|메인/.test(pt)); assert.deepEqual([plain.head.deep, plain.head.items.length, plain.head.acts.length], [false, 4, 0]);
  // 모터에 붙은 부품이 돈다. 값이 없으면 버튼을 만들지 않는다
  const fan = cleanAssembly({ v: 1, designs: {}, parts: {}, items: [std('b', 'lipo_503040', [0, 0, 10]), block('판', 'board', [50, 30, 1.6], [0, 30, 0]), std('s', 'tact_6x6', [20, 30, 6]), std('m', 'vib_motor_10x3', [0, 60, 10]), block('날개', 'box', [30, 4, 1], [0, 60, 12], { parent: 'm' })] }), fv = openView(buildView(fan, of, planOf(fan, boxes(fan)), { title: '팬', date: '', deep: true, live: true }).bytes), fs = viewStart();
  viewPress(fv.head, fs, 0, true); viewPress(fv.head, fs, 0, false); for (let k = 0; k < 10; k++) live = viewStep(fv, fs, 0.05); assert.ok(live.pose.has('v4') && Math.abs(live.pose.get('v4').q[2]) > 0.05, '날개가 돈다');
  const dead = cleanAssembly({ ...fan, items: fan.items.filter((i) => i.id !== 'b') }); assert.equal(buildView(dead, of, planOf(dead, boxes(dead)), { title: '팬', date: '', deep: true, live: true }).head.acts.length, 0, '전원이 없으면 켜지는 척하지 않는다');
  // 서버 검사: 더 담거나 고친 파일은 받지 않는다
  const bad = (f) => { const h = JSON.parse(JSON.stringify(made.head)); f(h); return viewProblem(h); };
  assert.ok(bad((h) => { h.price = 3; }) && bad((h) => { h.items[0].maker = 'x'; }) && bad((h) => { h.items[0].m = 99; }) && bad((h) => { h.acts[0].outs[0].ma = 20; }) && bad((h) => { h.title = 'x'.repeat(81); }) && bad((h) => { h.moves[0].at = [1, 2]; }));
  assert.throws(() => readHead(new TextEncoder().encode('ISO-10303-21; 원본 STEP 파일 내용')), /고객 보기 파일이 아닙니다/); assert.throws(() => readHead(Uint8Array.from([...made.bytes, 0, 0, 0, 0])), /크기/); assert.throws(() => writeView({ ...made.head, cost: 1 }, []), /만들지 못했습니다/);
  assert.equal(String.fromCharCode(...made.bytes.subarray(0, 4)), MAGIC); assert.equal(made.bytes.length % 4, 0); assert.ok(meshBytes({ n: 5, f: 3, i: 16 }) === 32 + 16 + 20); assert.equal(readView(made.bytes).meshes.length, new Set(asm.items.map((i) => shapeKey(i.src))).size);
}
done('고객 보기 파일');

// ── 7. 모양 줄이기: 촘촘한 공을 정한 수 아래로, 크기는 그대로
{
  const n = 160, V = [], F = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const a = (i / n) * Math.PI, b = (j / n) * 2 * Math.PI; V.push(20 * Math.sin(a) * Math.cos(b), 20 * Math.sin(a) * Math.sin(b), 20 * Math.cos(a)); if (i < n && j < n) { const k = i * (n + 1) + j; F.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); } }
  const m = slimMesh(Float32Array.from(V), Uint32Array.from(F), null, 2); assert.ok(m.F.length / 3 < F.length / 3 / 5); const b = meshBox(m.P); for (let k = 3; k < 6; k++) near(b[k], 20, 1.1);
}
done('모양 줄이기');

// ── 8. 서버 함수를 실제로 돌려 본다: 보기 파일만 받고, 파일이 있는 자리를 고객에게 알려 주지 않고, 미팅 링크와 섞이지 않는다
{
  const view = buildView(base, of, null, { title: '무선 조명', date: '2026-12-26' }).bytes, files = { 'private/ok.agv': view, 'private/raw.step': new TextEncoder().encode('ISO-10303-21; 원본') }, real = globalThis.fetch;
  globalThis.__signed = (uri) => `https://signed.test/${uri}?exp=1`;
  globalThis.__db = { ProtoProject: [{ id: 'p1', tenant_id: 't1', title: '무선 조명' }], ProtoShare: [], ServerErrorLog: [] };
  globalThis.fetch = async (u) => { const f = files[String(u).split('https://signed.test/')[1]?.split('?')[0]]; return f ? new Response(f) : new Response('', { status: 404 }); };
  const { default: run } = await import('../base44/functions/protoShare/entry.ts'), staff = { id: 'u1', account_tier: 'service', tenant_id: 't1', full_name: '직원', is_active: true };
  const post = async (body, user = staff) => { globalThis.__user = user; const r = await run(new Request('https://x', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
  assert.equal((await post({ action: 'create', project_id: 'p1', view: { uri: 'private/raw.step' } })).status, 400); assert.equal((await post({ action: 'create', project_id: 'p1', view: { uri: 'https://example.com/a.agv' } })).status, 400);
  assert.equal((await post({ action: 'create', project_id: 'p1', view: { uri: 'private/ok.agv' } }, null)).status, 401); assert.equal((await post({ action: 'create', project_id: 'p1', view: { uri: 'private/ok.agv' } }, { ...staff, account_tier: 'client' })).status, 403); assert.equal((await post({ action: 'create', project_id: 'p1', view: { uri: 'private/ok.agv' } }, { ...staff, tenant_id: 't2' })).status, 404);
  const a = await post({ action: 'create', project_id: 'p1', view: { uri: 'private/ok.agv' }, days: 7 }), m = await post({ action: 'create', project_id: 'p1', snapshot: { title: '미팅', decisions: ['뚜껑은 투명'] } });
  assert.ok(a.token && a.pin && m.token); const [l1, l2] = [await post({ action: 'list', project_id: 'p1' }), await post({ action: 'list', project_id: 'p1', kind: 'view3d' })];
  assert.deepEqual([l1.shares.map((s) => s.title), l2.shares.map((s) => [s.title, s.parts, s.deep])], [['미팅'], [['무선 조명', 4, false]]]); assert.ok(!JSON.stringify(l2).includes('private/'));
  const ask = await post({ action: 'open', token: a.token }, null), got = await post({ action: 'open', token: a.token, pin: a.pin }, null), wrong = await post({ action: 'open', token: a.token, pin: a.pin === '111111' ? '222222' : '111111' }, null), meet = await post({ action: 'open', token: m.token, pin: m.pin }, null);
  assert.deepEqual([ask.needs_pin, ask.kind, wrong.code, meet.share.decisions], [true, 'view3d', 'wrong_pin', ['뚜껑은 투명']]);
  assert.deepEqual(Object.keys(got.share).sort(), ['date', 'expires_at', 'kind', 'title', 'view_url']); assert.ok(!JSON.stringify(ask).includes('무선'));
  assert.equal((await post({ action: 'confirm', token: a.token, pin: a.pin, index: 0, name: '홍' }, null)).status, 400); await post({ action: 'revoke', id: l2.shares[0].id }); assert.equal((await post({ action: 'open', token: a.token, pin: a.pin }, null)).status, 410);
  globalThis.fetch = real;
}
done('고객 링크 서버');
console.log(`통합 설계실 마무리 검산 ${groups}개 묶음 통과`);
