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

// 견적 1건의 공장 쪽 원가 (USD): 공장 원가 + 물류비(고객가에 물류비가 포함된 견적만).
// 물류비 별도 견적은 고객가에도 물류비가 없으므로 원가에서도 뺀다 (견적 승인 화면 quoteSummary 와 같은 기준). 모르면 null
export function quoteCostUsd(q: any): number | null {
  const factory = Number(q.options_total_usd) || 0;
  if (!(factory > 0)) return null;
  const logistics = Number(q.logistics_cost) || 0;
  if (q.logistics_separate || !(logistics > 0)) return r2(factory);
  const cur = q.logistics_cost_currency || 'CNY';
  const usdCny = Number(q.exchange_rate_usd_cny) || 0, usdKrw = Number(q.exchange_rate_usd) || 0, cnyKrw = Number(q.exchange_rate_krw) || 0;
  let lUsd: number | null = null;
  if (cur === 'USD') lUsd = logistics;
  else if (cur === 'KRW') lUsd = usdKrw > 0 ? logistics / usdKrw : null;
  else if (usdCny > 0) lUsd = logistics / usdCny;
  else if (usdKrw >= 500 && cnyKrw >= 100) lUsd = logistics * cnyKrw / usdKrw;
  return lUsd == null ? null : r2(factory + lUsd);
}

// 카드 완료 시 마진 근거: 수락 → 승인/발송 견적 순으로 (고객 최종가 − 공장 원가 − 포함된 물류비)를 카드 단위로 합친다.
// 한 카드의 견적은 품목별로 나눠 둔 것이므로 모두 더한다 (송금은 묶어서 받았어도). 견적별 내역은 quotes 에 남긴다.
export function marginBasis(quotes: any[], ledgers: any[]) {
  const pick = (sts: string[]) => quotes.filter((q) => sts.includes(q.status) && (quoteAmount(q).usd || 0) > 0);
  const chosen = pick(['ACCEPTED']).length ? pick(['ACCEPTED']) : pick(['APPROVED', 'SENT']);
  if (chosen.length) {
    const lines = chosen.map((q) => {
      const client = r2(quoteAmount(q).usd || 0);
      const cost = quoteCostUsd(q);
      return { quotation_id: q.id, title: q.quote_title || q.product_name || '', status: q.status, client_usd: client, cost_usd: cost, logistics_included: !q.logistics_separate && Number(q.logistics_cost) > 0, margin_usd: cost == null ? null : r2(client - cost) };
    });
    if (lines.every((l) => l.cost_usd != null)) {
      const client = r2(lines.reduce((s, l) => s + l.client_usd, 0));
      const factory = r2(lines.reduce((s, l) => s + (l.cost_usd || 0), 0));
      return {
        margin: r2(client - factory), client_total_usd: client, factory_cost_usd: factory, from: 'quotation', quotes: lines,
        quotation_ids: chosen.map((q) => q.id), rate_usd_cny: Number(chosen[0].exchange_rate_usd_cny) || null,
      };
    }
  }
  const l = ledgers.find((x) => Number(x.quote_amount_usd) > 0 && Number(x.factory_base_cost_usd) > 0);
  if (!l && chosen.length) {
    // 원가를 모르는 견적이 있어 계산하지 못함 — 어느 견적인지 남긴다
    const lines = chosen.map((q) => ({ quotation_id: q.id, title: q.quote_title || q.product_name || '', status: q.status, client_usd: r2(quoteAmount(q).usd || 0), cost_usd: quoteCostUsd(q), margin_usd: null }));
    return { margin: null, from: 'none', quotes: lines, quotation_ids: chosen.map((q) => q.id), rate_usd_cny: Number(chosen[0].exchange_rate_usd_cny) || null };
  }
  if (l) return { margin: r2(l.quote_amount_usd - l.factory_base_cost_usd), client_total_usd: r2(l.quote_amount_usd), factory_cost_usd: r2(l.factory_base_cost_usd), from: 'ledger', quotes: [], quotation_ids: l.quotation_ids || [], rate_usd_cny: Number(l.exchange_rate) || null };
  return { margin: null, from: 'none', quotes: [], quotation_ids: [], rate_usd_cny: null };
}
