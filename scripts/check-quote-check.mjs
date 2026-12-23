// 견적 검증 신청 검산: 금액·동의문이 한 곳의 값과 같은지, 서버 접수(출처·카드·메일·제한), 정적 HTML 을 본다.
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import * as V from '../src/lib/stepViewer.js';
import * as Q from '../src/lib/quoteCheckContent.js';
import * as S from '../base44/shared/viewerInquiry.ts';
import { sourceLabel } from '../src/components/leads/leadMeta.js';
import { quoteCheckHtml } from './guide-pages.mjs';

// 글과 규칙
assert.equal(Q.QC_PRICE, '30만원');
assert.ok(Q.QC_SEO.title.includes(Q.QC_PRICE), '검색 제목의 금액이 요금표와 같아야 한다');
assert.ok(/의견서/.test(Q.QC_RESULT) && /30일/.test(Q.QC_DISCOUNT));
assert.equal(V.QUOTE_CONSENT, S.QUOTE_CONSENT, '동의 문구는 화면과 서버가 같아야 한다');
assert.ok(S.QUOTE_CONSENT.includes(`${S.VIEWER_RETENTION_MONTHS / 12}년`));
const f = (name) => ({ name, size: 1000 });
assert.deepEqual(V.addAttachments([], [f('견적.xlsx'), f('b.pdf'), f('c.exe')], V.QUOTE_ACCEPT).files.map((x) => x.name), ['견적.xlsx', 'b.pdf']);
assert.equal(V.addAttachments([], [f('견적.xlsx')]).files.length, 0, '도면 뷰어 양식은 예전 형식만 받는다');

// 서버 접수
globalThis.__db = { Tenant: [{ id: 't1', is_hq: true, master_email: 'boss@aegis.example' }], User: [], TaskCard: [], Notification: [], ProjectAuditLog: [], OperationSetting: [], CardAttachment: [], ManufacturingLead: [], PublicMailLog: [], GuideArticle: [] };
globalThis.__emails = [];
const { default: submit, inquiryReceivedEmail } = await import('../base44/functions/submitInquiry/entry.ts');
const call = async (body, ip = '203.0.113.7') => { const r = await submit(new Request('https://x', { method: 'POST', headers: { 'cf-connecting-ip': ip }, body: JSON.stringify(body) })); return { status: r.status, data: await r.json() }; };
const db = globalThis.__db;
const ok = { form: 'quote_check', privacy: true, company: '예시상사', contact_name: '김예시', phone: '010-0000-0000', email: 'a@example.com', detail: '금형비가 궁금합니다', inquiry_type: 'turnkey', interest: 'PRO', utm_source: 'instagram', utm_medium: 'paid', utm_content: 'story-a' };
for (const [patch, code] of [[{ privacy: false }, 'privacy'], [{ website: 'x' }, 'bot']]) { const r = await call({ ...ok, ...patch }); assert.deepEqual([r.status, r.data.code], [400, code]); }
assert.equal(db.ManufacturingLead.length, 0, '거절한 신청은 남기지 않는다');
let r = await call(ok);
assert.equal(r.status, 200, JSON.stringify(r.data));
const lead = db.ManufacturingLead[0];
assert.deepEqual([lead.source, lead.interest, lead.inquiry_type, lead.utm_source, lead.utm_content], ['quote_check', 'QUOTE_REVIEW', 'sourcing', 'instagram', 'story-a'], '상품은 서버가 정하고 광고 유입을 남긴다');
assert.ok(lead.detail.startsWith('금형비가 궁금합니다') && lead.detail.includes('첨부되지 않았습니다'), lead.detail);
assert.equal(lead.viewer_inquiry.consent_text, S.QUOTE_CONSENT);
assert.ok(!JSON.stringify(lead).includes('203.0.113.7'), '접속 주소는 그대로 저장하지 않는다');
assert.ok(db.TaskCard[0].title.startsWith('[견적 검증] 예시상사') && db.TaskCard[0].hq_requirements.includes('문의 유형: 견적 검증 신청'));
assert.equal((await call(ok)).status, 429, '같은 이메일 10분');
r = await call({ ...ok, email: 'b@example.com', omitted_files: ['big.pdf (30.0MB)'] });
assert.ok(r.status === 200 && db.ManufacturingLead[1].detail.includes('- big.pdf (30.0MB)'));
for (let i = 2; i < S.VIEWER_PER_IP_DAY; i++) assert.equal((await call({ ...ok, email: `c${i}@example.com` })).status, 200);
r = await call({ ...ok, email: 'z@example.com' });
assert.deepEqual([r.status, r.data.code], [429, 'limit_day'], '같은 접속지 하루 제한');
assert.equal((await call({ ...ok, form: 'step_viewer', email: 'v@example.com' })).data.code, 'quantity', '도면 뷰어는 수량을 계속 묻는다');
assert.equal(sourceLabel(lead), '견적 검증');

// 신청자 메일
const d = { company: '예시상사', typeLabel: '견적 검증 신청', categories: [], quantity: '', attachments: 1 };
const mail = inquiryReceivedEmail('ko', { ...d, quoteCheck: true });
assert.ok(mail.includes('견적 검증 신청을 받았습니다') && mail.includes('협상 포인트') && !mail.includes('맞는 공장을 찾아'));
assert.ok(inquiryReceivedEmail('ko', d).includes('맞는 공장을 찾아'), '홈페이지 문의 메일은 예전 그대로');

// 정적 HTML
const page = quoteCheckHtml(await readFile('index.html', 'utf8'));
assert.ok(page.includes('property="og:image" content="https://aegistrade.biz/og-quote-check.jpg"') && page.includes('href="https://aegistrade.biz/quote-check.html"') && Q.QC_FAQ.every(([q]) => page.includes(q)));
await access('public/og-quote-check.jpg');
assert.ok((await readFile('src/App.jsx', 'utf8')).includes('/^\\/quote-check(\\.html)?\\/?$/'));
console.log('견적 검증 신청 검산 통과');
