// 자동 복사: base44/shared/quoteAmount.ts — 직접 고치지 말고 원본을 고친 뒤 node scripts/sync-quote-amount.mjs
// 견적 금액 읽기 — 저장된 견적에서 "고객 금액"과 "달러 금액"을 꺼내는 곳은 여기 하나뿐이다.
// 화면(src/lib/quoteAmount.js)은 이 파일을 그대로 복사해 쓴다: node scripts/sync-quote-amount.mjs
//
// 견적은 만든 시기에 따라 금액이 다르게 저장돼 있다 (저장된 값은 고치지 않는다).
//   final : rounding_version 2 — final_total(견적 통화 확정값) + final_currency
//   usd   : USD↔CNY 환율이 있는 옛 견적 — final_client_price 가 달러
//   cny   : 환율이 없는 옛 견적 — final_client_price 가 위안 (final_price_usd 가 있으면 그게 달러)
//   empty : 금액 없음
// 달러 금액(보고·정산·계약)은 final_total_usd 가 있으면 그 값을 쓴다 (저장 때·이관 때 한 번 계산해 둔 값).

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v) => Math.round(v * 100) / 100;
const CURRENCIES = ['USD', 'CNY', 'KRW'];

export function quoteEra(q) {
  if (!q) return 'empty';
  if (q.rounding_version === 2 && q.final_total != null) return 'final';
  if (!(num(q.final_client_price) > 0) && !(num(q.final_price_usd) > 0)) return 'empty';
  return num(q.exchange_rate_usd_cny) > 0 ? 'usd' : 'cny';
}

/** 저장된 값만으로 달러 금액을 계산한다 (final_total_usd 를 쓰지 않음 — 이관·저장 때 이 값을 final_total_usd 로 남긴다) */
export function computeQuoteUsd(q) {
  const era = quoteEra(q);
  const usdCny = num(q?.exchange_rate_usd_cny), usdKrw = num(q?.exchange_rate_usd), cnyKrw = num(q?.exchange_rate_krw);
  if (era === 'empty') return { usd: null, fx: null, how: 'empty' };
  if (era === 'final') {
    const cur = CURRENCIES.includes(q.final_currency) ? q.final_currency : 'USD';
    if (cur === 'USD') return { usd: round2(num(q.final_total)), fx: usdCny || null, how: 'final_total' };
    if (num(q.final_price_usd) > 0) return { usd: round2(num(q.final_price_usd)), fx: usdCny || null, how: 'final_price_usd' };
    const rate = cur === 'CNY' ? usdCny : usdKrw;
    return rate > 0 ? { usd: round2(num(q.final_total) / rate), fx: usdCny || null, how: 'converted' } : { usd: null, fx: null, how: 'no_rate' };
  }
  if (era === 'usd') return { usd: round2(num(q.final_client_price) || num(q.final_price_usd)), fx: usdCny, how: 'final_client_price' };
  // cny
  if (num(q.final_price_usd) > 0) return { usd: round2(num(q.final_price_usd)), fx: null, how: 'final_price_usd' };
  const cny = num(q.final_client_price);
  // 잘못 들어간 환율(예: 1달러=0.00066원)은 쓰지 않는다
  if (usdKrw >= 500 && usdKrw <= 3000 && cnyKrw >= 100 && cnyKrw <= 400) return { usd: round2(cny * cnyKrw / usdKrw), fx: Math.round(usdKrw / cnyKrw * 1e4) / 1e4, how: 'via_krw' };
  return { usd: null, fx: null, how: 'no_rate' };
}

/**
 * 견적 금액.
 * total/currency : 고객에게 낸 금액과 통화 (견적서·고객 화면·결재 기준)
 * usd            : 달러 금액 (보고·정산·계약 기본값). 모르면 null
 * era            : 저장 방식 (final | usd | cny | empty)
 */
export function quoteAmount(q) {
  const era = quoteEra(q);
  let total = null, currency = 'USD';
  if (era === 'final') { total = num(q.final_total); currency = CURRENCIES.includes(q.final_currency) ? q.final_currency : 'USD'; }
  else if (era === 'usd') { total = num(q.final_client_price) || num(q.final_price_usd) || null; currency = 'USD'; }
  else if (era === 'cny') {
    if (num(q.final_client_price) > 0) { total = num(q.final_client_price); currency = 'CNY'; }
    else { total = num(q.final_price_usd); currency = 'USD'; }
  }
  const stored = num(q?.final_total_usd);
  const usd = stored > 0 ? stored : computeQuoteUsd(q).usd;
  return { total, currency, usd, era };
}

/** 저장할 때 같이 남길 달러 금액 필드 */
export function quoteUsdFields(q) {
  const { usd, fx } = computeQuoteUsd(q);
  return { final_total_usd: usd, fx_rate_used: fx, amount_era: quoteEra(q) };
}
