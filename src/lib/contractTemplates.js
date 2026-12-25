import { quoteAmount } from './quoteAmount.js';
// 계약서 양식(템플릿). 계약 상대나 거래 종류마다 쓰는 문안이 달라서 양식마다 입력 칸(fields)과 본문 만들기(build)를 둔다.
// 양식으로 만든 본문은 지금의 계약서 편집기·전자서명(서명 요청 → 본인 확인 → 완료본 보관)에 그대로 들어간다.
// 문안은 실제 체결본을 옮긴 것이며, 양식을 바꾸면 운영 전에 법무 검토를 받는다.
import { esignClauseText } from './esignContracts.js';
import { STANDARD_FORMS } from './contractForms/index.js';

const BLANK = '________';
const val = (v) => (v === undefined || v === null || String(v).trim() === '' ? BLANK : String(v).trim());
const num = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const money = (amount, cur) => (num(amount) === null ? `${cur || 'USD'} ${BLANK}` : `${cur || 'USD'} ${num(amount).toLocaleString('en-US', { maximumFractionDigits: 2 })}`);
const ZH_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const zhNum = (n) => (n <= 10 ? ZH_NUM[n] : n < 20 ? `十${ZH_NUM[n - 10]}` : `${ZH_NUM[Math.floor(n / 10)]}十${n % 10 ? ZH_NUM[n % 10] : ''}`);
const koDate = (d) => { const [y, m, dd] = String(d || '').split('-'); return y && m && dd ? `${y}년 ${Number(m)}월 ${Number(dd)}일` : `${BLANK}년 __월 __일`; };
const zhDate = (d) => { const [y, m, dd] = String(d || '').split('-'); return y && m && dd ? `${y}年${Number(m)}月${Number(dd)}日` : `${BLANK}年__月__日`; };

/** 품목 줄 "한국어 이름 | 中文名称" → [{ ko, zh }] (빈 줄은 건너뜀) */
export function parseItems(text) {
  return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [ko, zh] = l.split('|').map((s) => (s || '').trim());
    return { ko, zh: zh || '' };
  });
}
export const itemsText = (items) => (items || []).map((i) => (i.zh ? `${i.ko} | ${i.zh}` : i.ko)).join('\n');

// 전자서명 조항 (중국어본). 한국어 조항(esignClauseText)과 같은 내용
const esignClauseZh = (n) => [
  `第${zhNum(n)}条（电子签名）`,
  '① 本合同通过艾吉斯云（AEGIS Cloud）电子签名方式签订，双方同意电子签名与亲笔签名或签字盖章具有同等法律效力。',
  '② 本合同的原件为签署完成时生成的电子文件（含电子签名确认书及审计记录页），双方各自下载并保存。',
  '③ 签署人须使用其公司账户登录，并通过账户邮箱收到的验证码完成身份确认后进行签署。',
].join('\n');

// ── 기계 설비 공급 계약서 (한·중) — 도깨비산업기계 양식 ──
// 원본: 물품 공급 계약서 (Product Supply Agreement) 한국어·중국어 병기본.
// 한 번 넣은 값으로 한국어본·중국어본을 같이 만들어, 두 언어본의 금액·비율·품목이 어긋나지 않게 한다.
const MACHINE_SUPPLY = {
  key: 'MACHINE_SUPPLY_KO_ZH', stage: 'MAKE', parties: ['CLIENT'], languages: '한국어 + 중국어', price: '고객 가격', when: '중국 공장의 기계 설비를 이지스가 사서 고객에게 공급할 때',
  name: '기계 설비 공급 계약서 (한·중) — 도깨비산업기계 양식',
  short: '기계 설비 공급 (한·중)',
  description: '중국 공장 기계 설비를 이지스가 조달·통관·A/S 대행해 공급하는 계약. 한국어본과 중국어본을 같은 값으로 만들고, 해석이 다르면 한국어본이 우선합니다.',
  contract_type: 'SUPPLY',
  title: (f) => `${f.buyer_name ? `${f.buyer_name} ` : ''}${parseItems(f.items)[0]?.ko ? `${parseItems(f.items)[0].ko} ` : ''}물품 공급 계약서`.trim(),
  // 이 양식을 기본으로 쓰는 고객사 (고객사를 고르면 양식이 자동으로 골라진다)
  forCompany: (name) => /도깨비/.test(String(name || '')),
  groups: [
    { title: '"갑" 구매자 / 수입자', fields: [
      { key: 'buyer_name', label: '회사명', required: true },
      { key: 'buyer_name_en', label: '영문 회사명 (중국어본 표기)', placeholder: 'DOKKAEBI INDUSTRIAL MACHINERY' },
      { key: 'buyer_rep', label: '대표자', required: true },
      { key: 'buyer_address', label: '주소', required: true },
      { key: 'buyer_address_en', label: '영문 주소' },
    ] },
    { title: '"을" 공급자 / 수출자 (이지스)', fields: [
      { key: 'seller_name', label: '회사명', required: true },
      { key: 'seller_name_zh', label: '중문 회사명' },
      { key: 'seller_rep', label: '대표자', required: true },
      { key: 'seller_address', label: '주소', required: true },
    ] },
    { title: '거래 조건', fields: [
      { key: 'items', label: '공급 품목 (한 줄에 하나, "한국어 이름 | 中文名称")', type: 'items', required: true },
      { key: 'currency', label: '통화', type: 'select', options: ['USD', 'CNY', 'KRW'] },
      { key: 'amount', label: '총 물품 대금', type: 'number', required: true },
      { key: 'advance_pct', label: '선급금 비율 (%)', type: 'number', required: true },
      { key: 'advance_days', label: '선급금 지급 기한 (계약 후 일)', type: 'number', required: true },
      { key: 'incoterms', label: '인도 조건 (Incoterms)', type: 'select', options: ['CIF', 'CFR', 'FOB', 'EXW', 'DAP', 'DDP'] },
      { key: 'inspect_days', label: '수령 후 이상 통보 기한 (일)', type: 'number', required: true },
      { key: 'cure_days', label: '해지 전 시정 기간 (일 이상)', type: 'number', required: true },
    ] },
  ],
  defaults: () => ({
    buyer_name: '', buyer_name_en: '', buyer_rep: '', buyer_address: '', buyer_address_en: '',
    seller_name: 'DONGGUAN AEGIS TRADE CO., LTD', seller_name_zh: '东莞艾吉斯商贸有限公司', seller_rep: 'LEEY',
    seller_address: 'Room 914, Building 3, Zhuoyue Huatang Shiguang, No. 21 Yingbin Avenue, Tangxia Town, Dongguan City, Guangdong Province, China, 523710',
    items: '', currency: 'USD', amount: '', advance_pct: 30, advance_days: 10, incoterms: 'CIF', inspect_days: 7, cure_days: 14,
  }),
  build: (f, { contractDate } = {}) => {
    const items = parseItems(f.items);
    const n = items.length;
    const adv = num(f.advance_pct);
    const bal = adv === null ? null : Math.round((100 - adv) * 100) / 100;
    const gap = val(f.buyer_name), eul = val(f.seller_name);
    const gapZh = f.buyer_name_en ? String(f.buyer_name_en).trim() : gap;
    const amt = money(f.amount, f.currency);
    const L = [];
    const p = (...x) => L.push(...x);

    // ── 한국어본 ──
    p('물품 공급 계약서 (Product Supply Agreement)', '');
    p(`${gap}(이하 "갑"이라 한다)과 ${eul}(이하 "을"이라 한다)는 다음과 같이 기계 설비 물품 공급 계약을 체결한다.`, '');
    p('제1조 (목적)', '본 계약은 "을"이 "갑"에게 요청받은 기계 설비를 조달 및 공급함에 있어, 양 당사자 간의 제품 통관, 품질 관리, 하자 보수 대행 등과 관련된 제반 권리 및 의무 사항을 규정함을 목적으로 한다.', '');
    p('제2조 (공급 품목)', `"을"이 "갑"에게 공급하는 대상 물품은 아래 ${n || BLANK}종의 기계 설비로 하며, 상세 사양과 규격은 양사 간 사전 협의된 견적서(사양서)에 따른다.`);
    (n ? items : [{ ko: BLANK }]).forEach((it, i) => p(`  ${i + 1}. ${val(it.ko)}`));
    p('');
    p('제3조 (물품 대금 및 결제 조건)', `① 본 계약에 따른 총 물품 대금은 ${amt}으로 한다.`, '② 대금 결제는 다음과 같은 방식으로 "을"의 지정 계좌로 송금한다.');
    p(`  1. 선급금: 계약 체결 후 ${val(f.advance_days)}일 이내 총 대금의 ${adv === null ? BLANK : adv}% 지급`);
    p(`  2. 잔금: 공장 출고 전 ${bal === null ? BLANK : bal}% 지급`, '');
    p('제4조 (통관 및 인도 조건)', `① 본 물품의 수출입에 필요한 통관 절차는 "을"(${eul})의 사업자 명의를 사용하여 "을"의 주도하에 진행한다.`, `② 물품의 인도 조건(Incoterms)은 ${val(f.incoterms)}으로 하며, 운송 중 발생하는 위험과 비용의 분기점은 해당 조건의 국제 상관례에 따른다.`, '');
    p('제5조 (품질 관리 및 검수)', '① "을"은 본 물품을 자체 선정 및 검증한 제조 공장에서 구매하여 "갑"에게 공급하는 바, 제품이 공장에서 출고되기 전 제반 성능 및 품질을 1차적으로 철저히 관리하고 검수할 의무를 진다.', `② "갑"은 물품 수령 후 즉시 수량 및 외관 상태를 검수해야 하며, 이상이 있을 시 수령일로부터 ${val(f.inspect_days)}일 이내에 "을"에게 서면(이메일 등)으로 통보해야 한다.`, '');
    p('제6조 (하자 보수 및 A/S 대행 의무)', '① 제품 수령 후 발생하는 기계적 고장, 부품 결함 등 본질적인 하자에 대한 보수 및 부품 무상 교체 책임은 "을"이 선정한 \'제조 공장\'의 품질 보증(A/S) 조건을 따른다.', '② 단, "을"은 "갑"의 원활한 공장(생산) 운영을 보장하기 위하여, "갑"과 제조 공장 사이에서 발생하는 모든 A/S 절차 및 커뮤니케이션을 전적으로 대행한다.', '③ 고장 발생 시 "을"은 즉각적으로 제조 공장에 원인 규명 및 해결 방안(부품 발송, 원격 기술 지원 등)을 청구하며, "갑"이 불편함 없이 사후 관리를 받을 수 있도록 성실히 조율해야 한다.', '');
    p('제7조 (비밀유지)', '"갑"과 "을"은 본 계약의 체결 및 이행 과정에서 취득한 상대방의 영업 비밀, 기술 정보, 단가표 등을 제3자에게 누설하거나 본 계약 이외의 목적으로 사용해서는 안 된다.', '');
    p('제8조 (계약의 해지)', `어느 일방이 본 계약상의 의무를 중대하게 위반한 경우, 상대방은 ${val(f.cure_days)}일 이상의 기간을 정하여 서면으로 시정을 요구할 수 있으며, 동 기간 내에 시정되지 않을 경우 본 계약을 해지할 수 있다.`, '');
    p('제9조 (분쟁의 해결 및 관할 법원)', '본 계약과 관련하여 이견 또는 분쟁이 발생할 경우 양 당사자의 상호 협의를 통하여 원만히 해결하도록 노력하며, 합의가 이루어지지 않을 경우 "을"의 본점 소재지를 관할하는 중국 광둥성 동관시(Dongguan, Guangdong, China)의 관할 인민법원을 제1심 전속 관할 법원으로 한다.', '');
    p('제10조 (언어 및 효력)', '본 계약서는 한국어와 중국어로 각각 작성되며, 두 언어 간에 해석상 충돌이나 불일치가 발생할 경우 한국어 본을 우선하여 적용한다.', '');
    p(esignClauseText(11), '');
    p('본 계약의 성립을 증명하기 위하여 "갑"과 "을"이 각각 전자서명하고, 서명 완료본을 각자 내려받아 보관한다.', '');

    // ── 중국어본 ── (다음 쪽부터)
    p('[[다음 쪽]]');
    p('# 产品供应合同 (Product Supply Agreement)', '');
    p(`${gapZh}（以下简称"甲方"）与 ${eul}（以下简称"乙方"），就机械设备供应事宜，达成如下协议。`, '');
    p('第一条（目的）', '本合同旨在规定乙方为甲方采购并供应所需机械设备过程中，双方在产品清关、质量控制、售后维修代办等方面的各项权利与义务。', '');
    p('第二条（供应产品）', `乙方供给甲方的目标产品为以下${n ? zhNum(n) : BLANK}类机械设备，详细规格及参数以双方事先协商确认的报价单（规格书）为准。`);
    (n ? items : [{ ko: BLANK }]).forEach((it, i) => p(`  ${i + 1}. ${it.zh ? it.zh : val(it.ko)}`));
    p('');
    p('第三条（货款及付款条件）', `① 本合同项下总货款金额为【${amt}】。`, '② 货款应按以下方式汇入乙方指定账户：');
    p(`  1. 预付款：合同签订后 ${val(f.advance_days)} 日内，支付总金额的 ${adv === null ? BLANK : adv}%。`);
    p(`  2. 尾款：工厂发货前，支付总金额的 ${bal === null ? BLANK : bal}%。`, '');
    p('第四条（清关及交货条件）', `① 本产品进出口所需的清关手续，使用乙方（${eul}）的营业执照名义，由乙方主导办理。`, `② 货物的交货条件（Incoterms）为 ${val(f.incoterms)}，运输过程中产生的风险与费用的转移点，适用该条件的国际贸易惯例。`, '');
    p('第五条（质量控制及验收）', '① 乙方应从其自主选择并验证的制造工厂采购本产品供应给甲方，在产品出厂前，乙方有义务对各项性能及质量进行初步的严格把控与检验。', `② 甲方在收到货物后应立即对数量及外观状况进行查验，如发现异常，需在收货之日起 ${val(f.inspect_days)} 日内以书面形式（含电子邮件等）通知乙方。`, '');
    p('第六条（瑕疵维修及售后代理义务）', '① 收货后发生的机械故障、零部件缺陷等本质瑕疵的维修及零部件免费更换责任，依乙方选定的"制造工厂"的质量保证（A/S）条款执行。', '② 但为确保甲方工厂（生产）的顺利运营，甲方与制造工厂之间发生的所有售后服务流程及沟通协调工作，由乙方全权代办。', '③ 发生故障时，乙方应立即向制造工厂要求查明原因并提供解决方案（如发送配件、远程技术支持等），并诚实履行协调义务，确保甲方能够无障碍地获得售后保障。', '');
    p('第七条（保密义务）', '甲方与乙方在签订及履行本合同过程中获知的对方商业机密、技术信息、报价单等，不得向第三方泄露，且不得用于本合同目的之外的用途。', '');
    p('第八条（合同解除）', `任何一方严重违反本合同义务时，另一方可规定 ${val(f.cure_days)} 日以上的期限以书面形式要求其纠正。若在该期限内仍未纠正的，另一方有权解除本合同。`, '');
    p('第九条（争议解决及管辖法院）', '因本合同产生的任何分歧或争议，双方应努力通过友好协商予以解决；若无法达成协议，则由乙方总公司所在地管辖法院，即中国广东省东莞市（Dongguan, Guangdong, China）的管辖人民法院作为一审专属管辖法院。', '');
    p('第十条（语言及效力）', '本合同分别以韩文和中文编写，若两种语言文本在解释上发生冲突或不一致时，以韩文本为准。', '');
    p(esignClauseZh(11), '');
    p('为证明本合同成立，甲、乙双方各自以电子签名方式签署，并各自下载保存签署完成的文本。', '');

    // ── 당사자·서명란 (한·중 병기, 한 번만) ──
    p(`계약일자 / 签订日期: ${koDate(contractDate)} (${zhDate(contractDate)})`, '');
    p('"갑" (구매자 / 수입자) · 甲方（买方 / 进口方）');
    p(`  1. 회사명 / 公司名称: ${gap}${f.buyer_name_en ? ` (${String(f.buyer_name_en).trim()})` : ''}`);
    p(`  2. 대표자 / 代表人: ${val(f.buyer_rep)}`);
    p(`  3. 주소 / 地址: ${val(f.buyer_address)}${f.buyer_address_en ? ` (${String(f.buyer_address_en).trim()})` : ''}`);
    p(`갑 ${gap} 대표 ${val(f.buyer_rep)}                    (전자서명)`, '');
    p('"을" (공급자 / 수출자) · 乙方（供应方 / 出口方）');
    p(`  1. 회사명 / 公司名称: ${eul}${f.seller_name_zh ? ` (${String(f.seller_name_zh).trim()})` : ''}`);
    p(`  2. 대표자 / 代表人: ${val(f.seller_rep)}`);
    p(`  3. 주소 / 地址: ${val(f.seller_address)}`);
    p(`을 ${eul} 대표 ${val(f.seller_rep)}                    (전자서명)`);
    return L.join('\n');
  },
};

export const CONTRACT_TEMPLATES = Object.fromEntries([...STANDARD_FORMS, MACHINE_SUPPLY].map((t) => [t.key, t]));
export const templateOf = (key) => CONTRACT_TEMPLATES[key] || null;
/** 고객사 이름으로 기본 양식 고르기 (없으면 null = 견적 기반 기본 양식) */
export const templateForCompany = (name) => Object.values(CONTRACT_TEMPLATES).find((t) => t.forCompany?.(name)) || null;
/** 이 양식에 서명하는 당사자 (변경 계약은 고른 값에 따라 달라진다) */
export const templateParties = (tpl, f) => (tpl.partiesFrom ? tpl.partiesFrom(f) : tpl.parties || ['CLIENT']);

const filled = (v) => v !== '' && v !== null && v !== undefined;
const allFields = (tpl) => tpl.groups.flatMap((g) => g.fields);
// 견적서에서 품목 이름 고르기 (제목이 "견적서" 같은 일반 이름이면 제품명)
const quoteItemName = (q) => {
  const t = String(q?.quote_title || '').trim();
  return t && !/^(견\s*적\s*서|수동견적서|quotation)$/i.test(t) ? t : String(q?.product_name || '').trim();
};
const contactOf = (c) => [c?.contact_person, c?.email].map((x) => String(x || '').trim()).filter(Boolean).join(' · ');

/**
 * 양식 칸 값: 양식 기본 → 지금 값 → 고객사·공장 정보(빈 칸만) → 견적서.
 * 견적서는 직원이 방금 고른 것이라 금액·선급금·인도 조건·품목을 견적서 값으로 바꾼다 (견적서에 값이 있을 때만).
 * 견적서 값은 고객에게 파는 가격이므로 공급 계약 양식에만 넣는다. 공장·3자 양식에는 넣지 않는다.
 * factory: 거래처의 공장을 방금 골랐으면 pickedFactory 로 이름·주소·연락처를 바꾼다.
 */
export function templateFields(tpl, { company, factory, pickedFactory = false, quotation, current = {} } = {}) {
  const keys = new Set([...allFields(tpl).map((x) => x.key), ...Object.keys(tpl.defaults())]);
  // 다른 양식에서 넘어온 값은 이 양식에도 있는 칸만 가져온다 (예전에 넣은 공장 가격이 3자 양식에 남지 않게)
  const f = { ...tpl.defaults(), ...Object.fromEntries(Object.entries(current || {}).filter(([k, v]) => filled(v) && keys.has(k))) };
  const put = (k, v, force = false) => { if (keys.has(k) && filled(v) && (force || !filled(current?.[k]))) f[k] = v; };
  if (company) {
    for (const p of ['buyer', 'client']) { put(`${p}_name`, company.company_name); put(`${p}_address`, company.address); }
    put('client_contact', contactOf(company));
  }
  if (factory) { put('factory_name', factory.company_name, pickedFactory); put('factory_address', factory.address, pickedFactory); put('factory_contact', contactOf(factory), pickedFactory); }
  if (quotation) {
    const name = quoteItemName(quotation);
    if (keys.has('items')) {
      if (name) f.items = parseItems(f.items).some((i) => i.ko === name) ? f.items : name;
      const usd = quoteAmount(quotation).usd;
      if (usd) { f.amount = Math.round(usd * 100) / 100; f.currency = 'USD'; }
      if (quotation.advance_payment_percent) f.advance_pct = quotation.advance_payment_percent;
      if (quotation.incoterms) f.incoterms = quotation.incoterms;
    } else if (!tpl.parties?.includes('FACTORY') || tpl.parties.includes('CLIENT')) put('product', name); // 공장만 보는 계약에는 견적 제목(고객 이름이 들어 있을 수 있다)을 넣지 않는다
  }
  return f;
}

/** 지금 값에서 보여 줄 칸 (조건이 맞지 않는 칸은 숨긴다) */
export const visibleFields = (group, f) => group.fields.filter((fl) => !fl.when || fl.when(f || {}));

/** 아직 안 채운 칸 (서명 요청 전에 보여 준다) */
export function templateMissing(tpl, f) {
  const miss = [];
  for (const g of tpl.groups) for (const fl of visibleFields(g, f)) {
    const v = f?.[fl.key];
    const empty = v === undefined || v === null || (Array.isArray(v) ? !v.length : String(v).trim() === '');
    const label = fl.label.replace(/\s*\((?!中文).*\)$/, ''); // '(中文)' 은 한국어 칸과 구별되게 남긴다
    if (empty) { if (fl.required) miss.push(g.party ? `${g.party} ${label}` : label); continue; }
    const wrong = fl.check?.(v, f);
    if (wrong) miss.push(wrong);
  }
  const items = parseItems(f?.items);
  if (items.length && items.some((i) => !i.zh)) miss.push('중국어 품목명');
  const adv = num(f?.advance_pct);
  if (adv !== null && (adv < 0 || adv > 100)) miss.push('선급금 비율 (0~100)');
  return miss;
}

/** 양식 값이 계약서의 목록·제목 칸에 주는 값 */
export function templateContract(tpl, f) {
  const ps = templateParties(tpl, f);
  return {
    contract_type: tpl.contract_type,
    title: tpl.title(f),
    client_name: ps.includes('CLIENT') ? f.client_name || f.buyer_name || '' : '',
    factory_name: ps.includes('FACTORY') ? f.factory_name || '' : '',
    // 계약 금액(USD) 칸은 고객에게 파는 가격이 있는 양식만 채운다. amountUsd 가 있는 양식은 달러 계약이 아니면 빈칸('')으로 지운다
    amount_usd: tpl.amountUsd ? tpl.amountUsd(f) : filled(f.amount) && (f.currency || 'USD') === 'USD' ? f.amount : null,
  };
}

// 양식 고르는 화면의 순서: 거래가 나아가는 순서대로
export const FORM_STAGES = [
  { key: 'START', title: '1. 고객과 첫 상담 뒤', note: '도면이나 샘플을 받기 전' },
  { key: 'FACTORY', title: '2. 공장을 알아볼 때', note: '공장에 도면을 보내기 전' },
  { key: 'MAKE', title: '3. 개발 · 금형 · 생산', note: '고객과 맺는 계약에는 고객 가격, 공장과 맺는 계약에는 공장 가격' },
  { key: 'AFTER', title: '4. 체결한 뒤 바꿀 때', note: '' },
];
// 견적서나 구독 정보로 본문을 만드는 기존 양식 (칸을 채우지 않고 바로 만든다)
export const QUOTE_FORMS = [
  { type: 'SUPPLY', stage: 'MAKE', name: '제품 공급 계약서 (고객–이지스)', when: '견적을 확정한 고객과 공급 가격, 납기와 지급 조건을 정할 때', parties: ['CLIENT'], languages: '한국어', price: '고객 가격', from: '견적서' },
  { type: 'SERVICE', stage: 'START', name: '월 구독 계약서 (고객–이지스)', when: '이지스 서비스를 매달 이용하기로 했을 때', parties: ['CLIENT'], languages: '한국어', price: '구독료', from: '구독 계약' },
];
