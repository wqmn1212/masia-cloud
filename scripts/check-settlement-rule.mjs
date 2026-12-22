// 본사·지사 정산 기준 검산. 실행: npm run check:settlement-rule
import assert from 'node:assert/strict';
import { splitProfit, splitLedger, profitOf, monthlySettlement, MONTHLY_FEE_RMB, countedProfit, needsMargin, expectedRmb, missingLedgers, compareWithAccounting } from '../src/lib/settlementRule.js';
import { dealReport, openQuotes } from '../src/lib/financialReport.js';
import * as server from '../base44/shared/ledgerAccounting.ts';
import { computeAmounts } from '../base44/shared/accountingCalc.ts';

assert.equal(MONTHLY_FEE_RMB, 5000);
assert.deepEqual(splitProfit(100000), { profit: 100000, hq: 50000, branch: 50000 }); // 고정비를 먼저 빼지 않는다
assert.deepEqual(splitProfit(100000, { adjustment: 1000 }), { profit: 100000, hq: 51000, branch: 49000 });
assert.deepEqual(splitProfit(1000, { percent: 60 }), { profit: 1000, hq: 600, branch: 400 });
assert.equal(profitOf({ actual_margin_rmb: 9914.4, actual_kickback_rmb: 0 }), 9914.4);
assert.equal(profitOf({ actual_kickback_rmb: 1600 }), 1600);
assert.equal(splitLedger({ status: 'SETTLED', actual_margin_rmb: 9914.4, hq_share_percent: 50 }).hq, 4957.2);
assert.equal(splitLedger({ status: 'SETTLED', actual_margin_rmb: 100, hq_share_percent: 0 }).hq, 0);
const rows = monthlySettlement([
  { status: 'SETTLED', project_date: '2026-11-03', actual_margin_rmb: 60000 }, { status: 'PAID_OUT', project_date: '2026-11-20', actual_margin_rmb: 40000 },
  { status: 'KICKBACK_RECEIVED', project_date: '2027-01-02', actual_kickback_rmb: 10 }, { status: 'SETTLED', project_date: '' },
], '2027-02');
assert.deepEqual(rows.map((r) => r.month), ['2027-02', '2027-01', '2026-12', '2026-11']);
assert.deepEqual(rows.at(-1), { month: '2026-11', count: 2, missing: 0, profit: 100000, hq: 50000, branch: 50000, fee: 5000 }); // 두 건이어도 고정비는 한 번
assert.equal(rows[2].fee, 5000); // 수익 없는 달도 고정비는 있다
assert.deepEqual(monthlySettlement([], '2027-01'), []);

// 선금을 받은 거래만, 실제 마진 입력 전에는 0원
const L = (o) => ({ exchange_rate: 7, client_to_factory_usd: 1000, factory_base_cost_usd: 800, project_date: '2026-11-05', ...o });
const ledgers = [
  L({ id: 'a', status: 'SETTLED', actual_margin_rmb: 1400, card_id: 'ca' }), L({ id: 'b', status: 'KICKBACK_RECEIVED', card_id: 'cb' }),
  L({ id: 'c', status: 'PENDING', actual_margin_rmb: 9999, card_id: 'cc' }), L({ id: 'd', status: 'PAID_OUT', actual_kickback_rmb: 700, project_date: '2026-12-01', exchange_rate: null, card_id: 'cd' }),
];
assert.deepEqual(ledgers.map(countedProfit), [1400, 0, 0, 700]);
assert.deepEqual(ledgers.map(server.countedProfit), ledgers.map(countedProfit)); // 서버와 화면이 같은 규칙
assert.deepEqual(ledgers.map(needsMargin), [false, true, false, false]);
assert.equal(splitLedger(ledgers[2]).hq, 0);
assert.equal(expectedRmb(ledgers[0]), 1400);
assert.equal(expectedRmb(ledgers[3]), null);

// 세 화면의 금액이 같다: 정산 = 회계(맞춘 뒤) = 재무 리포트
const total = ledgers.reduce((t, l) => t + countedProfit(l), 0);
const old = (l, o = {}) => { const r = { id: `r${l.id}`, source: 'LEDGER', source_ref: l.id, card_id: l.card_id, transaction_type: 'INFLOW_MARGIN', currency: 'USD', amount: 200, rate_usd_cny: 7, txn_date: '2026-10-01', status: 'DRAFT', ...o }; return { ...r, ...computeAmounts(r) }; };
const records = ledgers.map((l) => old(l));
assert.ok(compareWithAccounting(ledgers, records).diff.length > 0);
const synced = records.map((r) => ({ ...r, ...(server.planMarginSync(ledgers, records, 7).find((p) => p.id === r.id)?.patch || {}) }));
const match = compareWithAccounting(ledgers, synced);
assert.deepEqual([match.settlement, match.accounting, match.diff], [total, total, []]);
assert.equal(synced.reduce((t, r) => t + r.inflow_usd, 0), 300);
assert.equal(synced[1].needs_review, true); assert.equal(synced[3].txn_date, '2026-12-01');
assert.deepEqual(server.planMarginSync(ledgers, synced, 7), []); // 두 번 눌러도 그대로
assert.equal(dealReport(ledgers, 'CNY', { usd_cny: 7 }).margin, total);
assert.equal(dealReport(ledgers, 'USD', { usd_cny: 7 }).margin, 300);
assert.equal(dealReport(ledgers, 'CNY', { usd_cny: 7 }).count, 3);
assert.deepEqual(monthlySettlement(ledgers, '2026-12').map((r) => [r.month, r.profit, r.missing]), [['2026-12', 700, 0], ['2026-11', 1400, 1]]);
// 확정·직접 고친 기록은 표시만, 반려·삭제한 기록은 그대로
for (const o of [{ status: 'CONFIRMED' }, { last_edited_by_id: 'u' }]) { const [p] = server.planMarginSync([ledgers[1]], [old(ledgers[1], o)], 7); assert.equal(p.kind, 'flag'); assert.equal(p.patch.amount, undefined); }
for (const status of ['REJECTED', 'DELETED']) { assert.deepEqual(server.planMarginSync([ledgers[1]], [old(ledgers[1], { status })], 7), []); assert.deepEqual(compareWithAccounting([ledgers[1]], [old(ledgers[1], { status })]).diff, []); }
// 카드 완료 자동 기록은 그 카드의 원장 합계에 맞춘다
const done = old(ledgers[0], { id: 'x', source: 'AUTO_DONE', source_ref: '' }), two = [ledgers[0], L({ id: 'e', status: 'SETTLED', actual_margin_rmb: 100, card_id: 'ca' })];
const [p] = server.planMarginSync(two, [done], 7); assert.equal(p.patch.signed_cny, 1500);
assert.deepEqual(compareWithAccounting(two, [{ ...done, ...p.patch }]), { settlement: 1500, accounting: 1500, diff: [] });

// 원장이 없는 거래 · 진행 중인 견적
const usdOf = (q) => q.final_total_usd;
const miss = missingLedgers({ usdOf, ledgers, cards: [{ id: 'ca' }, { id: 'n1' }, { id: 'n2' }],
  stages: [{ card_id: 'ca', stage_type: 'DOWN_PAYMENT', approval_status: 'APPROVED' }, { card_id: 'n1', stage_type: 'DOWN_PAYMENT', approval_status: 'APPROVED', paid_date: '2026-10-02' }, { card_id: 'n2', stage_type: 'DOWN_PAYMENT', approval_status: 'PENDING' }],
  quotes: [{ card_id: 'n1', status: 'ACCEPTED', final_total_usd: 100, options_total_usd: 70 }, { card_id: 'n1', status: 'ACCEPTED', final_total_usd: 50, options_total_usd: 40 }, { card_id: 'n1', status: 'SENT', final_total_usd: 999 }] });
assert.deepEqual(miss.map((r) => [r.card.id, r.date, r.quotes, r.sales_usd, r.expected_usd]), [['n1', '2026-10-02', 2, 150, 40]]);
assert.deepEqual(openQuotes([{ status: 'SENT', card_id: 'z', final_total_usd: 10 }, { status: 'SENT', card_id: 'ca', final_total_usd: 10 }, { status: 'REJECTED', card_id: 'z', final_total_usd: 10 }], ['ca']).map((r) => [r.status, r.count, r.usd]), [['SENT', 1, 10]]);
console.log('정산 기준 검산 통과 (정산 = 회계 = 재무 리포트)');
