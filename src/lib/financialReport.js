import { countedProfit, isReceived, needsMargin } from './settlementRule.js';
import { quoteAmount } from './quoteAmount.js';

// 재무 리포트: 선금을 받은 실제 거래(정산 원장)만 매출·마진에 넣는다. 마진은 정산 대시보드와 같은 실제 마진.
// 견적은 '진행 중인 견적'으로 따로 보여 준다.
export const CURRENCIES = {
  CNY: { symbol: '¥', label: 'CNY' },
  USD: { symbol: '$', label: 'USD' },
  KRW: { symbol: '₩', label: 'KRW' },
};
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** 한 거래의 매출·마진. 환율은 그 거래의 환율, 없으면 최근 환율(latest). 환산할 수 없으면 null */
export function dealAmounts(ledger, currency, latest = {}) {
  const cny = num(ledger.exchange_rate) || num(latest.usd_cny), krw = num(latest.usd_krw);
  const sales = num(ledger.client_to_factory_usd) || num(ledger.quote_amount_usd);
  const profit = countedProfit(ledger);
  const fromUsd = (v) => (!v ? 0 : currency === 'USD' ? v : currency === 'CNY' ? (cny ? v * cny : null) : (krw ? v * krw : null));
  const margin = !profit || currency === 'CNY' ? profit : cny ? fromUsd(profit / cny) : null;
  return { revenue: fromUsd(sales), margin };
}

export function dealReport(ledgers, currency, latest) {
  const deals = (ledgers || []).filter(isReceived);
  const months = {}; let revenue = 0, margin = 0, unconverted = 0;
  for (const l of deals) {
    const a = dealAmounts(l, currency, latest);
    if (a.revenue == null || a.margin == null) unconverted += 1;
    const key = String(l.project_date || '').slice(0, 7) || '미지정';
    const m = (months[key] ||= { month: key, revenue: 0, margin: 0 });
    m.revenue += a.revenue || 0; m.margin += a.margin || 0;
    revenue += a.revenue || 0; margin += a.margin || 0;
  }
  return { count: deals.length, revenue, margin, unconverted, missing: deals.filter(needsMargin).length, trend: Object.values(months).sort((a, b) => a.month.localeCompare(b.month)) };
}

const OPEN = [['ACCEPTED', '수락 (입금 전)'], ['APPROVED', '승인'], ['SENT', '발송'], ['REVIEW', '검토 중']];
/** 진행 중인 견적(달러): 거절·초안과 이미 입금된 카드의 견적은 뺀다 */
export function openQuotes(quotes, paidCardIds) {
  const paid = new Set(paidCardIds);
  return OPEN.map(([status, label]) => {
    const list = (quotes || []).filter((q) => q.status === status && !paid.has(q.card_id));
    return { status, label, count: list.length, usd: list.reduce((s, q) => s + (quoteAmount(q).usd || 0), 0) };
  }).filter((r) => r.count);
}

export const formatMoney = (value, currency) => `${CURRENCIES[currency].symbol}${Math.round(value || 0).toLocaleString()}`;
