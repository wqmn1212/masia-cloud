// 회사 정보와 자주 묻는 질문. 회사소개 화면(/about), 모든 페이지 HTML 의 정적 글, llms.txt 가 같은 글을 쓴다.
// 홈·회사소개·요금 화면에 이미 공개한 내용만 적는다. 근거가 없는 실적 숫자는 넣지 않는다. 금액은 pricingContent.js 와 같아야 한다 (check:guide-pages 가 대조).
const T = (ko, en, zh) => [ko, en, zh];

export const FACTS_LEAD = '이지스(AEGIS Trade)는 한국 본사와 중국 동관 지사의 개발 인력이 함께 제품을 설계하고, 중국 현지에서 시제품·금형·양산·출고 전 검수·배송·통관까지 관리하는 제품 개발·제조 회사(OEM·ODM)입니다.';

export const FACTS = [
  ['한국 법인', '(주)이지스'],
  ['중국 법인', 'DONGGUAN AEGIS TRADE CO., LTD.'],
  ['활동 지역', '중국 광둥성 전역(선전, 동관, 광저우, 포산, 중산)'],
  ['상담 언어', '한국어'],
  ['문의', '홈페이지 문의 양식 또는 이메일 lee@aegistrade.biz'],
  ['서비스', '제품 개발(ODM), OEM 생산, 시제품, 금형, 양산 관리, 공장 실사, 출고 전 검수, 견적 검증, 배송·통관, 제조팀 구독'],
  ['만드는 품목', '사출·CNC·판금 부품, 소형 가전, 전자제품, 화장품 용기, 산업 기계, 생활용품'],
];

export const FAQ_TITLE = T('자주 묻는 질문', 'Frequently asked questions', '常见问题');

export const COMPANY_FAQ = [
  {
    q: T('이지스(AEGIS Trade)는 어떤 회사인가요?', 'What does AEGIS Trade do?', 'AEGIS Trade 是什么公司？'),
    a: T(
      '한국 본사와 중국 동관 지사의 개발 인력이 함께 제품을 설계하고, 중국 현지에서 시제품·금형·양산·검수·배송까지 관리하는 제품 개발·제조 회사(OEM·ODM)입니다. 한국 법인은 (주)이지스, 중국 법인은 DONGGUAN AEGIS TRADE CO., LTD.입니다.',
      'We are a product development and manufacturing company (OEM/ODM). Developers at our Korea HQ and Dongguan branch design the product together, and we manage prototypes, tooling, mass production, inspection and shipping in China. The Korean entity is AEGIS CO., LTD. and the Chinese entity is DONGGUAN AEGIS TRADE CO., LTD.',
      '我们是产品开发与制造公司（OEM·ODM）。韩国总部与中国东莞分公司的开发人员共同设计产品，并在中国当地管理样机、模具、量产、检验与运输。韩国法人为 AEGIS CO., LTD.，中国法人为 DONGGUAN AEGIS TRADE CO., LTD.。',
    ),
  },
  {
    q: T('도면이나 사양서가 없어도 맡길 수 있나요?', 'Can we start without drawings or a spec sheet?', '没有图纸或规格书也可以委托吗？'),
    a: T(
      '가능합니다. 아이디어 한 문장이나 스케치만 있어도 용도, 사양, 수량, 목표 단가를 함께 정리하는 단계부터 시작합니다.',
      'Yes. A one-line idea or a sketch is enough. We start by defining the use, spec, quantity and target price with you.',
      '可以。只有一句话创意或草图也没关系，我们从共同整理用途、规格、数量与目标价格开始。',
    ),
  },
  {
    q: T('이미 완성된 제품의 양산만 맡길 수 있나요?', 'Can you handle mass production only?', '可以只委托已完成产品的量产吗？'),
    a: T(
      '가능합니다. 도면, 샘플, 기존 제품이 있으면 개발 단계를 건너뛰고 공장 선정과 원가 확정부터 진행합니다.',
      'Yes. If you have drawings, a sample or an existing product, we skip development and start with factory selection and costing.',
      '可以。如有图纸、样品或现有产品，可跳过开发阶段，直接从选定工厂与确定成本开始。',
    ),
  },
  {
    q: T('비용은 어떻게 정해지나요?', 'How is pricing set?', '费用如何确定？'),
    a: T(
      '제품 하나를 개발부터 납품까지 맡기는 턴키 납품은 제품별 납품가로 견적합니다. 중국 생산을 계속 맡기는 제조팀 구독은 월 150만원(라이트), 300만원(스탠다드), 500만원 이상(프로)이며 12개월 계약, 부가세 별도입니다.',
      'Turnkey delivery, from development to delivery of one product, is quoted as a delivered price per product. The manufacturing team plan for ongoing production in China is KRW 1.5M (Lite), KRW 3M (Standard) or KRW 5M+ (Pro) per month on a 12-month contract, VAT excluded.',
      '从开发到交付单个产品的交钥匙交付，按产品报交付价。持续托管在华生产的制造团队订阅为每月 150 万韩元（轻量版）、300 万韩元（标准版）、500 万韩元起（专业版），合同期 12 个月，不含增值税。',
    ),
  },
  {
    q: T('공장 실사나 검품만 한 번 맡길 수 있나요?', 'Can we order a single factory audit or inspection?', '可以只委托一次验厂或验货吗？'),
    a: T(
      '가능합니다. 공장 실사 1회 50만원, 출고 전 검품 1인·1일 40만원, 견적 검증 1건 30만원이며 부가세 별도입니다. 광둥성 밖 공장은 교통·숙박비를 실비로 더합니다.',
      'Yes. A factory audit is KRW 500K, a pre-shipment inspection is KRW 400K for one inspector for one day, and a quote review is KRW 300K, VAT excluded. Factories outside Guangdong add travel and lodging at cost.',
      '可以。验厂 1 次 50 万韩元，出货前验货 1 人 1 天 40 万韩元，报价核验 1 份 30 万韩元，均不含增值税。广东省外工厂另加交通住宿实费。',
    ),
  },
  {
    q: T('불량은 어떻게 막고 처리하나요?', 'How do you prevent and handle defects?', '如何预防和处理不良？'),
    a: T(
      '양산 전에 사양, 검사 기준, 불량 처리 방법을 계약서로 정합니다. 현지 직원이 생산 중과 출고 전에 검사하고, 결과를 사진·영상 보고서로 공유합니다.',
      'Spec, inspection standard and defect handling are fixed in a contract before production. Our local staff inspect during production and before shipment, and share the results as photo and video reports.',
      '量产前以合同确定规格、检验标准与不良处理方式。本地员工在生产中与出货前进行检验，并以照片与视频报告分享结果。',
    ),
  },
  {
    q: T('도면과 아이디어는 어떻게 보호하나요?', 'How are our drawings and ideas protected?', '如何保护图纸与创意？'),
    a: T(
      '비공개, 무단 사용 금지, 우회 거래 금지를 담은 NNN 계약을 맺은 협력 공장과 진행합니다.',
      'We work with partner factories under an NNN agreement covering non-disclosure, non-use and non-circumvention.',
      '我们与签署 NNN 协议（保密、禁止擅自使用、禁止绕过交易）的合作工厂开展工作。',
    ),
  },
  {
    q: T('어느 지역 공장과 일하고, 한국까지 얼마나 걸리나요?', 'Where are the factories, and how long is shipping to Korea?', '与哪些地区的工厂合作？到韩国需要多久？'),
    a: T(
      '선전, 동관, 광저우, 포산, 중산 등 광둥성 전역입니다. 선전에서 웨이하이까지 육로 1일, 웨이하이에서 인천까지 해운 1일이 걸리며 집하, 통관, 국내 배송 시간은 별도입니다.',
      'All across Guangdong, including Shenzhen, Dongguan, Guangzhou, Foshan and Zhongshan. Shenzhen to Weihai takes 1 day by land and Weihai to Incheon 1 day by sea. Pickup, customs clearance and domestic delivery take extra time.',
      '覆盖深圳、东莞、广州、佛山、中山等广东全省。深圳至威海陆运 1 天，威海至仁川海运 1 天，集货、清关与韩国国内配送时间另计。',
    ),
  },
];

// 정적 글에서 먼저 연결할 가이드 (공개된 글만 나온다)
export const FEATURED_GUIDES = [
  'china-oem-agency-how-to-choose', 'china-manufacturing-agency-fees', 'idea-to-product-manufacturing-steps', 'product-development-cost-timeline',
  'injection-mold-cost-korea-vs-china', 'korea-vs-china-manufacturing', 'china-factory-inspection-agency-cost', 'small-appliance-odm-development',
  'electronics-pcb-firmware-outsourcing', 'guangdong-factory-cities-guide', 'china-cnc-sheet-metal-parts', 'injection-mold-ownership-transfer',
  'manufacturing-terms-glossary', 'china-oem-vs-odm', 'china-factory-or-trading-company', 'kc-certification-type-check',
];

export const faqJsonLd = (pairs) => ({
  '@type': 'FAQPage',
  mainEntity: pairs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
});

// 회사소개 화면의 구조화 데이터 (langIndex: 0 한국어, 1 영어, 2 중국어)
export const companyJsonLd = (langIndex = 0) => ({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': 'https://aegistrade.biz/#organization',
      name: 'AEGIS Trade',
      alternateName: ['이지스', 'AEGIS'],
      legalName: '(주)이지스',
      url: 'https://aegistrade.biz',
      logo: 'https://media.base44.com/images/public/6a0c1b56a385588fbd4454f5/6d13f8d25_logo.png',
      description: FACTS_LEAD,
      address: { '@type': 'PostalAddress', addressCountry: 'KR', addressRegion: '서울특별시', addressLocality: '마포구', streetAddress: '양화로 147, 5층' },
      subOrganization: { '@type': 'Organization', name: 'DONGGUAN AEGIS TRADE CO., LTD.', address: { '@type': 'PostalAddress', addressCountry: 'CN', addressRegion: '广东省', addressLocality: '东莞市', streetAddress: '塘厦镇迎宾大道21号卓越华堂时光3栋914室' } },
      areaServed: ['KR', 'CN'],
      knowsAbout: ['중국 OEM·ODM 제조', '제품 개발', '사출 금형', '시제품 제작', '양산 관리', '출고 전 검수', '공장 실사'],
    },
    faqJsonLd(COMPANY_FAQ.map(({ q, a }) => [q[langIndex] || q[0], a[langIndex] || a[0]])),
  ],
});
