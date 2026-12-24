// 여러 당사자 전자서명 흐름 검산: 서버 함수를 그대로 돌려 발송 → 고객 서명 → 공장 서명 → 완료본까지 확인한다.
//  · 공장 링크: 비밀번호 잠금, 다시 발급, 기한·회수, 고객 정보가 새지 않는지
//  · 두 회사가 같은 순간에 서명해도 기록 사슬이 이어지고 완료본이 하나인지
// 실행: npm run check:contract-signing
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { verifyChain, mergeSigned, isLastSigner, CONSENT_TEXT, CONSENT_TEXT_ZH } from '../base44/shared/signature.ts';
import { partiesOf, moneyLines } from '../base44/shared/contractParties.ts';

const fn = Object.fromEntries(await Promise.all(['sendSignatureRequest', 'signatureAction', 'getSignatureRequest', 'manageSignatureRequest', 'expireSignatureRequests', 'verifySignedDocument', 'factorySignature']
  .map(async (n) => [n, (await import(`../base44/functions/${n}/entry.ts`)).default])));

const realFetch = globalThis.fetch;
globalThis.__files = {};
const fonts = {};
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith('https://files.example/')) { const b = globalThis.__files[u.slice(22)]; return b ? new Response(b) : new Response('', { status: 404 }); }
  if (u.includes('cdn.jsdelivr.net')) { fonts[u] ||= await realFetch(u, init).then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : null)).catch(() => null); return fonts[u] ? new Response(fonts[u]) : new Response('', { status: 503 }); }
  throw new Error(`시험에서 허용하지 않은 주소: ${u}`);
};

const T = 't1', SECRET = ['buyer@client.example', '010-1234-5678', '고객 카드 이름 비밀', '34.90', '1200000'];
const staff = { id: 's1', tenant_id: T, account_tier: 'sub', full_name: '이지스 담당', email: 'staff@aegis.example' };
const buyer = { id: 'c1', tenant_id: 'tc', account_tier: 'client', company_id: 'co1', full_name: '고객 담당', email: 'buyer@client.example' };
const other = { id: 'c2', tenant_id: 'tc', account_tier: 'client', company_id: 'co2', full_name: '다른 회사', email: 'x@other.example' };
const BODY = '제1조 (목적) 비밀유지\n제12조 (전자서명) 본 계약은 전자서명으로 체결한다.';
const reset = () => {
  globalThis.__files = {}; globalThis.__emails = [];
  globalThis.__db = {
    User: [staff, buyer, other].map((u) => ({ ...u })), Company: [{ id: 'co1', company_name: '가나 고객사', phone: '010-1234-5678', tenant_id: T }], TaskCard: [{ id: 'k1', tenant_id: T, title: '고객 카드 이름 비밀', quote_total: 1200000 }],
    Contract: [
      { id: 'tri', tenant_id: T, client_id: 'co1', client_name: '가나 고객사', card_id: 'k1', contract_type: 'TRIPARTITE', contract_title: '3자 비밀유지 계약', body: BODY, status: 'DRAFT', amount_usd: 34.9 },
      { id: 'fac', tenant_id: T, client_id: 'co1', client_name: '가나 고객사', card_id: 'k1', contract_type: 'FACTORY', contract_title: '생산 계약', body: `${BODY}\n단가 RMB 12.5`, status: 'DRAFT' },
      { id: 'nda', tenant_id: T, client_id: 'co1', client_name: '가나 고객사', contract_type: 'NDA', contract_title: '비밀유지 계약', body: BODY, status: 'DRAFT' },
      { id: 'amd', tenant_id: T, client_id: 'co1', contract_type: 'AMENDMENT', amends_contract_id: 'fac', contract_title: '변경 계약', body: BODY, status: 'DRAFT' },
    ],
    SignatureRequest: [], SignatureEvent: [], SignatureOtp: [], SignatureLink: [], Notification: [], OperationSetting: [], PaymentStage: [],
  };
};
const call = async (name, body, user = null, headers = {}) => { globalThis.__user = user; const res = await fn[name](new Request('https://app.example/api', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', ...headers }, body: JSON.stringify(body) })); return { status: res.status, ...(await res.json()) }; };
const pdf = async () => { const d = await PDFDocument.create(); d.addPage([595, 842]); return Buffer.from(await d.save()).toString('base64'); };
const PDF = await pdf();
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGNgYGD4z8DAwMDAwMDAAAANAQEA0uS9GQAAAABJRU5ErkJggg==';
const FACTORY = { name: '张伟', email: 'Zhang@factory.example', company: '东莞市示例电子有限公司' };
const token = (url) => url.split('/s/')[1];
const send = (id, extra = {}) => call('sendSignatureRequest', { mode: 'send', contract_id: id, pdf_base64: PDF, page_count: 1, due_days: 7, ...extra }, staff);
const lastCode = (to) => [...globalThis.__emails].reverse().find((m) => m.to === to && /\d{6}/.test(m.subject)).subject.match(/\d{6}/)[0];
const noLeak = (o, what) => { const s = JSON.stringify(o); for (const x of SECRET) assert.ok(!s.includes(x), `${what}: 공장에 보이면 안 되는 값 (${x})`); };
const signAs = async (who, act, view) => {
  assert.equal((await act({ action: 'read_to_end' })).ok, true);
  assert.equal((await act({ action: 'send_otp' })).ok, true, `${who} 인증번호`);
  const v = await act({ action: 'verify_otp', code: lastCode(who) });
  assert.equal(v.ok, true, JSON.stringify(v));
  return () => act({ action: 'sign', version: view.version, original_sha256: view.original_sha256, consent: true, consent_text: view.consent_text, signature_png: PNG, ...(who === buyer.email ? { name: '김고객', title: '대표', company: '가나 고객사', method: 'DRAW' } : { name: '张伟', title: '总经理', company: FACTORY.company, method: 'SEAL' }) });
};

// ── 당사자 규칙 ──
assert.deepEqual(partiesOf({ contract_type: 'AMENDMENT' }, { contract_type: 'FACTORY' }), ['FACTORY']);
assert.deepEqual([...partiesOf({ contract_type: 'TRIPARTITE' })].sort(), ['CLIENT', 'FACTORY']);
assert.equal(moneyLines('단가 USD 3.2\n위약금 RMB 50,000').length, 1, '위약금은 가격이 아니다');
const ev = (seq, id) => ({ seq, type: 'SIGNED', actor_id: id, at: 'x', data: { name: id, signed_at: 'y' } });
assert.deepEqual(mergeSigned([{ user_id: 'a', status: 'SIGNED' }, { user_id: 'b', status: 'VIEWED' }], [ev(3, 'a'), ev(4, 'b')]).map((s) => s.status), ['SIGNED', 'SIGNED']);
assert.equal(isLastSigner([ev(3, 'a'), ev(4, 'b')], 'b'), true);
assert.equal(isLastSigner([ev(3, 'a'), ev(4, 'b')], 'a'), false);

// ── 발송 조건 ──
reset();
let r = await call('sendSignatureRequest', { mode: 'signers', contract_id: 'tri' }, staff);
assert.deepEqual([[...r.parties].sort(), r.signers.length, r.prices.length], [['CLIENT', 'FACTORY'], 1, 0]);
r = await call('sendSignatureRequest', { mode: 'signers', contract_id: 'amd' }, staff);
assert.deepEqual([r.parties, r.signers], [['FACTORY'], []], '공장 계약의 변경 계약은 공장만 서명한다');
assert.equal((await call('sendSignatureRequest', { mode: 'signers', contract_id: 'tri' }, buyer)).status, 403);
assert.equal((await send('tri', { signer_user_id: 'c1' })).status, 400, '공장 서명자가 없으면 보내지 않는다');
assert.equal((await send('tri', { factory_signer: FACTORY })).status, 400, '고객 서명자가 없으면 보내지 않는다');
assert.equal((await send('tri', { signer_user_id: 'c1', factory_signer: { ...FACTORY, email: 'BUYER@client.example' } })).status, 400, '고객과 공장이 같은 이메일');
globalThis.__db.Contract[0].body = `${BODY}\n공급 단가: USD 34.90`;
r = await send('tri', { signer_user_id: 'c1', factory_signer: FACTORY });
assert.equal(r.code, 'PRICE_LINES', '함께 보는 계약에 금액이 있으면 막는다');
globalThis.__db.Contract[0].body = BODY;
globalThis.__db.Contract[1].body = `${BODY}\n고객: 가나 고객사`;
assert.equal((await send('fac', { factory_signer: FACTORY })).code, 'CLIENT_NAME', '공장만 보는 계약에 고객 이름이 있으면 막는다');
assert.equal(globalThis.__db.SignatureRequest.length, 0);

// ── 3자 계약: 고객 → 공장 순서로 서명 ──
reset();
r = await send('tri', { signer_user_id: 'c1', factory_signer: FACTORY });
assert.equal(r.ok, true, JSON.stringify(r));
const id = r.request_id, link = { token: token(r.factory.url), pin: r.factory.pin };
assert.ok(/^\d{6}$/.test(link.pin) && r.factory.mailed === true);
const db = () => globalThis.__db;
const stored = JSON.stringify([db().SignatureLink, db().SignatureRequest, db().SignatureEvent]);
assert.ok(!stored.includes(link.token) && !stored.includes(link.pin), '링크와 비밀번호 원문은 저장하지 않는다');
let mail = globalThis.__emails.find((m) => m.to === 'zhang@factory.example');
assert.ok(mail.body.includes(r.factory.url) && !mail.body.includes(link.pin), '메일에는 링크만, 비밀번호는 넣지 않는다');
noLeak(mail, '공장 메일');

const F = (b = {}) => call('factorySignature', { ...link, ...b });
const C = (b) => call('signatureAction', { request_id: id, ...b }, buyer);
assert.equal((await call('factorySignature', { token: 'x'.repeat(43) })).status, 404);
r = await call('factorySignature', { token: link.token });
assert.deepEqual([r.needs_pin, r.request], [true, undefined], '비밀번호 전에는 아무 내용도 주지 않는다');
assert.ok(!JSON.stringify(r).includes('비밀유지'));
r = await F();
assert.equal(r.status, 200);
noLeak(r, '공장 화면');
assert.deepEqual(r.request.parties.map((p) => [p.party, p.company, p.status]), [['AEGIS', 'DONGGUAN AEGIS TRADE CO., LTD', 'SENT'], ['CLIENT', '가나 고객사', 'PENDING'], ['FACTORY', FACTORY.company, 'PENDING']]);
assert.deepEqual([r.request.consent_text, r.request.my.status, r.request.block], [CONSENT_TEXT_ZH, 'VIEWED', '']);
const fview = r.request;
assert.equal((await F({ action: 'download' })).status, 409, '체결 전에는 내려받을 수 없다');

const list = await call('getSignatureRequest', { list: true }, buyer);
assert.deepEqual(list.requests.map((x) => [x.is_signer, x.parties.map((p) => p.party)]), [[true, ['CLIENT', 'FACTORY']]]);
const mine = await call('getSignatureRequest', { request_id: id }, buyer);
assert.equal(mine.request.amount_usd, null, '공장도 보는 계약에는 금액을 표시하지 않는다');
assert.ok(!JSON.stringify([list, mine]).toLowerCase().includes('zhang@factory.example'), '고객에게 공장 이메일을 주지 않는다');
assert.equal((await call('getSignatureRequest', { request_id: id }, other)).status, 404);

const cSign = await signAs(buyer.email, C, mine.request);
r = await cSign();
assert.deepEqual([r.ok, r.completed], [true, false], '한쪽만 서명하면 체결이 아니다');
assert.equal(db().Contract[0].status, 'SENT');
assert.equal((await C({ action: 'send_otp' })).code, 'ALREADY_SIGNED');
assert.ok(db().Notification.some((n) => n.recipient_id === 's1' && n.title.startsWith('[서명 1곳 완료]')));
assert.equal((await F()).request.parties[1].status, 'SIGNED');

r = await F({ action: 'verify_otp', code: '000000' });
assert.ok(/[\u4e00-\u9fff]/.test(r.error), '공장에는 중국어로 알린다');
const fSign = await signAs('zhang@factory.example', F, fview);
noLeak(globalThis.__emails.filter((m) => m.to === 'zhang@factory.example'), '공장 메일 전체');
const bad = await F({ action: 'sign', version: fview.version, original_sha256: fview.original_sha256, consent: true, consent_text: CONSENT_TEXT, name: 'a', company: 'b', method: 'SEAL', signature_png: PNG });
assert.equal(bad.status, 400, '화면에 보인 중국어 문구에 동의해야 한다');
r = await fSign();
assert.equal(r.ok, true, JSON.stringify(r));
const online = Object.values(fonts).every(Boolean);
if (!online) console.log('contract-signing: 글꼴을 받지 못해 완료본 부분은 건너뜀');
else {
  assert.equal(r.completed, true, JSON.stringify(db().Notification.at(-1)));
  const done = db().SignatureRequest[0];
  assert.deepEqual([done.status, done.signers.map((s) => s.status), db().Contract[0].status], ['COMPLETED', ['SIGNED', 'SIGNED'], 'SIGNED']);
  const doc = await PDFDocument.load(globalThis.__files[done.completed_file_uri]);
  assert.ok(doc.getPageCount() >= 3, '원본 1쪽 + 확인서 + 감사 기록');
  const chain = await verifyChain(db().SignatureEvent);
  assert.deepEqual([chain.ok, chain.head], [true, done.last_event_hash]);
  r = await F({ action: 'download' });
  assert.ok(r.url.startsWith('https://files.example/'));
  assert.ok(globalThis.__emails.some((m) => m.to === 'zhang@factory.example' && m.subject.includes('签署完成')));
  const v = await call('verifySignedDocument', { sha256: done.completed_sha256 }, buyer);
  assert.ok(JSON.stringify(v).includes('김고객') && JSON.stringify(v).includes('张伟'), JSON.stringify(v));
  const st = await call('getSignatureRequest', { contract_id: 'tri' }, staff);
  assert.ok(!JSON.stringify(st).includes('signature_file_uri'), '서명 그림의 보관 위치는 화면에 주지 않는다');
  if (process.env.SIGNATURE_PDF_OUT) (await import('node:fs')).writeFileSync(process.env.SIGNATURE_PDF_OUT, globalThis.__files[done.completed_file_uri]);
  done.completed_at = new Date(Date.now() - 200 * 86400000).toISOString();
  assert.equal((await F()).status, 410, '체결 180일 뒤에는 링크가 닫힌다');
}

// ── 이지스–공장 계약: 고객에게 아무것도 보이지 않는다 ──
reset();
r = await send('fac', { factory_signer: FACTORY });
assert.equal(r.ok, true, JSON.stringify(r));
assert.equal(db().SignatureRequest[0].client_id, '');
assert.ok(!db().Notification.some((n) => n.recipient_id === 'c1') && !globalThis.__emails.some((m) => m.to === buyer.email));
assert.deepEqual((await call('getSignatureRequest', { list: true }, buyer)).requests, [], '고객 목록에 공장 계약이 나오지 않는다');
assert.equal((await call('getSignatureRequest', { request_id: r.request_id }, buyer)).status, 404);
assert.equal((await call('signatureAction', { request_id: r.request_id, action: 'read_to_end' }, buyer)).status, 404);
let L = { token: token(r.factory.url), pin: r.factory.pin };
r = await call('factorySignature', L);
assert.deepEqual(r.request.parties.map((p) => p.party), ['AEGIS', 'FACTORY']);
assert.ok(!JSON.stringify(r).includes('가나 고객사'), '공장만 서명하는 계약에서는 고객 회사 이름도 주지 않는다');
// 다시 발급하면 앞 링크는 열리지 않는다
const re = await call('manageSignatureRequest', { action: 'reissue_link', request_id: db().SignatureRequest[0].id }, staff);
assert.equal(re.ok, true, JSON.stringify(re));
assert.equal((await call('factorySignature', L)).status, 404);
L = { token: token(re.factory.url), pin: re.factory.pin };
assert.equal((await call('factorySignature', L)).status, 200);
// 비밀번호 5번 틀리면 잠긴다 (맞는 비밀번호도 막힌다)
const wrong = L.pin === '000000' ? '111111' : '000000';
for (let i = 1; i <= 5; i++) r = await call('factorySignature', { token: L.token, pin: wrong });
assert.equal(r.code, 'locked');
assert.equal((await call('factorySignature', L)).status, 403);
db().SignatureLink[0].locked_until = ''; db().SignatureLink[0].failed_pin_count = 0;
// 다시 알림 → 공장에 중국어 메일
globalThis.__emails = [];
assert.equal((await call('manageSignatureRequest', { action: 'remind', request_id: db().SignatureRequest[0].id }, staff)).ok, true);
assert.deepEqual(globalThis.__emails.map((m) => m.to), ['zhang@factory.example']);
// 수정 요청
r = await call('factorySignature', { ...L, action: 'decline', reason: '第5条的交货期需要修改' });
assert.deepEqual([r.ok, db().SignatureRequest[0].status, db().Contract[1].status], [true, 'DECLINED', 'REVIEW']);
assert.equal((await call('factorySignature', { ...L, action: 'send_otp' })).status, 409);
// 회수하면 링크가 닫힌다
r = await send('fac', { factory_signer: FACTORY });
L = { token: token(r.factory.url), pin: r.factory.pin };
assert.equal((await call('manageSignatureRequest', { action: 'revoke', request_id: r.request_id, reason: '내용 수정' }, staff)).ok, true);
assert.equal((await call('factorySignature', L)).status, 410);

// ── 고객만 서명하는 계약은 예전과 같다 ──
reset();
r = await send('nda', { signer_user_id: 'c1' });
assert.deepEqual([r.ok, r.factory, db().SignatureLink.length], [true, null, 0]);
const nid = r.request_id;
const nv = (await call('getSignatureRequest', { request_id: nid }, buyer)).request;
assert.equal(nv.consent_text, CONSENT_TEXT);
r = await (await signAs(buyer.email, (b) => call('signatureAction', { request_id: nid, ...b }, buyer), nv))();
assert.deepEqual([r.ok, r.completed], [true, online]);

// ── 두 회사가 같은 순간에 서명 (여러 번) ──
globalThis.__realistic = true;
for (let i = 0; i < (online ? 12 : 3); i++) {
  reset();
  r = await send('tri', { signer_user_id: 'c1', factory_signer: FACTORY });
  const l = { token: token(r.factory.url), pin: r.factory.pin }, rid = r.request_id;
  const f = (b = {}) => call('factorySignature', { ...l, ...b }), c = (b) => call('signatureAction', { request_id: rid, ...b }, buyer);
  const cv = (await call('getSignatureRequest', { request_id: rid }, buyer)).request, fv = (await f()).request;
  const a = await signAs(buyer.email, c, cv), b = await signAs('zhang@factory.example', f, fv);
  globalThis.__user = buyer;
  const [x, y] = await Promise.all([a(), b()]);
  assert.ok(x.ok && y.ok, JSON.stringify([x, y]));
  const q = db().SignatureRequest[0], chain = await verifyChain(db().SignatureEvent);
  assert.ok(chain.ok, `기록 사슬이 끊겼다: ${JSON.stringify(chain)}`);
  assert.deepEqual(q.signers.map((s) => s.status), ['SIGNED', 'SIGNED']);
  if (online) {
    assert.equal(q.status, 'COMPLETED');
    assert.equal(db().SignatureEvent.filter((e) => e.type === 'COMPLETED').length, 1, '완료본은 하나');
    assert.equal(chain.head, q.last_event_hash);
  }
}
globalThis.__realistic = false;
console.log(`contract-signing: 발송 조건 · 3자 서명 · 공장 링크 · 정보 노출 · 동시 서명 검산 통과${online ? '' : ' (완료본 제외)'}`);
