// 견적 금액 공용 규칙 검산 — 실제 견적 유형별 예시로 고객 금액·달러 금액, 예전 읽기 방식과의 비교, 화면 복사본 동기화
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { quoteAmount, quoteEra, computeQuoteUsd, quoteUsdFields } from '../base44/shared/quoteAmount.ts';
import { auditQuote, summarize, fillPatch } from '../base44/shared/quoteAmountAudit.ts';

let fails = 0;
const ok = (name, cond) => { if (!cond) fails += 1; console.log(cond ? 'OK  ' : 'FAIL', name); };

// 실제 견적에서 가져온 유형별 예 (금액 필드만)
const cnyNoRate = { id: 'a', final_client_price: 31000, factory_total_cost: 27700 };
const cnyWithUsd = { id: 'b', final_client_price: 94382.38412559466, final_price_usd: 13934.16, exchange_rate_usd: 1423.78, exchange_rate_krw: 210.2 };
const cnyViaKrw = { id: 'c', final_client_price: 17000, exchange_rate_usd: 1380, exchange_rate_krw: 190 };
const usdOld = { id: 'd', final_client_price: 11303.27, final_price_usd: 11303.27, exchange_rate_usd_cny: 6.7, final_currency: 'KRW' };
const finalUsd = { id: 'e', rounding_version: 2, final_total: 8084.44, final_client_price: 8068.44, final_price_usd: 8068.44, final_currency: 'USD', exchange_rate_usd_cny: 6.68 };
const finalCny = { id: 'f', rounding_version: 2, final_total: 68000, final_client_price: 10179.640718562874, final_price_usd: 10179.640718562874, final_currency: 'CNY', exchange_rate_usd_cny: 6.68 };
const empty = { id: 'g' };

ok('유형 판별', [cnyNoRate, cnyWithUsd, usdOld, finalUsd, finalCny, empty].map(quoteEra).join() === 'cny,cny,usd,final,final,empty');
const a1 = quoteAmount(cnyNoRate);
ok('옛 위안 견적: 고객 금액 위안 그대로, 환율 없으면 달러 모름', a1.total === 31000 && a1.currency === 'CNY' && a1.usd === null);
ok('위안 견적 + 저장된 달러 → 그 달러', quoteAmount(cnyWithUsd).usd === 13934.16 && quoteAmount(cnyWithUsd).currency === 'CNY');
ok('위안 견적, 원화 환율로 환산', quoteAmount(cnyViaKrw).usd === Math.round(17000 * 190 / 1380 * 100) / 100);
ok('옛 달러 견적 (표시 통화 KRW 여도 금액은 달러)', quoteAmount(usdOld).total === 11303.27 && quoteAmount(usdOld).currency === 'USD' && quoteAmount(usdOld).usd === 11303.27);
ok('확정 달러 견적은 확정 금액이 달러 금액', quoteAmount(finalUsd).usd === 8084.44 && quoteAmount(finalUsd).total === 8084.44);
ok('확정 위안 견적: 고객 금액 68,000위안, 달러는 저장값', quoteAmount(finalCny).total === 68000 && quoteAmount(finalCny).currency === 'CNY' && quoteAmount(finalCny).usd === 10179.64);
ok('빈 견적', quoteAmount(empty).total === null && quoteAmount(empty).usd === null);
ok('저장된 final_total_usd 가 우선', quoteAmount({ ...finalCny, final_total_usd: 10000 }).usd === 10000);
ok('저장할 필드', JSON.stringify(quoteUsdFields(finalCny)) === JSON.stringify({ final_total_usd: 10179.64, fx_rate_used: 6.68, amount_era: 'final' }));
ok('환율 기록 (원화 경유)', computeQuoteUsd(cnyViaKrw).fx === Math.round(1380 / 190 * 1e4) / 1e4);

ok('말이 안 되는 환율은 쓰지 않음', quoteAmount({ final_client_price: 92.4, exchange_rate_usd: 0.00066, exchange_rate_krw: 213.82 }).usd === null);
ok('채우기: 비어 있을 때만', fillPatch(finalCny)?.final_total_usd === 10179.64 && fillPatch({ ...finalCny, final_total_usd: 1 }) === null && fillPatch(cnyNoRate) === null);

// 예전 읽기 방식과 비교: 고객 금액은 하나도 바뀌면 안 된다
const rows = [cnyNoRate, cnyWithUsd, cnyViaKrw, usdOld, finalUsd, finalCny, empty].map((q) => ({ ...q, status: 'SENT' })).map(auditQuote);
ok('고객 금액·통화 변화 없음', rows.every((r) => !r.flags.includes('total_changed')));
ok('달러 차이는 확정 달러 견적 1건만 (확정 금액 기준으로 바로잡힘)', rows.filter((r) => r.flags.includes('ledger_diff')).map((r) => r.id).join() === 'e');
ok('위안 견적의 KRW 경유 환산은 예전 보고서와 같음', !auditQuote(cnyWithUsd).flags.includes('report_diff'));
ok('채울 대상 표시', summarize(rows).needs_fill === 5 && summarize(rows).no_usd === 1);
ok('저장값 불일치 감지', auditQuote({ ...finalCny, final_total_usd: 9000 }).flags.includes('stored_mismatch'));

// 공용 규칙 외에 금액 필드를 직접 해석하는 코드가 남아 있지 않은지
const src = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? src(`${d}/${e.name}`) : /\.(jsx?|tsx?)$/.test(e.name) ? [`${d}/${e.name}`] : []));
const readers = ['src/lib/financialReport.js', 'base44/shared/cardLedger.ts', 'base44/shared/clientRoles.ts', 'base44/shared/quoteReview.ts', 'src/components/taskcard/SettlementQuotePicker.jsx', 'src/lib/contractTemplates.js', 'src/pages/Contracts.jsx', 'base44/functions/assistantDraft/entry.ts', 'src/components/taskcard/PaymentRequestDialog.jsx'];
for (const f of readers) ok(`${f} 는 공용 규칙 사용`, /quoteAmount/.test(fs.readFileSync(f, 'utf8')) && !/(final_client_price|final_price_usd)\s*\)\s*(\|\||\?\?)/.test(fs.readFileSync(f, 'utf8')));
ok('quotationHistory 저장 때 달러 금액 기록', /quoteUsdFields\(record\)/.test(fs.readFileSync('base44/functions/quotationHistory/entry.ts', 'utf8')));
ok('정산 탭 합계는 공용 규칙', !/sum\('final_price_usd'\)/.test(fs.readFileSync('src/components/taskcard/SettlementTab.jsx', 'utf8')));
try { execFileSync('node', ['scripts/sync-quote-amount.mjs', '--check'], { stdio: 'pipe' }); ok('화면 복사본 = 서버 원본', true); } catch { ok('화면 복사본 = 서버 원본 (node scripts/sync-quote-amount.mjs)', false); }
void src;

console.log(fails ? `${fails} FAIL` : 'quote-amount ok');
if (fails) process.exit(1);
