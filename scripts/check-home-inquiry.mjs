// 홈 첫 문의(세 칸) 검산: 화면과 서버의 규칙·동의 문구가 같은지, 이메일만·전화번호만으로 접수되는지, 하루 제한과 봇 막기,
// 예전 양식은 네 칸이 여전히 필수인지, 확인 메일은 이메일을 적은 사람에게만 가는지,
// 홈에 실제 제품이 있고 가상 사례가 없는지, 구역 순서·번호·금액이 맞는지, 자세히 적기·개인정보 처리방침 페이지와 연결.
// 실행: npm run check:home-inquiry
import assert from 'node:assert/strict';
import { access, readFile, stat } from 'node:fs/promises';
import * as H from '../src/lib/homeInquiry.js';
import * as S from '../base44/shared/viewerInquiry.ts';
import { LANDING_LANGS, portfolio } from '../src/lib/landingContent.js';
import { HOME_SECTIONS, homeEyebrow, homePicks } from '../src/lib/homeSections.js';
import { ways } from '../src/lib/landingTeamContent.js';
import { planCards, singles } from '../src/lib/pricingContent.js';
import { made } from '../src/lib/madeProducts.js';
import { PRIVACY_DATE, PRIVACY_SECTIONS } from '../src/lib/privacyContent.js';
import { retentionOver, sourceLabel } from '../src/components/leads/leadMeta.js';

// 화면과 서버가 같은 규칙을 쓴다
assert.equal(H.HOME_SOURCE, S.HOME_SOURCE);
LANDING_LANGS.forEach((l, i) => assert.equal(H.HOME_CONSENT[i], S.HOME_CONSENT[l], `${l} 동의 문구`));
for (const [v, want] of [
  ['Kim@Example.com', { email: 'kim@example.com', phone: '' }], [' 010-0000-0000 ', { email: '', phone: '010-0000-0000' }], ['+82 10 0000 0000', { email: '', phone: '+82 10 0000 0000' }],
  ['02) 000-0000', { email: '', phone: '02) 000-0000' }], ['1234', null], ['kim@', null], ['카톡 아이디', null], ['010-0000-0000 밤에만', null], ['', null], [undefined, null],
]) {
  assert.deepEqual(H.parseContact(v), want, `화면: ${v}`);
  assert.deepEqual(S.parseContact(v), want, `서버: ${v}`);
}
const full = { contact_name: '김예시', contact: 'a@example.com', detail: '미니 가습기 3,000개' };
assert.equal(H.missingField(full, true), '');
assert.equal(H.missingField(full, false), 'privacy');
for (const k of ['contact_name', 'contact', 'detail']) assert.equal(H.missingField({ ...full, [k]: ' ' }, true), k === 'contact_name' ? 'name' : k);
for (const o of [H.homeForm, H.homeError, H.homeTopic, H.mailText]) for (const [k, v] of Object.entries(o)) assert.ok(v.length === 3 && v.every(Boolean), `${k} 세 언어`);

// 접수
globalThis.__db = { Tenant: [{ id: 't1', is_hq: true, master_email: 'boss@aegis.example' }], User: [], TaskCard: [], Notification: [], ProjectAuditLog: [], OperationSetting: [], CardAttachment: [], ManufacturingLead: [], PublicMailLog: [], GuideArticle: [] };
globalThis.__emails = [];
const { default: submit } = await import('../base44/functions/submitInquiry/entry.ts');
const db = globalThis.__db;
const call = async (body, ip = '203.0.113.9') => { const r = await submit(new Request('https://x', { method: 'POST', headers: { 'cf-connecting-ip': ip }, body: JSON.stringify(body) })); return { status: r.status, data: await r.json() }; };
const ok = { ...full, form: H.HOME_SOURCE, privacy: true, lang: 'ko', utm_source: 'instagram', landing_path: '/' };
for (const [patch, code] of [[{ contact_name: '' }, 'name'], [{ contact: '1234' }, 'contact'], [{ detail: ' ' }, 'detail'], [{ privacy: false }, 'privacy'], [{ website: 'x' }, 'bot']]) {
  const r = await call({ ...ok, ...patch });
  assert.deepEqual([r.status, r.data.code], [400, code]);
  assert.ok(H.homeError[code], `${code} 안내 문구`);
}
assert.equal(db.ManufacturingLead.length, 0);

let r = await call({ ...ok, attachments: [{ name: '도면.pdf', type: 'application/pdf', data: btoa('pdf') }], omitted_files: ['큰파일.step (80MB)'] });
assert.equal(r.status, 200, JSON.stringify(r.data));
let lead = db.ManufacturingLead.at(-1);
assert.deepEqual([lead.source, lead.contact_name, lead.company, lead.email, lead.phone, lead.inquiry_type, lead.interest, lead.utm_source], ['home_short', '김예시', '김예시 (회사명 미기재)', 'a@example.com', '', 'turnkey', 'UNDECIDED', 'instagram']);
assert.ok(lead.detail.startsWith('미니 가습기 3,000개') && lead.detail.includes('큰파일.step'));
assert.equal(lead.attachments.length, 1);
assert.equal(lead.viewer_inquiry.consent_text, S.HOME_CONSENT.ko);
assert.ok(lead.viewer_inquiry.ip_hash && !JSON.stringify(lead).includes('203.0.113.9'), '접속 주소는 해시만 남긴다');
const days = (new Date(lead.viewer_inquiry.retention_until) - Date.now()) / 86400000;
assert.ok(days > 728 && days < 732, '2년 보관');
let card = db.TaskCard.at(-1);
assert.ok(card.title.startsWith('[홈 첫 문의] 김예시 ·') && card.hq_requirements.includes('담당자: 김예시 · a@example.com'));
assert.deepEqual(globalThis.__emails.map((m) => m.to), ['boss@aegis.example', 'a@example.com']);
assert.ok(globalThis.__emails[1].body.includes('이 이메일 주소로 회신') && !globalThis.__emails[1].body.includes('회사명'), '묻지 않은 회사명은 확인 메일에 적지 않는다');
assert.equal((await call(ok, '203.0.113.10')).status, 429, '같은 이메일 10분');

// 전화번호만: 접수는 되고 확인 메일은 보내지 않는다. 담당자 메일에는 전화하라고 적는다
globalThis.__emails.length = 0;
r = await call({ ...ok, contact: '010-0000-0000', lang: 'en' });
assert.equal(r.status, 200);
lead = db.ManufacturingLead.at(-1);
assert.deepEqual([lead.email, lead.phone, lead.viewer_inquiry.consent_text], ['', '010-0000-0000', S.HOME_CONSENT.en]);
assert.deepEqual(globalThis.__emails.map((m) => m.to), ['boss@aegis.example']);
assert.ok(globalThis.__emails[0].body.includes('전화번호만 남겼습니다') && globalThis.__emails[0].body.includes('010-0000-0000'));
assert.equal((await call({ ...ok, contact: '010-0000-0000' }, '203.0.113.11')).status, 429, '같은 전화번호 10분');

// 구독·엔터프라이즈 상담 종류를 이어받는다
await call({ ...ok, contact: 'b@example.com', inquiry_type: 'monthly', interest: 'ENTERPRISE' });
lead = db.ManufacturingLead.at(-1); card = db.TaskCard.at(-1);
assert.deepEqual([lead.inquiry_type, lead.interest, card.priority], ['monthly', 'ENTERPRISE', 'HIGH']);
// 같은 접속지는 하루 5건
for (const n of [4, 5]) assert.equal((await call({ ...ok, contact: `c${n}@example.com` })).status, 200);
r = await call({ ...ok, contact: 'c6@example.com' });
assert.deepEqual([r.status, r.data.code], [429, 'limit_day']);

// 예전 양식은 그대로 네 칸이 필수다
const long = { company: '예시상사', contact_name: '이예시', phone: '010-0000-0001', email: 'long@example.com' };
for (const k of Object.keys(long)) assert.equal((await call({ ...long, [k]: '' })).status, 400, `자세히 적기: ${k}`);
assert.equal((await call({ ...long, contact: 'x@example.com', email: 'x' })).status, 400, 'form 이 없으면 contact 칸을 보지 않는다');
assert.equal((await call({ ...long, form: 'service_page', privacy: true, phone: '' })).status, 400);
assert.equal((await call(long)).status, 200);
assert.deepEqual([db.ManufacturingLead.at(-1).source, db.ManufacturingLead.at(-1).company], ['landing', '예시상사']);

// 직원 화면
assert.equal(sourceLabel({ source: 'home_short' }), '홈 첫 문의');
const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
assert.deepEqual([retentionOver({ created_date: ago(740), status: 'new' }), retentionOver({ created_date: ago(700), status: 'new' }), retentionOver({ created_date: ago(740), status: 'converted' })], [true, false, false]);
const required = JSON.parse((await readFile('base44/entities/ManufacturingLead.jsonc', 'utf8'))).required;
assert.deepEqual(required, ['company', 'contact_name'], '이메일이나 전화번호 하나만 있어도 저장된다');

// 홈: 실제 제품이 있고 가상 사례와 긴 양식은 없다
const read = (p) => readFile(p, 'utf8');
const home = await read('src/pages/Landing.jsx');
assert.ok(!home.includes('DevCase'), '가상 사례는 /portfolio 에만 둔다');
assert.ok(home.includes('useHashTarget()'), '다른 페이지의 문의 버튼(/#contact)이 문의 구역으로 가야 한다');
assert.ok((await read('src/components/landing/CategorySection.jsx')).includes('made.photos.map'), '품목 구역에서 만든 제품을 먼저 보여 준다');
assert.ok((await read('src/components/landing/ContactSection.jsx')).includes('<ShortInquiryForm') && (await read('src/pages/PortfolioList.jsx')).includes('<DevCaseStudy'));
// 구역 순서와 번호: Landing.jsx 에 놓인 순서가 homeSections.js 와 같고, 구역마다 자기 번호를 쓴다
const PARTS = { category: 'CategorySection', fit: 'FitSection', capabilities: 'CapabilitySection', process: 'ProcessSection', 'cloud-features': 'CloudFeatureSection', value: 'ValueSection', brand: 'BrandSection', shipping: 'FastShippingSection', trust: 'TrustSection', team: 'TeamServiceSection', sketch: 'SketchTrySection', contact: 'ContactSection' };
assert.deepEqual([...home.matchAll(/^\s+<(\w+Section)\b/gm)].map((m) => m[1]), ['HeroSection', ...HOME_SECTIONS.map(([id]) => PARTS[id])]);
for (const [i, [id]] of HOME_SECTIONS.entries()) {
  const src = await read(`src/components/landing/${PARTS[id]}.jsx`);
  assert.ok(src.includes(`id="${id}"`) && src.includes(`homeEyebrow('${id}')`), `${id} 구역 주소와 번호`);
  assert.ok(homeEyebrow(id).startsWith(`${String(i + 1).padStart(2, '0')} — `));
}
// 품목 '전체' 탭은 여섯 가지. 서버에서 못 읽어도, 이름이 바뀌어도 여섯 가지가 나온다
for (const list of [portfolio, portfolio.map((p, i) => ({ ...p, slug: i ? `x${i}` : 'cosmetic-containers' }))]) {
  const picks = homePicks(list);
  assert.deepEqual([picks.length, new Set(picks).size, new Set(picks.map((p) => p.cat)).size], [6, 6, 6]);
}
assert.equal(homePicks(portfolio.slice(0, 2)).length, 2);
// 맡기는 방법 세 가지의 금액은 /pricing 과 같다
const won = (v) => Number(v.replace(/[^\d]/g, ''));
const single = singles.map((x) => won(x[3][0]));
assert.equal(ways.items[0].p[0], `건당 ${Math.min(...single)}만~${Math.max(...single)}만원`);
assert.equal(ways.items[2].p[0], `월 ${planCards[0].price[0]}부터`);
for (const m of ways.items) for (const k of ['k', 't', 'p', 'd']) assert.ok(m[k].length === 3 && m[k].every(Boolean));
// 홈에서 뺀 내용은 하위 페이지에 있다: 팀 구성·제공 범위·산출물 → /pricing, 광둥성 설명·지키는 네 가지 → /about
const [pricingPage, aboutPage] = [await read('src/pages/Pricing.jsx'), await read('src/pages/About.jsx')];
assert.ok(pricingPage.includes('<TeamRolesScope') && pricingPage.includes('<TeamDeliverables') && aboutPage.includes('guangdong.body') && aboutPage.includes('<BrandGuards'));
// 휴대폰에서 무겁지 않게: 품목 사진은 보일 때 받고, 물류 영상·지도는 작은 파일을 쓴다
assert.ok((await read('src/components/landing/PortfolioCard.jsx')).includes('loading="lazy"'));
for (const [f, kb] of [['shipping-route.mp4', 700], ['shipping-route.webp', 60], ['guangdong-map.webp', 60]]) assert.ok((await stat(`public/home/${f}`)).size < kb * 1024, `${f} 용량`);
for (const m of made.photos) { await access(`public${m.src}`); assert.ok((await stat(`public${m.src}`)).size < 200 * 1024, `${m.src} 용량`); }
for (const m of [...made.photos, ...made.texts]) for (const k of ['t', 'd']) assert.ok(m[k].length === 3 && m[k].every(Boolean));
// 카카오톡·전화 문의는 받지 않는다. 화면에는 이메일만 적는다
const shown = JSON.stringify([H.homeForm, H.mailText, made]);
assert.ok(!/카카오|카톡|KakaoTalk|\d{2,4}-\d{3,4}-\d{4}/i.test(shown));

// 자세히 적기, 개인정보 처리방침
const app = await read('src/App.jsx');
assert.ok(app.includes(`=== '${H.INQUIRY_PATH}'`) && app.includes(`=== '${H.PRIVACY_PATH}'`));
assert.ok((await read('src/pages/InquiryPage.jsx')).includes('<InquiryForm'));
const foot = await read('src/components/landing/LandingFooter.jsx');
assert.ok(foot.includes('PRIVACY_PATH') && foot.includes('CONTACT_EMAIL'));
const policy = JSON.stringify(PRIVACY_SECTIONS);
for (const w of ['보관 기간', '2년', '미국', '중국', '인공지능', '접속 주소', '1833-6972', '118', H.CONTACT_EMAIL, PRIVACY_DATE]) assert.ok(policy.includes(w), `처리방침: ${w}`);
assert.ok(!/확인 필요|TODO|OOO|\[.*?입력.*?\]/.test(policy), '빈칸이 남아 있으면 안 된다');
for (const s of PRIVACY_SECTIONS) for (const b of s.body) if (b.rows) assert.ok(b.rows.every((x) => x.length === b.head.length), s.h);
console.log('홈 첫 문의 검산 통과');
