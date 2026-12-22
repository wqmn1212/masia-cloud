// 본사·지사 정산 기준 검산. 실행: npm run check:settlement-rule
import assert from 'node:assert/strict';
import { splitProfit, splitLedger, profitOf, monthlySettlement, MONTHLY_FEE_RMB } from '../src/lib/settlementRule.js';

assert.equal(MONTHLY_FEE_RMB, 5000);
assert.deepEqual(splitProfit(100000), { profit: 100000, hq: 50000, branch: 50000 }); // 고정비를 먼저 빼지 않는다
assert.deepEqual(splitProfit(100000, { adjustment: 1000 }), { profit: 100000, hq: 51000, branch: 49000 });
assert.deepEqual(splitProfit(1000, { percent: 60 }), { profit: 1000, hq: 600, branch: 400 });
assert.equal(profitOf({ actual_margin_rmb: 9914.4, actual_kickback_rmb: 0 }), 9914.4);
assert.equal(profitOf({ actual_kickback_rmb: 1600 }), 1600);
assert.equal(splitLedger({ actual_margin_rmb: 9914.4, hq_share_percent: 50 }).hq, 4957.2);
assert.equal(splitLedger({ actual_margin_rmb: 100, hq_share_percent: 0 }).hq, 0);
const rows = monthlySettlement([
  { project_date: '2026-11-03', actual_margin_rmb: 60000 }, { project_date: '2026-11-20', actual_margin_rmb: 40000 },
  { project_date: '2027-01-02', actual_kickback_rmb: 10 }, { project_date: '' },
], '2027-02');
assert.deepEqual(rows.map((r) => r.month), ['2027-02', '2027-01', '2026-12', '2026-11']);
assert.deepEqual(rows.at(-1), { month: '2026-11', count: 2, profit: 100000, hq: 50000, branch: 50000, fee: 5000 }); // 두 건이어도 고정비는 한 번
assert.equal(rows[2].fee, 5000); // 수익 없는 달도 고정비는 있다
assert.deepEqual(monthlySettlement([], '2027-01'), []);
console.log('정산 기준 검산 12건 통과');
