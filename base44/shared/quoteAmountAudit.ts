// 견적 금액 점검 (순수 계산): 예전 읽기 방식(바꾸기 전 코드 그대로)과 지금 공용 규칙(quoteAmount.ts)을 견적마다 비교한다.
import { quoteAmount, computeQuoteUsd, quoteEra } from './quoteAmount.ts';

const num = (v: any) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r2 = (v: number | null) => (v == null ? null : Math.round(v * 100) / 100);
const near = (a: number | null, b: number | null, tol = 0.01) => (a == null || b == null ? a === b || (!a && !b) : Math.abs(a - b) <= Math.max(tol, Math.abs(b) * 0.0005));

// ── 바꾸기 전 읽기 방식 (2026-12-13 이전 코드) ──
export function oldReads(q: any) {
  const usdCny = num(q.exchange_rate_usd_cny), usdKrw = num(q.exchange_rate_usd), cnyKrw = num(q.exchange_rate_krw);
  const v2 = q.rounding_version === 2 && q.final_total != null;
  return {
    total: v2 ? num(q.final_total) : num(q.final_client_price), // quoteCurrency.quoteTotal · quoteReview.clientTotal
    currency: v2 ? (q.final_currency || 'USD') : usdCny > 0 ? 'USD' : 'CNY',
    ledger_usd: num(q.final_price_usd) || (usdCny > 0 ? num(q.final_client_price) / usdCny : 0), // cardLedger
    report_usd: usdCny > 0 ? num(q.final_client_price) || num(q.final_price_usd) : usdKrw > 0 && cnyKrw > 0 ? num(q.final_client_price) * cnyKrw / usdKrw : 0, // financialReport
    settle_usd: num(q.final_price_usd), // 정산 탭·계약서
  };
}

export function auditQuote(q: any) {
  const era = quoteEra(q);
  const now = quoteAmount(q);
  const calc = computeQuoteUsd(q);
  const old = oldReads(q);
  const stored = q.final_total_usd == null ? null : num(q.final_total_usd);
  const usd = calc.usd;
  const row = {
    id: q.id, status: q.status || '', created: String(q.created_date || '').slice(0, 10), card_id: q.card_id || '',
    era, total: r2(now.total), currency: now.currency,
    usd, fx: calc.fx, how: calc.how, stored_usd: stored,
    old_total: r2(old.total), old_currency: old.currency,
    old_ledger_usd: r2(old.ledger_usd), old_report_usd: r2(old.report_usd), old_settle_usd: r2(old.settle_usd),
    sent: ['SENT', 'ACCEPTED', 'APPROVED'].includes(q.status) || !!q.client_published_at,
    flags: [] as string[],
  };
  // 고객 금액·통화가 예전 화면과 다르면 안 된다
  if (era !== 'empty' && (!near(row.total, row.old_total) || row.currency !== row.old_currency)) row.flags.push('total_changed');
  if (era !== 'empty' && usd == null) row.flags.push('no_usd');
  if (usd != null && old.ledger_usd && !near(usd, r2(old.ledger_usd), 0.5)) row.flags.push('ledger_diff');
  if (usd != null && old.report_usd && !near(usd, r2(old.report_usd), 0.5)) row.flags.push('report_diff');
  if (usd != null && !old.settle_usd) row.flags.push('settle_was_zero');
  if (stored == null && usd != null) row.flags.push('needs_fill');
  if (stored != null && usd != null && !near(stored, usd)) row.flags.push('stored_mismatch');
  return row;
}

/** 승인된 점검 결과로 채울 값: final_total_usd 가 비어 있는 견적만, 지금 값으로 다시 계산 */
export function fillPatch(q: any) {
  if (q.final_total_usd != null) return null;
  const { usd, fx } = computeQuoteUsd(q);
  if (usd == null) return null;
  return { final_total_usd: usd, fx_rate_used: fx, amount_era: quoteEra(q) };
}

export function summarize(rows: ReturnType<typeof auditQuote>[]) {
  const count = (f: string) => rows.filter((r) => r.flags.includes(f)).length;
  const by: Record<string, number> = {};
  for (const r of rows) by[r.era] = (by[r.era] || 0) + 1;
  return {
    quotes: rows.length, by_era: by,
    total_changed: count('total_changed'), total_changed_sent: rows.filter((r) => r.sent && r.flags.includes('total_changed')).length,
    no_usd: count('no_usd'), ledger_diff: count('ledger_diff'), report_diff: count('report_diff'), settle_was_zero: count('settle_was_zero'),
    needs_fill: count('needs_fill'), stored_mismatch: count('stored_mismatch'),
  };
}
