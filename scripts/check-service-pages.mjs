// 서비스 소개 페이지 검산: 글과 요금이 한 곳의 값과 같은지, 정적 HTML·사이트맵·llms.txt, 문의 접수(이름표·카드·메일)를 본다.
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { SERVICES } from '../src/lib/serviceContent.js';
import { SERVICE_LIST, serviceForGuide, servicePath, serviceSlugFromPath, serviceUrl } from '../src/lib/serviceList.js';
import { planCards, singles } from '../src/lib/pricingContent.js';
import * as S from '../base44/shared/viewerInquiry.ts';
import { sourceLabel } from '../src/components/leads/leadMeta.js';
import { articleHtml, factsHtml, llmsText, naverSitemap, serviceHtml } from './guide-pages.mjs';

// 이름과 주소
assert.equal(SERVICES.length, 5);
assert.deepEqual(S.SERVICE_NAMES, Object.fromEntries(SERVICE_LIST.map((s) => [s.slug, s.name])), '서비스 이름은 화면과 서버가 같아야 한다');
assert.deepEqual(['/services/china-oem.html', '/services/china-oem', '/services/china-oem/', '/services/none.html', '/services/', '/pricing'].map(serviceSlugFromPath), ['china-oem', 'china-oem', 'china-oem', '', '', '']);
const app = await readFile('src/App.jsx', 'utf8');
assert.ok(app.includes('serviceSlugFromPath(location.pathname)') && !app.includes("from '@/lib/serviceContent'"), '긴 글은 첫 화면 파일에 넣지 않는다');
const sitemapFn = await readFile('base44/functions/guideSitemap/entry.ts', 'utf8');
for (const [g, slug] of [[{ slug: 'china-cnc-sheet-metal-parts' }, 'cnc-sheet-metal'], [{ slug: 'china-mold-quote-compare', category: 'MOQ·견적' }, 'injection-mold'], [{ slug: 'x', category: 'QC·불량' }, 'factory-inspection'], [{ slug: 'kc-x', category: 'KC인증' }, 'electronics-odm'], [{ slug: 'oem-payment-terms', category: '물류·통관' }, 'china-oem'], [{}, 'china-oem']]) assert.equal(serviceForGuide(g).slug, slug);

// 글: 제목·설명 길이, 질문·답, 요금은 요금표에 있는 금액만
const prices = new Set([...singles.map((r) => r[3][0]), planCards[0].price[0]]);
const shell = await readFile('index.html', 'utf8');
for (const s of SERVICES) {
  assert.ok(s.name && s.h1.length === 2 && s.title.length <= 60 && s.description.length >= 60 && s.description.length <= 110, `${s.slug} 제목·설명 길이`);
  assert.ok(s.faq.length >= 5 && s.scope.length >= 4 && s.facts.length === 4 && s.steps.length === 4 && s.guides.length === 4, s.slug);
  assert.ok(s.tables.every((t) => t.rows.every((r) => r.length === t.head.length)), `${s.slug} 표의 칸 수`);
  assert.ok(s.lead.startsWith('이지스(AEGIS Trade)는'), `${s.slug} 첫 문장에 회사 이름과 하는 일이 있어야 한다`);
  for (const m of JSON.stringify(s).matchAll(/(\d[\d,]*만원)/g)) assert.ok(prices.has(m[1]) || m[1] === '100만원', `${s.slug} 요금표에 없는 금액: ${m[1]}`);

  // 정적 HTML: 화면과 같은 글이 모두 들어 있고 구글·빙에도 보인다
  const html = serviceHtml(shell, s);
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  for (const t of [s.lead, s.h1.join(' '), ...s.scope.flat(), ...s.faq.flat(), ...s.fit, ...s.steps.flat(), ...s.tables.flatMap((x) => [x.title, ...x.rows.flat()])]) assert.ok(html.includes(esc(t)), `${s.slug} 정적 HTML 에 없는 글: ${t}`);
  assert.ok(html.includes(`<link rel="canonical" href="${serviceUrl(s.slug)}" />`) && !html.includes('googlebot'), s.slug);
  const ld = JSON.parse(html.match(/data-guide-ld="1">([\s\S]*?)<\/script>/)[1])['@graph'];
  assert.deepEqual(ld.map((x) => x['@type']), ['Service', 'BreadcrumbList', 'FAQPage']);
  assert.equal(ld[2].mainEntity.length, s.faq.length);
  await access(`public/services/og-${s.slug}.jpg`); await access(`public${s.image.src}`);
  assert.ok(html.includes(`/services/og-${s.slug}.jpg`));
  assert.ok(SERVICE_LIST.filter((x) => x.slug !== s.slug).every((x) => html.includes(`href="${servicePath(x.slug)}"`)));
  assert.ok(sitemapFn.includes(`'${servicePath(s.slug)}'`) && naverSitemap([]).includes(serviceUrl(s.slug)) && llmsText('# x', []).includes(serviceUrl(s.slug)) && factsHtml([]).includes(servicePath(s.slug)), `${s.slug} 사이트맵·안내 글`);
}
const g = { slug: 'injection-t1-trial-inspection', title: 'T1', body_markdown: '본문', category: '금형·사출' };
assert.ok(articleHtml(shell, g).includes('href="/services/injection-mold.html"'), '가이드 글에서 맞는 서비스로 연결한다');

// 문의 접수
globalThis.__db = { Tenant: [{ id: 't1', is_hq: true, master_email: 'boss@aegis.example' }], User: [], TaskCard: [], Notification: [], ProjectAuditLog: [], OperationSetting: [], CardAttachment: [], ManufacturingLead: [], PublicMailLog: [], GuideArticle: [] };
globalThis.__emails = [];
const { default: submit, inquiryReceivedEmail } = await import('../base44/functions/submitInquiry/entry.ts');
const call = async (body) => { const r = await submit(new Request('https://x', { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9' }, body: JSON.stringify(body) })); return { status: r.status, data: await r.json() }; };
const db = globalThis.__db;
const ok = { form: 'service_page', service: 'injection-mold', privacy: true, company: '예시상사', contact_name: '김예시', phone: '010-0000-0000', email: 'a@example.com', detail: 'ABS 케이스 2종', inquiry_type: 'monthly', utm_source: 'naver' };
assert.equal((await call({ ...ok, privacy: false })).data.code, 'privacy');
assert.equal((await call({ ...ok, website: 'x' })).data.code, 'bot');
assert.equal(db.ManufacturingLead.length, 0);
assert.equal((await call(ok)).status, 200, '수량은 없어도 된다');
const [lead] = db.ManufacturingLead;
assert.deepEqual([lead.source, lead.inquiry_type, lead.utm_source], ['service_page', 'turnkey', 'naver']);
assert.ok(lead.detail.startsWith('[중국 금형·사출 제작 페이지에서 보낸 문의]') && lead.detail.includes('ABS 케이스 2종'));
assert.equal(lead.viewer_inquiry.consent_text, S.VIEWER_CONSENT);
assert.ok(db.TaskCard[0].title.startsWith('[중국 금형·사출 제작] 예시상사') && db.TaskCard[0].hq_requirements.includes('문의 유형: 중국 금형·사출 제작 문의'));
assert.equal((await call({ ...ok, email: 'b@example.com', service: 'factory-inspection' })).status, 200);
assert.equal(db.ManufacturingLead[1].inquiry_type, 'sourcing', '실사·검수는 단건 상품 문의다');
assert.equal((await call({ ...ok, email: 'c@example.com', service: 'constructor' })).status, 200);
assert.ok(db.TaskCard[2].title.startsWith('[서비스 문의]') && !db.ManufacturingLead[2].detail.includes('constructor'), '모르는 서비스 이름은 적지 않는다');
assert.equal(sourceLabel(lead), '서비스 페이지');
const d = { company: '예시상사', typeLabel: '중국 공장 실사·검수 대행 문의', categories: [], quantity: '', attachments: 0 };
const mail = inquiryReceivedEmail('ko', { ...d, inspection: true });
assert.ok(mail.includes('실사·검수 문의를 받았습니다') && !mail.includes('맞는 공장을 찾아'));
assert.ok(inquiryReceivedEmail('ko', d).includes('맞는 공장을 찾아'));
console.log('서비스 소개 페이지 검산 통과');
