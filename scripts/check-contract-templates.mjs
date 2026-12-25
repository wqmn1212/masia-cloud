// 계약서 양식 검산: 기계 설비 공급 계약서 (한·중) — 도깨비산업기계 양식
// 실행: npm run check:contract-templates
import assert from 'node:assert/strict';
import fs from 'node:fs';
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

// ── 표준 양식 (고객·공장·3자) ──
const { STANDARD_FORMS, BILINGUAL_ARTICLES } = await import('../src/lib/contractForms/index.js');
const { moneyLines, partiesOf } = await import('../base44/shared/contractParties.ts');
const { templateParties, templateContract, visibleFields: groupFields } = await import('../src/lib/contractTemplates.js');
const { signInviteText } = await import('../src/lib/signInvite.js');
const { CONTRACT_TYPES } = await import('../src/lib/esignContracts.js');
const contractSchema = JSON.parse(fs.readFileSync(new URL('../base44/entities/Contract.jsonc', import.meta.url), 'utf8'));
const visibleFields = (t, f) => t.groups.flatMap((g) => groupFields(g, f));
const sample = (tpl) => {
  const f = tpl.defaults();
  for (let r = 0; r < 2; r++) for (const fl of visibleFields(tpl, f)) {
    if (f[fl.key] !== '' && f[fl.key] !== undefined && !(Array.isArray(f[fl.key]) && !f[fl.key].length)) continue;
    f[fl.key] = fl.type === 'number' ? 37 : fl.type === 'date' ? '2027-01-15' : fl.type === 'select' ? fl.options[0][0] : fl.type === 'checks' ? fl.options.map((o) => o[0]) : fl.key === 'factory_code' ? '91441900MA5TEST001' : /changes/.test(fl.key) ? '제5조 | 30 | 45' : fl.key === 'holiday' ? '2027-02-05 ~ 2027-02-13' : '예시';
  }
  return f;
};
ok('표준 양식 7개: 빈칸 없이 만들어지고 전자서명 조항이 있다', () => {
  assert.equal(STANDARD_FORMS.length, 7);
  for (const t of STANDARD_FORMS) {
    assert.equal(templateOf(t.key)?.key, t.key, `${t.key} 등록`);
    const f = sample(t), b = t.build(f, { contractDate: '2027-01-15' });
    assert.ok(!/undefined|NaN|\[object|@DISPUTE|_{4,}/.test(b), `${t.key}: ${b.match(/.{0,40}(undefined|NaN|\[object|@DISPUTE|_{4,}).{0,20}/)?.[0]}`);
    assert.ok(hasEsignClause(b), `${t.key} 전자서명 조항`);
    assert.ok(t.title(f).length > 5);
    // 빈 양식은 빈칸을 남겨 보내기 전에 경고된다
    assert.ok(/_{4,}/.test(t.build(t.defaults(), {})), `${t.key} 빈칸 표시`);
    assert.ok(templateMissing(t, t.defaults()).length > 0);
  }
});
ok('3자 양식에는 가격 칸도 가격도 없다', () => {
  const tri = STANDARD_FORMS.filter((t) => t.contract_type === 'TRIPARTITE');
  assert.equal(tri.length, 2);
  for (const t of tri) {
    assert.deepEqual([...templateParties(t, t.defaults())].sort(), ['CLIENT', 'FACTORY']);
    assert.deepEqual(moneyLines(t.build(sample(t), { contractDate: '2027-01-15' })), [], t.key);
    assert.ok(!visibleFields(t, sample(t)).some((x) => /단가|개발비|금형비|총액|금액/.test(x.label)), t.key);
    // 견적서를 골라도 가격이 들어오지 않는다
    const f = templateFields(t, { company: { company_name: '가나' }, quotation: { product_name: '무드등', final_price_usd: 34.9 }, current: t.defaults() });
    assert.ok(!JSON.stringify(f).includes('34.9'), t.key);
  }
});
ok('두 언어본의 조항 수와 본문 숫자가 같다', () => {
  // [한국어, 중국어, …안쪽 항목] 짝을 모두 찾아 숫자를 비교한다 (기간·비율이 한쪽만 바뀌는 일을 막는다)
  // 조·별첨 번호와 '1건'은 중국어본에서 한자(第三条·附件一·一次)로 적으므로 아라비아 숫자로 바꿔 견준다
  const D = '零一二三四五六七八九';
  const cn = (c) => (c.includes('十') ? (D.indexOf(c.split('十')[0]) > 0 ? D.indexOf(c.split('十')[0]) : 1) * 10 + Math.max(0, D.indexOf(c.split('十')[1] || '零')) : D.indexOf(c));
  const zhNum = (t) => t.replace(/(第|附件|视为)([一二三四五六七八九十]+)/g, (_, k, c) => `${k}${cn(c)}`).replace(/每次违约/g, '每1次违约');
  const nums = (t) => (zhNum(t).replace(/제3자|3자|第3方/g, '').match(/\d+(\.\d+)?/g) || []).sort().join(',');
  let pairs = 0;
  const walk = (a) => { if (!Array.isArray(a)) return; let rest = a; if (typeof a[0] === 'string' && typeof a[1] === 'string') { pairs++; assert.equal(nums(a[0]), nums(a[1]), a[0]); assert.ok(!/[가-힣]/.test(a[1]) && /[一-鿿]/.test(a[1]), a[1]); rest = a.slice(2); } rest.forEach(walk); };
  Object.values(BILINGUAL_ARTICLES).forEach(walk);
  assert.ok(pairs > 200, `짝 ${pairs}개`);
  for (const t of STANDARD_FORMS.filter((x) => /중국어/.test(x.languages))) {
    const b = t.build(sample(t), { contractDate: '2027-01-15' });
    const count = (re) => (b.match(re) || []).length;
    assert.equal(count(/^제\d+조/gm), count(/^第[一二三四五六七八九十]+条/gm), `${t.key} 조항 수`);
    assert.ok(count(/^第[一二三四五六七八九十]+条/gm) >= 12, t.key);
  }
});
ok('이지스–공장 양식에는 고객 이름 칸이 없고, 변경 계약은 원래 당사자를 따른다', () => {
  for (const t of STANDARD_FORMS.filter((x) => ['FACTORY_NDA', 'FACTORY'].includes(x.contract_type))) assert.ok(!visibleFields(t, sample(t)).some((x) => x.key.startsWith('client_')), t.key);
  const am = templateOf('AMENDMENT');
  for (const [k, ps] of [['CLIENT', ['CLIENT']], ['FACTORY', ['FACTORY']], ['BOTH', ['CLIENT', 'FACTORY']]]) {
    const f = { ...am.defaults(), parties: k };
    assert.deepEqual([...templateParties(am, f)].sort(), ps);
    assert.deepEqual([...partiesOf({ contract_type: 'AMENDMENT', template_fields: f })].sort(), ps);
    assert.equal(/第[一二三]条|变更/.test(am.build({ ...sample({ ...am, defaults: () => f }) }, {})), k !== 'CLIENT', `${k} 중국어본`);
  }
  assert.equal(templateContract(templateOf('TRI_NNN'), sample(templateOf('TRI_NNN'))).contract_type, 'TRIPARTITE');
});
ok('고객 개발·금형 계약: 맡는 일에 따라 제목·단계·합계가 맞고, 달러 계약만 금액 칸을 채운다', () => {
  const t = templateOf('CLIENT_DEV');
  const f = { ...sample(t), client_name: '가나테크', product: '무드등 / 氛围灯', cust_dev_fee: 12000000, cust_dev_pre: 40, cust_mold_fee: 20000000, cust_mold_pre: 100 };
  const b = t.build(f, { contractDate: '2027-01-15' });
  assert.match(b, /^제품 개발 · 금형 제작 계약서\n/);
  assert.match(b, /\| 개발비 \| KRW 12,000,000 \| 계약 체결 뒤 7일 안에 40%, 1단계 승인 뒤 7일 안에 60% \|/);
  assert.match(b, /\| 금형비 \| KRW 20,000,000 \| 1단계 승인 뒤 7일 안에 전액 \|/);
  assert.match(b, /\| 합계 \| KRW 32,000,000 \| 부가가치세 별도 \|/);
  assert.match(t.note(f), /KRW 32,000,000/);
  assert.equal(t.title(f), '가나테크 무드등 제품 개발 · 금형 제작 계약서', '제목에는 한국어 제품명만');
  const c = templateContract(t, f);
  assert.equal(c.contract_type, 'DEVELOPMENT'); assert.equal(c.client_name, '가나테크'); assert.equal(c.factory_name, '');
  assert.equal(c.amount_usd, '', '원화 계약은 달러 칸을 비운다');
  assert.equal(templateContract(t, { ...f, cust_currency: 'USD', cust_dev_fee: 1000.5, cust_mold_fee: 2000 }).amount_usd, 3000.5);
  assert.equal(templateContract(t, { ...f, cust_currency: 'USD', cust_mold_fee: '' }).amount_usd, '', '빈 금액이 있으면 합계를 내지 않는다');
  const only = (k) => t.build({ ...f, works: [k] }, {});
  assert.match(only('DEV'), /^제품 개발 계약서\n/); assert.match(only('DEV'), /이지스는 제품의 개발에 관하여/); assert.match(only('MOLD'), /이지스는 제품의 금형 제작에 관하여/); assert.match(only('DEV'), /\| 금형비 \| 해당 없음 \| - \|/); assert.match(only('DEV'), /\| 합계 \| KRW 12,000,000 /);
  assert.match(only('MOLD'), /^금형 제작 계약서\n/); assert.match(only('MOLD'), /\| 1 개발 \| 해당 없음 /); assert.match(only('MOLD'), /도면과 사양 확정, 금형비 선금 입금/); assert.match(only('MOLD'), /\| 금형비 \| KRW 20,000,000 \| 계약 체결 뒤 /);
  assert.ok(!templateMissing(t, { ...f, works: ['MOLD'], cust_dev_fee: '' }).some((m) => /개발/.test(m)), '맡지 않는 일의 칸은 묻지 않는다');
  assert.ok(templateMissing(t, { ...f, cust_refund: 'YES', cust_refund_years: 1, cust_refund_qty: 100, cust_refund_amount: 13000000 }).some((m) => /개발비보다 큼/.test(m)));
  assert.deepEqual([...templateParties(t, f)], ['CLIENT']); assert.deepEqual([...partiesOf({ contract_type: 'DEVELOPMENT' })], ['CLIENT']);
  assert.ok(CONTRACT_TYPES.DEVELOPMENT && contractSchema.properties.contract_type.enum.includes('DEVELOPMENT'), '화면과 저장 구조에 계약 종류가 있다');
});
ok('고객 개발·금형 계약: 공장 계약의 가격·기간이 넘어오지 않고, 조 번호가 가리키는 조가 맞다', () => {
  const t = templateOf('CLIENT_DEV'), fac = templateOf('FACTORY_PRODUCTION');
  const nums = (x) => x.groups.flatMap((g) => g.fields).filter((y) => y.type === 'number').map((y) => y.key);
  assert.deepEqual(nums(t).filter((k) => nums(fac).includes(k)), [], '숫자 칸 이름이 겹치지 않는다');
  const from = { ...sample(fac), dev_fee: 45678, mold_fee: 56789, unit_price: 67.8, factory_name: '东莞示例制造有限公司', liability: '工厂', nda_ref: '保密协议' };
  const to = JSON.stringify(templateFields(t, { company: { company_name: '가나' }, quotation: { product_name: '무드등', final_price_usd: 34.9 }, current: from }));
  assert.ok(!/45678|56789|67\.8|34\.9|工厂|保密协议|东莞示例/.test(to), to);
  const back = JSON.stringify(templateFields(fac, { current: { ...sample(t), cust_dev_fee: 987654 } }));
  assert.ok(!back.includes('987654'), '고객 가격도 공장 계약으로 가지 않는다');
  const b = t.build(sample(t), { contractDate: '2027-01-15' });
  const heads = Object.fromEntries([...b.matchAll(/^제(\d+)조 \((.+)\)$/gm)].map((m) => [m[1], m[2]]));
  assert.equal(Object.keys(heads).length, 17);
  assert.deepEqual([heads[9], heads[10], heads[11], heads[17]], ['금형', '결과물의 권리와 기술자료', '비밀유지와 공장 정보', '전자서명']);
  assert.match(b, /제9조와 제10조에 따라 넘긴다/);
  assert.match(b.split('제11조 (비밀유지와 공장 정보)')[1].split('제12조')[0], /④ \*\*조건표에서 직거래 제한을/, '조건표의 "제11조 제4항"');
  assert.ok(!/[一-鿿]/.test(b.replace(/东莞艾吉斯商贸有限公司/g, '')), '한국어 계약서');
  assert.ok((b.match(/\*\*/g) || []).length % 2 === 0);
  // 고객에게 한 약속은 공장에 요구할 수 있는 범위 안에 있다 (기본값)
  const c = t.defaults(), d = fac.defaults();
  assert.ok(c.cust_mold_shots <= d.mold_shots && c.cust_delay_rate <= d.delay_rate && c.cust_delay_max <= d.delay_max);
});
ok('공장에 보내는 안내문: 링크·비밀번호·기한만, 한국어 없이', () => {
  const t = signInviteText({ factory: { name: '张伟', url: 'https://a.example/s/x', pin: '012345', email: 'a@b.example' }, document_title: '三方保密协议', document_no: 'SG-2027-0001', due_at: '2027-01-15T16:30:00Z' });
  assert.ok(t.includes('https://a.example/s/x') && t.includes('012345') && t.includes('2027-01-16'), '기한은 중국 날짜로');
  assert.ok(!/[가-힣]/.test(t));
});

console.log(`\n${n}개 검산 통과`);
