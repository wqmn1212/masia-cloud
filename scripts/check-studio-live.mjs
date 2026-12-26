// 통합 설계실 작동 검산: 전기값 읽기 · 전압과 전류(이론값, 회로 시뮬레이터와 대조) · 버튼 · 배터리 시간 · 발열 · 문제 찾기 · 여닫기
// 실행: npm run check:studio-live
import assert from 'node:assert/strict';
import { Simulator } from '../src/lib/circuit/solver.js';
import { cleanElecMap, elecOf, guessRole, lightOfWave, sameParts } from '../src/lib/assembly/elec.js';
import { allOn, cleanRun, createRun, daysOf, e24up, emfOf, heatOf, heatRgb, housed, levels, lifeOf, liveIssues, planOf, press, solve, step, stringI, tempOf } from '../src/lib/assembly/live.js';
import { circuitNote, circuitOf } from '../src/lib/assembly/liveCircuit.js';
import { moveToOut, withElec, withMove, withOut, withRun } from '../src/lib/assembly/liveEdit.js';
import { addItems, cleanAssembly, copyItems, moveItem } from '../src/lib/assembly/model.js';
import { cleanMoves, makeMove, motorAxis, newOverlaps, posesOf, posedItems, turnedBy } from '../src/lib/assembly/motion.js';
import { boxOf, boxUnion, qAxis } from '../src/lib/assembly/math.js';
import { STD_PARTS } from '../src/lib/cad/stdParts.js';
import { recipeSize } from '../src/lib/cad/partRecipe.js';

let groups = 0;
const done = (t) => { groups++; console.log(`✓ ${t}`); };
const near = (a, b, tol, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} (기대 ${b} ± ${tol})`);
const std = (id, key, p = [0, 0, 0], o = {}) => ({ id, name: STD_PARTS[key].label, src: { kind: 'std', std: key }, p, q: [0, 0, 0, 1], parent: null, ...o });
const block = (id, shape, size, p = [0, 0, 0], o = {}) => ({ id, name: id, src: { kind: 'block', shape, size }, p, q: [0, 0, 0, 1], parent: null, ...o });
const team = (kind, elec, name = '부품', dims = { l: 10, w: 8, h: 3 }) => ({ name, maker: '', part_no: '', recipe: { shape: 'box', kind, dims }, elec: Object.entries(elec).map(([key, v]) => ({ key, v, ok: true })) });
const asmOf = (items, o = {}) => cleanAssembly({ v: 1, items, designs: {}, parts: {}, ...o });
const bboxOf = (i, asm) => { const s = i.src; if (s.kind === 'std') { const d = STD_PARTS[s.std].size; return [-d[0] / 2, -d[1] / 2, -d[2], d[0] / 2, d[1] / 2, 0]; } const d = s.kind === 'block' ? s.size : recipeSize(asm.parts[`${s.part}@${s.rev}`].recipe); return [-d[0] / 2, -d[1] / 2, 0, d[0] / 2, d[1] / 2, d[2]]; };
const boxesOf = (asm) => new Map(asm.items.map((i) => [i.id, boxOf(bboxOf(i, asm), i.p, i.q)]));
const part = (id, key, p = [0, 0, 0], o = {}) => ({ id, name: id, src: { kind: 'part', part: key, rev: 1 }, p, q: [0, 0, 0, 1], parent: null, ...o });
const keys = (l) => l.map((i) => i.key), has = (l, re) => l.some((i) => re.test(i.key));

// ── 1. 전기값: 직접 넣은 것 → 데이터시트 → 흔한 값. 모르는 값은 비워 둔다
{
  const parts = { 'v@1': team('led', { v_typ: 3.4, i_typ: 60, i_max: 100, wave: 415 }), 'n@1': team('led', { wave: 625 }), 'm@1': team('motor', { v_typ: 6, res: 12, i_typ: 90 }), 's@1': team('speaker', { res: 8, power: 1000 }), 'c@1': team('connector', {}, 'USB-C 단자'), 'j@1': team('connector', {}, '2핀 하네스'), 'p@1': team('led', { v_typ: 3, power: 3000 }) };
  const items = [part('a', 'v'), part('b', 'n'), part('c', 'm'), part('d', 's'), part('e', 'c'), part('f', 'j'), part('g', 'p'), std('x', 'led_5mm'), std('y', 'screw_m3x6'), block('z', 'board', [50, 30, 1.6]), { ...block('w', 'box', [30, 20, 5]), name: '배터리 팩' }];
  const asm = asmOf(items, { parts, run: { elec: { a: { v: { i_typ: 40 } }, x: { light: 'red' } } } }), of = (id, a = asm) => elecOf(a.items.find((i) => i.id === id), a);
  assert.deepEqual([of('a').vals.i_typ, of('a').vals.v_typ.from, of('a').light], [{ v: 40, from: 'hand', ok: true }, 'sheet', 'violet']);
  assert.deepEqual([of('b').missing, of('b').light], [['v_typ', 'i_typ'], 'red'], '데이터시트에 없는 값은 지어내지 않는다');
  near(of('c').vals.i_peak.v, 500, 0.01); near(of('d').vals.v_typ.v, 2.828, 0.01); near(of('d').vals.i_typ.v, 353.6, 0.2); near(of('g').vals.i_typ.v, 1000, 0.01);
  assert.deepEqual(['e', 'f', 'y', 'z'].map((i) => of(i).role), ['supply', 'none', 'none', 'board']);
  assert.deepEqual([of('x').vals.v_typ.v, of('x').vals.v_typ.from], [1.9, 'std']);
  assert.deepEqual([of('w').role, of('w').guess, of('w').sure], ['none', 'battery', false], '이름만 보고 전기 부품으로 쓰지 않고 묻는다');
  assert.deepEqual(['LED 5 mm', '위 케이스', 'PCB', '바이브레이션 모터', '택트 스위치', '덮개'].map(guessRole), ['led', null, 'board', 'motor', 'switch', null]);
  assert.deepEqual([395, 415, 460, 525, 590, 625, 850].map(lightOfWave), ['violet', 'violet', 'blue', 'green', 'yellow', 'red', 'ir']);
  const ids = new Set(['a', 'b']);
  assert.deepEqual(cleanElecMap({ a: { role: 'led', v: { v_typ: '3.1', hack: 5, i_typ: -4, res: NaN }, light: '없음', cap: 'zz', turns: ['b', 'b', 'a', 'zz'], axis: 'w' }, zz: { role: 'led' }, b: {} }, ids), { a: { role: 'led', v: { v_typ: 3.1 }, turns: ['b'] } });
  assert.equal(sameParts(addItems(asm, [std('x2', 'led_5mm')]).items, asm.items.find((i) => i.id === 'x')).length, 2);
  // 기본 케이스가 만든 속 부품은 이름표로 안다. 배터리 용량만 크기로 어림한다
  const d = (part, name) => ({ id: part, name, src: { kind: 'design', design: 'd1', part }, p: [0, 0, 0], q: [0, 0, 0, 1], parent: null }), made = asmOf([d('battery', '배터리 (리튬 폴리머)'), d('usb', 'USB-C 커넥터'), d('pcb', '메인 기판'), d('tact_1', '택트 스위치 1'), d('button_1', '버튼 1'), d('upper_case', '위 케이스')], { designs: { d1: { template: 'box', params: {} } } });
  assert.deepEqual(made.items.map((i) => elecOf(i, made).role), ['battery', 'supply', 'board', 'switch', 'none', 'none']); assert.deepEqual([elecOf(made.items[0], made).missing, elecOf(made.items[0], made, [0, 0, 0, 40, 30, 5]).vals.capacity], [['capacity'], { v: 600, from: 'est', ok: true }]);
  const mp = planOf(made, new Map([['battery', [0, 0, 0, 40, 30, 5]]])); assert.deepEqual([mp.src.id, mp.src.cap, mp.sws[0].cap], ['battery', 0.6, 'button_1']);
  // 복사하면 직접 넣은 전기값도 따라간다
  const two = copyItems(asm, 'x', [10, 0, 0]); assert.equal(two.asm.run.elec[two.ids[0]].light, 'red');
}
done('전기값 읽기');

// ── 2. 전압과 전류: 손계산, 그리고 회로 시뮬레이터(절점 해석)와 대조
const kit = (extra = [], run) => asmOf([std('bat', 'lipo_503040'), block('pcb', 'board', [50, 30, 1.6]), std('sw', 'tact_6x6', [0, 0, 5], { parent: 'pcb' }), std('l1', 'led_5mm', [10, 0, 10], { parent: 'pcb' }), std('l2', 'led_5mm', [18, 0, 10], { parent: 'pcb' }), ...extra], run ? { run } : {});
{
  assert.deepEqual([4.1, 35, 39.3, 100, 0].map(e24up), [4.3, 36, 43, 100, 1]);
  const plan = planOf(kit()), o = plan.outs[0];
  assert.deepEqual([plan.src.id, plan.via, plan.outs.length, o.n, o.sw, o.act, o.how, o.r], ['bat', 'board', 1, 2, 'sw', 'toggle', 'r', 43]);
  // 다이오드 식을 거꾸로 풀어 확인: V = 3.0 + 2VT ln(I/20mA) + 43 I
  const i = stringI(o, 3.7); near(3.0 + 2 * 0.0258649 * Math.log(i / 0.02) + 43 * i, 3.7, 1e-6); near(i, 0.01655, 0.0002);
  assert.ok(stringI(o, 4.2) <= 0.030, '꽉 찼을 때도 최대 전류를 넘지 않는 저항을 고른다');
  const off = solve(plan, { lv: {} }); near(off.i, 0.00005, 1e-9); near(off.v, 4.2 - 0.18 * 0.00005, 1e-6);
  // 회로 시뮬레이터로 같은 회로를 풀어 전원 전압과 LED 전류를 맞춰 본다 (직렬·병렬·스위치 포함, 여러 조합)
  const parts = { 'w@1': team('led', { v_typ: 3.2, i_typ: 60, i_max: 90 }), 'h@1': team('heater', { v_typ: 5, power: 1500 }), 'd@1': team('module', { v_typ: 3.3, i_typ: 35, v_min: 2.7, v_max: 4.5 }) };
  const cases = [
    { items: [std('b', 'cell_18650'), std('l1', 'led_5mm')], run: {} },
    { items: [std('b', 'coin_cr2032'), std('l1', 'led_3mm')], run: { elec: { l1: { light: 'red' } } } },
    { items: [std('u', 'usb_c'), ...['a', 'c', 'd', 'e'].map((k) => std(k, 'led_5mm'))], run: { elec: Object.fromEntries(['a', 'c', 'd', 'e'].map((k) => [k, { light: 'red' }])), outs: [{ id: 'o', items: ['a', 'c', 'd', 'e'], ser: 2, sw: null }] } },
    { items: [std('b', 'lipo_503040'), std('s', 'tact_6x6'), part('w1', 'w'), part('w2', 'w'), part('w3', 'w'), part('m', 'd')], run: { via: 'wire', src: 'b' }, parts },
    { items: [std('b', 'cell_21700'), part('w1', 'w'), part('m', 'd'), std('v', 'vib_motor_10x3')], run: { src: 'b', idle: 0 }, parts },
  ];
  for (const [n, c] of cases.entries()) {
    const plan2 = planOf(asmOf(c.items, { run: { idle: 0, ...c.run }, parts: c.parts || {} })), mine = solve(plan2, { lv: allOn(plan2), soc: 50 }), e = emfOf(plan2.src, 50), cir = circuitOf(plan2, { emf: e }), sim = new Simulator(cir, { dt: 1e-5 });
    for (let k = 0; k < 40; k++) sim.step();
    const top = sim.voltageAt(0, 0) - sim.voltageAt(0, cir.parts[0].y1);
    near(top, mine.v, 0.004, `경우 ${n + 1} 전원 전압`);
    for (const o2 of plan2.outs.filter((x) => x.role === 'led')) { const led = cir.parts.find((p) => p.id === cir.tap[o2.id][0]), d = sim.voltageAt(led.x1, led.y1) - sim.voltageAt(led.x2, led.y2), i2 = o2.i * Math.exp((d - o2.v) / (2 * 0.0258649)); near(i2 / mine.outs[o2.id].one, 1, 0.03, `경우 ${n + 1} LED 전류`); }
    assert.ok(circuitNote(plan2, cir.cut).length > 20);
  }
  // 드라이버: 배터리가 닳아도 LED 전류는 그대로, 전원 전류는 늘어난다. 3.0 V × 20 mA × 2개 ÷ 0.85 ÷ 3.7 V
  const cc = planOf(kit([], { outs: [{ id: 'o', items: ['l1', 'l2'], how: 'cc', sw: 'sw' }], idle: 0 })), hi = solve(cc, { lv: { o: 1 }, soc: 100 }), lo = solve(cc, { lv: { o: 1 }, soc: 10 });
  near(hi.outs.o.one, 0.02, 1e-9); near(lo.outs.o.one, 0.02, 1e-9); assert.ok(lo.i > hi.i * 1.1); near(solve(cc, { lv: { o: 1 }, soc: 25 }).i, (3 * 0.02 * 2) / 0.85 / 3.69, 0.0005);
  // 모터: 정격 전압이면 정격 전류와 정격 빠르기, 막 돌기 시작할 때는 멈춤 전류
  const mo = planOf(asmOf([std('v', 'vib_motor_10x3')], { run: { src: 'adapter', dc_v: 3, dc_a: 1 } })), id = mo.outs[0].id, run = solve(mo, { lv: { [id]: 1 } }), st = solve(mo, { lv: { [id]: 1 }, w: { [id]: 0 } });
  near(run.i, 0.075, 0.001); near(run.outs[id].speed, 1, 0.01); near(st.i, 0.12, 0.002); for (const [v, s1, i1] of [[4.2, 1.322, 0.1087], [1.5, 0.457, 0.0394]]) { const p2 = planOf(asmOf([std('v', 'vib_motor_10x3')], { run: { src: 'adapter', dc_v: v, dc_a: 1 } })), r2 = solve(p2, { lv: { [id]: 1 } }); near(r2.outs[id].speed, s1, 0.02, `${v} V 빠르기`); near(r2.i, i1, 0.002, `${v} V 전류`); }
}
done('전압과 전류, 회로 시뮬레이터 대조');

// ── 3. 버튼: 켜고 끔, 누르는 동안, 단계, 함께 켜지는 묶음
{
  const asm = kit([std('v', 'vib_motor_10x3', [0, 10, 5], { parent: 'pcb' }), std('sw2', 'tact_6x6')]), plan = planOf(asm), s = createRun(plan), [led, mot] = plan.outs;
  assert.deepEqual([led.sw, mot.sw], ['sw', 'sw2'], '버튼이 넉넉하면 하나씩 맡긴다');
  const tap = (p, r, id) => { press(p, r, id, true); step(p, r, 0.05); press(p, r, id, false); step(p, r, 0.05); };
  tap(plan, s, 'sw'); assert.ok(s.sol.outs[led.id].on && !s.sol.outs[mot.id].on); tap(plan, s, 'sw'); assert.ok(!s.sol.outs[led.id].on);
  tap(plan, s, 'sw2'); const i0 = s.peak.i; for (let k = 0; k < 40; k++) step(plan, s, 0.05); assert.ok(i0 > s.sol.i * 1.1, '모터가 막 돌 때 전류가 더 크다'); near(s.w[mot.id], solve(plan, { lv: { [mot.id]: 1 }, soc: s.soc }).outs[mot.id].speed, 0.01);
  const h = planOf({ ...asm, run: { outs: [{ id: 'o', items: ['l1', 'l2'], act: 'hold', sw: 'sw' }, { id: 'm', items: ['v'], act: 'steps', sw: 'sw' }] } }), r = createRun(h);
  press(h, r, 'sw', true); step(h, r, 0.05); assert.deepEqual([levels(h, r).o, levels(h, r).m], [1, 0.3]); press(h, r, 'sw', false); assert.deepEqual([levels(h, r).o, levels(h, r).m], [0, 0.3]);
  for (const v of [0.6, 1, 0]) { tap(h, r, 'sw'); assert.equal(levels(h, r).m, v); }
  // 기판 없이 바로 이으면 누르는 동안만, 눌러서 유지되는 스위치면 계속
  const wire = (latch) => planOf(asmOf([std('bat', 'cell_18650'), std('sw', 'tact_6x6'), std('l1', 'led_5mm')], { run: latch ? { elec: { sw: { latch: true } } } : {} }));
  for (const [latch, want] of [[false, 0], [true, 1]]) { const p = wire(latch), q = createRun(p); assert.equal(p.via, 'wire'); press(p, q, 'sw', true); assert.equal(levels(p, q)[p.outs[0].id], 1); press(p, q, 'sw', false); assert.equal(levels(p, q)[p.outs[0].id], want); }
}
done('버튼과 켜고 끄기');

// ── 4. 배터리 시간: 일정한 전류면 용량 ÷ 전류
{
  const parts = { 'd@1': team('module', { v_typ: 3.7, i_typ: 100, v_min: 2.5, v_max: 4.5 }) };
  const plan = planOf(asmOf([std('b', 'cell_18650'), part('m', 'd')], { parts, run: { idle: 0, use: 60 } })), l = lifeOf(plan, allOn(plan));
  near(l.h, (2.5 * 0.9) / 0.1, 0.3); assert.equal(l.end, 'empty');
  const plan2 = planOf(kit([], { idle: 0.1, use: 60, outs: [{ id: 'o', items: ['l1', 'l2'], how: 'cc', sw: 'sw' }] })), on = lifeOf(plan2, allOn(plan2)), d = daysOf(plan2);
  near(d.rest, (0.6 * 0.9) / 0.0001 / 24, 1); near(d.days, 0.54 / (on.i + 0.0001 * 23), 0.05);
  // 켜 보기에서 줄어드는 잔량도 같은 셈이다: 한 시간을 빨리 감는다
  const s = createRun(plan); for (let k = 0; k < 360; k++) step(plan, s, 0.01, { fast: 1000 }); near(100 - s.soc, (0.1 * 1 * 100) / (2.5 * 0.9), 0.02);
  const t = createRun(plan, { soc: 0.5 }); for (let k = 0; k < 3000 && !t.dead; k++) step(plan, t, 0.01, { fast: 1000 }); assert.ok(t.dead); step(plan, t, 0.01); assert.equal(t.sol.outs[plan.outs[0].id].on, false, '다 닳으면 꺼진다');
}
done('배터리 시간');

// ── 5. 발열: 열은 모두 밖으로 나간다. 넓이가 커지면 덜 뜨겁다
{
  const parts = { 'p@1': team('led', { v_typ: 3, i_typ: 350, i_max: 700, t_max: 100 }, 'LED', { l: 3.5, w: 3.5, h: 1 }) };
  const make = (size) => asmOf([block('bot', 'box', [size, size * 0.6, 30], [0, 0, -5]), std('u', 'usb_c'), block('pcb', 'board', [50, 30, 1.6]), part('w', 'p', [0, 0, 1.6], { parent: 'pcb' })], { parts, run: { src: 'adapter', dc_v: 5, dc_a: 2, outs: [{ id: 'o', items: ['w'], how: 'cc', sw: null }], idle: 0 } });
  const plan = planOf(make(100)), boxes = boxesOf(plan.asm), sol = solve(plan, { lv: { o: 1 } }), h = heatOf(plan, sol, boxes);
  assert.equal(housed(plan, boxes), true); near(h.total, 1.05 * 0.7 + 1.05 / 0.85 - 1.05, 0.01, '열 = LED 열 70% + 드라이버 손실');
  const all = [...boxes.values()].reduce((a, b) => boxUnion([a, b])), [x, y, z] = [0, 1, 2].map((k) => (all[k + 3] - all[k]) / 1000); near(h.surf, h.total / (10 * 2 * (x * y + y * z + z * x)), 0.01, '겉면 온도차 × 열전달 × 넓이 = 나는 열');
  const at = plan.amb + h.air + h.items.w.own + h.items.w.base; assert.ok(at > 70 && at < 160, `1 W LED ${at}`);
  const big = planOf(make(300)); assert.ok(heatOf(big, sol, boxesOf(big.asm)).surf < h.surf / 3);
  const s = createRun(plan); for (let k = 0; k < 4000; k++) step(plan, s, 0.05, { fast: 60, boxes }); near(tempOf(plan, s, 'w'), at, 0.5, '오래 켜 두면 어림한 온도에 닿는다'); assert.ok(tempOf(plan, createRun(plan), 'w') === plan.amb);
  const hot = planOf({ ...plan.asm, run: { ...plan.asm.run, elec: { w: { v: { t_max: Math.floor(at) - 5 } } } } }); assert.ok(has(liveIssues(hot, boxes), /^hotw/)); assert.ok(!has(liveIssues(plan, boxes), /^hotw/)); console.log(`  1 W LED 를 100 mm 케이스에 넣고 오래 켜면 약 ${Math.round(at)} °C, 겉면 ${Math.round(plan.amb + h.surf)} °C`);
}
done('발열');

// ── 6. 문제 찾기: 있는 문제는 잡고, 멀쩡하면 말하지 않는다
{
  const parts = { 'v@1': team('led', { v_typ: 3.4, i_typ: 20, i_max: 30, wave: 415 }, '보라 LED'), 'd@1': team('module', { v_typ: 3.3, i_typ: 80, v_min: 3, v_max: 3.6 }, '무선 모듈'), 'g@1': team('motor', { v_typ: 3.7, i_typ: 400, i_peak: 4000, v_max: 4.5 }, '감속 모터'), 'n@1': team('led', {}, '모르는 LED') };
  const chk = (items, run) => { const p = planOf(asmOf(items, { parts, run })); return liveIssues(p, boxesOf(p.asm)); }, sev = (l, key) => l.find((i) => i.key.startsWith(key))?.level;
  const good = liveIssues(planOf(kit()), boxesOf(kit())); assert.deepEqual(good.filter((i) => i.level !== 'info'), [], JSON.stringify(good));
  assert.ok(has(chk([std('l', 'led_5mm')]), /^src$/)); assert.ok(has(chk([block('a', 'box', [5, 5, 5])]), /^none$/)); assert.ok(has(chk([std('b', 'cell_18650'), part('n', 'n')]), /^need/));
  // 코인 전지로 흰색 LED: 전압도 전류도 모자란다
  const coin = chk([std('b', 'coin_cr2032'), part('v', 'v')]); assert.equal(sev(coin, 'vf'), 'bad'); assert.equal(coin.find((i) => i.key.startsWith('vf')).fix.set.how, 'cc');
  assert.equal(sev(chk([std('b', 'coin_cr2032'), std('m', 'vib_motor_10x3')]), 'imax'), 'bad');
  // 저항을 너무 작게 넣으면 과전류, 고침을 누르면 사라진다
  const small = { outs: [{ id: 'o', items: ['l1', 'l2'], sw: 'sw', r: 5 }] }, hot = liveIssues(planOf(kit([], small)), null), f = hot.find((i) => i.key.startsWith('imax')); assert.equal(f.level, 'bad');
  assert.ok(!has(liveIssues(planOf(kit([], { outs: [{ ...small.outs[0], ...f.fix.set }] })), null), /^imax/));
  // 닳으면 어두워지는 LED
  assert.equal(sev(chk([std('b', 'lipo_503040'), part('v', 'v')]), 'dim'), 'warn'); assert.ok(!has(chk([std('b', 'lipo_503040'), part('v', 'v')], { outs: [{ id: 'o', items: ['v'], how: 'cc', sw: null }] }), /^dim/));
  // 큰 모터가 돌기 시작할 때 모듈이 꺼진다. 큰 전지면 괜찮다
  const dip = [part('m', 'g'), part('w', 'd'), std('s', 'tact_6x6'), block('pcb', 'board', [50, 30, 1.6])]; assert.equal(sev(chk([std('b', 'lipo_503040'), ...dip]), 'dip'), 'bad'); assert.ok(!has(chk([std('b', 'cell_21700'), ...dip]), /^(dip|weak)/));
  // 켜 보면 정말 꺼졌다가 다시 켜진다
  const pl = planOf(asmOf([std('b', 'lipo_503040'), ...dip], { parts })), s = createRun(pl, { soc: 50 }), mod = pl.outs.find((o) => o.role === 'module').id; let fell = false; step(pl, s, 0.05); press(pl, s, 's', true); press(pl, s, 's', false); for (let k = 0; k < 100; k++) { step(pl, s, 0.02); fell ||= s.off.has(mod); } assert.ok(fell && !s.off.has(mod));
  // 버튼이 전류를 바로 끊는 경우
  const wire = chk([std('b', 'lipo_503040'), std('s', 'tact_6x6'), std('m', 'vib_motor_10x3')]); assert.equal(sev(wire, 'swi'), 'bad'); assert.equal(sev(wire, 'swh'), 'info'); assert.ok(!has(chk([std('b', 'lipo_503040'), std('s', 'tact_6x6'), std('m', 'vib_motor_10x3')], { via: 'board' }), /^sw/));
  // 3 V 모터에 리튬 전지: 세기를 줄이면 사라진다
  const vm = chk([std('b', 'lipo_503040'), std('m', 'vib_motor_10x3')]).find((i) => i.key.startsWith('vm')); assert.equal(vm.level, 'warn'); assert.ok(!has(chk([std('b', 'lipo_503040'), std('m', 'vib_motor_10x3')], { outs: [{ id: 'o', items: ['m'], sw: null, ...vm.fix.set }] }), /^(vm|stuck)/));
  assert.equal(sev(chk([std('u', 'usb_c'), part('w', 'd')], { via: 'wire' }), 'vx'), 'bad'); assert.equal(sev(chk([std('u', 'usb_c'), part('w', 'd')]), 'reg'), 'info'); assert.equal(sev(chk([std('b', 'lipo_503040'), part('w', 'd')]), 'rest'), 'warn');
  for (const i of [...coin, ...wire, ...hot]) assert.ok(!/undefined|NaN|Infinity|null/.test(i.text + i.title), i.text);
}
done('문제 찾기');

// ── 7. 저장과 정리: 부품이 빠지면 설정도 빠지고, 새로 넣은 같은 부품은 한 묶음이 된다
{
  const ids = new Set(['a', 'b', 's']);
  assert.deepEqual(cleanRun({ outs: [{ id: 'o', items: ['a', 'zz', 'a'], sw: 'gone', act: 'x', how: 'cc', r: 'abc', ser: 2.4, duty: 500, name: ' 위 ' }, { id: 'p', items: ['a'] }, { items: ['b'] }], src: 'zz', via: 'x', use: 99999, amb: 'x', shut: 1 }, ids), { outs: [{ id: 'o', items: ['a'], name: '위', how: 'cc', ser: 2, duty: 100 }], use: 1440 });
  assert.equal(cleanRun({}, ids), null); assert.equal(cleanRun(null, ids), null); assert.equal(cleanAssembly({ items: [std('a', 'led_5mm')] }).run, undefined, '작동을 안 쓴 조립은 그대로');
  const asm = kit([], { outs: [{ id: 'o', items: ['l1', 'l2'], how: 'cc', sw: null }] }), more = planOf(addItems(asm, [std('l3', 'led_5mm')])); assert.deepEqual([more.outs.length, more.outs[0].n, more.outs[0].how, more.outs[0].sw], [1, 3, 'cc', null]);
  const again = cleanAssembly(JSON.parse(JSON.stringify(asm))); assert.deepEqual(again.run, asm.run);
}
done('저장과 정리');

// ── 8. 화면에서 고치기: 하나를 고쳐도 나머지 버튼과 묶음은 그대로다
{
  const asm = kit([std('v', 'vib_motor_10x3', [0, 10, 5]), std('sw2', 'tact_6x6')]), show = (a) => planOf(a).outs.map((o) => [o.id, o.items.length, o.sw]);
  assert.deepEqual(show(asm), [['o_l1', 2, 'sw'], ['o_v', 1, 'sw2']]);
  const a = withOut(asm, planOf(asm), 'o_v', { duty: 60 }); assert.deepEqual(show(a), show(asm), '모터만 고쳐도 버튼이 서로 바뀌지 않는다'); assert.equal(planOf(a).outs[1].duty, 0.6);
  const b = withOut(a, planOf(a), 'o_l1', { sw: null, r: 100 }); assert.deepEqual([planOf(b).outs[0].sw, planOf(b).outs[0].r], [null, 100]); const c = withOut(b, planOf(b), 'o_l1', { sw: 'auto', r: null }); assert.deepEqual([planOf(c).outs[0].sw, planOf(c).outs[0].r], ['sw', 43]);
  for (const id of ['l1', 'l2']) { const d = moveToOut(b, planOf(b), id), o = planOf(d).outs; assert.deepEqual([o.length, o[0].items, o[1].items, new Set(o.map((x) => x.id)).size], [3, ['l1'], ['l2'], 3], `${id} 만 따로`); assert.ok(o.slice(0, 2).every((x) => x.r === 100 && x.sw === null)); const back = moveToOut(d, planOf(d), 'l2', o[0].id); assert.deepEqual(planOf(back).outs.map((x) => x.n), [2, 1]); }
  assert.equal(moveToOut(asm, planOf(asm), 'v'), asm); assert.equal(moveToOut(asm, planOf(asm), 'v', 'o_l1'), asm, '모터를 LED 묶음에 넣을 수 없다');
  const e = withElec(asm, ['l1', 'l2'], { light: 'blue', v: { i_typ: 15 } }); assert.deepEqual([e.run.elec.l2.v.i_typ, planOf(e).outs[0].i], [15, 0.015]); const f = withElec(e, ['l1', 'l2'], { light: null, v: { i_typ: null } }); assert.equal(f.run, undefined, '다 지우면 처음과 같다'); assert.equal('run' in f, false);
  assert.deepEqual(withElec(e, ['l1'], { role: 'module' }).run.elec.l1, { role: 'module', light: 'blue' }, '역할을 바꾸면 앞 값은 버린다');
  assert.equal(withRun(asm, { use: 90 }).run.use, 90); assert.equal(withRun(withRun(asm, { use: 90 }), { use: null }).run, undefined);
  const it = asm.items[1], m = withMove(asm, it, [-25, -15, 0, 25, 15, 1.6], { side: 'left', to: 120 }); assert.equal(m.run.moves[0].to, 120); assert.equal(withMove(m, it, null, null).run, undefined); assert.equal(m.items, asm.items, '조립 자리는 그대로');
  assert.deepEqual([20, 45, 200].map(heatRgb), [[120, 150, 190], [240, 210, 90], [215, 45, 40]]);
}
done('화면에서 고치기');

// ── 9. 움직임: 뚜껑은 경첩을 축으로 열리고, 모터에 붙은 것은 돈다. 원래 자리는 바뀌지 않는다
{
  const lid = block('lid', 'box', [60, 40, 3], [0, 0, 20]), knob = block('knob', 'box', [5, 5, 5], [0, -15, 23], { parent: 'lid' }), asm0 = asmOf([block('body', 'box', [60, 40, 20]), lid, knob]), bb = (i) => bboxOf(i, asm0), boxes = boxesOf(asm0);
  const mv = makeMove(asm0.items[1], boxes.get('lid'), { side: 'back', to: 90 }), asm = cleanAssembly({ ...asm0, run: { moves: [mv] } }); assert.equal(asm.run.moves.length, 1);
  const pos = posesOf(asm, { open: { [mv.id]: 1 } }, bb), b = boxOf(bb(lid), pos.get('lid').p, pos.get('lid').q); near(b[2], 20, 0.01); near(b[5], 60, 0.01, '90도 열면 뚜껑이 선다'); near(b[1], 20, 0.01); near(b[4], 23, 0.01, '두께만큼 뒤로 나간다');
  const k = boxOf(bb(knob), pos.get('knob').p, pos.get('knob').q); assert.ok(k[5] > 50, '손잡이도 같이 올라간다'); assert.equal(pos.has('body'), false); assert.deepEqual(asm.items[1].p, [0, 0, 20]);
  for (const [side, axis, sign] of [['front', 1, -1], ['left', 0, -1], ['right', 0, 1]]) { const m = makeMove(asm0.items[1], boxes.get('lid'), { side, to: 90 }), p = posesOf({ ...asm0, run: { moves: [m] } }, { open: { [m.id]: 1 } }, bb).get('lid'), e = boxOf(bb(lid), p.p, p.q); assert.ok(e[5] > 55 && Math.abs(e[axis + (sign > 0 ? 0 : 3)]) > 19, `${side} ${e}`); }
  // 돌려 놓은 부품도, 옮긴 뒤에도 축이 따라간다
  const turned = moveItem(asm, 'lid', [100, 5, 20], qAxis([0, 0, 1], 90)), p2 = posesOf(turned, { open: { [mv.id]: 1 } }, bb).get('lid'), b2 = boxOf(bb(lid), p2.p, p2.q); near(b2[5], 60, 0.01); near(b2[2], 20, 0.01);
  const sl = makeMove(asm0.items[1], boxes.get('lid'), { kind: 'slide', side: 'front', to: 25 }), p3 = posesOf({ ...asm0, run: { moves: [sl] } }, { open: { [sl.id]: 0.5 } }, bb).get('lid'); near(p3.p[1], -12.5, 1e-6);
  assert.deepEqual(cleanMoves([{ item: 'lid', kind: 'swing', dir: [0, 0, 0], at: [0, 0, 0], to: 90 }, { item: 'gone', kind: 'slide', dir: [1, 0, 0], to: 5 }, { item: 'lid', kind: 'slide', dir: [1, 0, 0], to: 'x' }], new Set(['lid'])), []);
  // 모터에 붙은 날개
  const fan = asmOf([std('m', 'vib_motor_10x3', [10, 0, 0]), block('blade', 'box', [20, 4, 1], [10, 0, 0], { parent: 'm' }), block('tip', 'box', [2, 2, 2], [18, 0, 1], { parent: 'blade' })]), q = posesOf(fan, { turn: { m: 90 } }, (i) => bboxOf(i, fan)); assert.deepEqual([...turnedBy(fan, 'm')], ['blade', 'tip']); near(q.get('tip').p[0], 10, 1e-6); near(q.get('tip').p[1], 8, 1e-6); assert.equal(q.has('m'), false);
  assert.equal(motorAxis(fan.items[1], fan, [-10, -2, 0, 10, 2, 1]).key, 'x', '모양만 아는 부품은 긴 쪽을 축으로 본다');
  assert.deepEqual(newOverlaps({ overlaps: [{ a: 'x', b: 'y', depth: 0.5 }] }, { overlaps: [{ a: 'y', b: 'x', depth: 0.55 }, { a: 'x', b: 'z', depth: 0.4 }] }).map((o) => o.b), ['z']);
  assert.equal(posedItems(asm, { open: {} }, bb)[1], asm.items[1]);
}
done('움직임');
console.log(`통합 설계실 작동 검산 ${groups}묶음 통과`);
