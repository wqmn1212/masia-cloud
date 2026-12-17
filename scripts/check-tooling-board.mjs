// 금형 제작·비공개 도면함·공정 현황판 검산 (가짜 SDK)
// - 화면이 보낸 저장소 주소(file_uri)는 받지 않고, 보낸 파일 내용을 서버가 직접 올린다
// - 공정 현황판 단계 이동: QC 보고서 연결 유지, 이전 상태를 감사 기록에 남김, 담당자 알림
// - 새 엔티티가 백업 대상에 들어 있다
// 실행: npm run check:tooling-board
import assert from 'node:assert/strict';
import fs from 'node:fs';

await import('./fnmock/register.mjs');
let served = null;
globalThis.Deno.serve = (h) => { served = h; };

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('✓', name); };
const b64 = (s) => Buffer.from(s).toString('base64');
const req = (body) => new Request('http://x', { method: 'POST', body: JSON.stringify(body) });
const PID = 'a'.repeat(24);

globalThis.__db = {
  ProtoProject: [{ id: PID, tenant_id: 't1', title: '시험 제품', owner_id: 'u1' }],
  ProtoDesignVersion: [],
  PrivateDrawing: [{ id: 'other-drawing-1', owner_id: 'u2', tenant_id: 't1', project_id: PID, name: '남의 도면.stp', kind: '3D', file_uri: 'private://secret.stp', size: 10 }],
  ToolingRun: [],
};
globalThis.__user = { id: 'u1', tenant_id: 't1', account_tier: 'service', full_name: '대표', email: 'boss@example.com' };

const drawings = (await import('../base44/functions/privateDrawings/entry.ts')).default;
const tooling = (await import('../base44/functions/toolingRun/entry.ts')).default;
const call = async (fn, body) => { const r = await fn(req(body)); return { status: r.status, body: await r.json() }; };

await ok('도면함: 화면이 보낸 file_uri 는 무시하고 서버가 올린 주소만 저장', async () => {
  const r = await call(drawings, { action: 'add', project_id: PID, kind: '3D', file_uri: 'private://secret.stp', name: 'x.stp', size: 10, upload: { name: '내 도면.stp', type: 'application/step', data: b64('ISO-10303-21;') } });
  assert.equal(r.status, 200);
  const row = globalThis.__db.PrivateDrawing.find((d) => d.id === r.body.row.id);
  assert.equal(row.file_uri, 'private://내 도면.stp');
  assert.equal(row.size, 13);
  assert.equal(r.body.row.file_uri, undefined); // 목록·응답에는 저장소 주소를 싣지 않는다
});

await ok('도면함: 파일 내용 없이 주소만 보내면 거절, 크기 초과 거절', async () => {
  assert.equal((await call(drawings, { action: 'add', project_id: PID, kind: '3D', file_uri: 'private://secret.stp', name: 'x.stp', size: 10 })).status, 400);
  const big = 'A'.repeat(Math.ceil(26 * 1024 * 1024 * 4 / 3));
  const r = await call(drawings, { action: 'add', project_id: PID, kind: '3D', upload: { name: 'big.stp', data: big } });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /25MB/);
});

await ok('도면함: 남의 도면은 열거나 가져올 수 없다', async () => {
  assert.equal((await call(drawings, { action: 'file', project_id: PID, id: 'other-drawing-1' })).status, 404);
  assert.equal((await call(drawings, { action: 'reuse', project_id: PID, id: 'other-drawing-1' })).status, 404);
});

await ok('금형 제작: 증빙의 file 주소는 버리고 서버가 올린 파일만 기록', async () => {
  let r = await call(tooling, { action: 'start', project_id: PID, start_id: PID });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const mine = globalThis.__db.PrivateDrawing.find((d) => d.owner_id === 'u1');
  assert.ok(mine, '내 도면');
  r = await call(tooling, { action: 'dfm', project_id: PID, revision: 0, drawing_id: mine.id, material: 'PC/ABS', construction: '2판 금형', cavities: 2, due: '2027-03-02', note: 'DFM 통과', checked: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.run.stage, 'QUOTES');
  // 주소만 보내면 증빙 없음 → 견적 등록 거절
  r = await call(tooling, { action: 'quote', project_id: PID, revision: 1, supplier: 'A공장', amount: 1000, currency: 'USD', due: '2027-04-01', file: { name: 'q.pdf', file_uri: 'private://secret.stp' } });
  assert.equal(r.status, 400);
  r = await call(tooling, { action: 'quote', project_id: PID, revision: 1, supplier: 'A공장', amount: 1000, currency: 'USD', due: '2027-04-01', file: { name: 'q.pdf', file_uri: 'private://secret.stp' }, upload: { name: 'quote.pdf', type: 'application/pdf', data: b64('%PDF-1.4') } });
  assert.equal(r.status, 200);
  assert.equal(r.body.run.quotes[0].file.file_uri, 'private://quote.pdf');
  // 형식이 맞지 않는 증빙은 거절
  r = await call(tooling, { action: 'quote', project_id: PID, revision: 2, supplier: 'B공장', amount: 900, currency: 'USD', due: '2027-04-01', upload: { name: 'run.exe', data: b64('MZ') } });
  assert.equal(r.status, 400);
});

await ok('금형 제작: 승인하는 관리자도 확정 도면을 연다 (도면함 주인이 아니어도)', async () => {
  globalThis.__user = { id: 'u9', tenant_id: 't1', account_tier: 'service', full_name: '팀장', email: 'lead@example.com' };
  const r = await call(tooling, { action: 'drawing_url', project_id: PID });
  assert.equal(r.status, 200);
  assert.match(r.body.url, /^https:\/\/files\.example\//);
  globalThis.__user = { id: 'u5', tenant_id: 't1', account_tier: 'sub', full_name: '다른 팀원', email: 'x@example.com' };
  assert.equal((await call(tooling, { action: 'drawing_url', project_id: PID })).status, 403);
  globalThis.__user = { id: 'u1', tenant_id: 't1', account_tier: 'service', full_name: '대표', email: 'boss@example.com' };
});

const factory = (await import('../base44/functions/toolingFactory/entry.ts')).default;
let link;
await ok('발주 확인: 공장 계정 이메일 없이 링크·PIN 발급, 직원 화면에도 해시는 없음', async () => {
  const run = globalThis.__db.ToolingRun[0];
  let r = await call(tooling, { action: 'select', project_id: PID, revision: run.revision, quote_id: run.quotes[0].id, note: '최저가' });
  assert.equal(r.status, 200);
  r = await call(tooling, { action: 'approve', project_id: PID, revision: r.body.run.revision, decision: 'pass', note: '승인' });
  r = await call(tooling, { action: 'order', project_id: PID, revision: r.body.run.revision, note: 'PO-001', checked: true, upload: { name: 'po.pdf', data: b64('%PDF') } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.run.stage, 'BUILD');
  assert.match(r.body.factory_link.token, /^[A-Za-z0-9_-]{40,64}$/);
  assert.match(r.body.factory_link.pin, /^\d{6}$/);
  assert.equal(r.body.run.factory_token_hash, undefined);
  assert.equal(r.body.run.factory_link_ready, true);
  link = r.body.factory_link;
  assert.equal((await call(tooling, { action: 'get', project_id: PID })).body.factory_link, undefined); // 원문은 한 번만
});

await ok('공장 링크: PIN 없이는 열리지 않고, 틀리면 횟수 차감, 맞으면 일정·의견만 보임', async () => {
  assert.equal((await call(factory, { token: 'x'.repeat(43) })).status, 404);
  assert.equal((await call(factory, { token: link.token })).body.needs_pin, true);
  const wrong = link.pin === '000000' ? '111111' : '000000';
  const w = await call(factory, { token: link.token, pin: wrong, action: 'get' });
  assert.equal(w.status, 403);
  assert.match(w.body.error, /4번 남음/);
  const r = await call(factory, { token: link.token, pin: link.pin, action: 'get' });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body.run).sort(), ['feedback', 'pending', 'project_title', 'revision', 'schedule', 'stage']);
});

await ok('공장 링크: 증빙 제출은 서버가 올린 파일로, 담당자 검토로 다음 단계', async () => {
  let r = await call(factory, { token: link.token, pin: link.pin, action: 'submit', revision: globalThis.__db.ToolingRun[0].revision, note: '가공 완료 12/20', file: { name: 'a.pdf', file_uri: 'private://secret.stp' }, upload: { name: 'build.pdf', data: b64('%PDF') } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.run.pending, true);
  const run = globalThis.__db.ToolingRun[0];
  assert.equal(run.submission.file.file_uri, 'private://build.pdf');
  assert.equal(run.submission.by, '공장 (링크 제출)');
  r = await call(tooling, { action: 'review', project_id: PID, revision: run.revision, decision: 'pass', note: '확인' });
  assert.equal(r.body.run.stage, 'TRIAL');
});

await ok('직원 화면: 목록 조회가 옛 값을 줘도 id 로 다시 읽어 최신 단계·제출물을 보여 준다', async () => {
  const run = globalThis.__db.ToolingRun[0];
  globalThis.__staleFilter = { ToolingRun: [{ ...run, stage: 'BUILD', submission: null, revision: run.revision - 1 }] };
  try {
    const r = await call(tooling, { action: 'get', project_id: PID });
    assert.equal(r.body.run.stage, 'TRIAL');
    assert.equal(r.body.run.revision, run.revision);
  } finally { delete globalThis.__staleFilter; }
});

await ok('공장 링크: 재발급하면 예전 링크는 막히고, PIN 5번 틀리면 잠김', async () => {
  const run = globalThis.__db.ToolingRun[0];
  const r = await call(tooling, { action: 'relink', project_id: PID, revision: run.revision, note: '분실' });
  assert.equal(r.status, 200);
  assert.equal((await call(factory, { token: link.token, pin: link.pin, action: 'get' })).status, 404);
  const fresh = r.body.factory_link;
  const wrong = fresh.pin === '000000' ? '111111' : '000000';
  let last;
  for (let i = 0; i < 5; i++) last = await call(factory, { token: fresh.token, pin: wrong, action: 'get' });
  assert.equal(last.body.code, 'locked');
  assert.equal((await call(factory, { token: fresh.token, pin: fresh.pin, action: 'get' })).body.code, 'locked');
});

// 공정 현황판 단계 이동
const card = { id: 'card1', tenant_id: 't1', title: '시험 카드', status: 'IN_PROGRESS' };
globalThis.__db = {
  TaskCard: [card],
  User: [{ id: 'u1', tenant_id: 't1', account_tier: 'service', full_name: '대표', email: 'boss@example.com' }, { id: 'u3', tenant_id: 't1', account_tier: 'sub', full_name: '담당', email: 'staff@example.com', allowed_tabs: ['/process-board'] }],
  CardMilestone: [
    { id: 'm1', card_id: 'card1', seq: 1, key: 'a', label: '설계', status: 'done', actual_date: '2026-12-01', qc_report_id: 'qc-1', owner_id: 'u3' },
    { id: 'm2', card_id: 'card1', seq: 2, key: 'b', label: '시제품', status: 'done', actual_date: '2026-12-05', qc_report_id: 'qc-2', owner_id: 'u3' },
    { id: 'm3', card_id: 'card1', seq: 3, key: 'c', label: '금형', status: 'in_progress', owner_id: 'u3' },
    { id: 'm4', card_id: 'card1', seq: 4, key: 'd', label: '양산', status: 'pending', owner_id: 'u3' },
    { id: 'm5', card_id: 'card1', seq: 5, key: 'e', label: '납품', status: 'pending', owner_id: 'u3' },
  ],
  ProjectAuditLog: [], Notification: [], ChinaHoliday: [],
};
await import('../base44/functions/cardMilestoneAction/entry.ts');
const move = async (body) => { const r = await served(req({ action: 'move_process_stage', card_id: 'card1', ...body })); return { status: r.status, body: await r.json() }; };

await ok('현황판 뒤로 이동: QC 연결 유지, 이전 상태 감사 기록, 담당자 알림', async () => {
  const r = await move({ current_id: 'm3', target_id: 'm1' });
  assert.equal(r.status, 200);
  const ms = Object.fromEntries(globalThis.__db.CardMilestone.map((m) => [m.id, m]));
  assert.equal(ms.m1.status, 'in_progress');
  assert.equal(ms.m2.status, 'pending');
  assert.equal(ms.m1.qc_report_id, 'qc-1');
  assert.equal(ms.m2.qc_report_id, 'qc-2');
  const log = globalThis.__db.ProjectAuditLog.at(-1);
  assert.equal(log.event_type, 'PROCESS_STAGE_MOVED');
  assert.equal(log.actor_id, 'u1');
  assert.match(log.details, /'금형' → '설계' \(뒤로\)/);
  assert.match(log.details, /시제품: done\(2026-12-05\) → pending · QC qc-2 유지/);
  assert.match(log.details, /설계: done\(2026-12-01\) → in_progress · QC qc-1 유지/);
  const schema = fs.readFileSync('base44/entities/ProjectAuditLog.jsonc', 'utf8');
  assert.ok(schema.includes('"PROCESS_STAGE_MOVED"'));
});

await ok('현황판 앞으로 이동: 일괄 완료는 기록에 "현황판 일괄 처리"로 표시', async () => {
  const r = await move({ current_id: 'm1', target_id: 'm4' });
  assert.equal(r.status, 200);
  const log = globalThis.__db.ProjectAuditLog.at(-1);
  assert.match(log.details, /\(앞으로\)/);
  assert.match(log.details, /현황판 일괄 처리/);
  assert.equal(globalThis.__db.CardMilestone.find((m) => m.id === 'm2').qc_report_id, 'qc-2');
});

await ok('현황판: 이미 바뀐 현재 단계로 보낸 이동은 거절, 담당자에게 알림', async () => {
  assert.equal((await move({ current_id: 'm1', target_id: 'm2' })).status, 409);
  const sent = (globalThis.__db.Notification || []).filter((x) => x.type === 'schedule_changed');
  assert.ok(sent.length >= 2, '알림');
  assert.ok(sent.every((x) => x.recipient_id === 'u3'), '옮긴 본인 말고 단계 담당자에게만');
});

await ok('새 엔티티가 백업 대상 목록에 있다', () => {
  const names = fs.readFileSync('base44/shared/entityNames.ts', 'utf8');
  for (const e of ['PrivateDrawing', 'ToolingRun']) assert.ok(names.includes(`'${e}'`) || names.includes(`"${e}"`), e);
});

console.log(`\ntooling-board ok (${n})`);
