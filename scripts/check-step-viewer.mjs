// 공개 도면 뷰어 검산: 닫힌 도형 판별·부피·단위 경고, 파일 고르기 규칙, 압축 첨부, 동의 문구 사본, 문의 접수(필수 칸·동의·스팸·하루 제한·보관 기한),
// 홈페이지 문의는 예전 그대로인지, 검색용 정적 페이지.
// 실행: npm run check:step-viewer
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync, inflateRawSync } from 'node:zlib';
import occtimportjs from 'occt-import-js';
import * as V from '../src/lib/stepViewer.js';
import * as S from '../base44/shared/viewerInquiry.ts';
import { makeDeflatedZip } from '../src/lib/zipStore.js';
import { VIEWER_FAQ, VIEWER_H1, VIEWER_SEO, mentionsStep } from '../src/lib/stepViewerContent.js';
import { articleHtml, naverSitemap, viewerHtml } from './guide-pages.mjs';
import { retentionOver, sourceLabel } from '../src/components/leads/leadMeta.js';

// 도형: 상자 (20×30×40, 원점에서 멀리)
const box = (sx, sy, sz, o = [0, 0, 0]) => {
  const P = []; for (const z of [0, sz]) for (const y of [0, sy]) for (const x of [0, sx]) P.push(x + o[0], y + o[1], z + o[2]);
  const I = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  return { positions: new Float32Array(P), indices: new Uint32Array(I) };
};
const b = box(20, 30, 40, [5000, -3000, 100]);
let c = V.closedVolume(b.positions, b.indices);
assert.ok(c.closed && Math.abs(c.mm3 - 24000) < 1, `상자 부피 ${c.mm3}`);
for (const [from, to, why] of [[0, 6, '한 면이 빠진 상자'], [0, 12, '마주 보는 두 면이 빠진 관']]) {
  const cut = Uint32Array.from([...b.indices].filter((_, i) => i < from || i >= to));
  assert.equal(V.closedVolume(b.positions, cut).closed, false, why);
}
assert.equal(V.closedVolume(b.positions, b.indices.slice(0, 6)).closed, false, '면 하나');
c = V.closedVolume(box(200, 200, 0.2).positions, box(200, 200, 0.2).indices);
assert.ok(c.closed && Math.abs(c.mm3 - 8000) < 2, '얇은 판도 닫힌 도형');

// 예시 도면을 실제 변환기로 읽는다
const occt = await occtimportjs();
const step = gunzipSync(await readFile('public/samples/speaker-case.step.gz'));
const res = occt.ReadStepFile(new Uint8Array(step), { linearUnit: 'millimeter', linearDeflectionType: 'absolute_value', linearDeflection: 0.1, angularDeflection: 0.25 });
const raw = res.meshes.map((m) => {
  const positions = new Float32Array(m.attributes.position.array), indices = new Uint32Array(m.index.array);
  const s = [0, 1, 2].map((k) => { let lo = Infinity, hi = -Infinity; for (let i = k; i < positions.length; i += 3) { lo = Math.min(lo, positions[i]); hi = Math.max(hi, positions[i]); } return hi - lo; });
  return { part_name: m.name, color: m.color, bbox_x_mm: s[0], bbox_y_mm: s[1], bbox_z_mm: s[2], mesh: { positions, indices } };
});
const parts = V.toViewerParts(raw);
const sum = V.summarize(parts);
assert.equal(parts.length, 4);
assert.ok(parts.every((p) => p.closed), '예시 도면은 모두 닫힌 도형');
assert.ok(sum.volume > 10 && sum.unitWarning === '' && /하판/.test(parts[0].name), `${sum.volume} ${parts[0].name}`);
const holed = V.summarize([{ ...parts[0], closed: false }, parts[1]]);
assert.equal(holed.volume, null, '열린 부품이 하나라도 있으면 전체 부피를 숨긴다');
assert.equal(V.drawingFacts('a.step', holed, 'ABS').weight, '');
assert.match(V.unitWarning([0.5, 1, 2]), /3mm/); assert.match(V.unitWarning([4000, 1, 2]), /3m /); assert.equal(V.unitWarning([100, 50, 3]), '');
assert.equal(V.fmtWeight(V.weightOf(100, '알루미늄')), '270 g'); assert.equal(V.weightOf(null, 'ABS'), null); assert.equal(V.weightOf(10, ''), null);

// 파일 고르기
const f = (name, mb) => ({ name, size: Math.round(mb * 1048576) });
assert.deepEqual([f('a.STEP', 3), f('a.stp', 12), f('a.dwg', 1), f('a.step', 0), f('a.step', 51)].map((x) => V.openPlan(x, false)), ['open', 'slow', 'type', 'empty', 'big']);
assert.deepEqual([f('a.step', 9), f('a.step', 12)].map((x) => V.openPlan(x, true)), ['open', 'attach'], '휴대폰은 10MB 까지만 연다');
let add = V.addAttachments([], [f('a.step', 1), f('b.exe', 1), f('c.pdf', 1), f('a.step', 1)]);
assert.deepEqual([add.files.map((x) => x.name), add.refused.length], [['a.step', 'c.pdf'], 1], '같은 파일은 한 번만');
add = V.addAttachments(add.files, [1, 2, 3, 4].map((i) => f(`${i}.pdf`, 1)));
assert.equal(add.files.length, 5); assert.match(add.refused[0], /5개까지/);

// 압축 첨부: 다시 풀면 같은 내용
const zip = Buffer.from(await makeDeflatedZip([{ name: '도면.step', data: new Uint8Array(step) }]));
assert.ok(zip.length < step.length / 3 && zip.readUInt16LE(8) === 8 && zip.readUInt32LE(22) === step.length, '압축 방식·원래 크기');
const at = 30 + zip.readUInt16LE(26);
assert.ok(inflateRawSync(zip.subarray(at, at + zip.readUInt32LE(18))).equals(step), '풀면 원본과 같다');

// 규칙 사본
assert.equal(V.VIEWER_CONSENT, S.VIEWER_CONSENT, '동의 문구는 화면과 서버가 같아야 한다');
assert.ok(S.VIEWER_CONSENT.includes(`${S.VIEWER_RETENTION_MONTHS / 12}년`));
const shared = await readFile('base44/shared/privateAttachments.ts', 'utf8');
assert.ok(shared.includes('MAX_FILES = 5') && shared.includes('10 * 1024 * 1024') && V.ATTACH_MAX_FILES === 5 && V.ATTACH_MAX_BYTES === 10 * 1024 * 1024);

// 서버 접수
globalThis.__db = { Tenant: [{ id: 't1', is_hq: true, master_email: 'boss@aegis.example' }], User: [], TaskCard: [], Notification: [], ProjectAuditLog: [], OperationSetting: [], CardAttachment: [], ManufacturingLead: [], PublicMailLog: [], GuideArticle: [] };
globalThis.__emails = [];
const { default: submit } = await import('../base44/functions/submitInquiry/entry.ts');
const call = async (body, ip = '203.0.113.7') => { const r = await submit(new Request('https://x', { method: 'POST', headers: { 'cf-connecting-ip': ip }, body: JSON.stringify(body) })); return { status: r.status, data: await r.json() }; };
const ok = { form: 'step_viewer', privacy: true, company: '예시상사', contact_name: '김예시', phone: '010-0000-0000', email: 'a@example.com', quantity: '3,000개', detail: '검정색', utm_source: 'guide', utm_campaign: 'cnc-prototype-guide',
  drawings: [{ name: 'case.step', size: '100 × 50 × 20 mm', parts: 4, volume: '45.0 cm³', material: 'ABS', weight: '47.3 g' }, { name: '' }], omitted_files: ['big.step (48.0MB)'] };
const db = globalThis.__db;
for (const [patch, code] of [[{ quantity: ' ' }, 'quantity'], [{ privacy: 'true' }, 'privacy'], [{ website: 'http://x' }, 'bot']]) {
  const r = await call({ ...ok, ...patch }); assert.deepEqual([r.status, r.data.code], [400, code]);
}
assert.equal((await call({ ...ok, phone: '' })).status, 400);
assert.equal(db.ManufacturingLead.length, 0, '거절한 문의는 남기지 않는다');
let r = await call(ok);
assert.equal(r.status, 200, JSON.stringify(r.data));
let lead = db.ManufacturingLead[0];
assert.deepEqual([lead.source, lead.utm_source, lead.quantity], ['step_viewer', 'guide', '3,000개'], '출처는 도면 뷰어, 처음 유입 경로도 남긴다');
assert.ok(lead.detail.startsWith('검정색\n\n[도면 뷰어가 읽은 값') && lead.detail.includes('- case.step: 크기 100 × 50 × 20 mm / 부품 4개 / 부피 45.0 cm³ / 고른 재질 ABS / 예상 무게 47.3 g') && lead.detail.includes('- big.step (48.0MB)'), lead.detail);
assert.equal(lead.viewer_inquiry.consent_text, S.VIEWER_CONSENT);
const months = (new Date(lead.viewer_inquiry.retention_until) - Date.now()) / 86400000;
assert.ok(months > 728 && months < 733, `보관 기한 ${months}일`);
assert.ok(!JSON.stringify(lead).includes('203.0.113.7'), '접속 주소는 그대로 저장하지 않는다');
assert.ok(db.TaskCard[0].title.startsWith('[도면 뷰어] 예시상사') && db.TaskCard[0].hq_requirements.includes('case.step'));
assert.equal((await call(ok)).status, 429, '같은 이메일 10분');
for (let i = 1; i < S.VIEWER_PER_IP_DAY; i++) assert.equal((await call({ ...ok, email: `a${i}@example.com` })).status, 200);
r = await call({ ...ok, email: 'z@example.com' });
assert.deepEqual([r.status, r.data.code], [429, 'limit_day'], '같은 접속지 하루 제한');
assert.equal((await call({ ...ok, email: 'z@example.com' }, '203.0.113.8')).status, 200, '다른 접속지는 받는다');
assert.equal(S.viewerLimited([{ created_date: new Date(Date.now() - 2 * 86400000).toISOString(), viewer_inquiry: { ip_hash: 'h' } }], 'h'), false, '어제 이전은 세지 않는다');
// 홈페이지 문의는 동의·수량·접속지 제한 없이 예전 그대로
r = await call({ company: '홈상사', contact_name: '이', phone: '1', email: 'home@example.com' });
assert.equal(r.status, 200);
lead = db.ManufacturingLead.at(-1);
assert.deepEqual([lead.source, lead.viewer_inquiry, lead.detail], ['landing', undefined, '']);
assert.ok(db.TaskCard.at(-1).title.startsWith('[턴키 문의] 홈상사'));

// 문의 목록 표시
assert.equal(sourceLabel({ source: 'step_viewer' }), '도면 뷰어');
assert.equal(retentionOver({ viewer_inquiry: { retention_until: '2020-01-01T00:00:00Z' }, status: 'new' }), true);
assert.equal(retentionOver({ viewer_inquiry: { retention_until: '2020-01-01T00:00:00Z' }, status: 'converted' }), false, '거래로 이어진 문의는 빼고');
assert.equal(retentionOver({ status: 'new' }), false);

// 검색용 페이지
const shell = await readFile('index.html', 'utf8');
const page = viewerHtml(shell);
assert.ok(!/noindex/.test(page), '뷰어는 모든 검색엔진에 보여야 한다');
assert.ok(page.includes(`<h1>${VIEWER_H1}</h1>`) && VIEWER_FAQ.every(([q]) => page.includes(q)) && page.includes('href="https://aegistrade.biz/tools/step-viewer.html"') && page.includes(VIEWER_SEO.description));
assert.ok(naverSitemap([]).includes('/tools/step-viewer.html') && (await readFile('base44/functions/guideSitemap/entry.ts', 'utf8')).includes('/tools/step-viewer.html'));
const g = { slug: 'x', title: 't', body_markdown: 'STEP 파일' };
assert.ok(articleHtml(shell, g).includes('/tools/step-viewer.html') && !articleHtml(shell, { ...g, body_markdown: '두 번째 Step' }).includes('/tools/step-viewer.html') && mentionsStep(g));
assert.ok((await readFile('src/lib/landingContent.js', 'utf8')).split('export const header')[0].includes("href: '/tools/step-viewer.html'"), '위쪽 메뉴에 뷰어가 있어야 한다');
// 방문 기록에 파일 이름·치수를 넣지 않는다
const src = await readFile('src/pages/StepViewer.jsx', 'utf8');
const props = src.match(/eventName: 'step_viewer_open', properties: \{([^}]*)\}/)[1];
assert.deepEqual(props.split(',').map((x) => x.split(':')[0].trim()), ['result', 'sample', 'team', 'ref_domain']);
console.log('도면 뷰어 검산 통과');
