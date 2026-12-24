// 직원 일일 운영 요약 검산: 묶음별 계산(오늘 마감·지연 위험·고객 대기·공장 대기·확인할 것·영업 기회), 담당자별 범위,
// 관리자 팀 숫자, 빈 날 생략, 중국어 글, 그리고 서버 함수(하루 한 번, 권한, 메일 설정).
// 실행: npm run check:ops-digest
import assert from 'node:assert/strict';
import * as D from '../base44/shared/opsDigest.ts';

const today = '2026-11-02';
const now = '2026-11-01T23:30:00Z'; // 11/2 08:30 KST
const ME = { id: 'u1', full_name: '이호민', account_tier: 'sub', tenant_id: 't1' };
const BOSS = { id: 'u9', full_name: '대표', account_tier: 'service', tenant_id: 't1' };
const data = {
  cards: [
    { id: 'c1', title: '휴대용 선풍기 박스', title_cn: '便携风扇包装盒', status: 'IN_PROGRESS', owner_id: 'u1', owner_name: '이호민', client_id: 'co1', holiday_conflicts: [{ name: '춘절', start: '2027-02-05', end: '2027-02-17' }] },
    { id: 'c2', title: '드립백 포장재', status: 'IN_PROGRESS', owner_id: 'u2', owner_name: '왕리', client_id: 'co1' },
    { id: 'c3', title: '완료된 카드', status: 'DONE', owner_id: 'u1' },
    { id: 'c4', title: '책임자 없는 카드', status: 'TODO', owner_id: '' },
  ],
  milestones: [
    { id: 'm1', card_id: 'c1', label: '인쇄', label_cn: '印刷', status: 'pending', planned_date: '2026-11-02' },
    { id: 'm2', card_id: 'c1', label: '샘플', status: 'pending', planned_date: '2026-10-28' },
    { id: 'm3', card_id: 'c1', label: '포장', status: 'pending', planned_date: '2026-11-04' },
    { id: 'm4', card_id: 'c1', label: '선적', status: 'pending', planned_date: '2026-11-20' },
    { id: 'm5', card_id: 'c2', label: '금형', status: 'pending', planned_date: '2026-10-30', owner_ids: ['u1'] },
    { id: 'm6', card_id: 'c2', label: '남의 단계', status: 'pending', planned_date: '2026-10-25' },
    { id: 'm7', card_id: 'c1', label: '끝난 단계', status: 'done', planned_date: '2026-10-01' },
  ],
  tasks: [
    { id: 't1', card_id: 'c1', title: '공장 견적 다시 받기', status: 'TODO', due_date: '2026-11-02' },
    { id: 't2', card_id: 'c2', title: '왕리 업무', status: 'TODO', due_date: '2026-11-02', assignee_name: '왕리' },
    { id: 't3', card_id: 'c2', title: '내게 맡긴 업무', status: 'TODO', due_date: '2026-10-31', assignee_name: '이호민' },
  ],
  clientWaits: [
    { card_id: 'c1', ko: '견적 비교표 선택', cn: '比价表选择', since: '2026-10-27' },
    { card_id: 'c1', ko: '출고 승인', cn: '出货批准', since: '2026-11-01' },
  ],
  signatures: [{ id: 's1', card_id: 'c1', status: 'OUT', created_date: '2026-10-20T01:00:00Z' }],
  factoryRequests: [
    { id: 'f1', card_id: 'c1', status: 'OPEN', created_date: '2026-10-29T01:00:00Z', expires_at: '2026-11-12T01:00:00Z', items: [{ status: 'WAITING' }, { status: 'SUBMITTED' }] },
    { id: 'f2', card_id: 'c1', status: 'OPEN', created_date: '2026-10-28T01:00:00Z', last_opened_at: '2026-10-29T01:00:00Z', expires_at: '2026-11-11T01:00:00Z', items: [{ status: 'REDO' }] },
    { id: 'f3', card_id: 'c1', status: 'REVOKED', created_date: '2026-10-01T01:00:00Z', expires_at: '2026-11-11T01:00:00Z', items: [{ status: 'WAITING' }] },
    { id: 'f4', card_id: 'c2', status: 'OPEN', created_date: '2026-10-28T01:00:00Z', expires_at: '2026-11-11T01:00:00Z', items: [{ status: 'SUBMITTED' }, { status: 'SUBMITTED' }] },
  ],
  chats: [
    { card_id: 'c1', sender_role: 'HQ', created_date: '2026-10-30T01:00:00Z' },
    { card_id: 'c1', sender_role: 'CLIENT', sender_name: '김담당', created_date: '2026-11-01T02:00:00Z' },
    { card_id: 'c2', sender_role: 'CLIENT', created_date: '2026-10-31T01:00:00Z' },
    { card_id: 'c2', sender_role: 'AGENT', created_date: '2026-11-01T01:00:00Z' },
  ],
  plans: [
    { product_key: 'c3', product_name: '선풍기', company_name: '바이어상사', order_by: '2026-11-10' },
    { product_key: 'c3', product_name: '먼 상품', company_name: '바이어상사', order_by: '2026-12-30' },
    { product_key: 'c2', product_name: '드립백', company_name: '바이어상사', order_by: '2026-10-30' },
  ],
};
const me = D.buildOpsDigest({ user: ME, today, now, data });
const s = me.sections;
assert.deepEqual(s.due_today.map((x) => x.ko), ['인쇄 (일정)', '공장 견적 다시 받기 (업무)']);
assert.deepEqual(s.risk.map((x) => x.ko), ['샘플 · 5일 지남', '포장 · 11/4까지 (2일 남음)', '금형 · 3일 지남', '내게 맡긴 업무 · 업무 2일 지남', '춘절 겹침 (2/5~2/17)'], '남의 카드라도 내가 맡은 단계·업무는 들어온다');
assert.deepEqual(s.client_wait.map((x) => x.ko), ['견적 비교표 선택 · 6일째', '계약서 서명 · 13일째'], '3일 이하는 아직 아니다');
assert.deepEqual(s.factory_wait.map((x) => x.ko), ['공장이 업로드 링크를 4일째 열어 보지 않음', '공장 미제출 1건 (기한 11/11)'], '회수한 링크는 뺀다');
assert.deepEqual(s.to_check.map((x) => x.ko), ['공장 제출 1건 확인 대기', '고객 새 메시지 · 김담당'], '남의 카드 제출·답한 메시지는 뺀다');
assert.deepEqual(s.opportunity.map((x) => [x.card_title, x.ko]), [['바이어상사', '선풍기 11/10까지 주문 권장']], '완료된 첫 카드의 책임자에게, 14일 넘게 남은 것은 빼고');
assert.equal(me.team, null);
assert.equal(me.empty, false);

const boss = D.buildOpsDigest({ user: BOSS, admin: true, today, now, data });
assert.equal(boss.sections.due_today.length, 0, '관리자 본인 카드는 없다');
assert.equal(boss.sections.opportunity.length, 2, '관리자는 팀 전체 재주문 시점');
assert.deepEqual(boss.team.late.map((x) => [x.card_title, x.days]), [['드립백 포장재', 8], ['휴대용 선풍기 박스', 5]]);
assert.deepEqual([boss.team.active, boss.team.client_waits, boss.team.factory_submissions, boss.team.no_owner], [3, 1, 3, 1]);

const nobody = D.buildOpsDigest({ user: { id: 'u5', full_name: '신입', account_tier: 'sub' }, today, now, data });
assert.equal(nobody.empty, true, '맡은 것이 없으면 보내지 않는다');

// 카드 한 장 보기 (업무 카드 '지금' 탭): 책임자와 상관없이 그 카드 신호만, 팀 숫자는 없다
const one = D.buildOpsDigest({ user: { id: 'u5', full_name: '신입', account_tier: 'sub' }, admin: false, today, now, data, focus: me.sections.risk[0].card_id });
const oneAll = Object.values(one.sections).flat();
assert.ok(oneAll.length > 0, '남의 카드도 카드 한 장 보기에서는 신호가 나온다');
assert.ok(oneAll.every((x) => x.card_id === me.sections.risk[0].card_id), '그 카드 신호만');
assert.equal(one.team, null);

// 영업 팔로업: 내 담당 영업 대상의 오늘·밀린 연락 (카드 없이 영업 화면으로)
const ME2 = { ...ME, email: 'me@aegis.example' };
const withSales = D.buildOpsDigest({ user: ME2, today, now, data: { ...data, prospects: [
  { id: 'p1', company: '무니스', stage: 'SENT', next_follow_up: '2026-11-02', owner_email: 'me@aegis.example' },
  { id: 'p2', company: '바이어상사', stage: 'REPLIED', next_follow_up: '2026-10-30', owner_email: 'me@aegis.example' },
  { id: 'p3', company: '다음주', stage: 'SENT', next_follow_up: '2026-11-09', owner_email: 'me@aegis.example' },
  { id: 'p4', company: '남의 영업', stage: 'SENT', next_follow_up: '2026-11-02', owner_email: 'other@aegis.example' },
] } });
const salesRows = Object.values(withSales.sections).flat().filter((x) => x.href);
assert.deepEqual(salesRows.map((x) => [x.ko, x.href]), [['무니스 연락하기', '/sales?p=p1'], ['바이어상사 연락 · 3일 지남', '/sales?p=p2']], '내 담당, 오늘·밀린 것만');
assert.match(D.digestHtml(withSales, { name: '이호민', base: 'https://x.example' }), /https:\/\/x\.example\/sales\?p=p1/, '메일에서 영업 화면으로 연결');
assert.equal(D.buildOpsDigest({ user: ME2, today, now, data: { ...data, prospects: [{ id: 'p1', company: '무니스', stage: 'SENT', next_follow_up: '2026-11-02', owner_email: 'me@aegis.example' }] }, focus: 'c1' }).sections.due_today.some((x) => x.href), false, '카드 한 장 보기에는 영업 없음');

// 고객 자료 요청: 올라온 것은 확인할 것, 3일 넘게 안 온 것은 고객 대기
const withReq = D.buildOpsDigest({ user: ME, today, now, data: { ...data, clientRequests: [
  { id: 'r1', card_id: 'c1', title: '디자인 전달 자료', status: 'OPEN', sent_at: '2026-10-27T01:00:00Z', items: [{ status: 'SUBMITTED' }, { status: 'WAITING' }, { status: 'REDO' }, { status: 'ACCEPTED' }] },
  { id: 'r2', card_id: 'c2', title: '남의 카드', status: 'OPEN', sent_at: '2026-10-01T01:00:00Z', items: [{ status: 'SUBMITTED' }] },
] } });
assert.ok(withReq.sections.to_check.some((x) => x.ko === '고객 자료 1건 확인 대기 · 디자인 전달 자료'));
assert.ok(withReq.sections.client_wait.some((x) => x.ko === '자료 요청 2건 · 6일째'));
assert.ok(!Object.values(withReq.sections).flat().some((x) => /남의 카드/.test(x.ko)), '남의 카드 자료 요청은 빼고');

const ko = D.digestText(me, { name: '이호민' });
assert.match(ko.subject, /^\[오늘 업무\] 11\/2 · 14건$/);
assert.match(ko.body, /■ 지연 위험 \(5\)\n- 휴대용 선풍기 박스 · 샘플 · 5일 지남/);
const zh = D.digestText(boss, { name: '王', lang: 'zh' });
assert.match(zh.subject, /^\[今日工作\]/);
assert.match(zh.body, /团队概况：进行中3张 · 延误2张/);
assert.match(D.digestText(me, { name: '王', lang: 'zh' }).body, /便携风扇包装盒 · 印刷（进度）/);

// 고객 대기 줄 만들기 (clientOverview 결과)
const waits = D.clientWaitsFrom({ comparison_pending: [{ card_id: 'c1', card_title: 'x', published_at: '2026-10-27T15:30:00Z' }], qc_pending: [{ card_id: 'c1', inspection_type: 'SAMPLE', published_at: '2026-10-20T00:00:00Z' }, { card_id: 'c1', decision: 'ON_HOLD', published_at: '2026-10-20T00:00:00Z' }], file_review_pending: [{ card_id: 'c2', file_name: '박스.png', requested_at: '' }] });
assert.deepEqual(waits.map((w) => [w.ko, w.since]), [['견적 비교표 선택', '2026-10-28'], ['샘플 승인', '2026-10-20']], '한국 날짜로, 보류·날짜 없는 것은 빼고');
assert.equal(D.wantsDaily({ account_tier: 'sub' }), true);
assert.equal(D.wantsDaily({ account_tier: 'sub', notification_prefs: { daily: { email: false } } }), false);
assert.equal(D.wantsDaily({ account_tier: 'client' }), false);
console.log('ops-digest pure ok');

// ── 서버 함수 ──
const R = new URL('../base44/functions/', import.meta.url).href;
const call = async (fn, body) => { const m = await import(R + fn + '/entry.ts'); const res = await m.default(new Request('https://x', { method: 'POST', body: JSON.stringify(body) })); return { status: res.status, data: await res.json() }; };
const kstNow = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const STAFF = { id: 's1', full_name: '이호민', account_tier: 'sub', tenant_id: 't1', is_active: true, email: 'lee@aegis.example' };
const ZH = { id: 's2', full_name: '王丽', account_tier: 'sub', tenant_id: 't1', is_active: true, email: 'wang@aegis.example', preferred_language: 'zh' };
const OFF = { id: 's3', full_name: '끈사람', account_tier: 'sub', tenant_id: 't1', is_active: true, email: 'off@aegis.example', notification_prefs: { daily: { email: false } } };
const IDLE = { id: 's4', full_name: '한가', account_tier: 'sub', tenant_id: 't1', is_active: true, email: 'idle@aegis.example' };
const BOSS2 = { id: 's9', full_name: '대표', account_tier: 'service', tenant_id: 't1', is_active: true, email: 'boss@aegis.example' };
globalThis.__db = {
  User: [STAFF, ZH, OFF, IDLE, BOSS2, { id: 'cl', account_tier: 'client', company_id: 'co1', is_active: true, email: 'c@x' }],
  TaskCard: [
    { id: 'c1', tenant_id: 't1', title: '선풍기 박스', title_cn: '风扇盒', status: 'IN_PROGRESS', owner_id: 's1', client_id: '' },
    { id: 'c2', tenant_id: 't1', title: '드립백', title_cn: '挂耳包', status: 'IN_PROGRESS', owner_id: 's2', client_id: '' },
    { id: 'c3', tenant_id: 't1', title: '끈 사람 카드', status: 'IN_PROGRESS', owner_id: 's3', client_id: '' },
    { id: 'x1', tenant_id: 't2', title: '다른 팀', status: 'IN_PROGRESS', owner_id: 's1' },
  ],
  CardMilestone: [
    { id: 'm1', card_id: 'c1', label: '인쇄', status: 'pending', planned_date: kstNow },
    { id: 'm2', card_id: 'c2', label: '금형', label_cn: '模具', status: 'pending', planned_date: '2020-01-01' },
    { id: 'm3', card_id: 'c3', label: '샘플', status: 'pending', planned_date: kstNow },
    { id: 'mx', card_id: 'x1', label: '다른 팀 단계', status: 'pending', planned_date: kstNow },
  ],
  TaskItem: [], FactoryRequest: [], CardChat: [], SignatureRequest: [], ProductPlan: [], Company: [], Notification: [],
};
globalThis.__emails = [];
globalThis.__user = STAFF;
let res = await call('sendDailyOpsDigest', {});
assert.equal(res.status, 403, '직원이 직접 부를 수 없다');
res = await call('getOpsDigest', {});
assert.equal(res.status, 200);
assert.deepEqual(res.data.digest.sections.due_today.map((x) => x.ko), ['인쇄 (일정)'], '내 업무 화면: 다른 팀 카드 없음');
assert.equal(res.data.receives_email, true);
globalThis.__user = null;
res = await call('sendDailyOpsDigest', {});
assert.equal(res.status, 200);
assert.deepEqual(globalThis.__emails.map((m) => m.to).sort(), ['boss@aegis.example', 'lee@aegis.example', 'wang@aegis.example'], '끈 사람·할 일 없는 사람·고객 제외');
assert.match(globalThis.__emails.find((m) => m.to === 'wang@aegis.example').subject, /今日工作/);
{ const wb = globalThis.__emails.find((m) => m.to === 'wang@aegis.example').body; assert.match(wb, /挂耳包/); assert.match(wb, />模具</); assert.match(wb, /已逾期/); assert.match(wb, /border:1px solid #0066FF;border-radius:6px/, '메일은 체크리스트 HTML'); }
{ const bb = globalThis.__emails.find((m) => m.to === 'boss@aegis.example').body; assert.match(bb, />팀 전체</); assert.match(bb, /진행 중<\/div><div[^>]*>3</); assert.match(bb, /지연 카드<\/div><div[^>]*>1</); }
assert.equal(globalThis.__db.Notification.filter((n) => n.type === 'daily_digest').length, 3);
assert.equal(globalThis.__db.Notification[0].link, '/my-work');
res = await call('sendDailyOpsDigest', {});
assert.equal(res.data.sent, 0, '같은 날 다시 불러도 다시 보내지 않는다');
assert.equal(globalThis.__emails.length, 3);
console.log('ops-digest functions ok');
const F = await import('../src/lib/opsDigest.js');
assert.deepEqual(F.SECTIONS, D.SECTIONS);
assert.deepEqual(F.SECTION_LABEL, D.SECTION_LABEL);
console.log('ops-digest mirror ok');

// ── 체크리스트 HTML 메일
{
  const r = (card_id, card_title, ko, days) => ({ card_id, card_title, card_title_cn: card_title + '(中)', ko, cn: ko.replace('업무', '任务'), days });
  const dg = { today: '2026-11-02', total: 4, sections: { due_today: [], factory_wait: [], to_check: [], opportunity: [],
    risk: [r('c1', 'SOL <프로젝트>', 'SD카드 세팅 · 업무 61일 지남', 61), r('c1', 'SOL <프로젝트>', '포장재 확인 · 업무 3일 지남', 3)],
    client_wait: [r('c2', '슬리터기', '견적 회신 · 35일째 · 각도회전', null), r('c2', '슬리터기', '견적 회신 · 4일째 · 수축비닐', null)] },
    team: { active: 35, late: [{ card_id: 'c9', card_title: '늦은 카드', card_title_cn: '迟', days: 5, owner_name: '왕리' }], client_waits: 0, factory_submissions: 0, no_owner: 30, quote_overdue: 0 } };
  const html = D.digestHtml(dg, { name: '이호민 <b>', base: 'https://app.example/' });
  assert.match(html, /alt="AEGIS"/, '아침 업무 메일도 이미지 로고');
  assert.match(html, /11\/2 \(월\) 할 일 5건/, '제목: 날짜·요일·전체 건수(팀 지연 포함)');
  assert.ok(!html.includes('<프로젝트>') && html.includes('SOL &lt;프로젝트&gt;'), '카드 제목은 HTML 이스케이프');
  assert.ok(html.includes('이호민 &lt;b&gt;'), '이름도 이스케이프');
  assert.equal((html.match(/SOL &lt;프로젝트&gt; ›/g) || []).length, 1, '같은 카드 할 일은 카드 제목 아래 한 번으로 묶는다');
  assert.equal((html.match(/border:1px solid #0066FF;border-radius:6px/g) || []).length, 4, '할 일마다 체크 상자');
  assert.ok(html.includes('href="https://app.example/task-board?card=c1"'), '카드 바로가기 링크');
  assert.ok(html.includes('href="https://app.example/my-work"'), '내 업무 버튼');
  assert.match(html, />SD카드 세팅</, '본문과 꼬리표를 나눈다');
  assert.match(html, /color:#FF4242">업무 61일 지남/, '14일 넘게 지난 일은 빨강 배지');
  assert.match(html, /color:#AD5100">업무 3일 지남/, '최근 지난 일은 주황 배지');
  assert.match(html, /color:#FF4242">35일째/, '오래 기다린 고객 회신은 빨강');
  assert.match(html, /color:#6F727B">4일째/, '며칠 안 된 대기는 회색');
  assert.match(html, /책임자 없음<\/div><div style="[^"]*font-size:20px[^"]*color:#AD5100">30/, '팀 숫자 칸');
  assert.match(html, /늦은 카드<\/a><span[^>]*> · 왕리/, '팀 지연 카드 목록');
  assert.ok(!html.includes('due_today') && !/오늘 마감 <span/.test(html), '빈 구역은 그리지 않는다');
  const zh = D.digestHtml(dg, { name: '王', lang: 'zh' });
  assert.match(zh, /11\/2（周一）共 5 项/);
  assert.ok(zh.includes('SOL &lt;프로젝트&gt;(中)') && zh.includes('任务 61일 지남'.replace('일 지남', '일 지남')), '중국어는 중국어 제목·내용');
  assert.ok(zh.includes('打开我的工作'));
  assert.deepEqual(D.splitItem('견적 회신 · 7일째 · 수축비닐'), { main: '견적 회신 · 수축비닐', tags: ['7일째'] });
  assert.deepEqual(D.splitItem('포장 기준서 확인'), { main: '포장 기준서 확인', tags: [] });
  // 메일 색은 앱 토큰(index.css 밝은 화면)과 같아야 한다
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../src/index.css', import.meta.url), 'utf8').split('.dark')[0];
  const hsl = (name) => { const m = css.match(new RegExp(`--${name}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%`)); const [h, sat, l] = m.slice(1).map(Number); const a = (sat / 100) * Math.min(l / 100, 1 - l / 100); const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase(); };
  const want = { ink: 'foreground', muted: 'muted-foreground', line: 'border', page: 'background', primary: 'primary', danger: 'destructive', warn: 'warning-text', violet: 'chart-4', success: 'success-text' };
  for (const [k, token] of Object.entries(want)) assert.equal(D.MAIL_COLORS[k], hsl(token), `메일 색 ${k} = 토큰 --${token}`);
  console.log('ops-digest html ok');
}

// ── 카드 한 장('지금' 탭): 팀 전체를 읽던 때와 결과가 같고, 조회는 몇 번으로 끝난다 (앱마다 1분 210번 한도)
{
  const { loadOpsData } = await import('../base44/shared/opsDigestData.ts');
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10), at = (n) => new Date(Date.now() + n * 86400000).toISOString();
  const T = 't1', db = { Company: [], TaskCard: [], CardMilestone: [], TaskItem: [], FactoryRequest: [], CardChat: [], Quotation: [], ClientRequest: [], SignatureRequest: [], ProductPlan: [], SalesProspect: [{ id: 'sp', tenant_id: T, stage: 'SENT', next_follow_up: day(-1), owner_email: 'x' }], QCReport: [], QualitySpec: [], FileReview: [], QuoteComparison: [], Shipment: [], PaymentStage: [], ClientApproval: [] };
  for (let i = 0; i < 27; i++) {
    const id = `k${i}`, co = `co${i % 9}`, status = i % 9 === 8 && i > 20 ? 'DONE' : ['IN_PROGRESS', 'REVIEW', 'PRODUCTION'][i % 3];
    if (i < 9) db.Company.push({ id: co, company_name: `회사${i}`, tenant_id: T });
    db.TaskCard.push({ id, tenant_id: T, title: `카드 ${i}`, status, client_id: co, client_visible: i % 9 < 5, quote_deadline: i % 4 ? '' : day(-2), owner_id: i % 2 ? 's1' : '' });
    db.CardMilestone.push({ id: `m${i}`, card_id: id, label: '금형', status: 'pending', planned_date: day(-i % 6), client_visible: true });
    db.TaskItem.push({ id: `ti${i}`, card_id: id, title: '확인', status: 'TODO', due_date: day(-(i % 3)) });
    db.Quotation.push({ id: `q${i}`, card_id: id, tenant_id: T, status: i % 2 ? 'REVIEW' : 'SENT', review_requested_at: at(-5), client_published_at: i % 2 ? '' : at(-9), quote_title: `견적 ${i}`, created_date: at(-9), updated_date: at(-9) });
    db.QCReport.push({ id: `r${i}`, card_id: id, client_visible: true, inspection_type: 'SAMPLE', qc_result: 'PASS', published_at: at(-8) });
    db.QualitySpec.push({ id: `sp${i}`, card_id: id, status: 'SENT', version: 1, sent_at: at(-7) });
    db.FileReview.push({ id: `f${i}`, card_id: id, company_id: co, status: 'PENDING', file_name: 'a.png', requested_at: at(-6) });
    db.FactoryRequest.push({ id: `fr${i}`, card_id: id, status: 'OPEN', factory_name: '공장', created_date: at(-6), items: [{ kind: 'QUOTE', status: 'WAITING' }, { kind: 'FILE', status: 'SUBMITTED' }] });
    db.CardChat.push({ id: `ch${i}`, card_id: id, sender_role: 'CLIENT', message_text: '언제 되나요', created_date: at(-1) });
    db.SignatureRequest.push({ id: `sg${i}`, card_id: id, tenant_id: T, status: 'OUT', sent_at: at(-9), created_date: at(-9), document_title: '계약' });
    if (i % 5 === 0) db.ProductPlan.push({ id: `p${i}`, tenant_id: T, company_id: co, product_key: id, product_name: '상자', order_by: day(3), monthly_usage: 10 });
  }
  globalThis.__db = db;
  const counted = () => { let n = 0; const e = createCounted((k) => { if (k !== 'get') n += 1; }); return { svc: { entities: e }, n: () => n }; };
  const { createClientFromRequest } = await import('./fnmock/mocksdk.mjs');
  const base = createClientFromRequest().asServiceRole.entities;
  function createCounted(hit) { return new Proxy({}, { get: (_, name) => new Proxy(base[name], { get: (o, k) => (...a) => { hit(k); return o[k](...a); } }) }); }
  const boss = { id: 's9', account_tier: 'service', tenant_id: T };
  const team = counted();
  const all = await loadOpsData(team.svc, T, { staffUser: boss });
  let max = 0, signals = 0;
  for (const c of db.TaskCard) {
    const one = counted();
    const data = await loadOpsData(one.svc, T, { staffUser: boss, cardId: c.id });
    const make = (d) => D.buildOpsDigest({ user: boss, admin: true, today: day(0), now: at(0), data: d, focus: c.id });
    const a = make(data), b = make(all);
    assert.deepEqual(a, b, `${c.id}: 카드 한 장만 읽어도 같은 결과`);
    max = Math.max(max, one.n()); signals += Object.values(a.sections).flat().length;
  }
  assert.ok(signals > 100, `신호 ${signals}개`);
  assert.ok(max <= 24, `카드 한 장 조회 ${max}번`);
  console.log(`ops-digest 카드 한 장 조회 최대 ${max}번 (팀 전체 ${team.n()}번)`);
}
