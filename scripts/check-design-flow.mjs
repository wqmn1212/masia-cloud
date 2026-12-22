// 설계 흐름 잇기 검산 (가짜 SDK): 3면도 → 3D → 시제품, STEP 부품표·금형 검토 → 시제품, 2D CAD 도면함 → 카드·시제품, 설계 자료실
// 실행: npm run check:design-flow
import assert from 'node:assert/strict';
import fs from 'node:fs';
await import('./fnmock/register.mjs');
const { programFromThreeView } = await import('../src/lib/cad/fromThreeView.js');
const { restoreVersion } = await import('../src/lib/cad/cadEdit.js');
const { attachDesign } = await import('../base44/shared/quickCad.ts');
const { bomSheet, bomFile, moldReviewText } = await import('../src/lib/protoSave.js');
const { readXlsx } = await import('../src/lib/xlsxLite.js');

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('✓', name); };
const id = (c) => c.repeat(24);
const [P1, P2, POTHER, C1, COTHER, D1, DX, V1] = ['a', 'b', 'c', 'd', 'e', 'f', '1', '2'].map(id);
const oldMd = { template: 'box', params: { width: 100 }, dfm: [{ id: 'old' }], history: [{ n: 0, request: '', template: 'box', params: { width: 90 } }, { n: 1, request: '폭 100', template: 'box', params: { width: 100 } }] };
globalThis.__db = {
  ProtoProject: [
    { id: P1, tenant_id: 't1', title: '스피커', stage: 'BUILD', files: [{ id: 'keep', name: 'a.pdf', uri: 'private://a.pdf' }], dev: { mcu: 'esp32c3', features: [{ id: 'f1' }], mold_design: oldMd } },
    { id: P2, tenant_id: 't1', title: '빈 시제품', dev: { mcu: 'x' } }, { id: POTHER, tenant_id: 't2', title: '남의 시제품' },
  ],
  TaskCard: [{ id: C1, tenant_id: 't1', title: '카드' }, { id: COTHER, tenant_id: 't2', title: '남의 카드' }],
  CadDrawing: [{ id: V1, root_id: V1, tenant_id: 't1', title: '스피커 외형', rev: 1, projection: 'third', dxf_file_uri: 'private://v1.dxf', dxf_file_name: 'v1.dxf', dxf_size: 10, created_date: '2026-12-01' }, { id: 'v2', root_id: V1, tenant_id: 't1', title: '스피커 외형', rev: 2, projection: 'first', dxf_file_uri: 'private://v2.dxf', dxf_file_name: 'v2.dxf', created_date: '2026-12-02' }, { id: 'v9', tenant_id: 't2', title: '남의 3면도', rev: 1, dxf_file_uri: 'private://v9.dxf' }],
  PrivateDrawing: [{ id: D1, owner_id: 'u1', tenant_id: 't1', name: '판금.dwg', file_uri: 'private://d1.dwg', size: 5, project_title: '2D CAD 도면함' }, { id: DX, owner_id: 'u2', tenant_id: 't1', name: '남의것.dxf', file_uri: 'private://x.dxf', size: 5 }],
  CardAttachment: [],
};
globalThis.__user = { id: 'u1', tenant_id: 't1', account_tier: 'service', full_name: '대표', email: 'boss@example.com' };
const load = async (f) => (await import(`../base44/functions/${f}/entry.ts`)).default;
const [quick, priv, archive] = await Promise.all(['quickCad', 'privateDrawings', 'designArchive'].map(load));
const call = async (fn, body) => { const r = await fn(new Request('http://x', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };

const c = programFromThreeView({ title: '스피커 외형', shape: 'box', width: 120, depth: 80, height: 35, corner_r: 8, split_z: 15, wall: 2, features: [{ id: 'b', name: '버튼', type: 'button', face: 'top', kind: 'round', x: 60, y: 40, d: 8, protrude: 1.5 }] });
const md = { template: 'program', params: c.params, program: c.program, program_title: c.title, three_view: { drawing_id: V1, title: '스피커 외형', rev: 1, notes: c.notes }, summary: { parts: [{ id: 'body_lower', hi: 0 }] } };
const save = (extra) => call(quick, { action: 'save', title: '새 스피커', mold_design: md, uploads: [], ...extra });

await ok('3면도 설계를 이미 있는 시제품에 붙인다: 다른 값·파일·단계는 그대로, 앞 설계는 남는다', async () => {
  const r = await save({ project_id: P1 });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual([r.body.project.id, r.body.attached, r.body.replaced], [P1, true, true]);
  const p = globalThis.__db.ProtoProject[0];
  assert.equal(globalThis.__db.ProtoProject.length, 3, '새 시제품을 만들지 않는다');
  assert.deepEqual([p.title, p.stage, p.dev.mcu, p.dev.features.length], ['스피커', 'BUILD', 'esp32c3', 1]);
  assert.equal(p.dev.mold_design.params.width, 120); assert.ok(p.dev.mold_design.program.parts[0].hollow.inner, '안쪽 공간까지 저장된다');
  assert.equal(p.dev.mold_design.three_view.drawing_id, V1); assert.equal(p.dev.mold_design.summary.parts.length, 1, '금형 점검 요약도 남는다');
  assert.deepEqual(p.files.map((f) => f.id), ['keep', `cad_${V1}`], '원래 파일 + 3면도 DXF');
  assert.equal(p.dev.mold_design_old[0].params.width, 100); assert.equal(p.dev.mold_design_old[0].history.length, 2);
  assert.deepEqual(p.dev.mold_design.history.map((h) => h.n), [0, 1, 2, 3]); assert.deepEqual(p.dev.mold_design.dfm, [{ id: 'old' }]);
  const back = restoreVersion(p.dev.mold_design, 2); assert.deepEqual([back.template, back.params.width], ['box', 100], '수정 기록에서 앞 설계로 되돌릴 수 있다');
  assert.equal(globalThis.__db.CadDrawing[0].project_id, P1);
});
await ok('두 번 붙여도 DXF 는 한 번만, 앞 설계는 계속 쌓인다', async () => {
  await save({ project_id: P1 }); const p = globalThis.__db.ProtoProject[0];
  assert.equal(p.files.length, 2); assert.equal(p.dev.mold_design_old.length, 2);
});
await ok('설계가 없던 시제품, 새 시제품에도 저장된다', async () => {
  let r = await save({ project_id: P2 }); assert.deepEqual([r.body.attached, r.body.replaced], [true, false]);
  assert.equal(globalThis.__db.ProtoProject[1].dev.mold_design_old, undefined); assert.equal(globalThis.__db.ProtoProject[1].dev.mcu, 'x');
  r = await save({}); assert.equal(r.status, 200); assert.equal(globalThis.__db.ProtoProject.at(-1).title, '새 스피커');
  assert.equal((await save({ title: '' })).status, 400, '새 시제품은 이름이 있어야 한다');
});
await ok('남의 팀 시제품에는 붙일 수 없고, 남의 3면도 파일은 따라오지 않는다', async () => {
  assert.equal((await save({ project_id: POTHER })).status, 404); assert.equal((await save({ project_id: 'none' })).status, 404);
  await call(quick, { action: 'save', title: 'x', uploads: [], mold_design: { ...md, three_view: { drawing_id: 'v9', title: 'x' } } });
  assert.equal(globalThis.__db.ProtoProject.at(-1).files.length, 0);
});
await ok('앞 설계가 너무 커지면 지우지 않고 저장을 막는다', () => {
  assert.throws(() => attachDesign({ mold_design: oldMd, mold_design_old: [{ x: 'a'.repeat(1_600_000) }] }, md), /새 시제품으로/);
});

await ok('2D CAD 도면함 → 시제품·카드로 보내기 (고객에게는 안 보임, 두 번 보내면 한 번만)', async () => {
  const send = (b) => call(priv, { project_id: 'cad-library', action: 'send', id: D1, ...b });
  let r = await send({ target_project: P2, target_card: C1 }); assert.deepEqual(r.body, { sent: ['project', 'card'], already: [] });
  const f = globalThis.__db.ProtoProject[1].files.at(-1); assert.deepEqual([f.name, f.uri, f.category], ['판금.dwg', 'private://d1.dwg', 'DRAWING']);
  const a = globalThis.__db.CardAttachment[0]; assert.deepEqual([a.card_id, a.file_url, a.client_visible, a.tenant_id], [C1, 'private://d1.dwg', false, 't1']);
  r = await send({ target_project: P2, target_card: C1 }); assert.deepEqual(r.body, { sent: [], already: ['project', 'card'] });
  assert.equal(globalThis.__db.CardAttachment.length, 1);
  assert.equal((await send({})).status, 400); assert.equal((await send({ target_project: POTHER })).status, 404); assert.equal((await send({ target_card: COTHER })).status, 404);
  assert.equal((await send({ target_project: P2, target_card: COTHER })).status, 404);
  assert.equal((await call(priv, { project_id: 'cad-library', action: 'send', id: DX, target_project: P2 })).status, 404, '남의 도면은 보낼 수 없다');
});

await ok('설계 자료실: 3면도는 번호를 묶어 한 줄, 2D CAD 도면함은 본인 도면만', async () => {
  let r = await call(archive, { action: 'list' }); assert.equal(r.status, 200, JSON.stringify(r.body));
  const v = r.body.items.filter((x) => x.kind === 'three_view'); assert.equal(v.length, 1, '남의 팀 3면도는 안 보인다');
  assert.equal(v[0].files.length, 2); assert.match(v[0].detail, /^R02 · 번호 2개 · 1각법/); assert.equal(v[0].link, '/quick-cad?tab=three-view&drawing=v2');
  assert.deepEqual(r.body.items.filter((x) => x.kind === 'cad2d').map((x) => x.title), ['판금.dwg']);
  assert.equal((await call(archive, { action: 'sign', ref: 'private://v1.dxf' })).status, 200);
  assert.equal((await call(archive, { action: 'sign', ref: 'private://x.dxf' })).status, 404, '남의 비공개 도면은 주소를 알아도 못 연다');
  globalThis.__user = { id: 'boss', tenant_id: 't1', account_tier: 'master', email: 'm@example.com' };
  r = await call(archive, { action: 'list' }); assert.equal(r.body.items.filter((x) => x.kind === 'cad2d').length, 0, '대표에게도 남의 비공개 도면은 안 보인다');
  assert.equal((await call(archive, { action: 'sign', ref: 'private://x.dxf' })).status, 404);
});

await ok('부품표 엑셀·금형 검토 글: 시제품 파일로 넣을 내용', async () => {
  const parts = [{ part_name: 'body', display_name: '본체', quantity: 2, material: 'ABS', weight_g: 12.345, bbox_x_mm: 10 }, { part_name: 'screw', is_purchased: true }];
  assert.equal(bomSheet(parts)[1][7], 12.35);
  const f = bomFile(parts, '조립 도면.step'); assert.equal(f.name, '조립_도면-부품표.xlsx');
  const [sheet] = await readXlsx(new Uint8Array(await f.arrayBuffer())); assert.deepEqual([sheet.rows.length, sheet.rows[1][1], Number(sheet.rows[1][3])], [3, '본체', 2]);
  const t = moldReviewText([{ part_name: '하판', material: 'ABS', pull_direction: '+Z', high_count: 1, caution_count: 0, issues: [{ level: 'hi', title_ko: '언더컷', text_ko: '있음', title_zh: '倒扣', text_zh: '有' }], spec_ko: '지시', spec_zh: '要求' }]);
  assert.ok(t.includes('[높음] 언더컷') && t.includes('倒扣') && t.includes('要求'));
});
await ok('연결 필드와 화면 연결', () => {
  for (const e of ['MoldReview', 'BomItem']) assert.ok(JSON.parse(fs.readFileSync(`base44/entities/${e}.jsonc`, 'utf8')).properties.project_id, e);
  const src = (f) => fs.readFileSync(f, 'utf8');
  assert.match(src('src/components/quickcad/ThreeViewDrawing.jsx'), /3D 설계로 넘기기/);
  assert.match(src('src/pages/MoldReview.jsx'), /project_id: projectId/); assert.match(src('src/pages/BomExtractor.jsx'), /project_id: projectId/);
});
console.log(`design-flow ok (${n})`);
