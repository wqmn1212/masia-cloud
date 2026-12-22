// 회계 정산 검산: 카드 완료 마진(견적 합산·물류비 포함/별도·원가 모름), 금액 환산, 서버 규칙(로그인 없는 호출·삭제 보관·자기 확정·환율)
import fs from 'node:fs';
import { computeAmounts, marginBasis, quoteCostUsd } from '../base44/shared/accountingCalc.ts';

let fails = 0;
const ok = (name, cond) => { if (!cond) fails += 1; console.log(cond ? 'OK  ' : 'FAIL', name); };

const base = { status: 'ACCEPTED', rounding_version: 2, final_currency: 'USD', exchange_rate_usd_cny: 6.7 };
const included = { ...base, id: 'a', final_total: 11303.27, options_total_usd: 9180, logistics_cost: 5000, logistics_cost_currency: 'CNY' };
const separate = { ...base, id: 'b', final_total: 1000, options_total_usd: 800, logistics_cost: 5000, logistics_separate: true };
const noLogi = { ...base, id: 'c', final_total: 500, options_total_usd: 400 };

ok('물류비 포함 견적: 원가에 물류비 더함', quoteCostUsd(included) === Math.round((9180 + 5000 / 6.7) * 100) / 100);
ok('물류비 별도 견적: 원가에 물류비 안 더함', quoteCostUsd(separate) === 800);
ok('공장 원가 없으면 모름', quoteCostUsd({ ...base, final_total: 1 }) === null);

const m = marginBasis([included, separate, noLogi], []);
ok('카드의 수락 견적을 모두 합산 (품목별로 나눈 견적)', m.from === 'quotation' && m.quotes.length === 3 && m.client_total_usd === 12803.27);
ok('합산 마진 = 견적별 마진의 합', Math.abs(m.margin - m.quotes.reduce((s, q) => s + q.margin_usd, 0)) < 0.02);
ok('물류비 포함 여부를 견적별로 표시', m.quotes.find((q) => q.quotation_id === 'a').logistics_included === true && m.quotes.find((q) => q.quotation_id === 'b').logistics_included === false);
ok('수락 견적이 없으면 승인·발송 견적', marginBasis([{ ...noLogi, status: 'SENT' }, { ...separate, status: 'DRAFT' }], []).quotes.length === 1);
const unknown = marginBasis([noLogi, { ...base, id: 'd', final_total: 300, title: 'x' }], []);
ok('원가 모르는 견적이 있으면 계산 안 하고 어느 견적인지 남김', unknown.margin === null && unknown.quotes.some((q) => q.quotation_id === 'd' && q.cost_usd === null));
ok('견적이 없으면 기존 원장', marginBasis([], [{ quote_amount_usd: 100, factory_base_cost_usd: 70 }]).margin === 30);
ok('위안으로 저장된 옛 수락 견적도 포함 (공용 금액 규칙)', marginBasis([{ id: 'e', status: 'ACCEPTED', final_client_price: 94382.38, final_price_usd: 13934.16, options_total_usd: 11746.21 }], []).client_total_usd === 13934.16);

const a = computeAmounts({ transaction_type: 'OUTFLOW_SAMPLE', currency: 'CNY', amount: 670, rate_usd_cny: 6.7, rate_usd_krw: 1340, txn_date: '2026-12-01' });
ok('지출 환산·부호', a.amount_usd === 100 && a.signed_usd === -100 && a.month === '2026-12');

const entry = fs.readFileSync('base44/functions/accountingAction/entry.ts', 'utf8');
ok('로그인 없는 호출은 카드 완료 정산만, 카드가 DONE 일 때만', entry.includes("if (!caller && action !== 'card_done')") && entry.includes("if (!caller && card.status !== 'DONE')"));
ok('삭제는 기록을 남기고 숨김 (실제 삭제 없음)', !/E\.delete\(/.test(entry) && entry.includes("status: 'DELETED'"));
ok('삭제한 자동 마진은 다시 만들지 않음', entry.includes("auto?.status === 'DELETED'"));
ok('팀 관리자는 자기 입력을 스스로 확정 못 함', entry.includes('r.last_edited_by_id === user.id'));
ok('환율 고정값으로 추측하지 않음', !/\|\| 7\.1|\|\| 1350/.test(entry));
ok('목록·합계에서 삭제·반려 제외', fs.readFileSync('src/lib/accountingApi.js', 'utf8').includes("$nin: ['REJECTED', 'DELETED']"));
ok('확정 기준 잔액 표시', fs.readFileSync('src/components/accounting/useAccounting.js', 'utf8').includes("status: 'CONFIRMED'"));

ok('자동 마진은 원장의 실제 마진 (예상 마진을 금액으로 넣지 않음)', entry.includes('amount: real.amount') && !entry.includes('amount: basis.margin') && entry.includes('amount: m.amount'));
ok('원장 만들기는 팀 확인·중복 확인 뒤에', entry.includes("action === 'create_ledger'") && entry.includes('if (have) return'));
ok('팀을 지정한 맞추기도 권한 확인', /import_ledger'[\s\S]{0,260}inScope\(tenantId\)/.test(entry));

console.log(fails ? `${fails} FAIL` : 'accounting ok');
if (fails) process.exit(1);
