// 계약서 양식 검산: 기계 설비 공급 계약서 (한·중) — 도깨비산업기계 양식
// 실행: npm run check:contract-templates
import assert from 'node:assert/strict';
import { CONTRACT_TEMPLATES, templateOf, templateForCompany, templateFields, templateMissing, parseItems, itemsText } from '../src/lib/contractTemplates.js';
import { hasEsignClause, addEsignClause } from '../src/lib/esignContracts.js';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('✓', name); };
const tpl = templateOf('MACHINE_SUPPLY_KO_ZH');

const full = {
  ...tpl.defaults(),
  buyer_name: '도깨비산업기계', buyer_name_en: 'DOKKAEBI INDUSTRIAL MACHINERY', buyer_rep: '양희준', buyer_address: '경기도 군포시 공단로 140번길 52', buyer_address_en: '52, Gongdan-ro 140beon-gil, Gunpo-si',
  items: '휴대용 라벨 부착기 | 手持式贴标机\n증기 수축기 | 蒸汽收缩机', amount: 3014, currency: 'USD', advance_pct: 30, advance_days: 10, incoterms: 'CIF', inspect_days: 7, cure_days: 14,
};
const body = tpl.build(full, { contractDate: '2026-09-16' });
const [ko, zh] = body.split('[[다음 쪽]]');

ok('양식 등록: 도깨비산업기계를 고르면 이 양식', () => {
  assert.ok(CONTRACT_TEMPLATES.MACHINE_SUPPLY_KO_ZH);
  assert.equal(templateForCompany('도깨비산업기계')?.key, 'MACHINE_SUPPLY_KO_ZH');
  assert.equal(templateForCompany('다른 회사'), null);
  assert.equal(tpl.contract_type, 'SUPPLY');
});

ok('한국어본·중국어본이 같은 값 (원본에서 30%/10일 ↔ 40%/20일, 1종 ↔ 三类 로 어긋났던 곳)', () => {
  assert.ok(ko && zh, '쪽 나눔으로 두 언어본');
  assert.match(ko, /아래 2종의 기계 설비/); assert.match(zh, /以下二类机械设备/);
  assert.match(ko, /1\. 휴대용 라벨 부착기/); assert.match(zh, /1\. 手持式贴标机/); assert.match(zh, /2\. 蒸汽收缩机/);
  assert.match(ko, /총 물품 대금은 USD 3,014으로/); assert.match(zh, /【USD 3,014】/);
  assert.match(ko, /계약 체결 후 10일 이내 총 대금의 30% 지급/); assert.match(zh, /合同签订后 10 日内，支付总金额的 30%/);
  assert.match(ko, /잔금: 공장 출고 전 70% 지급/); assert.match(zh, /尾款：工厂发货前，支付总金额的 70%/);
  assert.match(ko, /인도 조건\(Incoterms\)은 CIF으로/); assert.match(zh, /（Incoterms）为 CIF/);
  assert.match(ko, /수령일로부터 7일 이내/); assert.match(zh, /收货之日起 7 日内/);
  assert.match(ko, /14일 이상의 기간/); assert.match(zh, /规定 14 日以上的期限/);
  assert.match(zh, /DOKKAEBI INDUSTRIAL MACHINERY（以下简称"甲方"）/);
});

ok('조 번호: 한국어 제1~11조, 중국어 第一~十一条 순서대로', () => {
  const kn = [...ko.matchAll(/^제(\d+)조/gm)].map((m) => Number(m[1]));
  assert.deepEqual(kn, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const zn = [...zh.matchAll(/^第([一二三四五六七八九十]+)条/gm)].map((m) => m[1]);
  assert.deepEqual(zn, ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一']);
});

ok('전자서명: 조항이 있어 서명 요청 가능, 서명란 두 줄, 종이 2부 문구 대신 전자 완료본 보관', () => {
  assert.ok(hasEsignClause(body), '서버와 같은 규칙으로 전자서명 조항을 찾는다');
  assert.equal(addEsignClause(body), body, '조항을 또 넣지 않는다');
  assert.match(zh, /第十一条（电子签名）/);
  assert.equal(body.split('\n').filter((l) => /^(갑|을) .*\(전자서명\)\s*$/.test(l)).length, 2);
  assert.match(body, /갑 도깨비산업기계 대표 양희준\s+\(전자서명\)/);
  assert.match(body, /을 DONGGUAN AEGIS TRADE CO\., LTD 대표 LEEY\s+\(전자서명\)/);
  assert.ok(!/계약서 2부를 작성/.test(body));
  assert.match(body, /계약일자 \/ 签订日期: 2026년 9월 16일 \(2026年9月16日\)/);
  assert.match(body, /동관시\(Dongguan, Guangdong, China\)/);
  assert.match(body, /한국어 본을 우선/);
  assert.ok(!/undefined|NaN|null/.test(body));
});

ok('빈 칸은 ________ 로 남고, 안 채운 칸 목록이 나온다', () => {
  const blank = tpl.build(tpl.defaults(), {});
  assert.ok(/_{4,}/.test(blank), '서명 요청 창이 빈칸을 경고한다');
  assert.match(blank, /아래 ________종/);
  assert.match(blank, /USD ________/);
  assert.ok(!/undefined|NaN|null/.test(blank));
  const miss = templateMissing(tpl, tpl.defaults());
  ['회사명', '대표자', '주소', '공급 품목', '총 물품 대금'].forEach((m) => assert.ok(miss.includes(m), m));
  assert.deepEqual(templateMissing(tpl, full), []);
  assert.ok(templateMissing(tpl, { ...full, items: '포장기' }).includes('중국어 품목명'));
  assert.ok(templateMissing(tpl, { ...full, advance_pct: 130 }).some((m) => m.startsWith('선급금 비율')));
});

ok('고객사·견적서로 칸 채우기: 견적서 값이 금액·선급금·인도 조건·품목을 바꾸고, 직원이 적은 대표자는 남긴다', () => {
  const company = { company_name: '도깨비산업기계', address: '' };
  const q = { quote_title: '견 적 서', product_name: '포장기', final_price_usd: 21104.833, advance_payment_percent: 30, incoterms: 'EXW' };
  const f = templateFields(tpl, { company, quotation: q, current: { buyer_rep: '양희준' } });
  assert.equal(f.buyer_name, '도깨비산업기계');
  assert.equal(f.buyer_rep, '양희준');
  assert.equal(f.items, '포장기', '"견적서" 같은 제목이면 제품명');
  assert.equal(f.amount, 21104.83);
  assert.equal(f.incoterms, 'EXW');
  assert.equal(f.seller_name, 'DONGGUAN AEGIS TRADE CO., LTD');
  const again = templateFields(tpl, { company, quotation: q, current: { ...f, items: '포장기 | 包装机' } });
  assert.equal(again.items, '포장기 | 包装机', '같은 품목이 있으면 중국어 이름을 지우지 않는다');
  assert.equal(tpl.title(f), '도깨비산업기계 포장기 물품 공급 계약서');
});

ok('품목 줄 읽고 쓰기', () => {
  assert.deepEqual(parseItems(' 라벨기 | 贴标机 \n\n수축기'), [{ ko: '라벨기', zh: '贴标机' }, { ko: '수축기', zh: '' }]);
  assert.equal(itemsText([{ ko: '라벨기', zh: '贴标机' }, { ko: '수축기', zh: '' }]), '라벨기 | 贴标机\n수축기');
});

ok('선급금 비율이 바뀌면 잔금도 같이 (두 언어본)', () => {
  const b = tpl.build({ ...full, advance_pct: 40, advance_days: 20 }, { contractDate: '2026-12-01' });
  assert.match(b, /20일 이내 총 대금의 40% 지급/); assert.match(b, /출고 전 60% 지급/);
  assert.match(b, /20 日内，支付总金额的 40%/); assert.match(b, /支付总金额的 60%/);
  const odd = tpl.build({ ...full, advance_pct: 33.3 }, {});
  assert.match(odd, /출고 전 66\.7% 지급/);
});

console.log(`\n${n}개 검산 통과`);
