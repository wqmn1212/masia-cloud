// 본사·지사 정산 기준 (2026-12-21 확정)
// - 수익은 본사와 지사가 50%씩 나눈다. 고정비를 먼저 빼지 않는다. (예: 수익 100,000 → 50,000 씩)
// - 선금을 받은 거래부터 수익에 넣는다. 실제 마진을 입력하기 전에는 0원으로 보고 '입력 필요'로 알린다. (2026-12-22 확정)
//   정산 대시보드 · 회계 정산 · 재무 리포트가 모두 아래 countedProfit 을 쓴다. 서버: base44/shared/ledgerAccounting.ts (같은 규칙)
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

/** 선금 또는 잔금 입금이 확인된 거래 */
export const RECEIVED = ['KICKBACK_RECEIVED', 'SETTLED', 'PAID_OUT'];
export const isReceived = (l) => RECEIVED.includes(l?.status);
/** 합계에 넣는 수익(RMB): 선금을 받은 거래의 실제 마진만 */
export const countedProfit = (l) => (isReceived(l) ? profitOf(l) : 0);
/** 입금은 됐는데 실제 마진이 비어 있는 거래 */
export const needsMargin = (l) => isReceived(l) && !profitOf(l);
/** 참고용 예상 마진(RMB). 환율을 모르면 null */
export function expectedRmb(l) {
  const rate = num(l?.exchange_rate);
  return rate > 0 ? round2((num(l?.client_to_factory_usd) - num(l?.factory_base_cost_usd)) * rate) : null;
}

export const splitLedger = (l) => splitProfit(countedProfit(l), { percent: sharePercentOf(l), adjustment: isReceived(l) ? l?.adjustment_rmb : 0 });

/** 월별 합계. 수익이 없는 달도 고정비는 나가므로 첫 기록 달부터 thisMonth 까지 빠짐없이 만든다 */
export function monthlySettlement(ledgers, thisMonth) {
  const by = {};
  for (const l of (ledgers || []).filter(isReceived)) {
    const m = String(l.project_date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(m)) continue;
    const s = splitLedger(l);
    const row = (by[m] ||= { count: 0, missing: 0, profit: 0, hq: 0, branch: 0 });
    row.count += 1; if (needsMargin(l)) row.missing += 1; row.profit += s.profit; row.hq += s.hq; row.branch += s.branch;
  }
  const keys = Object.keys(by).sort();
  if (!keys.length) return [];
  const last = thisMonth && thisMonth > keys.at(-1) ? thisMonth : keys.at(-1);
  const rows = [];
  let [y, m] = keys[0].split('-').map(Number);
  for (let i = 0; i < 600; i += 1) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const r = by[key] || { count: 0, missing: 0, profit: 0, hq: 0, branch: 0 };
    rows.push({ month: key, count: r.count, missing: r.missing, profit: round2(r.profit), hq: round2(r.hq), branch: round2(r.branch), fee: MONTHLY_FEE_RMB });
    if (key >= last) break;
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  return rows.reverse();
}

/** 입금 확인은 됐는데 정산 원장이 없는 카드 (원장 자동 생성이 없던 때의 거래). 금액은 수락한 견적을 모두 더한 값 */
export function missingLedgers({ stages = [], ledgers = [], cards = [], quotes = [], usdOf }) {
  const have = new Set(ledgers.map((l) => l.card_id).filter(Boolean));
  const paid = {};
  for (const s of stages) if (s.approval_status === 'APPROVED' && ['DOWN_PAYMENT', 'BALANCE_PAYMENT'].includes(s.stage_type) && s.card_id && !have.has(s.card_id)) (paid[s.card_id] ||= []).push(s);
  return Object.entries(paid).map(([id, list]) => {
    const card = cards.find((c) => c.id === id);
    if (!card) return null;
    const mine = quotes.filter((q) => q.card_id === id && q.status === 'ACCEPTED' && num(usdOf(q)) > 0);
    const sales = mine.reduce((t, q) => t + num(usdOf(q)), 0), cost = mine.reduce((t, q) => t + num(q.options_total_usd), 0);
    const date = list.map((s) => s.paid_date).filter(Boolean).sort()[0] || card.advance_paid_date || '';
    return { card, date, balance: list.some((s) => s.stage_type === 'BALANCE_PAYMENT'), quotes: mine.length, sales_usd: round2(sales), expected_usd: round2(sales - cost) };
  }).filter(Boolean);
}

/** 회계 정산의 마진 유입이 정산 원장과 같은지 (반려·삭제한 회계 기록의 거래는 비교에서 뺀다) */
export function compareWithAccounting(ledgers, records) {
  const live = (r) => !['REJECTED', 'DELETED'].includes(r.status);
  const margins = (records || []).filter((r) => r.transaction_type === 'INFLOW_MARGIN');
  const byLedger = new Map(margins.filter((r) => r.source === 'LEDGER').map((r) => [r.source_ref, r]));
  const byCard = new Map(margins.filter((r) => r.source === 'AUTO_DONE').map((r) => [r.card_id, r]));
  let settlement = 0, accounting = 0; const diff = []; const seen = new Set();
  for (const l of ledgers || []) {
    const r = byLedger.get(l.id) || (l.card_id && byCard.get(l.card_id));
    if (r && !live(r)) continue;
    const want = countedProfit(l);
    settlement += want;
    if (r?.source === 'AUTO_DONE') {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      const all = ledgers.filter((x) => x.card_id === l.card_id && !byLedger.has(x.id)).reduce((t, x) => t + countedProfit(x), 0);
      accounting += num(r.signed_cny);
      if (Math.abs(all - num(r.signed_cny)) > 0.05) diff.push(l.id);
    } else {
      accounting += num(r?.signed_cny);
      if (Math.abs(want - num(r?.signed_cny)) > 0.05) diff.push(l.id);
    }
  }
  return { settlement: round2(settlement), accounting: round2(accounting), diff };
}
