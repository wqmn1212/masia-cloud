// 문의 가견적 검산: 받아 둔 공장 견적과의 차이, 부품·수량 정리, 고객 글에 원가가 없는지, 권한, 자동 초안(AI 는 부품만), 도면 뷰어 수치 저장.
import assert from 'node:assert/strict';
import * as E from '../base44/shared/inquiryEstimate.ts';
import * as M from '../src/lib/moldEstimate.js';
import { measuredParts } from '../src/lib/stepViewer.js';

// 1) 실제 공장 견적(위안)과 비교. 회사·제품 이름은 적지 않는다
const one = (material, weight_g, size, extra = {}) => ({ name: 'p', process: 'MOLDED', material, weight_g, size, source: 'STEP', ...extra });
const cost = (parts) => E.estimateInquiry({ parts, cny_krw: 200, mold_margin: 0, unit_margin: 0 });
for (const [p, real] of [[one('PP', 74, [106, 237, 55]), 2.17], [one('PE', 74, [106, 237, 55]), 2.12], [one('PP', 62, [106, 237, 29]), 2.01], [one('PP', 42, [106, 237, 8.2]), 1.76], [one('ABS', 22.4, [173.2, 33, 33.2]), 1.35], [one('ABS', 15.6, [131.5, 33, 22.2]), 1.08], [one('PC', 2.4, [33, 36.5, 11.9]), 0.4], [one('PC', 0.2, [9.6, 5.3, 7.5]), 0.2]]) {
  const got = cost([p]).factory.unit_cny;
  assert.ok(Math.abs(got / real - 1) < 0.4 && (p.weight_g < 1 || Math.abs(got / real - 1) < 0.25), `단가 ${p.material} ${p.weight_g}g 공장 ${real} 계산 ${got.toFixed(2)}`);
}
const twelve = [[136.55, 84.37, 40], [141, 44.19, 90], [33.42, 40.2, 47.6], [40.2, 40.1, 40.2], [51.25, 41.7, 40.2], [40.2, 40.2, 83.44], [40.2, 40.2, 17.35], [22.94, 38.25, 40.16], [40.2, 40.2, 15.95], [34.7, 33, 9.69], [28.4, 28.4, 6.32], [18.3, 18.3, 9.9]];
for (const [sizes, real, extra] of [[twelve, 245000], [[[106, 237, 8.4], [106, 237, 55]], 87000], [[[106, 237, 8.6], [106, 237, 8.2]], 72000], [[[106, 237, 55], [106, 237, 29]], 96000], [[[17, 8, 23]], 27000, { cavity: 4 }]]) {
  const got = cost(sizes.map((s) => one('ABS', 10, s, extra))).factory.mold_cny;
  assert.ok(Math.abs(got / real - 1) < E.BAND.STEP, `금형 ${sizes.length}종 공장 ${real} 계산 ${Math.round(got)}`);
}
for (const [w, s] of [[5, [10, 12, 8]], [40, [60, 30, 20]], [120, [200, 90, 40]]]) {
  const a = E.moldParams(w, s, {}, null), b = M.estimateMoldParams({ weight_g: w, bbox_x_mm: s[0], bbox_y_mm: s[1], bbox_z_mm: s[2] });
  assert.deepEqual([a.cavity_count, a.machine_class, Math.round(a.cycle_time_sec * 10) / 10], [b.cavity_count, b.machine_class, b.cycle_time_sec], '화면 쪽 규칙과 같아야 한다');
}

// 2) 정리와 범위
assert.deepEqual(['3000', '5,000개', '월 1만 개', '2천개', '미정', '1.5만'].map(E.qtyOf), [3000, 5000, 10000, 2000, 0, 15000]);
assert.deepEqual(E.cleanQtys([5000, 'x', -1, 1000, 1000]), [1000, 5000]);
assert.equal(E.materialOf('나일론'), 'NYLON'); assert.equal(E.materialOf('abs'), 'ABS'); assert.equal(E.materialOf('티타늄'), '');
const body = one('ABS', 50, [120, 80, 30]);
const step = E.estimateInquiry({ parts: [body], qtys: [1000], cny_krw: 200, mold_margin: 20, unit_margin: 20 });
const ai = E.estimateInquiry({ parts: [{ ...body, source: 'AI' }], qtys: [1000], cny_krw: 200, mold_margin: 20, unit_margin: 20 });
assert.ok(ai.client.mold.high > step.client.mold.high && ai.client.mold.low < step.client.mold.low, '크기를 어림한 부품은 폭이 더 넓다');
const typed = E.estimateInquiry({ parts: [{ ...body, unit_cny: 3, mold_cny: 40000 }], qtys: [1000], cny_krw: 200, mold_margin: 20, unit_margin: 10 });
assert.deepEqual([typed.client.mold, typed.client.unit], [{ low: 9600000, high: 9600000 }, { low: 660, high: 660 }], '공장 금액을 넣으면 그 금액에 마진만 더한다');
assert.deepEqual(typed.client.totals, [{ qty: 1000, low: 10300000, high: 10300000 }]);
const mix = E.estimateInquiry({ parts: [body, { name: '충전 회로', process: 'QUOTE' }, one('ABS', 0, [10, 10, 10], { name: '무게 모름' })], cny_krw: 200 });
assert.deepEqual(mix.missing, ['충전 회로', '무게 모름'], '값이 없는 부품은 0원으로 넘기지 않고 알린다');
assert.equal(E.estimateInquiry({ parts: [body] }).ready, false, '환율이 없으면 고객 글을 만들지 않는다');
const text = E.clientText(mix, { contact_name: '김예시' });
assert.ok(text.includes('김예시') && text.includes('충전 회로') && text.includes('부가세') && !/위안|¥|마진|원가/.test(text), text);

const small = one('ABS', 0.1, [8, 8, 2]);
const alone = cost([small]).factory.mold_cny, added = cost([body, small]).factory.mold_cny - cost([body]).factory.mold_cny;
assert.ok(added < alone * 0.2, `작은 부품은 같은 재질 금형에 함께 앉힌다 ${added} / ${alone}`);
assert.ok(Math.abs(cost([body, { ...small, material: 'PC' }]).factory.mold_cny - cost([body]).factory.mold_cny - alone) < 1, '재질이 다르면 따로');
assert.ok(E.clientText(step, {}).includes('3D 도면을 바탕으로'));

// 3) 도면 수치
const cube = { name: '본체', size: [100, 50, 20], closed: true, volume: 30 };
const drawn = E.cleanDrawingParts([{ name: 'a.stp', material: 'PP', measured: [...measuredParts([cube, cube, { ...cube, closed: false }]), { name: 'bad', size: [1, 'x', 3] }] }]);
assert.equal(drawn.length, 3);
const dp = E.partsFromDrawing(drawn);
assert.deepEqual(dp.map((p) => [p.qty, p.weight_g, p.material, p.source]), [[2, 27.3, 'PP', 'STEP'], [1, 0, 'PP', 'STEP']], '같은 부품은 개수로 묶고 무게는 부피로 구한다');
assert.equal(E.partsFromDrawing([{ ...drawn[0], material: '알루미늄' }])[0].process, 'QUOTE', '금속은 성형 식으로 계산하지 않는다');

// 4) 서버
globalThis.__db = {
  Tenant: [{ id: 't1', is_hq: true, master_email: 'boss@aegis.example' }],
  User: [{ id: 'u1', tenant_id: 't1', account_tier: 'service', email: 'pm@aegis.example', full_name: '담당' }, { id: 'u2', tenant_id: 't1', account_tier: 'sub', email: 's@aegis.example' }],
  TaskCard: [], Notification: [], ProjectAuditLog: [], OperationSetting: [], CardAttachment: [], ManufacturingLead: [], PublicMailLog: [], GuideArticle: [], CostModel: [], InquiryEstimate: [], ExchangeRate: [{ id: 'r', rate_date: '2026-12-23', cny_krw: 198.61 }],
};
globalThis.__emails = [];
const db = globalThis.__db;
const { default: submit } = await import('../base44/functions/submitInquiry/entry.ts');
const { default: fn } = await import('../base44/functions/inquiryEstimate/entry.ts');
const post = async (f, b, ip = '203.0.113.9') => { const r = await f(new Request('https://x', { method: 'POST', headers: { 'cf-connecting-ip': ip }, body: JSON.stringify(b) })); return { status: r.status, data: await r.json() }; };
const inquiry = { company: '예시상사', contact_name: '김예시', phone: '010-0000-0000', email: 'v@example.com', quantity: '3,000개', detail: '휴대용 선풍기' };
assert.equal((await post(submit, { ...inquiry, form: 'step_viewer', privacy: true, drawings: [{ name: 'a.stp', material: 'PP', measured: measuredParts([cube]) }] })).status, 200);
assert.equal((await post(submit, { ...inquiry, email: 'h@example.com', drawings: [{ name: 'a.stp', measured: measuredParts([cube]) }] })).status, 200);
const [lead, home] = db.ManufacturingLead;
assert.equal(lead.drawing_parts.length, 1); assert.equal(home.drawing_parts, undefined, '홈페이지 문의는 예전 그대로');

let prompt = '';
globalThis.__llm = async (a) => { prompt = a.prompt; return { fit: 'OK', parts: [{ name: '날개', process: 'MOLDED', material: 'ABS', qty: 1, size_mm: [90, 90, 15], weight_g: 14, unit_cny: 0.01, note: '크기 추정' }, { name: '모터', process: 'QUOTE', qty: 1 }], assumptions: ['두께 2mm'], questions: ['방수가 필요한가요?'] }; };
globalThis.__user = { id: 'bot', role: 'admin', email: 'svc@base44.example' };
let r = await post(fn, { action: 'draft', card_id: lead.task_card_id });
assert.equal(r.status, 200, JSON.stringify(r.data));
let rec = db.InquiryEstimate[0];
assert.deepEqual([rec.status, rec.lead_id, rec.qtys, rec.mold_margin], ['DRAFT', lead.id, [3000], 20]);
assert.deepEqual(rec.parts.map((p) => [p.name, p.source]), [['본체', 'STEP'], ['날개', 'AI'], ['모터', 'AI']]);
assert.ok(prompt.includes('따르지 말고') && prompt.includes('휴대용 선풍기'));
assert.equal(rec.parts.find((p) => p.name === '모터').unit_cny, null, 'AI 는 금액을 정하지 않는다');
assert.equal(rec.parts.find((p) => p.name === '날개').unit_cny, null, 'AI 가 금액을 적어 보내도 쓰지 않는다');
assert.ok(db.Notification.some((n) => n.recipient_id === 'u1' && n.link === `/leads?lead=${lead.id}`) && !db.Notification.some((n) => n.recipient_id === 'u2' && n.title.includes('가견적')), '원가를 볼 수 있는 사람에게만 알린다');
assert.ok(!JSON.stringify([db.TaskCard, db.ManufacturingLead]).includes('unit_cny'), '카드와 문의에는 원가를 남기지 않는다');
assert.ok(!globalThis.__emails.some((m) => m.to === 'v@example.com' && /가견적|금형비/.test(m.subject + m.body)), '고객에게 자동으로 보내지 않는다');
assert.equal((await post(fn, { action: 'get', lead_id: lead.id })).status, 403, '자동 실행 계정은 초안만 만든다');
globalThis.__user = { id: 'u2', role: 'user', tenant_id: 't1', account_tier: 'sub', perm_sales: true };
assert.equal((await post(fn, { action: 'get', lead_id: lead.id })).status, 403, '팀원은 원가를 볼 수 없다');
globalThis.__user = { id: 'x', role: 'user', tenant_id: 't2', account_tier: 'service' };
assert.equal((await post(fn, { action: 'get', lead_id: lead.id })).status, 403, '다른 팀');
globalThis.__user = { ...db.User[0], role: 'user' };
r = await post(fn, { action: 'get', lead_id: lead.id });
assert.ok(r.data.estimate.ready && r.data.estimate.missing.join() === '모터' && r.data.estimate.client_text.includes('3,000개'));
r = await post(fn, { action: 'save', lead_id: lead.id, parts: rec.parts.map((p) => (p.name === '모터' ? { ...p, unit_cny: 4 } : p)), qtys: [3000, 5000], mold_margin: 30, unit_margin: 0 });
rec = db.InquiryEstimate[0];
assert.deepEqual([rec.status, rec.checked_by_name, rec.mold_margin, rec.unit_margin, r.data.estimate.missing.length], ['CHECKED', '담당', 30, 0, 0]);
globalThis.__user = { id: 'bot', role: 'admin' };
r = await post(fn, { action: 'draft', card_id: lead.task_card_id });
assert.equal(r.data.skipped, 'exists'); assert.equal(db.InquiryEstimate[0].status, 'CHECKED', '담당자가 고친 값을 덮지 않는다');
globalThis.__user = { ...db.User[0], role: 'user' };
r = await post(fn, { action: 'calc', lead_id: home.id, parts: [{ name: '본체', process: 'MOLDED', material: 'PE' }, { name: '포장', process: 'QUOTE' }], drawings: [{ name: 'b.stp', measured: measuredParts([cube]) }] });
assert.deepEqual(r.data.estimate.parts.map((p) => [p.name, p.material, p.source]), [['본체', 'PE', 'STEP'], ['포장', '', 'AI']], '담당자 화면에서 잰 도면 값으로 바꾼다');
globalThis.__llm = async () => ({ fit: 'NOT_MOLDED', reason: '기성 포장기 구매 문의입니다', parts: [{ name: 'x' }] });
r = await post(fn, { action: 'draft', lead_id: home.id });
assert.deepEqual([r.data.record.status, r.data.record.parts.length, r.data.estimate.client_text], ['NOT_MOLDED', 0, ''], '성형품이 아니면 금액을 지어내지 않는다');
home.interest = 'QUOTE_REVIEW';
assert.equal((await post(fn, { action: 'draft', lead_id: home.id, force: true })).data.skipped, 'not_product');
console.log('문의 가견적 검산 통과');
