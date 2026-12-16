// 회로 질의 설계 검산: 기능 종류 일치 · 질문/사양 정리 · 사양 → 워크벤치 적용 · 지정 크기 기판 · 서버 함수(가짜 SDK)
// 실행: npm run check:circuit-interview
import assert from 'node:assert/strict';
import { FEATURE_KINDS, MCUS, pinsOf } from '../src/lib/devkit/features.js';
import * as C from '../src/lib/devkit/circuitSpec.js';
import { rectLayout } from '../src/lib/cad/pcbLayout.js';
import { buildHwPackage } from '../src/lib/hw/exportHw.js';
import * as LIB from '../src/lib/hw/kicadLib.data.js';

await import('./fnmock/register.mjs');
const S = await import('../base44/shared/circuitInterview.ts');

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('✓', name); };

await ok('서버 기능 종류·MCU 가 앱과 같다', () => {
  assert.deepEqual([...S.KINDS].sort(), Object.keys(FEATURE_KINDS).sort());
  assert.deepEqual([...S.MCU_KEYS].sort(), Object.keys(MCUS).sort());
  for (const k of Object.keys(FEATURE_KINDS)) assert.equal(S.PIN_COUNT[k], pinsOf(k), `핀 수 ${k}`);
  assert.ok(S.questionPrompt('뷰티 디바이스').includes('heater'));
  assert.ok(S.specPrompt('x', [{ question: '전원?', answer: '배터리' }]).includes('→ 배터리'));
});

await ok('질문 정리: 빈 질문 제거·종류 보정·id 중복', () => {
  const q = S.cleanQuestions({ understanding: ' 이해 ', questions: [
    { id: 'q1', question: '전원은?', kind: 'choice', options: ['배터리', 'USB', '모름'] },
    { id: 'q1', question: '버튼 몇 개?', kind: 'number', unit: '개' },
    { id: 'q3', question: '', kind: 'text' },
    { id: 'q4', question: '옵션 한 개', kind: 'multi', options: ['하나'] },
    { question: '이상한 종류', kind: 'slider' },
  ] });
  assert.equal(q.understanding, '이해');
  assert.equal(q.questions.length, 4);
  assert.equal(q.questions[1].id !== 'q1', true);
  assert.equal(q.questions[2].kind, 'text');
  assert.deepEqual(q.questions[2].options, []);
  assert.equal(q.questions[3].kind, 'text');
  assert.equal(q.questions[3].id, 'q5');
});

const RAW = {
  device_name: 'rf beauty 01!', summary: '핸디형', power: { source: 'battery', supply_v: 12 }, mcu: 'stm32', board_mm: [25, 150],
  features: [
    { kind: 'button', name: '전원 버튼', reason: '버튼 2개' }, { kind: 'button', name: '모드 버튼' },
    { kind: 'heater', name: '온열', power_w: 3 }, { kind: 'rf_out', name: 'RF 출력' }, { kind: 'led' },
  ],
  unsupported: [{ need: 'RF 1 MHz 출력', reason: '블록 없음', suggestion: '외부 RF 모듈' }, { need: '' }],
  assumptions: ['배터리 1000 mAh 가정'], checks: ['KC 전기안전'],
};

await ok('사양 정리: 없는 종류 빼기·배터리 블록 보충·전압·MCU·이름', () => {
  const s = S.cleanSpec(RAW);
  assert.equal(s.device_name, 'RF-BEAUTY-01');
  assert.equal(s.mcu, 'esp32c3');
  assert.equal(s.power.source, 'battery');
  assert.equal(s.power.supply_v, 5);
  assert.deepEqual(s.board_mm, [25, 150]);
  assert.deepEqual(s.features.map((f) => f.kind), ['button', 'button', 'heater', 'led', 'battery']);
  assert.equal(s.features[2].power_w, 3);
  assert.equal(s.features[3].name, '표시 LED');
  assert.equal(s.unsupported.length, 1);
  const dc = S.cleanSpec({ power: { source: 'dc', supply_v: 100 }, board_mm: [5, 400] });
  assert.equal(dc.power.supply_v, 48);
  assert.equal(dc.board_mm, null);
  assert.equal(dc.device_name, 'DEVICE');
});

await ok('뷰티 출력: RF·EMS·LCD 를 고르면 핀이 모자라 ESP32-S3 로 바꾸고 이유를 가정에 적는다', () => {
  const s = S.cleanSpec({ mcu: 'esp32c3', power: { source: 'battery' }, features: [{ kind: 'button' }, { kind: 'button' }, { kind: 'rf', power_w: 50 }, { kind: 'ems' }, { kind: 'lcd' }] });
  assert.equal(s.mcu, 'esp32s3');
  assert.ok(s.assumptions.some((a) => a.includes('ESP32-S3')));
  assert.equal(s.features.find((f) => f.kind === 'rf').power_w, 20);
  const small = S.cleanSpec({ mcu: 'esp32c3', features: [{ kind: 'mc' }, { kind: 'button' }] });
  const stm = S.cleanSpec({ mcu: 'stm32g031', features: [{ kind: 'button' }, { kind: 'custom' }] });
  assert.equal(stm.mcu, 'nrf52840');
  assert.equal(S.cleanSpec({ mcu: 'stm32g031', features: [{ kind: 'heater' }] }).mcu, 'stm32g031');
  assert.equal(small.mcu, 'esp32c3');
  assert.ok(!S.specPrompt('x', [{ question: 'q', answer: 'a' }]).includes('RF 고주파 출력, EMS'));
});

await ok('질문·답 → 서버로 보낼 문장 (여러 개·단위)', () => {
  const qs = [{ id: 'a', question: 'A', kind: 'multi' }, { id: 'b', question: 'B', kind: 'number', unit: 'mm' }, { id: 'c', question: 'C', kind: 'text' }];
  assert.deepEqual(C.toQa(qs, { a: ['진동', 'LED'], b: '25' }), [{ question: 'A', answer: '진동, LED' }, { question: 'B', answer: '25 mm' }, { question: 'C', answer: '' }]);
  assert.equal(S.cleanQa([{ question: 'x', answer: 'y' }, { question: '' }]).length, 1);
});

await ok('사양 → 워크벤치 적용 (바꾸기·더하기·전원·기판 크기)', () => {
  const spec = S.cleanSpec(RAW);
  const dev = { device_name: '', mcu: 'esp32s3', supply_v: 9, features: [{ id: 'x', kind: 'button', name: '전원 버튼' }], hw: { split: ['light'] } };
  const p = C.specPatch(spec, dev, 'replace');
  assert.equal(p.features.length, 5);
  assert.ok(p.features.every((f) => f.id && f.pin === null));
  assert.equal(p.features[0].note, '버튼 2개');
  assert.equal(p.features.find((f) => f.kind === 'heater').power_w, 3);
  assert.equal(p.mcu, 'esp32c3');
  assert.equal(p.supply_v, 5);
  assert.equal(p.device_name, 'RF-BEAUTY-01');
  assert.deepEqual(p.hw, { split: ['light'], board_mm: [25, 150] });
  assert.equal(p.power.source, 'battery');
  const a = C.specPatch(spec, { ...dev, device_name: 'KEEP' }, 'append');
  assert.equal(a.features.length, 5); // 같은 '전원 버튼' 은 덧붙이지 않는다
  assert.equal(a.device_name, undefined);
  const dc = C.specPatch(S.cleanSpec({ power: { source: 'dc', supply_v: 12 } }), {}, 'replace');
  assert.deepEqual(dc.power, { source: 'adapter', adapter_v: 12 });
});

await ok('지정 크기 사각 기판: 구멍·좁은 기판 경고, 회로 묶음에 반영', () => {
  const L = rectLayout(25, 150, 3000);
  assert.deepEqual(L.size, [25, 150]);
  assert.equal(L.holes.length, 4);
  assert.ok(L.notes.some((x) => x.includes('좁습니다')));
  assert.equal(rectLayout(15, 60).holes.length, 0);
  const spec = S.cleanSpec(RAW);
  const dev = { device_name: 'T', mcu: 'esp32c3', supply_v: 5, ...C.specPatch(spec, {}, 'replace') };
  const pkg = buildHwPackage(dev, LIB, { title: 'T', seed: 's' });
  assert.deepEqual(pkg.layout.size, [25, 150]);
  assert.equal(pkg.layout.source, '지정 크기');
  const pkg2 = buildHwPackage({ ...dev, hw: { board_mm: ['', 40] } }, LIB, { title: 'T', seed: 's' });
  assert.notEqual(pkg2.layout.source, '지정 크기');
});

// 서버 함수 (가짜 SDK)
globalThis.__db = { ProtoProject: [{ id: 'p1', tenant_id: 't1' }] };
globalThis.__user = { id: 'u1', tenant_id: 't1', account_tier: 'service', full_name: '시험' };
const calls = [];
globalThis.__llm = async (a) => {
  calls.push(a);
  if (a.response_json_schema === S.QUESTION_SCHEMA) return { understanding: '핸디형 뷰티', questions: [{ id: 'q1', question: '전원은?', kind: 'choice', options: ['배터리', 'USB'] }] };
  return RAW;
};
const fn = (await import('../base44/functions/circuitInterview/entry.ts')).default;
const call = async (body) => { const r = await fn(new Request('http://x', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };

await ok('서버: 질문 만들기·사양 정리 (Opus, 문맥 포함)', async () => {
  const q = await call({ action: 'questions', project_id: 'p1', purpose: '얼굴용 RF 뷰티 디바이스', context: '컨셉: 핸디' });
  assert.equal(q.status, 200);
  assert.equal(q.body.questions.length, 1);
  assert.equal(calls[0].model, 'claude_opus_5_5');
  assert.ok(calls[0].prompt.includes('컨셉: 핸디'));
  const s = await call({ action: 'spec', project_id: 'p1', purpose: '얼굴용 RF 뷰티 디바이스', qa: [{ question: '전원은?', answer: '배터리' }] });
  assert.equal(s.status, 200);
  assert.equal(s.body.spec.features.at(-1).kind, 'battery');
  assert.ok(calls[1].prompt.includes('→ 배터리'));
});

await ok('서버: 잘못된 요청·다른 회사·로그인 없음·빈 질문', async () => {
  assert.equal((await call({ action: 'x', project_id: 'p1', purpose: '충분히 긴 용도' })).status, 400);
  assert.equal((await call({ action: 'questions', project_id: 'p1', purpose: '짧' })).status, 400);
  assert.equal((await call({ action: 'spec', project_id: 'p1', purpose: '충분히 긴 용도', qa: [] })).status, 400);
  assert.equal((await call({ action: 'questions', project_id: 'nope', purpose: '충분히 긴 용도' })).status, 404);
  globalThis.__user = { ...globalThis.__user, tenant_id: 'other' };
  assert.equal((await call({ action: 'questions', project_id: 'p1', purpose: '충분히 긴 용도' })).status, 403);
  globalThis.__user = { ...globalThis.__user, tenant_id: 't1', account_tier: 'client' };
  assert.equal((await call({ action: 'questions', project_id: 'p1', purpose: '충분히 긴 용도' })).status, 403);
  globalThis.__user = null;
  assert.equal((await call({ action: 'questions', project_id: 'p1', purpose: '충분히 긴 용도' })).status, 401);
  globalThis.__user = { id: 'u1', tenant_id: 't1', account_tier: 'service' };
  globalThis.__llm = async () => ({ questions: [] });
  assert.equal((await call({ action: 'questions', project_id: 'p1', purpose: '충분히 긴 용도' })).status, 502);
});

console.log(`\n회로 질의 설계 검산 ${n}개 통과`);
