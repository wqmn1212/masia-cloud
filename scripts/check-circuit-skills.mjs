// 회로설계 스킬 트리 검산: 20단계가 모두 예제 회로와 이어지고, 회로가 돌아가며 설명한 값이 나오는지
// 실행: npm run check:circuit-skills
import assert from 'node:assert/strict';
import { Simulator } from '../src/lib/circuit/solver.js';
import { EXAMPLES, exampleCircuit } from '../src/lib/circuit/examples.js';
import { LEVELS, LAYERS, levelParts, nextLevel } from '../src/lib/circuit/skillTree.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} (기대 ${b} ± ${tol})`);

// 단계 구성
assert.equal(LEVELS.length, 20);
LEVELS.forEach((l, i) => {
  assert.equal(l.lv, i + 1, '단계 번호 순서');
  assert.ok(EXAMPLES.some((e) => e.key === l.key), `LV${l.lv} 예제 ${l.key} 없음`);
  assert.ok(LAYERS.some((y) => y.key === l.layer), `LV${l.lv} 묶음 ${l.layer} 없음`);
  assert.ok(levelParts(l).length > 0, `LV${l.lv} 부품 목록 비어 있음`);
});
assert.equal(new Set(LEVELS.map((l) => l.key)).size, 20, '단계마다 다른 회로');
assert.equal(nextLevel(new Set(['led', 'ohm'])).lv, 3);
assert.equal(nextLevel(new Set(LEVELS.map((l) => l.key))), null);

/** 회로를 T초 돌리며 뒤쪽 절반에서 점 전압 최소·최대, LED 켜진 비율을 잰다 */
function run(key, T) {
  const c = exampleCircuit(key);
  const s = new Simulator(c, { dt: c.dt });
  const n = Math.round(T / c.dt);
  const probes = c.parts.filter((p) => p.type === 'probe');
  const mm = probes.map(() => [Infinity, -Infinity]);
  const leds = c.parts.filter((p) => p.type === 'led');
  const on = leds.map(() => [0, 0]);
  for (let i = 0; i < n; i++) {
    assert.ok(s.step(), `${key}: 계산 실패 ${s.error || ''}`);
    if (i < n / 2) continue;
    probes.forEach((p, k) => { const v = s.voltageAt(p.x1, p.y1); mm[k][0] = Math.min(mm[k][0], v); mm[k][1] = Math.max(mm[k][1], v); });
    if (i % 10 === 0 && leds.length) { s.compute(); leds.forEach((l, k) => { on[k][0]++; if (s.info(l.id).current > 0.002) on[k][1]++; }); }
  }
  s.compute();
  return { c, s, mm, on: on.map(([a, b]) => b / Math.max(a, 1)) };
}

// 모든 단계 회로가 계산 오류 없이 돈다
for (const l of LEVELS) run(l.key, 0.004);

{ const { c, s } = run('ohm', 0.001);
  near(s.info(c.parts.find((p) => p.type === 'ammeter').id).current, 0.009, 1e-6, '옴의 법칙 전류');
  near(s.info(c.parts.find((p) => p.type === 'voltmeter').id).voltage, 9, 1e-4, '옴의 법칙 전압'); }
{ const { mm } = run('series-parallel', 0.001); near(mm[0][0], 6, 1e-3, '직렬·병렬 가운데 전압'); }
{ const { on } = run('parallel-led', 0.001); assert.ok(on.every((r) => r === 1), 'LED 3개 모두 켜짐'); }
{ const { mm } = run('lowpass', 0.01); near(mm[0][1] / mm[1][1], 0.707, 0.03, '차단 주파수에서 0.707배'); }
{ const { mm } = run('rlc', 0.04); assert.ok(mm[0][1] > 6, `RLC 넘침 ${mm[0][1]}`); }
{ const { mm } = run('bridge', 0.1); assert.ok(mm[0][0] > 7.5 && mm[0][1] < 8.8, `브리지 출력 ${mm[0]}`); }
{ const { mm } = run('zener', 0.001); near(mm[0][0], 5.1, 0.15, '제너 출력'); }
{ const { mm } = run('flyback', 0.06); assert.ok(mm[0][1] > 12.2 && mm[0][1] < 13.5, `환류 다이오드 클램프 ${mm[0][1]}`); }
{ const { mm } = run('inverting', 0.02); near(mm[0][0], -2, 0.05, '반전 증폭 최저'); near(mm[0][1], 2, 0.05, '반전 증폭 최고'); }
{ const { on } = run('comparator', 0.1); near(on[0], 0.5, 0.1, '비교기 LED 켜진 비율'); }
{ const { mm } = run('ce-amp', 0.1);
  const gain = (mm[0][1] - mm[0][0]) / (mm[1][1] - mm[1][0]);
  near(gain, 4.6, 0.6, '공통 이미터 이득'); }
{ const { mm, on } = run('oscillator', 0.4);
  near(mm[0][0], 5 / 3, 0.05, '발진기 아래 문턱'); near(mm[0][1], 10 / 3, 0.05, '발진기 위 문턱');
  near(on[0], 0.5, 0.08, '발진기 LED 켜진 비율'); }

console.log(`circuit-skills ok (${LEVELS.length}단계)`);
