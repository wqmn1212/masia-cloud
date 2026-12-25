// 계약서 표준 양식이 함께 쓰는 부품: 빈칸·날짜·조건표 줄·조항 줄·전자서명 조항·당사자 칸.
// 본문 표시: "# 제목" 가운데 큰 제목 · "## 제목" 소제목 · "| 항목 | 내용 |" 표 한 줄 · "[[다음 쪽]]" 쪽 나눔 · **굵은 글씨** (그리기: generateContractPDF.js)
export const BLANK = '________';
export const filled = (v) => !(v === undefined || v === null || String(v).trim() === '' || (Array.isArray(v) && !v.length));
export const val = (v) => (filled(v) ? String(v).trim() : BLANK);
export const num = (v) => (!filled(v) || !Number.isFinite(Number(v)) ? null : Number(v));
export const fmt = (v) => (num(v) === null ? BLANK : num(v).toLocaleString('en-US', { maximumFractionDigits: 4 }));
const ZH_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
export const zhNum = (n) => (n <= 10 ? ZH_NUM[n] : n < 20 ? `十${ZH_NUM[n - 10]}` : `${ZH_NUM[Math.floor(n / 10)]}十${n % 10 ? ZH_NUM[n % 10] : ''}`);
const ymd = (d) => { const [y, m, dd] = String(d || '').split('-'); return y && m && dd ? [y, Number(m), Number(dd)] : null; };
export const koDate = (d) => { const x = ymd(d); return x ? `${x[0]}년 ${x[1]}월 ${x[2]}일` : `${BLANK}년 __월 __일`; };
export const zhDate = (d) => { const x = ymd(d); return x ? `${x[0]}年${x[1]}月${x[2]}日` : `${BLANK}年__月__日`; };
export const biDate = (d) => `${koDate(d)} / ${zhDate(d)}`;

const cell = (v) => String(v ?? '').replace(/\|/g, '/').replace(/\s*\n\s*/g, ' · ').trim();
/** 표 한 줄 */
export const row = (...cells) => `| ${cells.map(cell).join(' | ')} |`;
/** 여러 줄로 적은 값: 첫 줄에만 이름을 두고 이어지는 줄은 이름 칸을 비운다 */
export const rows = (label, text) => {
  const ls = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  return ls.length ? ls.map((l, i) => row(i ? '' : label, l)) : [row(label, BLANK)];
};
/** 고르는 칸: [[값, 한국어, 중국어]] 에서 보여 줄 말 */
export const pick = (options, v, bi = true) => { const o = options.find((x) => x[0] === v); return o ? (bi && o[2] ? `${o[1]} / ${o[2]}` : o[1]) : BLANK; };
export const picks = (options, list, bi = true) => {
  const on = options.filter((o) => (Array.isArray(list) ? list : []).includes(o[0]));
  return on.length ? `${on.map((o) => o[1]).join(', ')}${bi ? ` / ${on.map((o) => o[2]).join('、')}` : ''}` : BLANK;
};

const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩';
// 한 조의 문장들 → 본문 줄. 항이 하나면 번호 없이, 여럿이면 ①②③. "(1) …" 은 그 아래 목록
function clauseLines(texts) {
  const main = texts.filter((t) => !/^\(\d\) /.test(t));
  let n = 0;
  return texts.map((t) => {
    const m = t.match(/^\((\d)\) (.*)$/);
    if (m) return `  ${m[1]}. ${m[2]}`;
    return main.length > 1 ? `${CIRCLED[n++]} ${t}` : t;
  });
}
/** 한 언어의 조항 전체. articles: [제목, [문장]] */
export function articleLines(articles, lang = 'ko') {
  const out = [];
  articles.forEach(([title, texts], i) => {
    out.push(lang === 'zh' ? `第${zhNum(i + 1)}条（${title}）` : `제${i + 1}조 (${title})`, ...clauseLines(texts), '');
  });
  return out;
}
/** 두 언어 조항 [한국어 제목, 중국어 제목, [[한, 중]]] 에서 한 언어만. '@이름' 자리는 slots 의 문장으로 바꾼다 */
export const pickLang = (articles, lang, slots = {}) => articles.map(([ko, zh, pairs]) => {
  const k = lang === 'zh' ? 1 : 0;
  return [k ? zh : ko, pairs.map((p) => (typeof p === 'string' ? slots[p] : p)[k])];
});

// 전자서명 조항. 서버는 한국어 제목 '제N조 (전자서명)' 이 있는지 확인한다 (signature.ts hasEsignClause)
export function esignArticle(parties, lang = 'ko') {
  const factory = parties.includes('FACTORY'), client = parties.includes('CLIENT');
  if (lang === 'zh') {
    return ['电子签名', [
      `本文件通过艾吉斯云（AEGIS Cloud）电子签名方式签订，各方同意电子签名与亲笔签名、签字盖章具有同等法律效力。`,
      '原件为签署完成时生成的电子文件（含电子签名确认书及审计记录页），各方各自下载并保存。',
      ...(client ? ['客户的签署人使用其公司账户登录，并通过账户邮箱收到的验证码完成身份确认后进行签署。'] : []),
      ...(factory ? ['制造方的签署人通过艾吉斯发送的链接及密码打开文件，并通过其电子邮箱收到的验证码完成身份确认后进行签署。',
        '艾吉斯要求时，制造方还应提供加盖公章的同内容纸质文件一份。纸质文件与电子文件为同一合同。'] : []),
    ]];
  }
  return ['전자서명', [
    '본 계약은 이지스 클라우드의 전자서명으로 체결하며, 각 당사자는 전자서명이 자필 서명이나 회사 도장을 찍은 것과 같은 효력을 갖는 데 동의한다.',
    '계약의 원본은 서명 완료 시 발급되는 전자문서(전자서명 확인서와 감사 추적 페이지 포함)로 하며, 각 당사자는 이를 내려받아 보관한다.',
    ...(client ? ['고객의 서명자는 고객사 계정으로 로그인하고 계정 이메일로 받은 인증번호로 본인 확인을 한 뒤 서명한다.'] : []),
    ...(factory ? ['제조사의 서명자는 이지스가 보낸 링크와 비밀번호로 계약서를 열고, 자기 이메일로 받은 인증번호로 본인 확인을 한 뒤 서명한다.',
      '이지스가 요청하면 제조사는 회사 도장을 찍은 같은 내용의 종이 문서도 1부 보낸다. 종이 문서와 전자문서는 같은 계약이다.'] : []),
  ]];
}

// ── 당사자 ──
export const AEGIS = {
  ko: 'DONGGUAN AEGIS TRADE CO., LTD', zh: '东莞艾吉斯商贸有限公司', code: '91441900MA54G6X2XX', email: 'lee@aegistrade.biz',
  address: 'Room 914, Building 3, Zhuoyue Huatang Shiguang, No. 21 Yingbin Avenue, Tangxia Town, Dongguan City, Guangdong Province, China, 523710',
  address_zh: '广东省东莞市塘厦镇迎宾大道21号卓越华堂时光3栋914室',
};
export const AEGIS_GROUP = { title: '이지스', party: '이지스', fields: [
  { key: 'aegis_rep', label: '대표자 (영업집조에 적힌 이름)', required: true },
  { key: 'aegis_contact', label: '연락 담당자 · 이메일', required: true },
] };
export const CLIENT_GROUP = (foreign = false) => ({ title: '고객', party: '고객', fields: [
  { key: 'client_name', label: '회사명', required: true },
  ...(foreign ? [{ key: 'client_name_en', label: '영문 회사명 (중국어본 표기)', required: true }] : []),
  { key: 'client_reg_no', label: '사업자등록번호', required: true },
  { key: 'client_rep', label: '대표자', required: true },
  { key: 'client_address', label: '주소', required: true, wide: true },
  ...(foreign ? [{ key: 'client_contact', label: '연락 담당자 · 이메일', required: true, wide: true }] : []),
] });
export const FACTORY_GROUP = { title: '제조사 (공장)', party: '제조사', fields: [
  { key: 'factory_name', label: '중국어 회사명 (영업집조와 같게)', required: true },
  { key: 'factory_code', label: '통일사회신용코드 (18자리)', required: true, check: (v) => (/^[0-9A-Z]{18}$/.test(String(v).trim()) ? '' : '통일사회신용코드 18자리') },
  { key: 'factory_rep', label: '법정대표자', required: true },
  { key: 'factory_contact', label: '연락 담당자 · 이메일', required: true },
  { key: 'factory_address', label: '중국어 주소', required: true, wide: true },
] };
export const partyDefaults = { aegis_rep: '', aegis_contact: AEGIS.email, client_name: '', client_name_en: '', client_reg_no: '', client_rep: '', client_address: '', client_contact: '', factory_name: '', factory_code: '', factory_rep: '', factory_contact: '', factory_address: '' };

/** 고객과만 맺는 계약: 앞 양식에 적은 공장 이름·주소가 남지 않게 공장 칸을 뺀다 */
export const clientOnlyDefaults = Object.fromEntries(Object.entries(partyDefaults).filter(([k]) => !k.startsWith('factory_')));

export const clientRowsKo = (f) => [row('고객', val(f.client_name)), row('사업자등록번호 · 대표자', `${val(f.client_reg_no)} · 대표자 ${val(f.client_rep)}`), row('고객 주소', val(f.client_address))];
export const aegisRowsKo = (f) => [row('이지스', `${AEGIS.ko} (${AEGIS.zh})`), row('통일사회신용코드 · 대표자', `${AEGIS.code} · 대표자 ${val(f.aegis_rep)}`), row('이지스 주소', AEGIS.address), row('이지스 연락', val(f.aegis_contact))];
export const clientRowsBi = (f) => [
  row('고객 / 客户', `${val(f.client_name)} (${val(f.client_name_en)})`), row('등록번호 · 대표자 / 注册号 · 代表人', `${val(f.client_reg_no)} · ${val(f.client_rep)}`),
  row('고객 주소 / 客户地址', val(f.client_address)), row('고객 연락 / 客户联系人', val(f.client_contact)),
];
export const aegisRowsBi = (f) => [
  row('이지스 / 艾吉斯', `${AEGIS.zh} (${AEGIS.ko})`), row('통일사회신용코드 / 统一社会信用代码', AEGIS.code), row('대표자 / 代表人', val(f.aegis_rep)),
  row('이지스 주소 / 艾吉斯地址', AEGIS.address_zh), row('이지스 연락 / 艾吉斯联系人', val(f.aegis_contact)),
];
export const factoryRowsBi = (f) => [
  row('제조사 / 制造方', val(f.factory_name)), row('통일사회신용코드 / 统一社会信用代码', val(f.factory_code)), row('법정대표자 / 法定代表人', val(f.factory_rep)),
  row('제조사 주소 / 制造方地址', val(f.factory_address)), row('제조사 연락 / 制造方联系人', val(f.factory_contact)),
];

// ── 서명란 (전자서명 완료본에서는 뒤에 붙는 확인서가 서명란을 대신한다)
export const signLines = (f, parties) => [
  ...(parties.includes('CLIENT') ? [`고객 ${val(f.client_name)} · 대표 ${val(f.client_rep)}                    (전자서명)`] : []),
  parties.includes('FACTORY') ? `이지스 / 艾吉斯 ${AEGIS.zh} · ${val(f.aegis_rep)}                    (전자서명)` : `이지스 ${AEGIS.ko} · 대표 ${val(f.aegis_rep)}                    (전자서명)`,
  ...(parties.includes('FACTORY') ? [`제조사 / 制造方 ${val(f.factory_name)} · ${val(f.factory_rep)}                    (전자서명)`] : []),
];

export const DISPUTES = [['SCIA', '선전국제중재원 중재', '深圳国际仲裁院仲裁'], ['COURT', '이지스 소재지 인민법원 소송', '艾吉斯所在地人民法院诉讼']];
export const WORKS = [['DEV', '개발', '开发'], ['MOLD', '금형', '模具'], ['MASS', '양산', '量产']];
export const has = (f, key, v) => (Array.isArray(f?.[key]) ? f[key] : []).includes(v);

/** 두 언어 계약서 한 벌: 제목 → 조건표 → 첫 언어 조항 → (다음 쪽) 둘째 언어 조항 → 별첨 → 서명란 */
export function bilingualBody({ title, table, articles, parties, slots = {}, annex = [], sign, first = 'zh' }) {
  const part = (lang) => [lang === 'zh' ? '# 中文文本' : '# 한국어본', '', ...articleLines([...pickLang(articles, lang, slots), esignArticle(parties, lang)], lang)];
  const second = first === 'zh' ? 'ko' : 'zh';
  return [title, '', ...table, '', '[[다음 쪽]]', ...part(first), '[[다음 쪽]]', ...part(second), ...(annex.length ? ['[[다음 쪽]]', ...annex, ''] : []), '## 서명 / 签署', ...sign].join('\n');
}
