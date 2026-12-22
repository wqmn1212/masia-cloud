import { computeAmounts } from './accountingCalc.ts';
// 정산 원장 → 회계 정산의 마진 유입 맞추기. 화면(src/lib/settlementRule.js countedProfit)과 같은 기준:
// 선금을 받은 거래의 실제 마진만 수익이다. 실제 마진을 입력하기 전에는 0원이고 '입력 필요'로 남긴다. (2026-12-22 확정)
const num = (v: any) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const RECEIVED = ['KICKBACK_RECEIVED', 'SETTLED', 'PAID_OUT'];
export const countedProfit = (l: any) => (RECEIVED.includes(l?.status) ? num(l.actual_margin_rmb) || num(l.actual_kickback_rmb) : 0);

const need = (list: any[]) => (list.some((l) => RECEIVED.includes(l.status))
  ? '실제 마진이 비어 있습니다. 정산 대시보드에서 입력하면 여기에도 들어옵니다'
  : '아직 입금 확인 전인 거래입니다');

/** 원장 여러 건(한 카드)을 하나의 마진으로. 환율은 합계 달러가 맞도록 거래별 환율을 섞는다 */
export function ledgerMargin(ledgers: any[], latestCny: number | null) {
  const rmb = r2(ledgers.reduce((s, l) => s + countedProfit(l), 0));
  const rateOf = (l: any) => num(l.exchange_rate) || num(latestCny);
  const usd = ledgers.reduce((s, l) => s + (rateOf(l) ? countedProfit(l) / rateOf(l) : 0), 0);
  const expected = r2(ledgers.reduce((s, l) => s + num(l.client_to_factory_usd) - num(l.factory_base_cost_usd), 0));
  return {
    amount: rmb, currency: 'CNY', rate_usd_cny: usd > 0 ? rmb / usd : (ledgers.map(rateOf).find(Boolean) || null), expected_usd: expected,
    needs_review: rmb === 0, review_reason: rmb === 0 ? need(ledgers) : '',
  };
}

/**
 * 이미 있는 회계 마진 기록을 원장에 맞춘다. 지우지 않고, 확정했거나 회계 화면에서 사람이 고친 기록은 금액을 바꾸지 않고 확인 표시만 한다.
 * 반환: [{ id, patch, kind: 'update' | 'flag' }]
 */
export function planMarginSync(ledgers: any[], records: any[], latestCny: number | null) {
  const out: any[] = [];
  const margins = records.filter((r) => r.transaction_type === 'INFLOW_MARGIN');
  const own = new Set(margins.filter((r) => r.source === 'LEDGER').map((r) => r.source_ref));
  for (const r of margins) {
    if (['REJECTED', 'DELETED'].includes(r.status)) continue;
    const src = r.source === 'LEDGER' ? ledgers.filter((l) => l.id === r.source_ref)
      : r.source === 'AUTO_DONE' ? ledgers.filter((l) => l.card_id && l.card_id === r.card_id && !own.has(l.id)) : [];
    if (!src.length) continue;
    const m = ledgerMargin(src, latestCny);
    if (Math.abs(num(r.signed_cny) - m.amount) <= 0.05) continue;
    if (r.status === 'CONFIRMED' || r.last_edited_by_id) {
      const reason = `정산 원장의 실제 마진(¥${m.amount.toLocaleString('en-US')})과 다릅니다. 이 기록의 금액은 그대로 두었습니다`;
      if (r.review_reason !== reason) out.push({ id: r.id, kind: 'flag', record: r, patch: { needs_review: true, review_reason: reason } });
      continue;
    }
    const next = { ...r, amount: m.amount, currency: 'CNY', rate_usd_cny: m.rate_usd_cny || r.rate_usd_cny, txn_date: r.source === 'LEDGER' ? src[0].project_date || r.txn_date : r.txn_date };
    out.push({ id: r.id, kind: 'update', record: r, patch: {
      amount: next.amount, currency: 'CNY', rate_usd_cny: next.rate_usd_cny, txn_date: next.txn_date, ...computeAmounts(next),
      description: '정산 원장: 실제 마진', needs_review: m.needs_review, review_reason: m.review_reason,
      calc_basis: { ...(r.calc_basis || {}), expected_usd: m.expected_usd },
    } });
  }
  return out;
}
