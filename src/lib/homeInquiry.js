// 홈 첫 문의(세 칸)의 글과 규칙. 연락처 읽기와 동의 문구는 서버(base44/shared/viewerInquiry.ts)와 같아야 한다 (check:home-inquiry 가 비교). [ko, en, zh]
export const HOME_SOURCE = 'home_short';
export const CONTACT_EMAIL = 'lee@aegistrade.biz'; // 소개서와 고객 지원 화면에 이미 공개한 주소
export const INQUIRY_PATH = '/inquiry'; // 자세히 적는 양식
export const PRIVACY_PATH = '/privacy';

export const HOME_CONSENT = [
  '(주)이지스는 제조 문의 상담과 견적 안내를 위해 이름, 이메일 또는 전화번호, 문의 내용과 첨부한 파일을 수집합니다. 문의한 날부터 2년 동안 보관한 뒤 파기하며, 동의를 철회하면 바로 파기합니다. 거래로 이어진 문의는 계약과 법령에 따라 보관합니다. 동의를 거부할 수 있으나, 거부하면 문의를 접수할 수 없습니다.',
  'AEGIS CO., LTD. collects your name, email or phone number, your message and any files you attach, to answer your manufacturing request and prepare a quote. We keep them for two years from the day you write and then delete them, or delete them right away if you withdraw consent. Requests that become orders are kept as the contract and the law require. You may refuse, but we then cannot accept the request.',
  'AEGIS CO., LTD. 为答复制造咨询并提供报价，收集您的姓名、邮箱或电话、咨询内容及上传的文件。自咨询之日起保存两年后删除；如撤回同意，将立即删除。已形成交易的咨询依合同与法律规定保存。您可以拒绝同意，但我们将无法受理咨询。',
];

export const homeForm = {
  title: ['세 가지만 알려 주세요', 'Just three things', '只需填写三项'],
  name: ['이름', 'Name', '姓名'],
  namePh: ['홍길동', 'Full name', '您的姓名'],
  contact: ['이메일이나 전화번호', 'Email or phone', '邮箱或电话'],
  contactPh: ['편한 쪽 하나만', 'Whichever you prefer', '任选其一'],
  detail: ['무엇을 만드시나요?', 'What do you want made?', '想要生产什么？'],
  detailPh: ['예: 충전식 미니 가습기, 3,000개. 스케치만 있어요', 'e.g. a rechargeable mini humidifier, 3,000 pcs. Sketch only', '例：充电式迷你加湿器，3,000 个，只有草图'],
  attach: ['도면이나 사진 붙이기 (선택)', 'Attach drawings or photos (optional)', '上传图纸或照片（选填）'],
  attachMore: ['파일 더 붙이기', 'Add another file', '继续添加文件'],
  attachNote: ['받는 때부터 비밀유지 조건(NNN)으로 다룹니다', 'Handled under NNN terms from the moment we receive them', '自收到之时起按保密条款（NNN）处理'],
  remove: ['빼기', 'Remove', '移除'],
  consent: ['[필수] 개인정보 수집·이용에 동의합니다', '[Required] I agree to the collection and use of my information', '[必填] 同意收集与使用个人信息'],
  policy: ['개인정보 처리방침', 'Privacy policy (Korean)', '隐私政策（韩文）'],
  submit: ['문의 보내기', 'Send request', '提交咨询'],
  sending: ['보내는 중…', 'Sending…', '发送中…'],
  noFiles: ['파일 없이 문의만 보내기', 'Send without the files', '不带文件直接提交'],
  long: ['수량, 목표 단가까지 자세히 적기', 'Write a detailed request (quantity, target price)', '填写详细咨询（数量、目标单价）'],
  doneTitle: ['문의를 받았습니다', 'We received your request', '已收到您的咨询'],
  done: ['영업일 기준 1일 안에 담당자가 아래 연락처로 답변드립니다.', 'Our team will reply within one business day to the contact below.', '我们将在一个工作日内通过以下联系方式回复您。'],
  doneMail: ['더 보낼 도면이나 사진이 있으면 이 주소로 보내 주세요.', 'If you have more drawings or photos, send them to this address.', '如有更多图纸或照片，请发送至此邮箱。'],
  omitted: ['첨부하지 못한 파일', 'Files we could not attach', '未能上传的文件'],
  again: ['다른 문의 보내기', 'Send another request', '再次咨询'],
  type: ['상담 종류', 'Topic', '咨询类型'],
};

export const homeTopic = {
  monthly: ['제조팀 구독', 'Manufacturing team plan', '制造团队订阅'],
  sourcing: ['단건 상품', 'One-off service', '单次服务'],
  ENTERPRISE: ['엔터프라이즈', 'Enterprise', '企业版'],
};

export const homeError = {
  name: ['이름을 적어 주세요.', 'Please enter your name.', '请填写姓名。'],
  contact: ['이메일이나 전화번호를 정확히 적어 주세요.', 'Please enter a valid email or phone number.', '请填写正确的邮箱或电话。'],
  detail: ['무엇을 만드시는지 한 줄만 적어 주세요.', 'Please tell us in one line what you want made.', '请用一句话说明想生产什么。'],
  privacy: ['개인정보 수집·이용에 동의해야 보낼 수 있습니다.', 'Please agree to the collection of your information to send this.', '需同意收集与使用个人信息才能提交。'],
  bot: ['자동 입력으로 보여 접수하지 못했습니다. 새로고침한 뒤 직접 적어 주세요.', 'This looked like an automated entry. Please refresh and type it in yourself.', '系统判断为自动填写，请刷新后手动填写。'],
  limit_day: ['오늘 보낼 수 있는 문의 수를 넘었습니다. 이메일로 보내 주세요.', 'You have reached today’s limit. Please email us instead.', '已超过今日可提交次数，请改用邮箱联系。'],
  tooMany: ['방금 같은 연락처로 문의를 보내셨습니다. 10분 뒤에 다시 보내거나 이메일로 보내 주세요.', 'A request with this contact was sent just now. Try again in 10 minutes or email us.', '该联系方式刚刚提交过咨询，请 10 分钟后再试或发送邮件。'],
  fail: ['문의를 보내지 못했습니다. 잠시 뒤 다시 시도하거나 이메일로 보내 주세요.', 'We could not send your request. Try again shortly or email us.', '发送失败，请稍后重试或发送邮件。'],
};

export const mailText = {
  title: ['이메일로 보내셔도 됩니다', 'Prefer email?', '也可以发送邮件'],
  body: ['도면, 사진, 견적서를 붙여 보내 주시면 같은 담당자가 답변드립니다.', 'Attach your drawings, photos or quotes and the same team will reply.', '附上图纸、照片或报价单，由同一团队回复。'],
  copy: ['주소 복사', 'Copy address', '复制邮箱'],
  copied: ['복사했습니다', 'Copied', '已复制'],
  subject: ['제조 문의', 'Manufacturing request', '制造咨询'],
};

const clip = (v, max) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);

/** 한 칸에 적은 연락처를 이메일이나 전화번호로 읽는다. 둘 다 아니면 null */
export function parseContact(value) {
  const v = clip(value, 200);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { email: v.toLowerCase(), phone: '' };
  const digits = v.replace(/\D/g, '');
  if (/^\+?[\d\s().-]+$/.test(v) && digits.length >= 8 && digits.length <= 15) return { email: '', phone: v.slice(0, 50) };
  return null;
}

/** 보내기 전에 빠진 칸 하나를 고른다. 모두 맞으면 '' */
export function missingField(v, privacy) {
  if (!clip(v.contact_name, 100)) return 'name';
  if (!parseContact(v.contact)) return 'contact';
  if (!clip(v.detail, 5000)) return 'detail';
  return privacy ? '' : 'privacy';
}
