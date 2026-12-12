// 견적 금액 역산 검산: 공급가 + 마진% = 최종 단가, 최종 단가·합계를 고치면 마진%가 맞게 바뀌는지
// npm run check:quote-margin
import { calculateQuote, solveOptionMargin, solveTotalMargin, formatPercent, optionsTotalOf } from '../src/components/quotation/quoteCurrency.js';
const base = (opts, extra={}) => ({ final_currency:'CNY', exchange_rate_usd:1324.28, exchange_rate_usd_cny:6.68, masir_fee_type:'PERCENT', masir_fee_value:0, quote_options: opts, ...extra });
const o = (p, m, q=1, cur='CNY') => ({ option_name:'x', quantity:q, unit_price:p, currency:cur, margin_percent:m });
let fails = 0; const eq = (name, a, b) => { const ok = a === b; if (!ok) fails++; console.log(ok ? 'OK ' : 'FAIL', name, a, b); };
// 1. 1000 + 10% = 1100
eq('1000+10%', calculateQuote(base([o(1000, 10)])).optionLine[0].unit_price, 1100);
// 2. 1000, final 1100 -> 10%
eq('1000->1100 margin', solveOptionMargin(base([o(1000, 0)]), 0, 1100), 10);
// 3. 52000 -> 68000
const m3 = solveOptionMargin(base([o(52000, 20)]), 0, 68000);
console.log('   52000->68000 margin', m3, 'shown', formatPercent(m3));
eq('52000->68000 price', calculateQuote(base([o(52000, m3)])).optionLine[0].unit_price, 68000);
// 4. USD quote, CNY supply
const f4 = base([o(17500, 0)], { final_currency:'USD' });
const m4 = solveOptionMargin(f4, 0, 3000);
eq('USD 3000', calculateQuote({ ...f4, quote_options:[o(17500, m4)] }).optionLine[0].unit_price, 3000); console.log('   m4', m4);
// 5. KRW large
const f5 = base([o(123456, 0)], { final_currency:'KRW' });
const m5 = solveOptionMargin(f5, 0, 30000000);
eq('KRW 30,000,000', calculateQuote({ ...f5, quote_options:[o(123456, m5)] }).optionLine[0].unit_price, 30000000);
// 6. with masir fee 5%
const f6 = base([o(1000, 0), o(500, 10)], { masir_fee_value:5 });
const m6 = solveOptionMargin(f6, 0, 1300);
eq('fee5% line', calculateQuote({ ...f6, quote_options:[o(1000, m6), o(500, 10)] }).optionLine[0].unit_price, 1300);
// 7. total, multi lines with qty
const f7 = base([o(1000, 0, 3), o(333, 0, 1), o(77, 0, 5)]);
const n7 = solveTotalMargin(f7, 6000);
eq('total 6000', optionsTotalOf(calculateQuote({ ...f7, quote_options: n7 })), 6000); console.log('   margins', n7.map(x => x.margin_percent));
// 8. lower than supply (negative margin)
eq('discount', calculateQuote(base([o(1000, solveOptionMargin(base([o(1000,0)]),0,950))])).optionLine[0].unit_price, 950);
// 9. optional line excluded from total
const f9 = base([o(1000, 0), { ...o(500, 0), optional:true }]);
const n9 = solveTotalMargin(f9, 1250);
eq('optional untouched', n9[1].margin_percent, 0); eq('optional total', optionsTotalOf(calculateQuote({ ...f9, quote_options:n9 })), 1250);
// 10. random fuzz
for (let k=0;k<300;k++){ const p = Math.round(Math.random()*1e6)/100+0.01; const cur=['CNY','USD','KRW'][k%3]; const f = base([o(p,0,1,['CNY','USD','KRW'][(k+1)%3])],{final_currency:cur}); const c0=calculateQuote(f).optionLine[0].unit_price; const d={CNY:1,USD:2,KRW:0}[cur]; const t=Math.round(c0*(1+Math.random())*10**d)/10**d; const m=solveOptionMargin(f,0,t); const got=calculateQuote({...f,quote_options:[o(p,m,1,f.quote_options[0].currency)]}).optionLine[0].unit_price; if(got!==t){fails++; console.log('FUZZ FAIL',p,cur,t,got,m);} }
console.log(fails ? `${fails} FAIL` : "ALL OK");
if (fails) process.exit(1);
