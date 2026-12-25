// 랜딩 콘텐츠 — 모든 문구는 [ko, en, zh] 3개 언어 배열
const LANG_INDEX = { ko: 0, en: 1, zh: 2 };
export const LANDING_LANGS = ['ko', 'en', 'zh'];

export const regionCities = [
  '광둥성 전역 대응 · 선전시 · 동관시 · 광저우시 · 포산시 · 중산시 등',
  'Across Guangdong · Shenzhen · Dongguan · Guangzhou · Foshan · Zhongshan and beyond',
  '覆盖广东省全域 · 深圳市 · 东莞市 · 广州市 · 佛山市 · 中山市等',
];

export const guangdong = {
  title: ['개발도 생산도, 중국 현장에서 직접 합니다.', 'We develop and produce on the ground in China.', '开发与生产，都在中国现场亲自完成。'],
  body: [
    '동관 지사의 개발·생산팀은 한국 본사 개발팀과 같은 제품을 동시에 설계합니다. 공장의 금형과 공정을 현장에서 보며 설계하기 때문에 처음부터 양산에 맞는 설계가 나옵니다. 선전·동관·광저우·포산·중산 등 광둥성 전역의 협력 공장과 그 개발팀을 AEGIS가 직접 조율하고, 시제품부터 양산·QC·출하까지 현장에서 관리합니다.',
    'Our Dongguan development and production team designs the same product at the same time as our Korea HQ developers. Because they design while looking at the factory’s tooling and processes, the design is ready for mass production from the start. Across Guangdong — Shenzhen, Dongguan, Guangzhou, Foshan, Zhongshan — AEGIS directly coordinates partner factories and their engineering teams, and manages prototypes, mass production, QC and dispatch on site.',
    '东莞分公司的开发生产团队与韩国总部开发团队同步设计同一款产品。由于在现场对照工厂的模具与工艺进行设计，从一开始就是适合量产的设计。深圳、东莞、广州、佛山、中山等广东全省的合作工厂及其开发团队由 AEGIS 直接协调，从样机到量产、QC 与出货均在现场管理。',
  ],
  alt: ['광저우 스카이라인과 광둥성 제조·항만 물류를 표현한 이미지', 'Conceptual view of Guangzhou and Guangdong manufacturing and port logistics', '展现广州天际线与广东制造及港口物流的概念图'],
  caption: ['광둥성의 도시·제조·물류를 표현한 AI 생성 컨셉 이미지입니다.', 'AI-generated concept image representing Guangdong’s cities, manufacturing and logistics.', 'AI 生成概念图，展现广东的城市、制造与物流。'],
};

export const fastShipping = {
  title: ['선전에서 인천까지, 단 2일.', 'Shenzhen to Incheon in just 2 days.', '深圳至仁川，仅需 2 天。'],
  body: [
    '광둥성 전역의 화물을 선전으로 모아 출발합니다. 선전에서 위해(웨이하이)까지 육로 1일, 웨이하이에서 인천까지 해운 1일 — 총 2일 만에 한국에 도착합니다.',
    'Freight from across Guangdong is consolidated and dispatched from Shenzhen. One day overland from Shenzhen to Weihai, one day by sea from Weihai to Incheon — arriving in Korea in just two days.',
    '广东各地货物汇集至深圳后出发。深圳至威海陆运 1 天，威海至仁川海运 1 天——共 2 天即可运抵韩国。',
  ],
  seaLabel: ['빠른 배송의 핵심 · 선전 → 인천', 'THE FAST ROUTE · SHENZHEN → INCHEON', '快速运输的关键 · 深圳 → 仁川'],
  seaRoute: ['선전 → 위해(웨이하이) → 인천', 'Shenzhen → Weihai → Incheon', '深圳 → 威海 → 仁川'],
  duration: ['육로 1일 + 해운 1일 = 총 2일', '1 day by land + 1 day by sea = 2 days', '陆运 1 天 + 海运 1 天 = 共 2 天'],
  videoPlaceholder: ['물류 인포그래픽 영상 준비 중', 'Logistics infographic video coming soon', '物流信息图视频即将上线'],
  videoCaption: ['선전에서 인천까지 2일 물류 경로', '2-day shipping route from Shenzhen to Incheon', '深圳至仁川 2 天物流路线'],
  steps: [
    { title: ['광둥성 전역', 'Across Guangdong', '广东全省'], body: ['선전·동관·광저우·포산·중산 등 각 지역의 출하 물류를 연결합니다.', 'Coordinate outgoing freight from Shenzhen, Dongguan, Guangzhou, Foshan, Zhongshan and beyond.', '对接深圳、东莞、广州、佛山、中山等各地的出货物流。'] },
    { title: ['선전 집결 · 출발', 'Shenzhen consolidation', '深圳集货 · 出发'], body: ['광둥성 각 지역의 화물을 선전으로 모아 한국행 운송을 출발합니다.', 'Consolidate shipments in Shenzhen and dispatch them toward Korea.', '将广东各地货物汇集至深圳，发往韩国。'] },
    { title: ['육로 1일 · 위해(웨이하이)', 'Day 1 · Overland to Weihai', '第 1 天 · 陆运至威海'], body: ['선전에서 위해(웨이하이)까지 육로로 1일 만에 이동합니다.', 'Freight travels overland from Shenzhen to Weihai in one day.', '从深圳陆运至威海，仅需 1 天。'] },
    { title: ['해운 1일 · 인천 도착', 'Day 2 · Sea to Incheon', '第 2 天 · 海运抵达仁川'], body: ['웨이하이에서 해운 1일 만에 인천에 도착하며, 이후 통관·국내 배송을 진행합니다.', 'One day by sea from Weihai to Incheon, followed by customs clearance and local delivery.', '从威海海运 1 天抵达仁川，随后进行清关与韩国境内配送。'] },
  ],
  note: [
    '※ 2일은 선전 출발 후 인천 도착까지(육로 1일 + 해운 1일) 기준입니다. 통관 및 국내 배송 기간은 별도이며, 선박 일정·기상·항만 상황에 따라 달라질 수 있습니다.',
    'The two days covers Shenzhen departure to Incheon arrival (1 day overland + 1 day by sea). Customs clearance and local delivery are additional, and timing may vary with sailing schedules, weather and port conditions.',
    '※ 2 天指深圳出发至仁川到港（陆运 1 天 + 海运 1 天）。清关及韩国境内配送时间另计，实际时效受船期、天气及港口情况影响。',
  ],
};
export const tx = (v, lang) => (Array.isArray(v) ? v[LANG_INDEX[lang] ?? 0] : v);

export const nav = [
  { href: '/about', label: ['회사소개', 'About', '公司介绍'] },
  { href: '/portfolio', label: ['포트폴리오', 'Portfolio', '案例'] },
  { href: '/cloud', label: ['AEGIS Cloud', 'AEGIS Cloud', 'AEGIS Cloud'] },
  { href: '/pricing', label: ['비용', 'Pricing', '费用'] },
  { href: '/guides', label: ['제조 가이드', 'Guides', '制造指南'] },
  { href: '/tools/step-viewer.html', label: ['도면 뷰어', 'STEP Viewer', '图纸查看'] },
];

export const header = {
  cta: ['개발·제조 문의', 'Start a project', '咨询开发·制造'],
  login: ['로그인', 'Log in', '登录'],
  dashboard: ['대시보드로 이동', 'Go to dashboard', '前往控制台'],
};

export const hero = {
  badge: ['제품 개발 · 제조 전문 · 한국 본사 + 중국 동관 지사', 'Product development & manufacturing · Korea HQ + Dongguan branch', '产品开发与制造 · 韩国总部 + 中国东莞分公司'],
  h1a: ['개발부터 납품까지,', 'From development to delivery,', '从开发到交付，'],
  h1b: ['이지스가 만들어 드립니다.', 'AEGIS builds it for you.', '由 AEGIS 为您打造。'],
  body: [
    '한국과 중국의 개발팀이 함께 설계하고, 중국 현지에서 시제품·금형·양산·QC까지 직접 관리합니다. 이미 완성된 제품이라면 그대로 양산만 맡기셔도 됩니다.',
    'Our development teams in Korea and China design together, then manage prototypes, tooling, mass production and QC ourselves on the ground in China. Already have a finished product? Hand us just the mass production.',
    '韩国与中国的开发团队共同设计，并在中国当地亲自管理样机、模具、量产与 QC。已有成品的，也可以只委托量产。',
  ],
  cta1: ['개발·제조 문의하기', 'Start a project', '咨询开发·制造'],
  cta2: ['스케치로 시안 받아보기', 'Try it: sketch to design', '用草图体验设计方案'],
  note: [
    '문의 접수 시 AEGIS Cloud 계정이 발급되어 견적 · QC · 물류 현황을 직접 확인할 수 있습니다.',
    'Submit a request and we issue an AEGIS Cloud account to track quotes, QC and shipping.',
    '提交询价后将开通 AEGIS Cloud 账号，可实时查看报价、QC 与物流。',
  ],
};

export const supply = {
  title: ['SUPPLY STRUCTURE', 'SUPPLY STRUCTURE', '供应结构'],
  koreaLabel: ['KOREA', 'KOREA', '韩国'],
  korea: ['고객사', 'Your company', '贵公司'],
  aegisLabel: ['KOREA HQ + DONGGUAN BRANCH', 'KOREA HQ + DONGGUAN BRANCH', '韩国总部 + 东莞分公司'],
  aegisDesc: ['공동 개발 · 시제품 · 금형 · 양산 관리 · QC · 배송', 'Co-development · prototypes · tooling · production control · QC · shipping', '联合开发 · 样机 · 模具 · 量产管理 · QC · 运输'],
  removed: ['공장을 표방하는 온라인 유통사', 'Trading companies posing as factories', '冒充工厂的贸易商'],
  removedTag: ['제거', 'REMOVED', '已去除'],
  chinaLabel: ['CHINA', 'CHINA', '中国'],
  china: ['직접 관리하는 협력 공장', 'Partner factories we manage', '直接管控的合作工厂'],
};

export const stats = [
  { value: '1,200', unit: '+', label: ['누적 프로젝트', 'Projects delivered', '累计项目数'] },
  { value: '380', unit: '+', label: ['검증 공장', 'Verified factories', '已验证工厂数'] },
  { value: '99.3', unit: '%', label: ['납기 준수율', 'On-time delivery', '交期达成率'] },
  { value: '32', unit: ['일', 'd', '天'], label: ['평균 리드타임', 'Avg. lead time', '平均交期'] },
];

export const process = {
  eyebrow: '04 — PROCESS',
  h2: ['아이디어부터 양산까지, 한 팀이 끝까지', 'From idea to mass production, one team all the way', '从创意到量产，一个团队负责到底'],
  sub: ['각 단계는 AEGIS Cloud 계정에 기록되어, 지금 어디까지 왔는지 항상 확인할 수 있습니다.', 'Each step is logged in your AEGIS Cloud account, so you always know where the project stands.', '每个环节都记录在您的 AEGIS Cloud 账号中，随时掌握项目进度。'],
  phases: { dev: ['개발', 'DEVELOP', '开发'], prod: ['양산', 'PRODUCE', '量产'] },
  existing: {
    t: ['이미 완성된 제품이 있나요?', 'Already have a finished product?', '已有成品？'],
    d: [
      '도면·샘플·기존 제품이 있다면 개발 단계를 건너뛰고 STEP 04부터 바로 양산을 맡기시면 됩니다. 공장 선정부터 생산 관리, 출고 전 검수까지 AEGIS가 공장을 직접 관리해 양산에 문제가 없게 합니다.',
      'If you have drawings, a sample or an existing product, skip development and start mass production from STEP 04. From factory selection to production control and pre-shipment inspection, AEGIS manages the factory directly so production runs without problems.',
      '如有图纸、样品或现有产品，可跳过开发阶段，从 STEP 04 直接委托量产。从工厂选定、生产管理到出货前检验，AEGIS 直接管控工厂，确保量产顺利无误。',
    ],
  },
  steps: [
    { phase: 'dev', t: ['문의 · 요구사항 정리', 'Inquiry & requirements', '咨询与需求整理'], d: ['아이디어 한 문장, 스케치, 도면 어느 단계든 괜찮습니다. 용도 · 사양 · 수량 · 목표 단가를 함께 정리합니다.', 'A one-line idea, a sketch or a full drawing — any stage works. We define use, spec, quantity and target price with you.', '一句话创意、草图或完整图纸，任何阶段都可以。我们与您共同确定用途、规格、数量与目标价格。'] },
    { phase: 'dev', t: ['컨셉 · 설계', 'Concept & design', '概念与设计'], d: ['한국과 중국 개발팀이 함께 외형 · 기구 · 회로를 설계합니다. 처음부터 금형과 공정을 고려해 양산에 맞는 구조로 잡습니다.', 'Our Korea and China teams design the exterior, mechanics and circuits together, planning for tooling and process from the start so the design suits mass production.', '韩国与中国开发团队共同设计外观、结构与电路，从一开始就考虑模具与工艺，形成适合量产的结构。'] },
    { phase: 'dev', t: ['시제품 · 시험', 'Prototype & testing', '样机与测试'], d: ['중국 현지에서 시제품을 만들어 시험하고, 결과를 버전마다 기록해 다음 시제품에 반영합니다.', 'We build and test prototypes in China, log the results per version and feed them into the next round.', '在中国当地制作并测试样机，按版本记录结果并反映到下一版样机。'] },
    { phase: 'prod', t: ['공장 선정 · 원가 확정', 'Factory & cost', '选定工厂与确定成本'], d: ['NNN을 체결한 협력 공장의 개발팀과 공정 · 단가를 맞추고, 여러 공장을 비교해 한국 도착 원가까지 정리한 견적을 드립니다.', 'We align process and price with the engineering teams of partner factories under NNN, compare factories, and quote you the landed cost in Korea.', '与签署 NNN 的合作工厂开发团队对齐工艺与单价，多家比较后提供含韩国落地成本的报价。'] },
    { phase: 'prod', t: ['금형 · 양산 준비', 'Tooling & readiness', '模具与量产准备'], d: ['금형을 만들고 초도 샘플로 치수 · 외관을 확인합니다. 사양 · 검사 기준 · 불량 처리를 계약서로 확정한 뒤 라인을 엽니다.', 'Moulds are built and first-shot samples checked for dimensions and finish. Spec, inspection standard and defect handling are fixed in a contract before the line starts.', '制作模具并用首批样品确认尺寸与外观。规格、检验标准与不良处理以合同确定后再开线。'] },
    { phase: 'prod', t: ['양산 · QC', 'Mass production & QC', '量产与 QC'], d: ['현지 직원이 공장 생산을 직접 관리하고, 생산 중 · 출하 전 검사 결과를 사진 · 영상 리포트로 공유합니다.', 'Our staff manage production at the plant and share in-line and pre-shipment inspection results as photo and video reports.', '本地员工直接管理工厂生产，并以照片与视频报告分享生产中及出货前的检验结果。'] },
    { phase: 'prod', t: ['배송 · 통관', 'Shipping & customs clearance', '运输与通关'], d: ['해상 · 항공 운송, 수출 서류, 한국 수입 통관과 관세까지 하나의 업무로 처리합니다.', 'Sea or air, export paperwork, Korean import clearance and duties — arranged by us as one job.', '海运或空运、出口单证、韩国进口清关与关税，均由我们统一处理。'] },
    { phase: 'prod', t: ['고객사 납품', 'Delivered to your site', '送达贵司现场'], d: ['국내 공장 · 창고까지 배송하고, A/S 요청도 같은 계정에서 처리합니다.', 'Domestic delivery to your factory or warehouse, with after-sales requests handled through the same account.', '国内配送至贵司工厂或仓库，售后同样通过该账号处理。'], highlight: true },
  ],
};

export const categories = {
  eyebrow: '07 — CATEGORIES',
  h2: ['우리가 다루는 품목', 'What we make', '我们承接的品类'],
  sub: ['기계설비부터 굿즈까지. 카테고리를 선택하면 대표 사례를 볼 수 있습니다.', 'Machinery to goods — pick a category to see representative work.', '从机械设备到周边商品，选择品类查看代表案例。'],
  footnote: ['목록에 없는 품목도 문의해 주세요. 대부분 광둥성에서 제작 가능합니다.', 'Not on the list? Send the drawing anyway — most items we have not listed are still made in Guangdong.', '未列出的品类也可咨询。广东省大多可以生产。'],
  tabs: [
    { id: 'all', label: ['전체', 'All', '全部'] },
    { id: 'machine', label: ['기계설비', 'Machinery', '机械设备'] },
    { id: 'precision', label: ['정밀가공', 'Precision parts', '精密加工'] },
    { id: 'electronics', label: ['전자 · 전기', 'Electronics', '电子电器'] },
    { id: 'health', label: ['뷰티 · 의료', 'Beauty & medical', '美容医疗'] },
    { id: 'living', label: ['리빙 · 공구', 'Living & tools', '家居工具'] },
    { id: 'goods', label: ['굿즈 · 조형', 'Goods & figures', '周边与造型物'] },
    { id: 'chem', label: ['생활화학 · 원자재', 'Household chemicals', '日化用品'] },
  ],
};

const TAG = {
  machine: ['기계설비', 'MACHINERY', '机械设备'],
  precision: ['정밀가공', 'PRECISION', '精密加工'],
  electronics: ['전자 · 전기', 'ELECTRONICS', '电子电器'],
  health: ['뷰티 · 의료', 'BEAUTY · MEDICAL', '美容医疗'],
  living: ['리빙 · 공구', 'LIVING · TOOLS', '家居工具'],
  goods: ['굿즈 · 조형', 'GOODS · FIGURES', '周边与造型物'],
  chem: ['생활화학', 'HOUSEHOLD', '日化用品'],
  raw: ['원자재', 'RAW MATERIALS', '原材料'],
};

// 카테고리 → 카드 태그 (엔티티 항목에도 동일하게 적용)
export const CATEGORY_TAG = { ...TAG, material: TAG.raw };

export const portfolio = [
  { cat: 'machine', tag: TAG.machine, t: ['산업기계', 'Industrial machinery', '工业机械'], d: ['도면 기반 생산라인 및 공정 설비 제작', 'Production lines and process equipment built to drawing.', '按图纸定制的生产线与工艺设备。'], image: '' },
  { cat: 'machine', tag: TAG.machine, t: ['식품기계 · 포장기계', 'Food & packaging machinery', '食品与包装机械'], d: ['충전 · 실링 · 라벨링 및 소량 식품 라인', 'Filling, sealing, labelling and small-batch food lines.', '灌装、封口、贴标及小批量食品线。'], image: '' },
  { cat: 'machine', tag: TAG.machine, t: ['소형 기계장비', 'Compact machines', '小型机械设备'], d: ['소규모 현장용 탁상형 · 전용 장비', 'Benchtop and single-purpose equipment for small floors.', '适用于小型车间的台式与专用设备。'], image: '' },
  { cat: 'precision', tag: TAG.precision, t: ['사출', 'Injection moulding', '注塑成型'], d: ['금형 제작, T0 샘플, 양산 사출', 'Mould fabrication, T0 sampling and mass moulding.', '模具制作、T0 试模与批量注塑。'], image: '' },
  { cat: 'precision', tag: TAG.precision, t: ['CNC', 'CNC machining', 'CNC 加工'], d: ['STEP 도면 기반 금속 · 플라스틱 절삭', 'Metal and plastic machining from STEP files.', '依据 STEP 文件进行金属与塑料加工。'], image: '' },
  { cat: 'precision', tag: TAG.precision, t: ['판금 · 용접 · 프레스', 'Sheet metal · welding · press', '钣金 · 焊接 · 冲压'], d: ['외함 · 프레임 · 프레스 부품, 지그 제작 포함', 'Enclosures, frames and stamped parts with jig setup.', '外壳、框架与冲压件，含治具制作。'], image: '' },
  { cat: 'electronics', tag: TAG.electronics, t: ['소형전자기기 · 전자제품', 'Small electronics', '小型电子产品'], d: ['PCBA, 펌웨어 인계, 광둥성 현지 조립', 'PCBA, firmware handover and assembly in Guangdong.', 'PCBA、固件交接与广东省本地组装。'], image: '' },
  { cat: 'electronics', tag: TAG.electronics, t: ['소형가전 · 가전', 'Small home appliances', '小家电'], d: ['KC 인증 지원 및 220V 사양 전환', 'KC certification support and 220V spec conversion.', '支持 KC 认证及 220V 规格转换。'], image: '' },
  { cat: 'electronics', tag: TAG.electronics, t: ['전자부품 · 배터리 · 자석', 'Components · batteries · magnets', '电子元件 · 电池 · 磁铁'], d: ['대량 소싱, MSDS 및 운송 서류 처리', 'Bulk sourcing with MSDS and transport documentation.', '批量采购，含 MSDS 与运输单证。'], image: '' },
  { cat: 'health', tag: TAG.health, t: ['뷰티디바이스', 'Beauty devices', '美容仪器'], d: ['LED · EMS · RF 기기, 금형 및 브랜딩 포함', 'LED, EMS and RF devices with tooling and branding.', 'LED、EMS、RF 设备，含模具与品牌定制。'], image: '' },
  { cat: 'health', tag: TAG.health, t: ['의료기기', 'Medical devices', '医疗器械'], d: ['필요 등급 인증 보유 공장 선별', 'Factories screened for the certifications your class requires.', '按照贵司等级所需认证筛选工厂。'], image: '' },
  { cat: 'health', tag: TAG.health, t: ['화장품용기', 'Cosmetic containers', '化妆品容器'], d: ['펌프 · 튜브 · 에어리스 용기, 후가공 포함', 'Pumps, tubes and airless bottles with custom decoration.', '泵头、软管、真空瓶及定制装饰。'], image: '' },
  { cat: 'living', tag: TAG.living, t: ['가구', 'Furniture', '家具'], d: ['금속 · 목재 가구, 컨테이너 적재용 KD 포장', 'Metal and wood furniture, knock-down packing for container fit.', '金属与木制家具，拆装包装以适配集装箱。'], image: '' },
  { cat: 'living', tag: TAG.living, t: ['공구 · 부속품', 'Tools & accessories', '工具与配件'], d: ['수공구 · 지그 · 교체 부품 소량 생산', 'Hand tools, jigs and replacement parts in small runs.', '手动工具、治具与备件小批量生产。'], image: '' },
  { cat: 'goods', tag: TAG.goods, t: ['굿즈 · 캐릭터 · 인형', 'Character goods & plush', '角色周边与毛绒玩具'], d: ['NNN 하에 IP 보호 생산, 색상 교정 진행', 'IP-safe production under NNN, with colour-proof rounds.', 'NNN 保护下的 IP 安全生产，含打色样。'], image: '' },
  { cat: 'goods', tag: TAG.goods, t: ['조형물 · 디스플레이', 'Sculptures & displays', '造型物与展示道具'], d: ['대형 FRP · 레진 제작, 해상운송용 목상자 포장', 'Large-format FRP and resin pieces, crated for sea freight.', '大型 FRP 与树脂制品，木箱海运包装。'], image: '' },
  { cat: 'chem', tag: TAG.chem, t: ['세제 · 청소용품', 'Detergents & cleaning', '洗涤剂与清洁用品'], d: ['OEM 충전 및 국내 자가검사 서류 지원', 'OEM filling with self-declaration paperwork for Korea.', 'OEM 灌装，配套韩国自我标识申报文件。'], image: '' },
  { cat: 'chem', tag: TAG.raw, t: ['원자재', 'Raw materials', '原材料'], d: ['수지 · 금속 소재 · 필름, 등급 및 로트 단위 소싱', 'Resin, metal stock and film sourced by grade and lot.', '按等级与批次采购树脂、金属材料与薄膜。'], image: '' },
];

export const trust = {
  eyebrow: '08 — SECURITY & CONTRACT',
  h2: ['도면은 유출되지 않습니다', 'Your drawings do not leave the room', '您的图纸不会外流'],
  cards: [
    { t: ['NNN 계약 선행', 'NNN agreement, always first', 'NNN 协议，始终优先'], d: ['비공개 · 비사용 · 우회금지. 도면이나 샘플을 공유하기 전, 협력하는 모든 공장과 체결합니다.', 'Non-disclosure, non-use, non-circumvention — signed with every partner factory before drawings or samples are shared.', '不披露、不使用、不规避 —— 在共享图纸或样品之前，与每一家合作工厂签署。'] },
    { t: ['계약서 작성 후 양산', 'Contract before mass production', '量产前签订合同'], d: ['사양 · 단가 · 납기 · 검사 기준 · 불량 처리를 문서로 확정한 뒤 라인을 돌립니다.', 'Spec, unit price, schedule, inspection standard and defect handling are fixed in writing before the line starts.', '规格、单价、交期、检验标准与不良处理，在开线前以书面固定。'] },
    { t: ['한국 본사 단일 창구', 'One counterpart in Korea', '韩国单一对接窗口'], d: ['모든 업무는 한국 본사에서 진행합니다. 계약 · 정산 · 기록이 국내 조건 아래 남습니다.', 'All business runs through the Korean head office — contract, settlement and records under Korean terms.', '所有业务通过韩国总部进行 —— 合同、结算与记录均依韩国条款。'] },
  ],
};

export const contact = {
  eyebrow: '09 — GET STARTED',
  h2: ['만들고 싶은 것을 알려주세요', 'Send us what you want made', '告诉我们您想生产什么'],
  body: ['아이디어 한 문장부터 완성된 제품까지, 어느 단계든 시작할 수 있습니다. 영업일 기준 1일 이내 회신드리며, 견적 · QC 리포트 · 물류 현황을 한곳에서 보는 AEGIS Cloud 계정을 발급해 드립니다.', 'From a one-line idea to a finished product, you can start at any stage. We reply within one business day, and open an AEGIS Cloud account where your quote, QC reports and shipping status live in one place.', '从一句话的创意到已完成的产品，任何阶段都可以开始。我们将在一个工作日内回复，并开通 AEGIS Cloud 账号，报价、QC 报告与物流状态集中可见。'],
  short: ['아이디어 한 문장이나 사진 한 장이면 됩니다. 영업일 기준 1일 안에 답변드리고, 필요한 내용은 담당자가 여쭤봅니다.', 'One line or one photo is enough. We reply within one business day and ask for anything else we need.', '一句话或一张照片就够了。我们将在一个工作日内回复，所需信息由负责人向您确认。'],
  hqLabel: ['한국 본사', 'KOREA HQ', '韩国总部'],
  hq: ['제품 기획 · 설계 · 계약 · 정산 · 고객 지원', 'Planning, design, contracts, settlement and support', '产品策划、设计、合同、结算与支持'],
  szLabel: ['중국 동관 지사', 'DONGGUAN BRANCH, CHINA', '中国东莞分公司'],
  sz: ['현지 개발 · 시제품 · 양산 관리 · QC · 출하', 'Local development, prototypes, production control, QC, shipping', '本地开发、样机、量产管理、QC、出货'],
};

export const form = {
  company: ['회사명', 'Company', '公司名称'],
  companyPh: ['예) 주식회사 이지스', 'e.g. AEGIS Co., Ltd.', '例：AEGIS 有限公司'],
  name: ['담당자명', 'Contact name', '联系人'],
  namePh: ['이름', 'Full name', '姓名'],
  phone: ['연락처', 'Phone', '联系电话'],
  phonePh: ['010-0000-0000', '010-0000-0000', '010-0000-0000'],
  email: ['이메일', 'Email', '邮箱'],
  emailPh: ['you@company.com', 'you@company.com', 'you@company.com'],
  category: ['품목 카테고리', 'Category', '品类'],
  quantity: ['발주 예정 수량', 'Order quantity', '订购数量'],
  quantityPh: ['예) 500개 / 2대', 'e.g. 500 pcs / 2 units', '例：500 个 / 2 台'],
  price: ['희망 단가', 'Target unit price', '目标单价'],
  pricePh: ['선택 입력', 'Optional', '可不填'],
  detail: ['어떤 제품을 만들고 싶으신가요?', 'What do you want made?', '想要生产什么？'],
  detailPh: ['사양, 재질, 참고 링크, 희망 납기 등 알고 계신 내용을 적어주세요.', 'Specs, materials, reference links, deadline — anything you already know.', '规格、材质、参考链接、交期 —— 已知信息均可填写。'],
  attach: ['도면 · 사진 첨부', 'Attach drawings or photos', '上传图纸或照片'],
  attachSub: ['STEP, DWG, PDF, JPG · 업로드 시점부터 NNN 적용', 'STEP, DWG, PDF, JPG · NNN applies from the moment you upload', 'STEP、DWG、PDF、JPG · 上传即适用 NNN'],
  submit: ['견적 요청하고 AEGIS Cloud 계정 받기', 'Request a quote & get an AEGIS Cloud account', '索取报价并开通 AEGIS Cloud 账号'],
  sending: ['전송 중...', 'Sending...', '发送中...'],
  consent: ['제출 시 위 정보가 견적 목적에 한해 처리되는 것에 동의하게 됩니다.', 'By submitting you agree to our handling of the information above for quotation purposes only.', '提交即表示同意上述信息仅用于报价用途。'],
  doneTitle: ['문의가 접수되었습니다', 'Your request has been received', '询价已提交'],
  doneBody: ['영업일 기준 1일 이내에 담당자가 회신드립니다. AEGIS Cloud 계정 발급 안내는 입력하신 이메일로 보내드립니다.', 'We will reply within one business day. Account instructions will be sent to the email you provided.', '我们将在一个工作日内回复。账号开通指引将发送至您填写的邮箱。'],
  again: ['다시 문의하기', 'Send another request', '再次咨询'],
  error: ['전송에 실패했습니다. 잠시 후 다시 시도해 주세요.', 'Something went wrong. Please try again shortly.', '发送失败，请稍后重试。'],
  tooMany: ['같은 이메일로 최근에 접수된 문의가 있습니다. 잠시 후 다시 시도해 주세요.', 'A request from this email was received recently. Please try again later.', '该邮箱近期已提交过询价，请稍后重试。'],
};

// 폼 카테고리 태그 — value 는 ManufacturingLead.categories enum (한국어 고정)
export const formTags = [
  { value: '기계설비', label: ['기계설비', 'Machinery', '机械设备'] },
  { value: '정밀가공', label: ['정밀가공', 'Precision parts', '精密加工'] },
  { value: '전자 · 전기', label: ['전자 · 전기', 'Electronics', '电子电器'] },
  { value: '뷰티 · 의료', label: ['뷰티 · 의료', 'Beauty · Medical', '美容医疗'] },
  { value: '리빙 · 공구', label: ['리빙 · 공구', 'Living · Tools', '家居工具'] },
  { value: '굿즈 · 조형', label: ['굿즈 · 조형', 'Goods · Figures', '周边造型'] },
  { value: '기타', label: ['기타', 'Other', '其他'] },
];

export const footer = {
  tagline: ['한국 본사 · 중국 동관 지사 · 제품 개발, 양산, QC, 배송 및 통관', 'Korea HQ · Dongguan branch · Product development, mass production, QC, shipping and customs', '韩国总部 · 东莞分公司 · 产品开发、量产、QC、运输与清关'],
  copyright: '© 2026 AEGIS',
  // 주소는 현지 표기 그대로 둔다 (본사는 한국어, 지사는 중국어). 라벨만 언어별로 바뀐다.
  addresses: [
    { label: ['한국 본사', 'Korea HQ', '韩国总部'], address: '서울특별시 마포구 양화로 147, 5층' },
    { label: ['한국 창고', 'Korea Warehouse', '韩国仓库'], address: '경기도 고양시 덕양구 향동로 217, KA807호' },
    { label: ['중국 동관 지사', 'Dongguan Branch, China', '中国东莞分公司'], address: '中国广东省东莞市塘厦镇迎宾大道21号卓越华堂时光3栋914室' },
  ],
};