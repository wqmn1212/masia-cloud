// 기구 시험 작동 검산: 관절 자동 추정, 움직임 간섭(힌지·슬라이드·회전·누름), 고치기 제안, 넘어짐 각도, 시험 작동 실행기
// 실행: npm run check:mechanism
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {
  eulerXYZ, axisAngle, sdfLocal, surfaceSamples, suggestJoints, makeChecker, describeSweep, fixSuggestions,
  tipStability, massModel, driveValue, normalizeJoint, jointFrames, moversOf, homeValue,
} from '../src/lib/devkit/mechanism.js';
import { testContext, planTests, runTest, runAll, compactRun } from '../src/lib/devkit/testRun.js';
import { createSim, stepSim, setInput } from '../src/lib/devkit/deviceSim.js';
import { simLinks } from '../src/lib/devkit/simLinks.js';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('✓', name); };
const okAsync = async (name, fn) => { await fn(); n++; console.log('✓', name); };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} (기대 ${b} ± ${tol})`);

// 상자 제품: 본체 + 뚜껑(손잡이) + 기판 + 팬 + 버튼
const body = { id: 'body', name: '본체', layer: 'SHELL', shape: 'box', size: { x: 100, y: 50, z: 80 }, position: { x: 0, y: 25, z: 0 } };
const lid = { id: 'lid', name: '뚜껑', layer: 'SHELL', shape: 'box', size: { x: 100, y: 6, z: 80 }, position: { x: 0, y: 53, z: 0 } };
const grip = { id: 'grip', name: '손잡이', layer: 'SHELL', shape: 'box', size: { x: 30, y: 6, z: 8 }, position: { x: 0, y: 59, z: 34 } };
const pcb = { id: 'pcb', name: '제어 기판', layer: 'PCB', shape: 'box', size: { x: 60, y: 2, z: 40 }, position: { x: 0, y: 10, z: 0 } };
const fan = { id: 'fan', name: '팬', layer: 'INTERNAL', shape: 'cylinder', size: { x: 40, y: 10, z: 40 }, position: { x: 20, y: 30, z: 0 } };
const parts = [body, lid, grip, pcb, fan];
const features = [{ id: 'f_lid', kind: 'lid', name: '뚜껑 감지' }, { id: 'f_fan', kind: 'motor', name: '팬', part_id: 'fan' }, { id: 'f_btn', kind: 'button', name: '전원 버튼' }];

ok('회전 행렬: three.js Euler XYZ·축 회전과 같다', () => {
  for (const deg of [{ x: 30, y: -50, z: 70 }, { x: 90, y: 0, z: 0 }, { x: -12, y: 140, z: 5 }]) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...['x', 'y', 'z'].map((k) => (deg[k] * Math.PI) / 180), 'XYZ'));
    const e = m.elements; // 열 우선
    const R = eulerXYZ(deg);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) near(R[i * 3 + j], e[j * 4 + i], 1e-9, `R[${i}${j}]`);
  }
  const q = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 2, 3).normalize(), 0.7).elements;
  const R = axisAngle([1, 2, 3], (0.7 * 180) / Math.PI);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) near(R[i * 3 + j], q[j * 4 + i], 1e-9, `축 회전 R[${i}${j}]`);
});

ok('거리 함수: 상자·원통·구·원환 안팎과 표면 점', () => {
  near(sdfLocal(body, [0, 0, 0]), -25, 1e-9, '상자 중심 = −(가장 가까운 면)');
  near(sdfLocal(body, [60, 0, 0]), 10, 1e-9, '상자 밖 10 mm');
  near(sdfLocal(fan, [25, 0, 0]), 5, 1e-6, '원통 옆 5 mm');
  near(sdfLocal(fan, [0, 8, 0]), 3, 1e-6, '원통 위 3 mm');
  near(sdfLocal({ shape: 'sphere', size: { x: 20, y: 20, z: 20 } }, [15, 0, 0]), 5, 1e-6, '구');
  near(sdfLocal({ shape: 'torus', size: { x: 40, y: 4, z: 40 } }, [18, 0, 0]), -2, 1e-6, '원환 관 중심선 = −관 반지름');
  near(sdfLocal({ shape: 'torus', size: { x: 40, y: 4, z: 40 } }, [20, 0, 0]), 0, 1e-6, '원환 바깥 표면');
  for (const p of [body, fan, { shape: 'rounded_box', size: { x: 30, y: 20, z: 10 } }, { shape: 'sphere', size: { x: 20, y: 30, z: 20 } }, { shape: 'cone', size: { x: 20, y: 30, z: 20 } }]) {
    const worst = Math.max(...surfaceSamples(p).map((s) => Math.abs(sdfLocal(p, s))));
    assert.ok(worst < 0.8, `${p.shape} 표면 점이 표면 위 (최대 ${worst.toFixed(2)})`);
  }
});

const links = { fan: { feature_id: 'f_fan', kind: 'motor' } };
const joints = suggestJoints(parts, features, { links });
const lidJ = joints.find((j) => j.part_ids[0] === 'lid');

ok('관절 자동 추정: 뚜껑 힌지(뒤 아래 모서리, 손잡이 같이), 팬 회전(모터 연결)', () => {
  assert.ok(lidJ, '뚜껑 힌지');
  assert.equal(lidJ.type, 'hinge');
  assert.deepEqual(lidJ.part_ids, ['lid', 'grip'], '손잡이가 뚜껑과 같이 움직임');
  assert.deepEqual(lidJ.axis.map((x) => Math.round(x) + 0), [-1, 0, 0], '양수 = 앞이 들림');
  assert.deepEqual(lidJ.origin.map((x) => Math.round(x) + 0), [0, 50, -40], '경첩 = 뒤 아래 모서리');
  assert.equal(lidJ.drive, 'lid', '뚜껑 감지가 있으면 뚜껑 조작으로 움직임');
  const fj = joints.find((j) => j.part_ids[0] === 'fan');
  assert.equal(fj.type, 'spin');
  assert.equal(fj.drive, 'f:f_fan');
  assert.deepEqual(fj.axis.map((x) => Math.round(x) + 0), [0, 1, 0]);
  // 열면 뚜껑 앞이 위로 (90° 에서 앞 모서리가 경첩 위 80 mm)
  const T = jointFrames(joints, { [lidJ.id]: 90 }).get(lidJ.id);
  const front = [0, 50, 40];
  const w = [0, 1, 2].map((i) => T.R[i * 3] * front[0] + T.R[i * 3 + 1] * front[1] + T.R[i * 3 + 2] * front[2] + T.t[i]);
  near(w[1], 130, 1e-6, '90° 앞 모서리 높이'); near(w[2], -40, 1e-6, '90° 앞 모서리 깊이');
});

const checker = makeChecker(parts, joints);
ok('간섭: 제대로 단 뚜껑·안에서 도는 팬은 걸림 없음, 팬은 외장 안(벽 두께) 검사', () => {
  const r = checker.sweep(lidJ.id);
  assert.ok(r.clear, describeSweep(r, checker.partName));
  assert.deepEqual(r.free, [0, 100]);
  const fj = joints.find((j) => j.part_ids[0] === 'fan');
  const pr = checker.pairs.find((p) => p.a === 'fan' && p.b === 'body');
  assert.equal(pr.mode, 'hollowB', '팬은 본체 안');
  const f = checker.sweep(fj.id);
  assert.ok(f.clear);
  near(f.closest.gap, 8, 0.6, '팬 ↔ 본체 벽 틈 (오른쪽 벽까지 50−40−2)');
});

ok('간섭: 경첩을 안쪽에 두면 뚜껑 뒤가 본체를 파고들고, 고치기 제안이 실제로 풀린다', () => {
  const bad = joints.map((j) => (j.id === lidJ.id ? { ...j, origin: [0, 50, -30] } : j));
  const c = makeChecker(parts, bad);
  const r = c.sweep(lidJ.id);
  assert.equal(r.clear, false);
  assert.ok(r.first.v > 5 && r.first.v < 20, `처음 닿는 각도 ${r.first.v}`);
  assert.deepEqual([r.first.a, r.first.b].sort(), ['body', 'lid']);
  const fixes = fixSuggestions(c, lidJ.id, r);
  const move = fixes.find((x) => x.patch?.origin);
  assert.ok(move && /뒤로 10 mm/.test(move.text), move?.text);
  const fixed = makeChecker(parts, bad.map((j) => (j.id === lidJ.id ? { ...j, ...move.patch } : j)));
  assert.ok(fixed.sweep(lidJ.id).clear, '제안대로 옮기면 걸림 없음');
  const less = fixes.find((x) => x.patch?.max != null);
  assert.ok(less.patch.max < r.first.v, '각도 줄이기 제안');
  assert.ok(makeChecker(parts, bad.map((j) => (j.id === lidJ.id ? { ...j, ...less.patch } : j))).sweep(lidJ.id).clear, '줄인 각도는 걸림 없음');
});

ok('간섭: 외장보다 큰 팬, 기판까지 눌리는 버튼', () => {
  const big = parts.map((p) => (p.id === 'fan' ? { ...p, size: { x: 70, y: 10, z: 70 }, position: { x: 0, y: 30, z: 0 } } : p));
  const fj = { ...joints.find((j) => j.part_ids[0] === 'fan'), origin: [0, 30, 0] }; // 가운데로 옮긴 팬의 축
  const c = makeChecker(big, [fj]);
  const r = c.sweep(fj.id);
  // 지름 70 → 반지름 35, 본체 안쪽 반 폭(앞뒤) 40 − 벽 2 = 38 → 걸림 없음. 80 이면 걸림
  assert.ok(r.clear, describeSweep(r, c.partName));
  // 긴 날개(84 mm): 좌우로 누우면(반 42 < 48) 괜찮지만 앞뒤로 돌면(반 42 > 38) 벽에 4 mm 박힌다
  const blade = big.map((p) => (p.id === 'fan' ? { ...p, shape: 'box', size: { x: 84, y: 4, z: 8 } } : p));
  const c2 = makeChecker(blade, [fj]);
  const r2 = c2.sweep(fj.id);
  assert.equal(r2.clear, false);
  near(r2.maxDepth, 4, 0.3, '외장 벽 안으로 4 mm');
  assert.ok(r2.first.v > 30 && r2.first.v < 90, `처음 닿는 각도 ${r2.first.v}`);
  assert.ok(/지름/.test(fixSuggestions(c2, fj.id, r2)[0].text));
  // 버튼: 기판 1 mm 위에서 3 mm 눌림 → 1 mm 지나 닿음
  const btn = { id: 'btn', name: '버튼', layer: 'UI', shape: 'box', size: { x: 10, y: 4, z: 10 }, position: { x: 0, y: 14, z: 0 } };
  const pj = normalizeJoint({ id: 'p', type: 'press', part_ids: ['btn'], axis: [0, -1, 0], min: 0, max: 3 });
  const c3 = makeChecker([pcb, btn], [pj]);
  const r3 = c3.sweep('p', { n: 30 });
  assert.equal(r3.clear, false);
  near(r3.free[1], 1.2, 0.11, '틈 1 mm + 허용 겹침 0.2 mm 까지는 걸림 없음');
});

ok('검사 제외: 컨셉에서 원래 겹쳐 놓인 쌍(외장 아닌 부품끼리)은 알려 주고 빼고 본다', () => {
  const knob = { id: 'knob', name: '노브', layer: 'UI', shape: 'cylinder', size: { x: 12, y: 8, z: 12 }, position: { x: 0, y: 12, z: 0 } };
  const c = makeChecker([pcb, knob], [normalizeJoint({ id: 'k', type: 'hinge', part_ids: ['knob'], axis: [0, 1, 0], origin: [0, 12, 0], min: -135, max: 135 })]);
  assert.equal(c.ignored.length, 1);
  assert.ok(c.sweep('k').clear);
});

ok('넘어짐: 가늘고 높은 상자는 atan(반 폭 / 무게중심 높이), 뚜껑을 열면 무게중심이 뒤로', () => {
  const tall = { id: 't', name: '기둥', layer: 'INTERNAL', shape: 'box', size: { x: 40, y: 200, z: 40 }, position: { x: 0, y: 100, z: 0 } };
  const st = tipStability([tall]);
  near(st.angle, (Math.atan(20 / 100) * 180) / Math.PI, 0.2, '넘어지는 각도');
  assert.equal(Object.keys(st.sides).length, 4);
  const closed = tipStability(parts, joints, {});
  const open = tipStability(parts, joints, { [lidJ.id]: 100 });
  assert.ok(open.com[2] < closed.com[2] - 5, '연 뚜껑이 무게중심을 뒤로 옮김');
  assert.ok(open.sides['뒤'] < closed.sides['뒤'], '뒤로 넘어지기 쉬워짐');
  const heavy = tipStability([tall], [], {}, { mass: { t: 500 } });
  assert.equal(heavy.mass_g, 500, '무게 직접 입력');
  const mm = massModel([body]);
  near(mm[0].g, (2 * (100 * 50 + 50 * 80 + 100 * 80) * 2 * 1.05) / 1000, 0.2, '외장 = 껍데기 2 mm ABS');
});

ok('시뮬레이터 연결: 뚜껑 조작·서보 각도·릴레이(솔레노이드) 이동·모터 회전·직접 조작', () => {
  const s = { input: { lid: 0.5, joints: { m: 30 }, pressed: {}, switches: {} }, phys: { servo: { sv: 90 }, motor: { mo: 1 } }, out: { rl: 1 }, features: [{ id: 'sv', kind: 'servo' }, { id: 'mo', kind: 'motor' }, { id: 'rl', kind: 'relay' }] };
  const st = {};
  near(driveValue(normalizeJoint({ id: 'a', type: 'hinge', min: 0, max: 100, drive: 'lid' }), s, st, 0.1), 50, 1e-9, '뚜껑 반쯤');
  near(driveValue(normalizeJoint({ id: 'b', type: 'hinge', min: -45, max: 45, drive: 'f:sv' }), s, st, 0.1), 0, 1e-9, '서보 90° → 가운데');
  const sl = normalizeJoint({ id: 'c', type: 'slide', min: 0, max: 10, drive: 'f:rl', travel_s: 0.5 });
  near(driveValue(sl, s, st, 0.1), 2, 1e-9, '0.1초에 1/5');
  for (let k = 0; k < 10; k++) driveValue(sl, s, st, 0.1);
  near(st.c, 10, 1e-9, '끝까지');
  const sp = normalizeJoint({ id: 'd', type: 'spin', drive: 'f:mo' });
  const a1 = driveValue(sp, s, st, 0.05);
  assert.ok(a1 > 0 && driveValue(sp, s, st, 0.05) > a1, '모터가 돌면 각도가 늘어남');
  near(driveValue(normalizeJoint({ id: 'm', type: 'slide', min: 0, max: 20 }), s, st, 0.1), 20, 1e-9, '직접 조작 값은 범위 안으로');
  assert.equal(homeValue(normalizeJoint({ type: 'hinge', min: -135, max: 135 })), 0);
});

ok('자식 관절: 뚜껑 위 노브는 뚜껑과 같이 움직이고 자기 축으로도 돈다', () => {
  const kb = { id: 'kb', name: '조절 노브', layer: 'UI', shape: 'cylinder', size: { x: 12, y: 6, z: 12 }, position: { x: 30, y: 59, z: 0 } };
  const js = suggestJoints([...parts, kb], features, { links });
  const host = js.find((j) => j.part_ids[0] === 'lid');
  const kj = js.find((j) => j.part_ids[0] === 'kb');
  assert.equal(kj.parent, host.id, '노브 관절의 부모 = 뚜껑');
  assert.ok(!host.part_ids.includes('kb'));
  assert.ok(moversOf(js, host.id).includes('kb'), '뚜껑을 열면 노브도 움직임');
});


ok('급식기: 뚜껑(손잡이 같이·뚜껑 감지), 앞으로 빼는 트레이(외장 구멍), 서보 플랩이 트레이에 닿고 고치기 제안은 실제로 풀린다', () => {
  const ps = [
    { id: 'body', name: '본체 외장', layer: 'SHELL', shape: 'rounded_box', size: { x: 180, y: 200, z: 160 }, position: { x: 0, y: 106, z: 0 } },
    { id: 'lid', name: '상단 뚜껑', layer: 'SHELL', shape: 'box', size: { x: 170, y: 8, z: 150 }, position: { x: 0, y: 210, z: 0 } },
    { id: 'grip', name: '뚜껑 손잡이', layer: 'SHELL', shape: 'box', size: { x: 60, y: 8, z: 12 }, position: { x: 0, y: 218, z: 62 } },
    { id: 'flap', name: '배출 플랩', layer: 'INTERNAL', shape: 'box', size: { x: 60, y: 4, z: 45 }, position: { x: 0, y: 80, z: 25 } },
    { id: 'tray', name: '사료 트레이', layer: 'INTERNAL', shape: 'box', size: { x: 120, y: 30, z: 70 }, position: { x: 0, y: 26, z: 48 } },
    { id: 'btn', name: '급식 버튼', layer: 'UI', shape: 'cylinder', size: { x: 16, y: 5, z: 16 }, position: { x: 55, y: 160, z: 81 }, rotation_deg: { x: 90, y: 0, z: 0 } },
  ];
  const fs2 = [{ id: 'b', kind: 'button', name: '급식 버튼', part_id: 'btn' }, { id: 'sv', kind: 'servo', name: '배출 플랩', part_id: 'flap' }, { id: 'ld', kind: 'lid', name: '뚜껑 감지' }];
  const js = suggestJoints(ps, fs2, { links: simLinks(fs2, ps, false) });
  const by = (pid) => js.find((j) => j.part_ids[0] === pid);
  assert.deepEqual(by('lid').part_ids, ['lid', 'grip']);
  assert.equal(by('lid').drive, 'lid');
  assert.ok(!js.some((j) => j.part_ids[0] === 'grip'), '손잡이는 따로 문이 되지 않음');
  assert.equal(by('tray').type, 'slide');
  assert.deepEqual(by('tray').axis.map((x) => Math.round(x) + 0), [0, 0, 1], '트레이는 앞으로');
  assert.equal(by('btn').type, 'press');
  assert.deepEqual(by('btn').axis.map((x) => Math.round(x) + 0), [0, 0, -1], '앞면 버튼은 안쪽으로 눌림');
  const fl = by('flap');
  assert.equal(fl.drive, 'f:sv');
  assert.deepEqual(fl.axis.map((x) => Math.round(x) + 0), [1, 0, 0], '플랩은 긴 변이 축');
  const c = makeChecker(ps, js);
  assert.ok(c.ignored.some((x) => x.opening && x.a === 'tray'), '트레이는 외장 구멍으로 나감');
  assert.ok(c.ignored.some((x) => x.opening && x.a === 'btn'), '버튼은 외장 구멍으로 눌림');
  assert.ok(c.sweep(by('tray').id).clear && c.sweep(by('btn').id).clear && c.sweep(by('lid').id).clear);
  const r = c.sweep(fl.id);
  assert.equal(r.clear, false);
  assert.deepEqual([r.first.a, r.first.b].sort(), ['flap', 'tray']);
  for (const f of fixSuggestions(c, fl.id, r).filter((x) => x.patch)) {
    const fixed = makeChecker(ps, js.map((j) => (j.id === fl.id ? { ...j, ...f.patch } : j)));
    assert.ok(fixed.sweep(fl.id).clear, `제안 "${f.text}" 대로 고치면 걸림 없음`);
  }
});

// 시험 작동 실행기
const devBox = {
  supply_v: 12, power: { source: 'adapter', adapter_v: 12, adapter_a: 3 },
  features: [
    { id: 'b1', kind: 'button', name: '전원 버튼' }, { id: 'm1', kind: 'motor', name: '팬', part_id: 'fan' },
    { id: 'h1', kind: 'heater', name: '히터', power_w: 10 }, { id: 'l1', kind: 'lid', name: '뚜껑 감지' }, { id: 't1', kind: 'tilt', name: '기울기' },
  ],
  rules: [
    { id: 'r1', type: 'event', src: 'b1', dst: 'm1', action: 'toggle' },
    { id: 'r2', type: 'guard', src: 'l1', cond: 'open', dst: '*' },
  ],
};
ok('시험 계획: 관절·넘어짐·버튼·안전 조건·빠진 안전 규칙·연속 동작·약한 USB', () => {
  const js = suggestJoints(parts, devBox.features, { links: simLinks(devBox.features, parts, false) });
  const ctx = testContext({ dev: devBox, parts, joints: js });
  const kinds = planTests(ctx).map((t) => t.id.split(':')[0]);
  for (const k of ['joint', 'together', 'stability', 'button', 'guard', 'safety', 'endurance']) assert.ok(kinds.includes(k), `${k} 항목`);
  assert.ok(!kinds.includes('weakusb'), '어댑터 전원이면 약한 USB 시험은 없음');
  assert.ok(planTests(testContext({ dev: { ...devBox, power: { source: 'usb' } }, parts, joints: js })).some((t) => t.kind === 'weakusb'), 'USB 전원이면 약한 USB 시험');
  assert.ok(!planTests(ctx).some((t) => t.id === 'safety:lid'), '뚜껑 규칙이 있으면 뚜껑 안전 확인은 빼고');
  assert.ok(planTests(ctx).some((t) => t.id === 'safety:fall'), '기울기 규칙이 없으면 넘어짐 안전 확인');
});

ok('시험 실행: 버튼 켜고 끄기, 뚜껑 열면 꺼짐(재시작 주의), 넘어져도 히터가 돌면 불합격', () => {
  const ctx = testContext({ dev: devBox, parts, joints: [] });
  const plan = planTests(ctx);
  const bt = runTest(plan.find((t) => t.id === 'button:r1'), ctx);
  assert.equal(bt.status, 'pass', bt.value);
  assert.match(bt.value, /팬 0 → 100% → 다시 누르면 원래대로/);
  const gd = runTest(plan.find((t) => t.id === 'guard:r2'), ctx);
  assert.equal(gd.status, 'warn', gd.value);
  assert.match(gd.value, /초 만에 .*꺼짐/);
  assert.match(gd.detail, /자동 재시작/);
  const fall = runTest(plan.find((t) => t.id === 'safety:fall'), ctx);
  assert.equal(fall.status, 'fail');
  assert.match(fall.value, /히터/);
  // 기울기 규칙을 넣으면 합격
  const ctx2 = testContext({ dev: { ...devBox, rules: [...devBox.rules, { id: 'r3', type: 'guard', src: 't1', cond: 'tilted', dst: '*' }] }, parts, joints: [] });
  const g3 = runTest(planTests(ctx2).find((t) => t.id === 'guard:r3'), ctx2);
  assert.ok(['pass', 'warn'].includes(g3.status), g3.value);
});

ok('시험 실행: 배터리 시간은 평균 전류로 계산한 값과 맞고, 목표에 못 미치면 불합격', () => {
  const dev = { supply_v: 5, power: { source: 'battery', battery_mah: 1000 }, features: [{ id: 'l', kind: 'led', name: '표시등' }, { id: 'm', kind: 'motor', name: '모터' }], rules: [] };
  const ctx = testContext({ dev, parts: [], joints: [], targets: { battery_h: 50 } });
  const r = runTest(planTests(ctx).find((t) => t.kind === 'battery'), ctx);
  const s = createSim(testContext({ dev }).dev, { ...ctx.power, soc0: 100 }, {}); stepSim(s, 0.5);
  s.levels = { l: 100, m: 100 }; stepSim(s, 30);
  const hours = (0.97 * 1) / s.rails.i;
  const got = Number(r.value.match(/약 ([\d.]+)(시간|분)/)[1]) / (/분/.test(r.value.match(/약 [\d.]+(시간|분)/)[0]) ? 60 : 1);
  near(got, hours, hours * 0.15, '배터리 시간');
  assert.equal(r.status, 'fail', '목표 50시간 미달');
});

await okAsync('전체 실행: 예시 제품이 오류 없이 돌고, 결과를 줄여 저장할 수 있다', async () => {
  const src = fs.readFileSync(new URL('../src/lib/showroom/products.js', import.meta.url), 'utf8');
  const grab = (name) => { const i = src.indexOf(`const ${name} = [`); return eval(src.slice(i + `const ${name} = `.length, src.indexOf('\n];', i) + 3)); };
  const ren = JSON.parse(fs.readFileSync(new URL('./fixtures/renight-v3.json', import.meta.url), 'utf8'));
  for (const [ps, dev] of [[grab('humidifierParts'), { features: grab('humidifierFeatures'), rules: grab('humidifierRules'), supply_v: 5 }], [ren.parts, ren.dev]]) {
    const js = suggestJoints(ps, dev.features, { links: simLinks(dev.features, ps, false) });
    const run = await runAll(testContext({ dev, parts: ps, joints: js }), { yieldMs: -1 });
    assert.ok(run.results.length >= 4);
    assert.ok(run.results.every((x) => !/시험 중 오류/.test(x.value)), run.results.map((x) => x.value).join('\n'));
    const c = compactRun(run, '검산');
    assert.equal(c.results.length, run.results.length);
    assert.ok(JSON.stringify(c).length < 20000);
  }
});

ok('넘어짐 시험: 기준보다 쉽게 넘어지면 불합격과 이유', () => {
  const tall = { id: 't', name: '기둥', layer: 'INTERNAL', shape: 'box', size: { x: 20, y: 200, z: 20 }, position: { x: 0, y: 100, z: 0 } };
  const ctx = testContext({ dev: { features: [] }, parts: [tall], joints: [] });
  const r = runTest(planTests(ctx).find((t) => t.kind === 'stability'), ctx);
  assert.equal(r.status, 'fail');
  assert.match(r.detail, /무게중심을 낮추거나/);
});

ok('시뮬레이터 뚜껑 조작과 관절 값이 같은 입력을 쓴다', () => {
  const s = createSim({ features: [{ id: 'l1', kind: 'lid', name: '뚜껑 감지' }] }, {}, {});
  setInput(s, { lid: 1 }); stepSim(s, 0.1);
  assert.equal(s.readings.l1, true);
  near(driveValue(lidJ, s, {}, 0.1), 100, 1e-9, '뚜껑을 다 열면 힌지 100°');
});

console.log(`\n기구 시험 작동 검산 ${n}개 통과`);
