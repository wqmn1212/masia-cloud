// 계약서 표준 양식 7종 (2026-12-25 초안 v1): 고객 비밀유지 · 고객 개발·금형 · 공장 비밀유지 · 공장 생산 · 3자 비밀유지 · 3자 제조위탁 · 변경 계약.
// 한 번 넣은 값은 조건표에만 들어가고 조항은 조건표를 가리키므로, 한국어본과 중국어본의 숫자가 어긋나지 않는다.
// 3자 양식에는 가격 칸이 없다: 고객과 공장이 같은 문서를 보기 때문이다. 운영 전에 한국·중국 법률 검토를 받는다.
// 고객 개발·금형 양식의 가격·기간·책임 칸은 cust_ 로 시작한다: 양식을 바꿀 때 공장 계약의 값이 고객 계약으로 넘어오지 않게 한다.
import { CLIENT_DEV_ARTICLES } from './clientDevArticles.js';
import { CLIENT_NDA_ARTICLES, FACTORY_NNN_ARTICLES, FACTORY_PRODUCTION_ARTICLES } from './standardArticles.js';
import { DISPUTE_CLAUSES, TRI_MANUFACTURING_ARTICLES, TRI_NNN_ARTICLES } from './tripartiteArticles.js';
import {
  AEGIS_GROUP, BLANK, CLIENT_GROUP, DISPUTES, FACTORY_GROUP, WORKS, aegisRowsBi, aegisRowsKo, articleLines, biDate, bilingualBody, clientOnlyDefaults, clientRowsBi, clientRowsKo,
  esignArticle, factoryRowsBi, filled, fmt, has, koDate, partyDefaults, pick, pickLang, picks, row, rows, signLines, val, zhDate,
} from './common.js';
import { AMEND_PARTIES } from '../../../base44/shared/contractParties.ts';

const NDA_WORKS = [['QUOTE', '견적', '报价'], ['DEV', '개발', '开发'], ['MOLD', '금형', '模具'], ['PARTS', '부품', '零部件'], ['MASS', '양산', '量产']];
const YESNO = [['NO', '적용하지 않음'], ['YES', '적용']];
const NEED = [['NO', '필요 없음', '不需要'], ['YES', '필요', '需要']];
const TAX = [['INCL', '포함', '含税'], ['EXCL', '별도', '未税']];
const INVOICE = [['SPECIAL', '증치세 전용 영수증', '增值税专用发票'], ['NORMAL', '증치세 일반 영수증', '增值税普通发票']];
const MOLD_OWNER = [['AEGIS', '이지스', '艾吉斯'], ['DESIGNATED', '이지스가 지정한 회사', '艾吉斯指定的公司']];
const TRI_OWNER = [['CLIENT', '고객', '客户'], ['AEGIS', '이지스', '艾吉斯']];
const TECH_FILES = [['STEP', '3D 파일(STEP)', '3D文件（STEP）'], ['DWG', '2D 도면', '2D图纸'], ['PCB', '회로도와 PCB 파일', '电路图及PCB文件'], ['BOM', '부품 목록(BOM)', '物料清单（BOM）'], ['FW', '펌웨어', '固件'], ['MOLD', '금형 도면', '模具图纸'], ['TEST', '시험 성적서', '测试报告']];
const NA = '해당 없음 / 不适用';
const cny = (v) => `${fmt(v)} 위안(元)`;
const rest = (pct) => (filled(pct) && Number.isFinite(Number(pct)) ? `${Math.round((100 - Number(pct)) * 100) / 100}` : BLANK);
const pctOk = (label) => (v) => (Number(v) >= 0 && Number(v) <= 100 ? '' : `${label} (0~100)`);
const name = (...xs) => xs.filter(filled).map((x) => String(x).trim()).join(' ');

// ── 1. 고객 비밀유지계약서 (한국어) ──
const CLIENT_NDA = {
  key: 'CLIENT_NDA', stage: 'START', parties: ['CLIENT'], contract_type: 'NDA', languages: '한국어', price: '가격 없음',
  name: '비밀유지계약서 (고객–이지스)', short: '고객 비밀유지', when: '첫 미팅 뒤, 도면이나 샘플을 받기 전',
  description: '고객이 이지스에 자료를 주기 전에 맺습니다. 고객 동의 없이 공장에 자료와 회사명을 보내지 않는다는 약속이 들어 있습니다.',
  title: (f) => name(f.client_name, '비밀유지계약서'),
  groups: [CLIENT_GROUP(), AEGIS_GROUP, { title: '조건', fields: [
    { key: 'product', label: '검토할 제품이나 프로젝트', required: true },
    { key: 'nda_works', label: '검토할 일', type: 'checks', options: NDA_WORKS, required: true },
    { key: 'term_years', label: '계약 기간 (년)', type: 'number', required: true },
    { key: 'secret_years', label: '끝난 뒤 비밀유지 기간 (년)', type: 'number', required: true },
    { key: 'direct_limit', label: '공장 직거래 제한', type: 'select', options: YESNO, help: '적용하면 고객에게 꼭 설명해야 합니다' },
    { key: 'direct_months', label: '직거래 제한 기간 (개월)', type: 'number', required: true, when: (f) => f.direct_limit === 'YES' },
  ] }],
  defaults: () => ({ ...clientOnlyDefaults, product: '', nda_works: ['QUOTE', 'DEV'], term_years: 2, secret_years: 3, direct_limit: 'NO', direct_months: 12 }),
  build: (f, { contractDate } = {}) => [
    '비밀유지계약서', '', '아래 두 회사는 다음과 같이 비밀유지계약을 맺는다.', '', '## 계약 조건표',
    ...clientRowsKo(f), ...aegisRowsKo(f), ...rows('검토할 제품', f.product), row('검토할 일', picks(NDA_WORKS, f.nda_works, false)),
    row('계약 기간', `체결일부터 ${val(f.term_years)}년`), row('비밀유지 기간', `계약이 끝난 뒤 ${val(f.secret_years)}년`),
    row('공장 직거래 제한 (제6조 제2항)', f.direct_limit === 'YES' ? `적용: 공장을 소개받은 날부터 ${val(f.direct_months)}개월` : '적용하지 않음'),
    row('체결일', koDate(contractDate)), '',
    ...articleLines([...CLIENT_NDA_ARTICLES, esignArticle(['CLIENT'])]),
    '두 당사자는 굵은 글씨로 쓴 조항을 포함한 주요 내용을 확인하고 협의한 뒤 본 계약을 맺는다.', '',
    ...signLines(f, ['CLIENT']),
  ].join('\n'),
};

// ── 2. 공장 비밀유지 · 사용 금지 · 우회 금지 계약서 (중국어 + 한국어) ──
const FACTORY_NNN = {
  key: 'FACTORY_NNN', stage: 'FACTORY', parties: ['FACTORY'], contract_type: 'FACTORY_NDA', languages: '중국어 + 한국어', price: '가격 없음',
  name: '비밀유지·사용 금지·우회 금지 계약서 (이지스–공장)', short: '공장 비밀유지 (한·중)', when: '공장에 도면을 보내기 전. 아직 고객 이름을 알리지 않을 때',
  description: '여러 공장에서 견적을 받을 때 공장마다 맺습니다. 고객 이름이 들어가지 않습니다. 중국 법과 중국어본을 기준으로 합니다.',
  title: (f) => name(f.factory_name, '비밀유지·우회 금지 계약서 / 保密及不绕开协议'),
  groups: [FACTORY_GROUP, AEGIS_GROUP, { title: '조건', fields: [
    { key: 'project_no', label: '첫 프로젝트 관리번호', required: true, placeholder: '예: P-2027-001', help: '고객 이름은 적지 마세요' },
    { key: 'product_kind', label: '제품 종류 (한국어 / 中文)', required: true, placeholder: '무드등 / 氛围灯' },
    { key: 'secret_years', label: '비밀유지 기간 (년)', type: 'number', required: true },
    { key: 'bypass_years', label: '우회 금지 기간 (년)', type: 'number', required: true },
    { key: 'penalty_cny', label: '위약금 (위반 1건, 위안)', type: 'number', required: true },
  ] }],
  defaults: () => ({ ...partyDefaults, project_no: '', product_kind: '', secret_years: 5, bypass_years: 2, penalty_cny: 100000 }),
  build: (f, { contractDate } = {}) => bilingualBody({
    title: '保密、不使用及不绕开协议 / 비밀유지 · 사용 금지 · 우회 금지 계약서', first: 'zh', parties: ['FACTORY'], articles: FACTORY_NNN_ARTICLES, sign: signLines(f, ['FACTORY']),
    table: ['## 条件表 / 조건표', ...aegisRowsBi(f), ...factoryRowsBi(f),
      row('첫 프로젝트 / 首个项目', `관리번호 / 管理编号 ${val(f.project_no)} · 제품 종류 / 产品类别 ${val(f.product_kind)}`),
      row('비밀유지 기간 / 保密期限', `비밀정보를 마지막으로 받은 날부터 ${val(f.secret_years)}년 / 自最后一次收到保密信息之日起${val(f.secret_years)}年`),
      row('우회 금지 기간 / 不绕开期限', `마지막 거래가 끝난 날부터 ${val(f.bypass_years)}년. 거래가 없으면 마지막 문의를 받은 날부터 계산한다. / 自最后一笔交易结束之日起${val(f.bypass_years)}年；无交易的，自最后一次收到询价之日起计算。`),
      row('위약금 / 违约金', `위반 1건마다 ${fmt(f.penalty_cny)}위안 / 每次违约人民币${fmt(f.penalty_cny)}元`),
      row('체결일 / 签订日期', biDate(contractDate))],
  }),
};

// ── 3. 개발 · 금형 · 생산 계약서 (이지스–공장, 공장 단가 포함) ──
const on = (k) => (f) => has(f, 'works', k);
const FACTORY_PRODUCTION = {
  key: 'FACTORY_PRODUCTION', stage: 'MAKE', parties: ['FACTORY'], contract_type: 'FACTORY', languages: '중국어 + 한국어', price: '공장 가격',
  name: '개발·금형·생산 계약서 (이지스–공장)', short: '공장 생산 계약 (한·중)', when: '공장을 정하고 개발·금형·양산을 맡길 때',
  description: '공장에 지급할 개발비, 금형비와 단가가 들어갑니다. 고객 화면에는 나오지 않습니다. 고객 이름과 고객에게 파는 가격은 적지 마세요.',
  title: (f) => name(f.factory_name, f.product_no, '개발·금형·생산 계약서 / 开发、模具及生产合同'),
  groups: [FACTORY_GROUP, AEGIS_GROUP,
    { title: '제품과 맡기는 일', fields: [
      { key: 'product_no', label: '관리번호', required: true, placeholder: '예: P-2027-001', help: '고객 이름은 적지 마세요' },
      { key: 'product', label: '제품명 (한국어 / 中文)', required: true },
      { key: 'works', label: '맡기는 일', type: 'checks', options: WORKS, required: true },
      { key: 'countries', label: '판매 국가 (한국어 / 中文)', required: true },
      { key: 'certs', label: '필요한 인증', required: true, placeholder: '예: KC, CE, FCC' },
      { key: 'nda_ref', label: '비밀유지계약 이름과 체결일', required: true, wide: true, placeholder: '예: 비밀유지·우회 금지 계약서 / 保密协议 2027-01-15' },
    ] },
    { title: '단계와 기간 (주)', fields: [
      { key: 'dev_weeks', label: '1단계 개발', type: 'number', required: true, when: on('DEV') },
      { key: 'dev_samples', label: '기능 샘플 수량 (대)', type: 'number', required: true, when: on('DEV') },
      { key: 'mold_weeks', label: '2단계 금형 제작', type: 'number', required: true, when: on('MOLD') },
      { key: 'mold_sets', label: '금형 수량 (세트)', type: 'number', required: true, when: on('MOLD') },
      { key: 'confirm_weeks', label: '3단계 금형 확정', type: 'number', required: true, when: on('MOLD') },
      { key: 'mass_weeks', label: '4단계 양산', type: 'number', required: true, when: on('MASS') },
    ] },
    { title: '대금 (위안)', fields: [
      { key: 'dev_fee', label: '개발비', type: 'number', required: true, when: on('DEV') },
      { key: 'dev_pre', label: '개발비 선금 (%)', type: 'number', required: true, when: on('DEV'), check: pctOk('개발비 선금') },
      { key: 'mold_fee', label: '금형비', type: 'number', required: true, when: on('MOLD') },
      { key: 'mold_pre', label: '금형비 선금 (%)', type: 'number', required: true, when: on('MOLD'), check: pctOk('금형비 선금') },
      { key: 'unit_price', label: '제품 단가 (1대)', type: 'number', required: true, when: on('MASS') },
      { key: 'unit_pre', label: '양산 선금 (%)', type: 'number', required: true, when: on('MASS'), check: pctOk('양산 선금') },
      { key: 'tax', label: '세금', type: 'select', options: TAX },
      { key: 'invoice', label: '영수증', type: 'select', options: INVOICE },
      { key: 'tax_rate', label: '세율 (%)', type: 'number', required: true },
      { key: 'refund', label: '개발비 환급', type: 'select', options: [['NO', '없음'], ['YES', '있음']], when: on('DEV') },
      { key: 'refund_years', label: '환급 조건: 첫 출고 뒤 (년)', type: 'number', required: true, when: (f) => on('DEV')(f) && f.refund === 'YES' },
      { key: 'refund_qty', label: '환급 조건: 누적 출고 (대)', type: 'number', required: true, when: (f) => on('DEV')(f) && f.refund === 'YES' },
      { key: 'refund_amount', label: '환급 금액 (위안)', type: 'number', required: true, when: (f) => on('DEV')(f) && f.refund === 'YES' },
    ] },
    { title: '첫 발주와 인도', fields: [
      { key: 'qty1', label: '1차 수량 (대)', type: 'number', required: true, when: on('MASS') },
      { key: 'qty2', label: '2차 수량 (대, 없으면 0)', type: 'number', required: true, when: on('MASS') },
      { key: 'batch2_days', label: '2차 지시 기한 (1차 인도 뒤 일)', type: 'number', required: true, when: (f) => on('MASS')(f) && Number(f.qty2) > 0 },
      { key: 'delivery', label: '인도 장소', required: true },
      { key: 'holiday', label: '춘절 휴무 (시작일 ~ 끝일)', required: true, placeholder: '예: 2027-02-05 ~ 2027-02-13' },
    ] },
    { title: '책임', fields: [
      { key: 'delay_rate', label: '지연 위약금 (하루 %)', type: 'number', required: true },
      { key: 'delay_max', label: '지연 위약금 최대 (%)', type: 'number', required: true },
      { key: 'warranty_months', label: '보증 기간 (개월)', type: 'number', required: true },
      { key: 'defect_pct', label: '같은 하자 전체 조치 기준 (%)', type: 'number', required: true },
      { key: 'parts_years', label: '수리 부품 공급 (년)', type: 'number', required: true },
      { key: 'mold_owner', label: '금형 소유자', type: 'select', options: MOLD_OWNER, when: on('MOLD') },
      { key: 'mold_shots', label: '금형 최소 사출 횟수', type: 'number', required: true, when: on('MOLD') },
      { key: 'insurance', label: '생산물 책임보험', type: 'select', options: NEED },
      { key: 'insurance_limit', label: '보험 보상 한도', required: true, when: (f) => f.insurance === 'YES' },
      { key: 'liability', label: '배상 한도 (한국어 / 中文)', required: true, wide: true },
      { key: 'term_years', label: '계약 기간 (년)', type: 'number', required: true },
    ] },
    { title: '별첨: 사양과 검수', fields: [
      { key: 'spec', label: '확정 사양서 이름·버전과 주요 사양 (한 줄에 하나)', type: 'textarea', required: true, wide: true, placeholder: '사양서 V1.2 (2027-01-10)\n크기 / 尺寸: 120 × 80 × 40 mm\n전원 / 电源: USB-C 5V 2A' },
      { key: 'tech_files', label: '받을 기술자료', type: 'checks', options: TECH_FILES, required: true },
      { key: 'aql_major', label: '중결점 AQL', type: 'number', required: true },
      { key: 'aql_minor', label: '경결점 AQL', type: 'number', required: true },
      { key: 'full_check', label: '전수 검사 항목 (한국어 / 中文)', required: true },
      { key: 'run_hours', label: '연속 동작 시험 (시간)', type: 'number', required: true },
      { key: 'run_units', label: '연속 동작 시험 (대)', type: 'number', required: true },
      { key: 'drop_test', label: '낙하 시험 기준', required: true, placeholder: '예: 80 cm 6면 / 6个面' },
    ] },
  ],
  defaults: () => ({
    ...partyDefaults, product_no: '', product: '', works: ['DEV', 'MOLD', 'MASS'], countries: '', certs: '', nda_ref: '',
    dev_weeks: 5, dev_samples: 1, mold_weeks: 5, mold_sets: 1, confirm_weeks: 2, mass_weeks: 4,
    dev_fee: '', dev_pre: 50, mold_fee: '', mold_pre: 50, unit_price: '', unit_pre: 30, tax: 'INCL', invoice: 'SPECIAL', tax_rate: 13, refund: 'NO', refund_years: 1, refund_qty: '', refund_amount: '',
    qty1: '', qty2: 0, batch2_days: 90, delivery: '공장 출고 / 工厂交货', holiday: '',
    delay_rate: 0.1, delay_max: 10, warranty_months: 18, defect_pct: 3, parts_years: 3, mold_owner: 'AEGIS', mold_shots: 300000, insurance: 'NO', insurance_limit: '',
    liability: '지급했거나 지급할 대금 총액 / 已付及应付价款总额', term_years: 3,
    spec: '', tech_files: TECH_FILES.map((t) => t[0]), aql_major: 1, aql_minor: 2.5, full_check: '제품의 모든 기본 기능 / 产品全部基本功能', run_hours: 24, run_units: 10, drop_test: '',
  }),
  build: (f, { contractDate } = {}) => {
    const dev = has(f, 'works', 'DEV'), mold = has(f, 'works', 'MOLD'), mass = has(f, 'works', 'MASS');
    const stage = (use, ...cells) => (use ? row(...cells) : row(cells[0], NA, '-', '-', '-'));
    const q1 = Number(f.qty1) || 0, q2 = Number(f.qty2) || 0;
    return bilingualBody({
      title: '开发、模具及生产合同 / 개발 · 금형 · 생산 계약서', first: 'zh', parties: ['FACTORY'], articles: FACTORY_PRODUCTION_ARTICLES, sign: signLines(f, ['FACTORY']),
      table: ['## 条件表一 当事人及产品 / 조건표 1. 당사자와 제품', ...aegisRowsBi(f), ...factoryRowsBi(f),
        row('제품 / 产品', `관리번호 / 管理编号 ${val(f.product_no)} · ${val(f.product)}`), row('맡기는 일 / 委托工作', picks(WORKS, f.works)),
        row('판매 국가 / 销售国家', val(f.countries)), row('필요한 인증 / 所需认证', val(f.certs)), row('비밀유지계약 / 保密协议', val(f.nda_ref)), '',
        '## 条件表二 阶段及验收标准 / 조건표 2. 단계와 합격 기준',
        row('단계 / 阶段', '시작 조건 / 开始条件', '기간 / 期限', '결과물 / 成果', '합격 기준 / 验收标准'),
        stage(dev, '1 개발 / 开发', '사양 확정, 개발비 입금 / 规格确定、开发费到账', `${val(f.dev_weeks)}주(周)`, `기능 샘플 ${val(f.dev_samples)}대, 기술자료 / 功能样机${val(f.dev_samples)}台、技术资料`, '사양서의 모든 기능 동작 / 规格书全部功能正常运行'),
        stage(mold, '2 금형 제작 / 模具制作', '1단계 합격, 금형 선금 입금 / 第一阶段合格、模具预付款到账', `${val(f.mold_weeks)}주(周)`, `금형 ${val(f.mold_sets)}세트, 첫 시사출품(T0) / 模具${val(f.mold_sets)}套、T0试模件`, '도면 치수와 조립 확인 / 符合图纸尺寸并可正常装配'),
        stage(mold, '3 금형 확정 / 模具确认', 'T0 수정 의견 전달 / 收到T0修改意见', `${val(f.confirm_weeks)}주(周)`, '최종 샘플 1대(무상), 한도 견본 / 最终样机1台（免费）、限度样板', '외관, 기능, 치수 승인 / 外观、功能、尺寸获批准'),
        stage(mass, '4 양산 / 量产', '3단계 합격, 양산 선금 입금 / 第三阶段合格、量产预付款到账', `${val(f.mass_weeks)}주(周)`, '발주 수량의 완제품 / 订单数量的成品', '별첨 2 검수 합격 / 附件二检验合格'), '',
        '## 条件表三 价款 / 조건표 3. 대금 (CNY)', row('항목 / 项目', '금액 / 金额', '지급 시기 / 支付时间'),
        row('개발비 / 开发费', dev ? cny(f.dev_fee) : NA, dev ? `1단계 시작 때 ${val(f.dev_pre)}%, 합격 뒤 ${rest(f.dev_pre)}% / 第一阶段开始时${val(f.dev_pre)}%，验收合格后${rest(f.dev_pre)}%` : '-'),
        row('금형비 / 模具费', mold ? cny(f.mold_fee) : NA, mold ? `2단계 시작 때 ${val(f.mold_pre)}%, 3단계 합격 뒤 ${rest(f.mold_pre)}% / 第二阶段开始时${val(f.mold_pre)}%，第三阶段验收合格后${rest(f.mold_pre)}%` : '-'),
        row('제품 단가 / 产品单价', mass ? `1대 / 每台 ${cny(f.unit_price)}` : NA, mass ? `회차 시작 때 ${val(f.unit_pre)}%, 검수 합격 뒤 출고 전 ${rest(f.unit_pre)}% / 每批开始时${val(f.unit_pre)}%，检验合格后出货前${rest(f.unit_pre)}%` : '-'),
        row('세금 / 税', pick(TAX, f.tax), `${pick(INVOICE, f.invoice)} ${val(f.tax_rate)}%`),
        row('개발비 환급 / 开发费返还', dev && f.refund === 'YES' ? cny(f.refund_amount) : '없음 / 无', dev && f.refund === 'YES' ? `첫 출고 뒤 ${val(f.refund_years)}년 안에 누적 ${fmt(f.refund_qty)}대 출고 시 / 首次出货后${val(f.refund_years)}年内累计出货${fmt(f.refund_qty)}台时` : '-'), '',
        '## 条件表四 订单及责任 / 조건표 4. 발주와 책임',
        row('첫 발주 / 首次订单', !mass ? NA : `총 / 共 ${filled(f.qty1) ? fmt(q1 + q2) : BLANK}대(台): 1차 / 第一批 ${fmt(f.qty1)}대(台)${q2 ? `, 2차 / 第二批 ${fmt(q2)}대(台)` : ''}`),
        ...(mass && q2 ? [row('2차 지시 기한 / 第二批指示期限', `1차 인도 뒤 ${val(f.batch2_days)}일 / 第一批交付后${val(f.batch2_days)}日`)] : []),
        row('인도 장소 / 交付地点', val(f.delivery)), row('춘절 휴무 / 春节放假', val(f.holiday)),
        row('지연 위약금 / 逾期违约金', `하루 / 每日 ${val(f.delay_rate)}%, 최대 / 上限 ${val(f.delay_max)}%`),
        row('보증 / 质保', `출고일부터 ${val(f.warranty_months)}개월 / 自出厂之日起${val(f.warranty_months)}个月`),
        row('같은 하자 전체 조치 기준 / 批量缺陷标准', `${val(f.defect_pct)}%`), row('수리 부품 공급 / 维修件供应', `마지막 출고 뒤 ${val(f.parts_years)}년 / 最后一次出货后${val(f.parts_years)}年`),
        row('금형 소유자 / 模具所有人', mold ? pick(MOLD_OWNER, f.mold_owner) : NA), row('최소 사출 횟수 / 最低模次', mold ? `${fmt(f.mold_shots)}회(次)` : NA),
        row('배상 한도 / 赔偿限额', val(f.liability)), row('생산물 책임보험 / 产品责任保险', f.insurance === 'YES' ? `필요 / 需要: 보상 한도 / 赔偿限额 ${val(f.insurance_limit)}` : '필요 없음 / 不需要'),
        row('계약 기간 / 合同期限', `효력이 생긴 날부터 ${val(f.term_years)}년 / 自生效之日起${val(f.term_years)}年`), row('체결일 / 签订日期', biDate(contractDate))],
      annex: [...annexSpec(f), '', ...annexInspection(f), ...(mold ? ['', '## 附件三 模具台账 / 별첨 3. 금형 대장',
        row('관리번호 / 管理编号', '부품명 / 零件名称', '재질 · 캐비티 / 材质 · 穴数', '제작일 / 制作日期', '보관 장소 / 保管地点'),
        '금형을 만든 뒤 제조사가 위 항목과 사진을 채워 이지스에 낸다. / 模具制作完成后，由制造方填写上述项目并附照片提交艾吉斯。'] : [])],
    });
  },
};

const annexSpec = (f) => ['## 附件一 产品规格及技术资料 / 별첨 1. 제품 사양과 기술자료', ...rows('확정 사양 / 确认规格', f.spec), row('필요한 인증 / 所需认证', val(f.certs)), row('제공할 기술자료 / 应提供的技术资料', picks(TECH_FILES, f.tech_files))];
const annexInspection = (f, who = ['두 당사자가', '双方']) => ['## 附件二 出货检验标准 / 별첨 2. 출고 검수 기준',
  row('표본 검사 / 抽样检验', 'GB/T 2828.1 (ISO 2859-1), 일반 검사수준 II, 1회 샘플링 / 一般检验水平II，一次抽样'),
  row('치명 결점 / 致命缺陷', '0 (감전, 과열, 발화 위험, 날카로운 부분, 인증 표시 오류) / 0（触电、过热、起火风险，锐边，认证标识错误）'),
  row('중결점 / 主要缺陷', `AQL ${val(f.aql_major)} (기능 불량, 뚜렷한 외관 불량 / 功能不良、明显外观不良)`),
  row('경결점 / 次要缺陷', `AQL ${val(f.aql_minor)} (사용에 영향이 없는 작은 외관 차이 / 不影响使用的轻微外观差异)`),
  row('전수 검사 / 全数检验', val(f.full_check)),
  row('신뢰성 / 可靠性', `연속 동작 / 连续运行 ${val(f.run_hours)}시간(小时) ${val(f.run_units)}대(台) · 낙하 시험 / 跌落试验 ${val(f.drop_test)}`),
  row('비교 기준 / 对照基准', `${who[0]} 확인한 최종 샘플과 한도 견본 / ${who[1]}确认的最终样品及限度样板`)];

// ── 4. 3자 비밀유지 · 사용 금지 · 우회 금지 계약서 ──
const TRI_NNN = {
  key: 'TRI_NNN', stage: 'FACTORY', parties: ['CLIENT', 'FACTORY'], contract_type: 'TRIPARTITE', languages: '한국어 + 중국어', price: '가격 없음',
  name: '3자 비밀유지·우회 금지 계약서 (고객–이지스–공장)', short: '3자 비밀유지 (한·중)', when: '공장을 한 곳으로 정했고, 고객과 공장이 서로의 이름을 알아도 될 때',
  description: '공장이 고객에게도 직접 비밀유지 의무를 집니다. 고객과 공장이 이지스를 빼고 거래하지 않는다는 조항이 함께 들어 있습니다. 세 회사가 같은 문서를 보므로 가격은 적지 않습니다.',
  title: (f) => name(f.product, '3자 비밀유지·우회 금지 계약서 / 三方保密及不绕开协议'),
  groups: [CLIENT_GROUP(true), FACTORY_GROUP, AEGIS_GROUP, { title: '조건', fields: [
    { key: 'product', label: '제품 (한국어 / 中文)', required: true, wide: true },
    { key: 'nda_works', label: '본 업무', type: 'checks', options: NDA_WORKS, required: true },
    { key: 'secret_years', label: '비밀유지 기간 (년)', type: 'number', required: true },
    { key: 'bypass_years', label: '우회 금지 기간 (년)', type: 'number', required: true },
    { key: 'penalty_cny', label: '제조사 위약금 (위반 1건, 위안)', type: 'number', required: true },
    { key: 'dispute', label: '분쟁 해결', type: 'select', options: DISPUTES },
  ] }],
  defaults: () => ({ ...partyDefaults, product: '', nda_works: ['QUOTE', 'DEV', 'MOLD', 'MASS'], secret_years: 5, bypass_years: 2, penalty_cny: 100000, dispute: 'SCIA' }),
  build: (f, { contractDate } = {}) => bilingualBody({
    title: '3자 비밀유지 · 사용 금지 · 우회 금지 계약서 / 三方保密、不使用及不绕开协议', first: 'ko', parties: ['CLIENT', 'FACTORY'], articles: TRI_NNN_ARTICLES,
    slots: { '@DISPUTE': DISPUTE_CLAUSES[f.dispute] || DISPUTE_CLAUSES.SCIA }, sign: signLines(f, ['CLIENT', 'FACTORY']),
    table: ['## 조건표 / 条件表', ...clientRowsBi(f), ...aegisRowsBi(f), ...factoryRowsBi(f), ...rows('제품 / 产品', f.product), row('본 업무 / 本项目', picks(NDA_WORKS, f.nda_works)),
      row('비밀유지 기간 / 保密期限', `비밀정보를 마지막으로 받은 날부터 ${val(f.secret_years)}년 / 自最后一次收到保密信息之日起${val(f.secret_years)}年`),
      row('우회 금지 기간 / 不绕开期限', `마지막 거래가 끝난 날부터 ${val(f.bypass_years)}년. 거래가 없으면 체결일부터 계산한다. / 自最后一笔交易结束之日起${val(f.bypass_years)}年；无交易的，自签订之日起计算。`),
      row('제조사 위약금 / 制造方违约金', `위반 1건마다 ${fmt(f.penalty_cny)}위안 / 每次违约人民币${fmt(f.penalty_cny)}元`),
      row('분쟁 해결 / 争议解决', pick(DISPUTES, f.dispute)), row('체결일 / 签订日期', biDate(contractDate))],
  }),
};

// ── 5. 3자 제조위탁 기본계약서 (가격 없음) ──
const TRI_MANUFACTURING = {
  key: 'TRI_MANUFACTURING', stage: 'MAKE', parties: ['CLIENT', 'FACTORY'], contract_type: 'TRIPARTITE', languages: '한국어 + 중국어', price: '가격 없음',
  name: '3자 제조위탁 기본계약서 (고객–이지스–공장)', short: '3자 제조위탁 (한·중)', when: '개발·금형·양산을 시작하면서 세 회사의 역할과 품질 기준을 정할 때',
  description: '역할, 품질, 금형 소유, 결과물의 권리, 직거래 금지를 세 회사가 함께 약속합니다. 가격은 고객–이지스 계약(개발·금형, 공급)과 이지스–공장 생산 계약에 따로 적습니다.',
  title: (f) => name(f.product, '3자 제조위탁 기본계약서 / 三方委托制造框架合同'),
  groups: [CLIENT_GROUP(true), FACTORY_GROUP, AEGIS_GROUP,
    { title: '제품과 맡기는 일', fields: [
      { key: 'product', label: '제품 (한국어 / 中文)', required: true, wide: true },
      { key: 'works', label: '맡기는 일', type: 'checks', options: WORKS, required: true },
      { key: 'countries', label: '판매 국가 (한국어 / 中文)', required: true },
      { key: 'certs', label: '필요한 인증', required: true, placeholder: '예: KC, CE, FCC' },
      { key: 'nda_ref', label: '비밀유지계약 이름과 체결일', required: true, wide: true, placeholder: '예: 3자 비밀유지계약서 / 三方保密协议 2027-01-15' },
    ] },
    { title: '권리와 책임', fields: [
      { key: 'result_owner', label: '결과물의 권리자', type: 'select', options: TRI_OWNER },
      { key: 'tri_mold_owner', label: '금형 소유자', type: 'select', options: TRI_OWNER },
      { key: 'mold_shots', label: '금형 최소 사출 횟수', type: 'number', required: true, when: on('MOLD') },
      { key: 'direct_years', label: '직거래 금지 기간 (년)', type: 'number', required: true },
      { key: 'warranty_months', label: '보증 기간 (개월)', type: 'number', required: true },
      { key: 'defect_pct', label: '같은 하자 전체 조치 기준 (%)', type: 'number', required: true },
      { key: 'parts_years', label: '수리 부품 공급 (년)', type: 'number', required: true },
      { key: 'insurance', label: '생산물 책임보험', type: 'select', options: NEED },
      { key: 'insurance_limit', label: '보험 보상 한도', required: true, when: (f) => f.insurance === 'YES' },
      { key: 'liability', label: '배상 한도 (한국어 / 中文)', required: true, wide: true },
      { key: 'dispute', label: '분쟁 해결', type: 'select', options: DISPUTES },
      { key: 'term_years', label: '계약 기간 (년)', type: 'number', required: true },
    ] },
    FACTORY_PRODUCTION.groups[FACTORY_PRODUCTION.groups.length - 1],
  ],
  defaults: () => {
    const d = FACTORY_PRODUCTION.defaults();
    return { ...partyDefaults, product: '', works: d.works, countries: '', certs: '', nda_ref: '', result_owner: 'CLIENT', tri_mold_owner: 'CLIENT', mold_shots: d.mold_shots, direct_years: 2,
      warranty_months: d.warranty_months, defect_pct: d.defect_pct, parts_years: d.parts_years, insurance: 'NO', insurance_limit: '',
      liability: '각자의 개별 계약에 따라 받았거나 받을 대금 총액 / 各方依其个别合同已收及应收价款总额', dispute: 'SCIA', term_years: 3,
      spec: '', tech_files: d.tech_files, aql_major: d.aql_major, aql_minor: d.aql_minor, full_check: d.full_check, run_hours: d.run_hours, run_units: d.run_units, drop_test: '' };
  },
  build: (f, { contractDate } = {}) => bilingualBody({
    title: '3자 제조위탁 기본계약서 / 三方委托制造框架合同', first: 'ko', parties: ['CLIENT', 'FACTORY'], articles: TRI_MANUFACTURING_ARTICLES,
    slots: { '@DISPUTE': DISPUTE_CLAUSES[f.dispute] || DISPUTE_CLAUSES.SCIA }, sign: signLines(f, ['CLIENT', 'FACTORY']),
    table: ['## 조건표 / 条件表', ...clientRowsBi(f), ...aegisRowsBi(f), ...factoryRowsBi(f), ...rows('제품 / 产品', f.product), row('맡기는 일 / 委托工作', picks(WORKS, f.works)),
      row('판매 국가 / 销售国家', val(f.countries)), row('비밀유지계약 / 保密协议', val(f.nda_ref)),
      row('결과물의 권리자 / 成果权利人', pick(TRI_OWNER, f.result_owner)), row('금형 소유자 / 模具所有人', has(f, 'works', 'MOLD') ? pick(TRI_OWNER, f.tri_mold_owner) : NA),
      row('최소 사출 횟수 / 最低模次', has(f, 'works', 'MOLD') ? `${fmt(f.mold_shots)}회(次)` : NA),
      row('직거래 금지 기간 / 禁止直接交易期限', `계약 기간과 마지막 출고 뒤 ${val(f.direct_years)}년 / 合同期限内及最后一次出货后${val(f.direct_years)}年`),
      row('보증 / 质保', `출고일부터 ${val(f.warranty_months)}개월 / 自出厂之日起${val(f.warranty_months)}个月`), row('같은 하자 전체 조치 기준 / 批量缺陷标准', `${val(f.defect_pct)}%`),
      row('수리 부품 공급 / 维修件供应', `마지막 출고 뒤 ${val(f.parts_years)}년 / 最后一次出货后${val(f.parts_years)}年`),
      row('배상 한도 / 赔偿限额', val(f.liability)), row('생산물 책임보험 / 产品责任保险', f.insurance === 'YES' ? `필요 / 需要: 보상 한도 / 赔偿限额 ${val(f.insurance_limit)}` : '필요 없음 / 不需要'),
      row('분쟁 해결 / 争议解决', pick(DISPUTES, f.dispute)), row('계약 기간 / 合同期限', `체결일부터 ${val(f.term_years)}년 / 自签订之日起${val(f.term_years)}年`), row('체결일 / 签订日期', biDate(contractDate))],
    annex: [...annexSpec(f), '', ...annexInspection(f, ['세 당사자가', '三方'])],
  }),
};

// ── 6. 고객용 개발 · 금형 계약서 (고객 가격, 한국어) ──
const DEV_WORKS = WORKS.slice(0, 2);
const CURRENCY = [['KRW', '원화 (KRW)'], ['USD', '달러 (USD)'], ['CNY', '위안 (CNY)']];
const VAT = [['EXCL', '별도'], ['INCL', '포함']];
const CERT_BY = [['CLIENT', '고객이 신청하고 비용을 냄'], ['AEGIS_EXTRA', '이지스가 신청 대행, 인증 비용은 고객이 따로 냄'], ['AEGIS', '이지스가 신청하고 비용은 대금에 포함'], ['NONE', '인증 필요 없음']];
const SHIP_BY = [['CLIENT', '고객 부담 (실비)'], ['AEGIS', '대금에 포함']];
const OWNER_KO = [['CLIENT', '고객'], ['AEGIS', '이지스']];
const LEAD = '공장이 약속한 기간에 확인과 배송 시간을 더하세요';
const refundOn = (f) => on('DEV')(f) && f.cust_refund === 'YES';
// 고른 일의 대금 합계. 하나라도 비어 있으면 null
const custTotal = (f) => {
  const fees = [[on('DEV')(f), f.cust_dev_fee], [on('MOLD')(f), f.cust_mold_fee]].filter(([use]) => use).map(([, v]) => v);
  return fees.length && fees.every((v) => filled(v) && Number.isFinite(Number(v))) ? Math.round(fees.reduce((n, v) => n + Number(v), 0) * 100) / 100 : null;
};
const DEV_TITLE = (f) => (on('DEV')(f) === on('MOLD')(f) ? '제품 개발 · 금형 제작 계약서' : on('DEV')(f) ? '제품 개발 계약서' : '금형 제작 계약서');
const CLIENT_DEV = {
  key: 'CLIENT_DEV', stage: 'MAKE', parties: ['CLIENT'], contract_type: 'DEVELOPMENT', languages: '한국어', price: '고객 가격',
  name: '개발·금형 계약서 (고객–이지스)', short: '고객 개발·금형', when: '고객에게 개발비나 금형비를 받고 개발, 금형 제작을 시작할 때',
  description: '고객에게 받는 개발비와 금형비, 단계별 결과물과 승인, 금형 소유와 결과물의 권리를 정합니다. 양산 가격은 넣지 않고 제품 공급 계약서로 따로 맺습니다. 공장 이름과 공장에 주는 가격은 적지 마세요.',
  title: (f) => name(f.client_name, String(f.product || '').split(' / ')[0], DEV_TITLE(f)),
  // 계약서 목록의 달러 금액: 달러 계약만 합계를 넣고, 다른 통화는 비운다
  amountUsd: (f) => (f.cust_currency === 'USD' ? custTotal(f) ?? '' : ''),
  note: (f) => (custTotal(f) === null ? '' : `대금 합계는 ${f.cust_currency} ${fmt(custTotal(f))} (부가가치세 ${pick(VAT, f.cust_vat, false)})입니다. 잔금 비율은 자동으로 계산합니다.`),
  groups: [
    { ...CLIENT_GROUP(), fields: [...CLIENT_GROUP().fields, { key: 'client_contact', label: '승인 담당자 · 이메일', required: true, wide: true, help: '이 사람의 서면 승인을 고객의 승인으로 봅니다' }] },
    AEGIS_GROUP,
    { title: '제품과 맡는 일', fields: [
      { key: 'product', label: '제품명', required: true, wide: true },
      { key: 'works', label: '맡는 일', type: 'checks', options: DEV_WORKS, required: true },
      { key: 'countries', label: '판매 국가', required: true },
      { key: 'certs', label: '필요한 인증', required: true, placeholder: '예: KC, CE (없으면 "없음")' },
      { key: 'cust_cert_by', label: '인증 신청과 비용', type: 'select', options: CERT_BY },
      { key: 'cust_nda_ref', label: '비밀유지계약 이름과 체결일', required: true, help: '따로 맺지 않았으면 "없음"으로 두세요' },
      { key: 'cust_frame_ref', label: '3자 제조위탁 기본계약 이름과 체결일', required: true, wide: true, help: '맺지 않았으면 "없음"으로 두세요' },
    ] },
    { title: '단계와 기간 (주)', fields: [
      { key: 'cust_dev_weeks', label: '1단계 개발', type: 'number', required: true, when: on('DEV'), help: LEAD },
      { key: 'cust_dev_samples', label: '기능 샘플 수량 (대)', type: 'number', required: true, when: on('DEV') },
      { key: 'cust_mold_weeks', label: '2단계 금형 제작', type: 'number', required: true, when: on('MOLD'), help: LEAD },
      { key: 'cust_mold_sets', label: '금형 수량 (세트)', type: 'number', required: true, when: on('MOLD') },
      { key: 'cust_confirm_weeks', label: '3단계 금형 확정', type: 'number', required: true, when: on('MOLD'), help: LEAD },
      { key: 'cust_final_samples', label: '최종 샘플 수량 (대)', type: 'number', required: true, when: on('MOLD') },
      { key: 'cust_free_rev', label: '단계별 무상 수정 횟수', type: 'number', required: true, help: '승인된 사양 안에서 고객이 요청한 수정' },
      { key: 'holiday', label: '춘절 휴무 (시작일 ~ 끝일)', required: true, placeholder: '예: 2027-02-05 ~ 2027-02-13' },
    ] },
    { title: '대금 (고객 가격)', fields: [
      { key: 'cust_currency', label: '통화', type: 'select', options: CURRENCY },
      { key: 'cust_vat', label: '부가가치세', type: 'select', options: VAT },
      { key: 'cust_dev_fee', label: '개발비', type: 'number', required: true, when: on('DEV'), help: '고객에게 받는 금액. 공장에 주는 금액이 아닙니다' },
      { key: 'cust_dev_pre', label: '개발비 선금 (%)', type: 'number', required: true, when: on('DEV'), check: pctOk('개발비 선금') },
      { key: 'cust_mold_fee', label: '금형비', type: 'number', required: true, when: on('MOLD'), help: '고객에게 받는 금액. 공장에 주는 금액이 아닙니다' },
      { key: 'cust_mold_pre', label: '금형비 선금 (%)', type: 'number', required: true, when: on('MOLD'), check: pctOk('금형비 선금') },
      { key: 'cust_pay_days', label: '지급 기한 (일)', type: 'number', required: true },
      { key: 'cust_ship_by', label: '샘플 운송비', type: 'select', options: SHIP_BY },
      { key: 'cust_refund', label: '양산할 때 개발비 환급', type: 'select', options: [['NO', '없음'], ['YES', '있음']], when: on('DEV') },
      { key: 'cust_refund_years', label: '환급 조건: 첫 출고 뒤 (년)', type: 'number', required: true, when: refundOn },
      { key: 'cust_refund_qty', label: '환급 조건: 누적 출고 (대)', type: 'number', required: true, when: refundOn },
      { key: 'cust_refund_amount', label: '환급 금액', type: 'number', required: true, when: refundOn, check: (v, f) => (filled(f.cust_dev_fee) && Number(v) > Number(f.cust_dev_fee) ? '환급 금액 (개발비보다 큼)' : '') },
    ] },
    { title: '권리와 책임', fields: [
      { key: 'cust_result_owner', label: '결과물의 권리자', type: 'select', options: OWNER_KO },
      { key: 'cust_mold_owner', label: '금형 소유자', type: 'select', options: OWNER_KO, when: on('MOLD') },
      { key: 'cust_mold_shots', label: '금형 최소 사출 횟수', type: 'number', required: true, when: on('MOLD'), help: '공장이 보증한 횟수를 넘지 않게 적으세요' },
      { key: 'cust_fix_months', label: '무상 보완 기간 (승인 뒤 개월)', type: 'number', required: true },
      { key: 'cust_delay_rate', label: '지연 배상 (하루 %)', type: 'number', required: true },
      { key: 'cust_delay_max', label: '지연 배상 최대 (%)', type: 'number', required: true },
      { key: 'direct_limit', label: '공장 직거래 제한', type: 'select', options: YESNO, help: '적용하면 고객에게 꼭 설명해야 합니다' },
      { key: 'direct_months', label: '직거래 제한 기간 (개월)', type: 'number', required: true, when: (f) => f.direct_limit === 'YES' },
      { key: 'cust_liability', label: '배상 한도', required: true, wide: true },
    ] },
    { title: '별첨: 사양과 기술자료', fields: [
      { key: 'spec', label: '확정 사양서 이름·버전과 주요 사양 (한 줄에 하나)', type: 'textarea', required: true, wide: true, placeholder: '사양서 V1.2 (2027-01-10)\n크기: 120 × 80 × 40 mm\n전원: USB-C 5V 2A' },
      { key: 'cust_files', label: '고객에게 줄 기술자료', type: 'checks', options: TECH_FILES, required: true },
    ] },
  ],
  defaults: () => ({
    ...clientOnlyDefaults, product: '', works: ['DEV', 'MOLD'], countries: '', certs: '', cust_cert_by: 'CLIENT', cust_nda_ref: '없음', cust_frame_ref: '없음',
    cust_dev_weeks: '', cust_dev_samples: 1, cust_mold_weeks: '', cust_mold_sets: 1, cust_confirm_weeks: '', cust_final_samples: 1, cust_free_rev: 2, holiday: '',
    cust_currency: 'KRW', cust_vat: 'EXCL', cust_dev_fee: '', cust_dev_pre: 50, cust_mold_fee: '', cust_mold_pre: 50, cust_pay_days: 7, cust_ship_by: 'CLIENT', cust_refund: 'NO', cust_refund_years: 1, cust_refund_qty: '', cust_refund_amount: '',
    cust_result_owner: 'CLIENT', cust_mold_owner: 'CLIENT', cust_mold_shots: 300000, cust_fix_months: 6, cust_delay_rate: 0.1, cust_delay_max: 10, direct_limit: 'YES', direct_months: 12, cust_liability: '본 계약의 대금 합계',
    spec: '', cust_files: TECH_FILES.map((t) => t[0]),
  }),
  build: (f, { contractDate } = {}) => {
    const dev = on('DEV')(f), mold = on('MOLD')(f), NO = '해당 없음';
    const money = (v) => `${val(f.cust_currency)} ${fmt(v)}`;
    const days = `${val(f.cust_pay_days)}일 안에`;
    const pay = (pre, start, end) => (Number(pre) === 100 && filled(pre) ? `${start} ${days} 전액` : Number(pre) === 0 && filled(pre) ? `${end} ${days} 전액` : `${start} ${days} ${val(pre)}%, ${end} ${days} ${rest(pre)}%`);
    const total = custTotal(f);
    return [
      DEV_TITLE(f), '', `고객과 이지스는 ${dev === mold ? '제품의 개발과 금형 제작' : dev ? '제품의 개발' : '제품의 금형 제작'}에 관하여 다음과 같이 계약을 맺는다.`, '',
      '## 조건표 1. 당사자와 제품', ...clientRowsKo(f), row('고객 승인 담당자', val(f.client_contact)), ...aegisRowsKo(f),
      ...rows('제품', f.product), row('맡는 일', picks(DEV_WORKS, f.works, false)), row('판매 국가', val(f.countries)),
      row('필요한 인증', val(f.certs)), row('인증 신청과 비용', pick(CERT_BY, f.cust_cert_by, false)),
      row('비밀유지계약', val(f.cust_nda_ref)), row('3자 제조위탁 기본계약', val(f.cust_frame_ref)), '',
      '## 조건표 2. 단계와 합격 기준', row('단계', '시작 조건', '기간', '결과물', '합격 기준'),
      dev ? row('1 개발', '사양 확정, 개발비 선금 입금', `${val(f.cust_dev_weeks)}주`, `기능 샘플 ${val(f.cust_dev_samples)}대, 기술자료`, '별첨 1 사양의 모든 기능이 동작') : row('1 개발', NO, '-', '-', '-'),
      mold ? row('2 금형 제작', `${dev ? '1단계 승인과 잔금' : '도면과 사양 확정'}, 금형비 선금 입금`, `${val(f.cust_mold_weeks)}주`, `금형 ${val(f.cust_mold_sets)}세트, 첫 사출품(T0)`, '도면 치수에 맞고 조립이 됨') : row('2 금형 제작', NO, '-', '-', '-'),
      mold ? row('3 금형 확정', '첫 사출품에 대한 고객 의견 전달', `${val(f.cust_confirm_weeks)}주`, `최종 샘플 ${val(f.cust_final_samples)}대, 한도 견본`, '외관, 기능과 치수를 고객이 승인') : row('3 금형 확정', NO, '-', '-', '-'), '',
      '## 조건표 3. 대금', row('항목', '금액', '지급 시기'),
      row('개발비', dev ? money(f.cust_dev_fee) : NO, dev ? pay(f.cust_dev_pre, '계약 체결 뒤', '1단계 승인 뒤') : '-'),
      row('금형비', mold ? money(f.cust_mold_fee) : NO, mold ? pay(f.cust_mold_pre, dev ? '1단계 승인 뒤' : '계약 체결 뒤', '3단계 승인 뒤') : '-'),
      row('합계', total === null ? money('') : money(total), `부가가치세 ${pick(VAT, f.cust_vat, false)}`),
      row('샘플 운송비', pick(SHIP_BY, f.cust_ship_by, false), '-'),
      row('개발비 환급', refundOn(f) ? money(f.cust_refund_amount) : '없음', refundOn(f) ? `양산품을 처음 출고한 뒤 ${val(f.cust_refund_years)}년 안에 누적 ${fmt(f.cust_refund_qty)}대를 출고했을 때` : '-'), '',
      '## 조건표 4. 권리와 책임', row('결과물의 권리자', pick(OWNER_KO, f.cust_result_owner, false)),
      row('금형 소유자', mold ? pick(OWNER_KO, f.cust_mold_owner, false) : NO), row('최소 사출 횟수', mold ? `${fmt(f.cust_mold_shots)}회` : NO),
      row('무상 수정', `단계마다 ${val(f.cust_free_rev)}회 (승인된 사양 안에서 고객이 요청한 수정)`), row('무상 보완 기간', `각 단계를 승인한 날부터 ${val(f.cust_fix_months)}개월`), row('지연 배상', `하루 ${val(f.cust_delay_rate)}%, 최대 ${val(f.cust_delay_max)}% (그 단계의 대금 기준)`),
      row('공장 직거래 제한 (제11조 제4항)', f.direct_limit === 'YES' ? `적용: 본 계약이 끝난 뒤 ${val(f.direct_months)}개월까지` : '적용하지 않음'),
      row('배상 한도', val(f.cust_liability)), row('춘절 휴무', val(f.holiday)), row('체결일', koDate(contractDate)), '',
      '[[다음 쪽]]', ...articleLines([...CLIENT_DEV_ARTICLES, esignArticle(['CLIENT'])]),
      '[[다음 쪽]]', '## 별첨 1. 제품 사양과 기술자료', ...rows('확정 사양', f.spec), row('필요한 인증', val(f.certs)), row('고객에게 줄 기술자료', picks(TECH_FILES, f.cust_files, false)), '',
      '두 당사자는 굵은 글씨로 쓴 조항을 포함한 주요 내용을 확인하고 협의한 뒤 본 계약을 맺는다.', '',
      ...signLines(f, ['CLIENT']),
    ].join('\n');
  },
};

// ── 7. 변경 계약서: 원래 계약의 당사자를 따라 한국어만 또는 한국어 + 중국어 ──
const AMEND_WHO = [['CLIENT', '고객–이지스'], ['FACTORY', '이지스–공장'], ['BOTH', '3자 (고객–이지스–공장)']];
const isClient = (f) => f.parties !== 'FACTORY';
const isFactory = (f) => f.parties === 'FACTORY' || f.parties === 'BOTH';
const AMENDMENT_ARTICLES = [
  ['바꾸는 내용', '变更内容', [['당사자들은 위 표에 적은 대로 원계약을 바꾼다. 표에 적지 않은 부분은 바꾸지 않는다.', '各方按上表所列内容变更原合同。上表未列明的部分不作变更。']]],
  ['효력', '生效', [
    ['본 변경 계약은 모든 당사자가 전자서명을 마친 날부터 효력이 있으며, 바뀐 내용은 조건표의 적용일부터 적용한다.', '本变更协议自各方均完成电子签名之日起生效，变更内容自条件表所列适用日期起适用。'],
    ['적용일 전에 이미 확정된 발주와 지급에는 원계약을 적용한다. 표에 다르게 적었으면 표를 따른다.', '适用日期前已确认的订单及付款，适用原合同；上表另有约定的，从其约定。'],
  ]],
  ['원계약과의 관계', '与原合同的关系', [
    ['본 변경 계약은 원계약의 일부가 된다. 바꾸지 않은 원계약의 조항은 그대로 효력이 있다.', '本变更协议构成原合同的一部分。原合同未变更的条款继续有效。'],
    ['원계약과 본 변경 계약이 다르면 본 변경 계약을 먼저 따른다. 준거법, 분쟁 해결과 언어의 우선순위는 원계약에 따른다.', '原合同与本变更协议不一致的，优先适用本变更协议。适用法律、争议解决及文本优先顺序依原合同。'],
  ]],
];
const changeRows = (text, head) => {
  const ls = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split('|').map((x) => x.trim()));
  return [row(...head), ...(ls.length ? ls : [[BLANK, BLANK, BLANK]]).map((c) => row(c[0] || BLANK, c[1] || BLANK, c[2] || BLANK))];
};
const AMENDMENT = {
  key: 'AMENDMENT', stage: 'AFTER', parties: ['CLIENT'], partiesFrom: (f) => AMEND_PARTIES[f?.parties] || ['CLIENT'], contract_type: 'AMENDMENT', languages: '원래 계약의 언어', price: '바뀐 내용만',
  name: '변경 계약서 (체결한 계약을 바꿀 때)', short: '변경 계약', when: '이미 체결한 계약의 금액, 수량, 납기나 조건을 바꿀 때',
  description: '원래 계약은 그대로 두고 바뀐 조항만 적습니다. 원래 계약에 서명한 회사가 모두 다시 서명합니다.',
  title: (f) => name(f.orig_title, (AMEND_PARTIES[f.parties] || []).includes('FACTORY') ? '변경 계약서 / 变更协议' : '변경 계약서'),
  groups: [
    { title: '원래 계약', fields: [
      { key: 'parties', label: '당사자', type: 'select', options: AMEND_WHO, help: '원래 계약을 고르면 자동으로 맞춥니다' },
      { key: 'orig_title', label: '원래 계약서 제목', required: true },
      { key: 'orig_date', label: '원래 계약 체결일', type: 'date', required: true },
      { key: 'effective_date', label: '바뀐 내용 적용일', type: 'date', required: true },
      { key: 'reason', label: '바꾸는 이유', required: true, wide: true },
      { key: 'changes', label: '바뀌는 내용 (한 줄에 하나: 조항 | 바꾸기 전 | 바꾼 뒤)', type: 'textarea', required: true, wide: true, placeholder: '제3조 계약금액 | USD 10,000 | USD 12,000\n제5조 납기 | 30일 | 45일' },
      { key: 'reason_zh', label: '바꾸는 이유 (中文)', required: true, wide: true, when: isFactory },
      { key: 'changes_zh', label: '바뀌는 내용 (中文, 같은 형식)', type: 'textarea', required: true, wide: true, when: isFactory, placeholder: '第三条 价款 | 10,000 | 12,000', check: (v, f) => (String(v).trim().split(/\n+/).length === String(f.changes || '').trim().split(/\n+/).length ? '' : '바뀌는 내용의 한국어·중국어 줄 수가 다릅니다') },
    ] },
    { title: '당사자', fields: [
      { key: 'client_name', label: '고객 회사명', required: true, when: isClient },
      { key: 'client_rep', label: '고객 대표자', required: true, when: isClient },
      { key: 'factory_name', label: '제조사 회사명 (中文)', required: true, when: isFactory },
      { key: 'factory_rep', label: '제조사 법정대표자', required: true, when: isFactory },
      { key: 'aegis_rep', label: '이지스 대표자', required: true },
    ] },
  ],
  defaults: () => ({ parties: 'CLIENT', orig_title: '', orig_date: '', effective_date: '', reason: '', reason_zh: '', changes: '', changes_zh: '', client_name: '', client_rep: '', factory_name: '', factory_rep: '', aegis_rep: '' }),
  build: (f, { contractDate } = {}) => {
    const ps = AMEND_PARTIES[f.parties] || ['CLIENT'];
    const bi = ps.includes('FACTORY');
    const art = (lang) => articleLines([...pickLang(AMENDMENT_ARTICLES, lang), esignArticle(ps, lang)], lang);
    const L = (ko, zh) => (bi ? `${ko} / ${zh}` : ko);
    return [
      L('변경 계약서', '变更协议'), '',
      `아래 당사자는 ${koDate(f.orig_date)}에 맺은 「${val(f.orig_title)}」(이하 "원계약")을 다음과 같이 바꾼다.`,
      ...(bi ? [`下列各方就${zhDate(f.orig_date)}签订的《${val(f.orig_title)}》（以下简称“原合同”）变更如下。`] : []), '',
      `## ${L('변경 조건표', '变更条件表')}`,
      row(L('당사자', '当事人'), [...(ps.includes('CLIENT') ? [val(f.client_name)] : []), '이지스 (DONGGUAN AEGIS TRADE CO., LTD)', ...(bi ? [val(f.factory_name)] : [])].join(' · ')),
      row(L('바꾸는 이유', '变更原因'), L(val(f.reason), val(f.reason_zh))), row(L('적용일', '适用日期'), bi ? biDate(f.effective_date) : koDate(f.effective_date)), row(L('체결일', '签订日期'), bi ? biDate(contractDate) : koDate(contractDate)), '',
      '## 바뀌는 내용', ...changeRows(f.changes, ['조항', '바꾸기 전', '바꾼 뒤']), '',
      ...(bi ? ['## 变更内容', ...changeRows(f.changes_zh, ['条款', '变更前', '变更后']), ''] : []),
      ...art('ko'), ...(bi ? ['[[다음 쪽]]', '# 中文文本', '', ...art('zh')] : []),
      ...signLines(f, ps),
    ].join('\n');
  },
};

export const STANDARD_FORMS = [CLIENT_NDA, FACTORY_NNN, TRI_NNN, TRI_MANUFACTURING, CLIENT_DEV, FACTORY_PRODUCTION, AMENDMENT];
export const BILINGUAL_ARTICLES = { FACTORY_NNN_ARTICLES, FACTORY_PRODUCTION_ARTICLES, TRI_NNN_ARTICLES, TRI_MANUFACTURING_ARTICLES, AMENDMENT_ARTICLES };
