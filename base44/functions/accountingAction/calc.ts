import { quoteAmount } from '../../shared/quoteAmount.ts';
// 회계 금액 계산: 원 금액 + 환산 기준 → USD/CNY 환산 · 유입/지출/잔액 기여분
// 잔액 = 유입 − 지출 + 조정 (USD)
export const TYPES = ['INFLOW_MARGIN', 'OUTFLOW_SAMPLE', 'OUTFLOW_ACTIVITY', 'OUTFLOW_COST', 'ADJUSTMENT'];
export const METHODS = ['BANK', 'CASH', 'AGENT_HK', 'DIRECT_FACTORY'];
export const CURRENCIES = ['USD', 'CNY', 'KRW'];

const r2 = (n: number) => Math.round(n * 100) / 100;

export function computeAmounts(rec: any) {
  const amount = Number(rec.amount) || 0;
  const cny = Number(rec.rate_usd_cny) || 0;
  const krw = Number(rec.rate_usd_krw) || 0;
  let usd = amount;
  if (rec.currency === 'CNY') usd = cny ? amount / cny : 0;
  if (rec.currency === 'KRW') usd = krw ? amount / krw : 0;
  const amountCny = rec.currency === 'CNY' ? amount : usd * cny;
  const type = rec.transaction_type;
  const inflow = type === 'INFLOW_MARGIN' ? Math.abs(usd) : 0;
  const outflow = type.startsWith('OUTFLOW') ? Math.abs(usd) : 0;
  const adjust = type === 'ADJUSTMENT' ? usd : 0;
  const sign = type === 'INFLOW_MARGIN' ? 1 : type.startsWith('OUTFLOW') ? -1 : Math.sign(usd);
  return {
    amount_usd: r2(usd),
    amount_cny: r2(amountCny),
    inflow_usd: r2(inflow),
    outflow_usd: r2(outflow),
    signed_usd: r2(inflow - outflow + adjust),
    signed_cny: r2(sign * Math.abs(amountCny)),
    month: (rec.txn_date || '').slice(0, 7),
    is_verified: !!(rec.evidence_attachment_ids?.length || rec.evidence_file_uri),
  };
}

// 카드 완료 시 마진 근거: 수락 → 승인/발송 견적 순으로 고객 최종가 − 공장 원가, 없으면 기존 원장
export function marginBasis(quotes: any[], ledgers: any[]) {
  const pick = (sts: string[]) => quotes.filter((q) => sts.includes(q.status) && (quoteAmount(q).usd || 0) > 0);
  const chosen = pick(['ACCEPTED']).length ? pick(['ACCEPTED']) : pick(['APPROVED', 'SENT']);
  if (chosen.length) {
    const client = chosen.reduce((s, q) => s + (quoteAmount(q).usd || 0), 0);
    const factory = chosen.reduce((s, q) => s + (Number(q.options_total_usd) || 0), 0);
    if (factory > 0) {
      return {
        margin: r2(client - factory), client_total_usd: r2(client), factory_cost_usd: r2(factory), from: 'quotation',
        quotation_ids: chosen.map((q) => q.id), rate_usd_cny: Number(chosen[0].exchange_rate_usd_cny) || null,
      };
    }
  }
  const l = ledgers.find((x) => Number(x.quote_amount_usd) > 0 && Number(x.factory_base_cost_usd) > 0);
  if (l) return { margin: r2(l.quote_amount_usd - l.factory_base_cost_usd), client_total_usd: r2(l.quote_amount_usd), factory_cost_usd: r2(l.factory_base_cost_usd), from: 'ledger', quotation_ids: l.quotation_ids || [], rate_usd_cny: Number(l.exchange_rate) || null };
  return { margin: null, from: 'none', quotation_ids: [], rate_usd_cny: null };
}