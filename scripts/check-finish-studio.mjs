// 후처리 스튜디오 검산: 앱·서버 목록 일치 · 재질 값 · 위치 말 · AI 변경 정리·적용 · 저장 상태 맞추기 · 사양표 · 서버 함수(가짜 SDK)
// 실행: npm run check:finish-studio
import assert from 'node:assert/strict';
import { FINISHES, FINISH_KEYS, MARK_KINDS, FACES, materialParams, roughnessOf } from '../src/lib/finish/finishes.js';
import * as F from '../src/lib/finish/finishSpec.js';

await import('./fnmock/register.mjs');
const S = await import('../base44/shared/finishStudio.ts');

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('✓', name); };

// 상자 모양 부품 (가로 w, 세로 h, 깊이 d, 중심 c)
const box = (name, [w, h, d], [cx, cy, cz]) => {
  const v = [];
  for (const x of [-w / 2, w / 2]) for (const y of [-h / 2, h / 2]) for (const z of [-d / 2, d / 2]) v.push(cx + x, cy + y, cz + z);
  const f = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  return { part_name: name, mesh: { positions: Float32Array.from(v), indices: Uint32Array.from(f) } };
};
const PARTS = [box('FRONT', [60, 90, 4], [0, 0, -20]), box('BACK', [60, 90, 4], [0, 0, 20]), box('BTN', [8, 8, 4], [0, 30, -24])];

await ok('후처리·인쇄·면 목록이 앱과 서버에서 같다', () => {
  assert.deepEqual([...S.FINISH_KEYS].sort(), [...FINISH_KEYS].sort());
  assert.deepEqual([...S.MARK_KINDS].sort(), [...MARK_KINDS].sort());
  assert.deepEqual([...S.FACES].sort(), Object.keys(FACES).sort());
  for (const [k, f] of Object.entries(FINISHES)) {
    assert.match(f.color, /^#[0-9A-F]{6}$/i, k);
    assert.ok(f.gloss >= 0 && f.gloss <= 100 && f.cost >= 1 && f.cost <= 5, k);
  }
});

await ok('재질 값: 광택 → 거칠기, 도금은 금속, 투명은 투과, 무늬', () => {
  assert.equal(roughnessOf(100), 0.02);
  assert.equal(roughnessOf(0), 1);
  const chrome = materialParams({ finish: 'plating_chrome', color: '#ECEEF1', gloss: null });
  assert.equal(chrome.metalness, 1);
  assert.ok(chrome.roughness < 0.05);
  assert.ok(materialParams({ finish: 'transparent', color: '#FFFFFF' }).transmission > 0.9);
  assert.equal(materialParams({ finish: 'leather', color: '#333333' }).grain, 'leather');
  assert.equal(materialParams({ finish: 'paint_matte', color: '#111111', gloss: 50 }).roughness, 0.5);
});

const boxes = F.partBoxes(PARTS);
const asm = F.boxesUnion(boxes);
await ok('부품 상자·부피·위치 말 (앞·위 축 바꾸면 말도 바뀐다)', () => {
  assert.ok(Math.abs(boxes[0].vol - 60 * 90 * 4) < 1);
  assert.deepEqual(boxes[2].size.map(Math.round), [8, 8, 4]);
  assert.equal(F.partWhere(boxes[1], asm, { front: '+Z', up: '+Y' }), '앞쪽');
  assert.equal(F.partWhere(boxes[0], asm, { front: '+Z', up: '+Y' }), '뒤쪽');
  assert.equal(F.partWhere(boxes[1], asm, { front: '-Z', up: '+Y' }), '뒤쪽');
  assert.equal(F.partWhere(boxes[2], asm, { front: '-Z', up: '+Y' }), '앞쪽·위쪽');
  const d = F.faceDirs({ front: '+Z', up: '+Y' });
  assert.deepEqual(d.right, [1, 0, 0]);
  assert.deepEqual(F.faceDirs({ front: '+Y', up: '+Y' }).top, [0, 0, 1]); // 앞·위가 같으면 위를 바꾼다
});

await ok('AI 변경 정리: 없는 부품·잘못된 값 버림, 색 보정, 인쇄 정리', () => {
  const plan = S.cleanPlan({
    understanding: ' 뒤 케이스 무광 검정 ',
    ops: [
      { parts: [1, 1, 9, -1, '0'], finish: 'soft_touch', color: '1c1c1e', reason: '그립' },
      { parts: [2], finish: 'gold_magic', color: 'red', gloss: 250, marks_add: [{ kind: 'silk', text: 'R10', face: 'diagonal', size_mm: 999 }, { kind: 'emboss', text: 'x', face: 'front' }, { kind: 'laser', text: '', face: 'back' }] },
      { parts: [], finish: 'raw_gloss' },
      { parts: [0], reason: '이유만' },
    ],
    process: [{ step: '사출 → 소프트필 도장', parts: [1, 7] }, { step: '' }],
    warnings: ['소프트필 내화학'], questions: [],
  }, 3);
  assert.equal(plan.understanding, '뒤 케이스 무광 검정');
  assert.equal(plan.ops.length, 2);
  assert.deepEqual(plan.ops[0].parts, [1, 0]);
  assert.equal(plan.ops[0].color, '#1C1C1E');
  assert.equal(plan.ops[1].finish, undefined);
  assert.equal(plan.ops[1].color, undefined);
  assert.equal(plan.ops[1].gloss, 100);
  assert.deepEqual(plan.ops[1].marks_add, [{ kind: 'silk', text: 'R10', face: 'front', color: '#FFFFFF', size_mm: 60, offset_mm: [0, 0] }]);
  assert.deepEqual(plan.process, [{ step: '사출 → 소프트필 도장', parts: [1], note: '' }]);
});

await ok('변경 적용: 후처리 바꾸면 기본 광택·색, 색 지정 우선, 인쇄 추가·지우기, 원래 상태는 그대로', () => {
  const s0 = F.emptyState(PARTS);
  const { state, changes } = F.applyOps(s0, [
    { parts: [1], finish: 'soft_touch', color: '#1c1c1e' },
    { parts: [2], finish: 'vm_color' },
    { parts: [0], finish: 'paint_gloss', gloss: 70, marks_add: [{ kind: 'silk', text: 'R10', face: 'front', color: '#ffffff', size_mm: 6 }] },
    { parts: [5], finish: 'raw_gloss' },
  ]);
  assert.equal(s0.parts[1].finish, 'raw_matte');
  assert.equal(state.parts[1].color, '#1C1C1E');
  assert.equal(state.parts[2].color, FINISHES.vm_color.color);
  assert.equal(state.parts[0].gloss, 70);
  assert.equal(state.parts[0].marks.length, 1);
  assert.ok(state.parts[0].marks[0].id);
  assert.equal(changes.length, 3);
  assert.ok(changes[2].text.includes('실크인쇄 "R10" (앞)'));
  const cleared = F.applyOps(state, [{ parts: [0], marks_clear: true }]);
  assert.equal(cleared.state.parts[0].marks.length, 0);
  assert.equal(F.applyOps(state, [{ parts: [1], finish: 'soft_touch', color: '#1C1C1E' }]).changes.length, 0); // 같은 값이면 변경 없음
});

await ok('저장 상태 맞추기: 같은 도면이면 그대로, 부품이 바뀌면 새로', () => {
  const s = F.applyOps(F.emptyState(PARTS), [{ parts: [0], finish: 'pearl' }]).state;
  const saved = JSON.parse(JSON.stringify({ ...s, axes: { front: '-Z', up: '+Y' } }));
  assert.equal(F.fitState(saved, PARTS).parts[0].finish, 'pearl');
  assert.equal(F.fitState(saved, PARTS).axes.front, '-Z');
  assert.equal(F.fitState(saved, PARTS.slice(0, 2)).parts[0].finish, 'raw_matte');
  assert.equal(F.fitState({ ...saved, part_names: ['X', 'BACK', 'BTN'] }, PARTS).parts[0].finish, 'raw_matte');
  assert.equal(F.fitState(null, PARTS).parts.length, 3);
});

await ok('AI 에 넘길 부품 정보·사양표·CSV', () => {
  const s = F.applyOps(F.emptyState(PARTS), [{ parts: [2], finish: 'plating_chrome', marks_add: [{ kind: 'laser', text: 'ON', face: 'front', size_mm: 3 }] }]).state;
  const info = F.partInfo({ ...s, axes: { front: '-Z', up: '+Y' } }, boxes, asm);
  assert.equal(info[2].where, '앞쪽·위쪽, 부피 3위');
  assert.equal(info[2].marks, 1);
  const clean = S.cleanPartInfo(info);
  assert.equal(clean[2].finish, 'plating_chrome');
  assert.ok(S.planPrompt('버튼 크롬', clean, [2]).includes('사용자가 화면에서 고른 부품: 2'));
  const rows = F.specRows(s, boxes);
  assert.equal(rows[2].finish, '전기 크롬 도금');
  assert.equal(rows[2].cost, '₩₩₩₩₩');
  assert.equal(rows[2].days, 6);
  const csv = F.specCsv(s, boxes);
  assert.ok(csv.startsWith('﻿번호,부품'));
  assert.equal(csv.split('\n').length, 4);
});

// 서버 함수 (가짜 SDK)
globalThis.__db = { ProtoProject: [{ id: 'p1', tenant_id: 't1' }] };
globalThis.__user = { id: 'u1', tenant_id: 't1', account_tier: 'service', full_name: '시험' };
const calls = [];
globalThis.__llm = async (a) => { calls.push(a); return { understanding: '뒤 케이스', ops: [{ parts: [1], finish: 'soft_touch', color: '#1C1C1E' }], process: [], warnings: [], questions: [] }; };
const fn = (await import('../base44/functions/finishStudio/entry.ts')).default;
const call = async (body) => { const r = await fn(new Request('http://x', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
const info = F.partInfo(F.emptyState(PARTS), boxes, asm);

await ok('서버: 지시 → 부품별 변경 (Opus, 고른 부품·앞선 지시 포함)', async () => {
  const r = await call({ action: 'plan', project_id: 'p1', text: '손잡이 뒤 케이스 무광 검정 소프트필', parts: info, selected: [1, 99], recent: ['버튼 크롬'] });
  assert.equal(r.status, 200);
  assert.equal(r.body.ops[0].finish, 'soft_touch');
  assert.equal(calls[0].model, 'claude_opus_5_5');
  assert.equal(calls[0].response_json_schema, S.PLAN_SCHEMA);
  assert.ok(calls[0].prompt.includes('고른 부품: 1 ('));
  assert.ok(calls[0].prompt.includes('버튼 크롬'));
  assert.ok(calls[0].prompt.includes('BACK'));
});

await ok('서버: 잘못된 요청·다른 회사·고객 계정·로그인 없음·바꿀 것 없음', async () => {
  assert.equal((await call({ action: 'x', project_id: 'p1', text: '검정', parts: info })).status, 400);
  assert.equal((await call({ action: 'plan', project_id: 'p1', text: '', parts: info })).status, 400);
  assert.equal((await call({ action: 'plan', project_id: 'p1', text: '검정', parts: [] })).status, 400);
  assert.equal((await call({ action: 'plan', project_id: 'nope', text: '검정', parts: info })).status, 404);
  globalThis.__user = { ...globalThis.__user, tenant_id: 'other' };
  assert.equal((await call({ action: 'plan', project_id: 'p1', text: '검정', parts: info })).status, 403);
  globalThis.__user = { ...globalThis.__user, tenant_id: 't1', account_tier: 'client' };
  assert.equal((await call({ action: 'plan', project_id: 'p1', text: '검정', parts: info })).status, 403);
  globalThis.__user = null;
  assert.equal((await call({ action: 'plan', project_id: 'p1', text: '검정', parts: info })).status, 401);
  globalThis.__user = { id: 'u1', tenant_id: 't1', account_tier: 'service' };
  globalThis.__llm = async () => ({ understanding: '?', ops: [{ parts: [7], finish: 'raw_gloss' }] });
  assert.equal((await call({ action: 'plan', project_id: 'p1', text: '검정', parts: info })).status, 422);
});

console.log(`\nfinish-studio ok (${n})`);
