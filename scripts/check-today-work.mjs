// '오늘 할 일' 한 화면 검사: 요약·내 카드·관리자 할 일이 빠짐없이 한 번씩 알맞은 묶음에 들어가는지.
// 오늘 요약은 실제 서버 계산(base44/shared/opsDigest.ts)을 그대로 돌려 넣는다 → 그쪽 문구가 바뀌어 겹침 제거가 깨지면 여기서 걸린다.
// 실행: npm run check:today-work
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../base44/shared/opsDigest.ts';
import { buildToday, GROUPS, GROUP_LABEL } from '../src/lib/todayWork.js';
import { claimQueue, overdueQueue, paymentQueue, signatureQueue } from '../src/lib/adminInbox.js';

const today = '2026-11-02'; const now = '2026-11-01T23:30:00Z'; const ms = Date.parse(now);
const BOSS = { id: 'u9', full_name: '대표', account_tier: 'service', tenant_id: 't1' };
const mk = (id, x = {}) => ({ id, title: `카드 ${id}`, title_cn: `卡片 ${id}`, status: 'IN_PROGRESS', owner_id: 'u9', ...x });
const cards = [
  mk('c1', { next_action: '박스 색 확인', next_action_due: '2026-10-30', delay_days: 5 }), mk('c2', { next_action_due: '2026-11-02' }), mk('c3', { next_action: '샘플 보내기', next_action_due: '2026-11-09' }),
  mk('c4', { next_action: '먼 일', next_action_due: '2026-11-10' }), mk('c5', { delay_days: 7 }), mk('c6', { overdue_steps: 2 }), mk('c7', { status: 'DONE', next_action_due: '2026-10-01', delay_days: 9 }),
];
const factoryRequests = [{ id: 'fr1', card_id: 'c2', factory_name: '운용', status: 'OPEN', created_date: '2026-10-30T00:00:00Z', items: [{ status: 'SUBMITTED' }, { status: 'WAITING' }] }];
const digest = D.buildOpsDigest({ user: BOSS, admin: true, today, now, data: {
  cards, factoryRequests, milestones: [{ id: 'm1', card_id: 'c1', label: '샘플', status: 'pending', planned_date: '2026-10-28' }, { id: 'm2', card_id: 'c1', label: '포장', status: 'pending', planned_date: '2026-11-04' }, { id: 'm3', card_id: 'c2', label: '인쇄', status: 'pending', planned_date: today }],
  quotes: [{ id: 'q1', card_id: 'c3', status: 'REVIEW', quote_title: '포장기', review_requested_at: '2026-10-30T00:00:00Z', review_requested_by_name: '왕리' }],
  plans: [{ id: 'pl1', product_key: 'c4', product_name: '드립백', company_name: '다온', order_by: '2026-11-05' }],
} });
assert.ok(digest.sections.to_check.some((r) => /^견적 승인 대기/.test(r.ko)) && digest.sections.to_check.some((r) => /^공장 제출/.test(r.ko)), '요약에 두 문구가 있음 (겹침 제거 기준)');

const stages = [{ id: 's1', card_id: 'c1', stage_type: 'DOWN_PAYMENT', percentage: 30, approval_status: 'PENDING', paid_date: '2026-10-31' }, { id: 's2', card_id: 'c2', stage_type: 'BALANCE_PAYMENT', percentage: 70, approval_status: 'PENDING', requested_at: '2026-10-01', due_date: '2026-10-23' }];
const admin = {
  quotes: { review: [{ id: 'q1', card_id: 'c3', card_title: '카드 c3', quote_title: '포장기' }], unsent: [{ id: 'q2', card_id: 'c5', card_title: '카드 c5', quote_title: '라벨기', status: 'SENT' }] },
  unassigned: [{ id: 'x1' }, { id: 'x2', quote_overdue: true }], accounts: [{ id: 'a1', factory_name: '운용', change_reason: '은행 변경' }],
  payments: paymentQueue(stages, []), overdue: overdueQueue(stages, ms), comparisons: [{ card_id: 'c6', card_title: '카드 c6', client_choice: 'A안' }],
  signatures: signatureQueue({ declined: [{ contract_id: 'k1', title: '계약1' }], expired: [{ contract_id: 'k2', title: '계약2' }], waiting: [{ contract_id: 'k3', title: '계약3', due_date: '2026-11-02' }, { contract_id: 'k4', title: '계약4', due_date: '2026-11-04' }] }, ms),
  costs: { cards: [{ card_id: 'c1' }], shipments: [{ shipment_id: 'sh1' }] },
  claims: claimQueue([{ id: 'cl1', card_id: 'c1', title: '흠집', status: 'SUBMITTED', submitted_at: '2026-10-25T00:00:00Z' }, { id: 'cl2', card_id: 'c2', title: '찍힘', status: 'REVIEWING', submitted_at: '2026-11-01T00:00:00Z' }], ms),
  factory: factoryRequests, plans: [{ id: 'pl1', product_key: 'c4', product_name: '드립백', company_name: '다온', order_by: '2026-11-05' }], cards: Object.fromEntries(cards.map((c) => [c.id, c])),
};
const r = buildToday({ today, digest, cards, admin });
const all = GROUPS.flatMap((g) => r.groups[g]); const at = (g, t) => r.groups[g].filter((x) => `${x.title[0]} | ${x.text[0]}`.includes(t));

assert.equal(all.length, r.total); assert.equal(r.mine + r.admin, r.total);
assert.equal(new Set(all.map((x) => x.key)).size, all.length, '줄 키 겹침 없음');
for (const x of all) { assert.ok(x.to || x.card_id, `${x.key}: 누르면 열릴 곳이 있음`); for (const p of [x.tag, x.title, x.text]) assert.ok(p.length === 2 && p[0] && p[1], `${x.key}: 한국어·중국어`); assert.ok(!/undefined|null|NaN/.test(JSON.stringify([x.title, x.text, x.badge || ''])), x.key); }
assert.deepEqual(Object.keys(GROUP_LABEL), GROUPS);

// 요약의 모든 줄이 어딘가에 있다 (관리자 쪽과 겹친 2줄만 관리자 줄로 바뀐다)
assert.equal(all.filter((x) => x.key.startsWith('d-')).length, digest.total - 2);
assert.equal(all.filter((x) => /포장기.*승인|승인.*포장기/.test(x.text[0])).length, 1, '견적 승인은 한 줄');
assert.equal(all.filter((x) => x.text[0].includes('제출 1건')).length, 1, '공장 제출은 한 줄');
assert.equal(all.filter((x) => x.text[0].includes('주문 권장')).length, 1, '재주문 시점은 한 줄');

assert.equal(at('late', '박스 색 확인').length, 1); assert.deepEqual(at('late', '박스 색 확인')[0].badge, ['3일 지남', '逾期3天']);
assert.equal(at('today', '카드 c2 | 다음 할 일 내용이').length, 1); assert.equal(at('week', '샘플 보내기').length, 1, '7일 뒤까지'); assert.ok(!all.some((x) => x.text[0] === '먼 일'), '8일 뒤는 아직');
assert.equal(at('late', '납품 7일 지연').length, 1); assert.equal(at('late', '지난 단계 2개').length, 1); assert.ok(!all.some((x) => x.text[0] === '납품 5일 지연'), '일정 줄이 이미 있는 카드는 지연을 또 적지 않음');
assert.ok(!all.some((x) => x.card_id === 'c7'), '끝난 카드는 없음');
assert.equal(at('late', '샘플 · 5일 지남').length, 1); assert.equal(at('week', '포장 · 11/4까지').length, 1); assert.equal(at('today', '인쇄').length, 1);
assert.equal(at('late', '잔금 70% 결제 기한 지남').length, 1); assert.equal(at('today', '선금 30% 입금 확인').length, 1);
assert.equal(at('late', '책임자 없는 진행 카드 2건').length, 1); assert.equal(at('late', '계약2').length, 1); assert.equal(at('today', '계약1').length, 1); assert.equal(at('today', '계약3').length, 1); assert.equal(at('week', '계약4').length, 1);
assert.equal(at('late', '흠집').length, 1); assert.equal(at('today', '찍힘').length, 1); assert.equal(at('today', '도착 원가 확정·비용 입력 2건').length, 1);
assert.equal(at('today', '라벨기 · 고객 공개 빠짐').length, 1); assert.equal(at('today', '지급 계좌 변경').length, 1); assert.equal(at('today', 'A안').length, 1);
for (let i = 1; i < r.groups.late.length; i++) assert.ok(r.groups.late[i - 1].days >= r.groups.late[i].days, '오래 늦은 순');

// 팀원: 관리자 줄이 하나도 없다. 마스터: 요약이 없어도 재주문·내 카드가 나온다. 빈 날
const sub = buildToday({ today, digest, cards, admin: null }); assert.equal(sub.admin, 0); assert.ok(GROUPS.flatMap((g) => sub.groups[g]).every((x) => x.scope === 'mine'));
const master = buildToday({ today, digest: null, cards, admin }); assert.equal(GROUPS.flatMap((g) => master.groups[g]).filter((x) => x.source === 'plan').length, 1); assert.ok(master.mine > 0);
assert.equal(buildToday({ today }).total, 0); assert.equal(buildToday({ today, admin: {} }).total, 0, '아직 못 읽은 목록이 있어도 멈추지 않음');

// 관리자 줄이 가리키는 구역은 관리자 할 일 화면에 실제로 있다
const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const inbox = read('pages/AdminInbox.jsx') + read('components/quotation/QuoteApprovalSection.jsx') + read('components/leads/UnassignedCardsSection.jsx');
for (const x of all.filter((y) => y.to.includes('#'))) assert.ok(inbox.includes(`id="${x.to.split('#')[1]}"`), x.to);
console.log('check-today-work: 모두 통과 ok');
