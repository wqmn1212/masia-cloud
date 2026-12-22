// 본사·지사 정산 기준 (2026-12-21 확정)
// - 수익은 본사와 지사가 50%씩 나눈다. 고정비를 먼저 빼지 않는다. (예: 수익 100,000 → 50,000 씩)
// - 고정비는 건마다가 아니라 한 달에 한 번 5,000 RMB 를 본사가 지사에 따로 지급한다. (2026-12-22 확정)
export const MONTHLY_FEE_RMB = 5000;
export const HQ_SHARE_PERCENT = 50;

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const sharePercentOf = (l) => (l?.hq_share_percent === '' || l?.hq_share_percent == null ? HQ_SHARE_PERCENT : num(l.hq_share_percent));

/** 한 건의 수익(RMB): 카드에서 확정한 실제 마진, 없으면 실수금 */
export const profitOf = (l) => num(l?.actual_margin_rmb) || num(l?.actual_kickback_rmb);

/** 수익을 본사·지사 몫으로 나눈다. 조율 금액은 본사 몫에 더하고 지사 몫에서 뺀다 */
export function splitProfit(profit, { percent = HQ_SHARE_PERCENT, adjustment = 0 } = {}) {
  const hq = round2(num(profit) * num(percent) / 100 + num(adjustment));
  return { profit: num(profit), hq, branch: round2(num(profit) - hq) };
}

export const splitLedger = (l) => splitProfit(profitOf(l), { percent: sharePercentOf(l), adjustment: l?.adjustment_rmb });

/** 월별 합계. 수익이 없는 달도 고정비는 나가므로 첫 기록 달부터 thisMonth 까지 빠짐없이 만든다 */
export function monthlySettlement(ledgers, thisMonth) {
  const by = {};
  for (const l of ledgers || []) {
    const m = String(l.project_date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(m)) continue;
    const s = splitLedger(l);
    const row = (by[m] ||= { count: 0, profit: 0, hq: 0, branch: 0 });
    row.count += 1; row.profit += s.profit; row.hq += s.hq; row.branch += s.branch;
  }
  const keys = Object.keys(by).sort();
  if (!keys.length) return [];
  const last = thisMonth && thisMonth > keys.at(-1) ? thisMonth : keys.at(-1);
  const rows = [];
  let [y, m] = keys[0].split('-').map(Number);
  for (let i = 0; i < 600; i += 1) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const r = by[key] || { count: 0, profit: 0, hq: 0, branch: 0 };
    rows.push({ month: key, count: r.count, profit: round2(r.profit), hq: round2(r.hq), branch: round2(r.branch), fee: MONTHLY_FEE_RMB });
    if (key >= last) break;
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  return rows.reverse();
}
