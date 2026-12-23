// 바로 설계 검산: 형상 프로그램(식·도형·분할·속 비우기 → STEP·금형 점검) · AI 결과 정리 · 잰 치수 비율 · 서버 함수(분석·저장·권한)
// 실행: npm run check:quick-cad  (OpenCascade WASM 을 Node 에서 띄운다)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evalExpr } from '../src/lib/cad/expr.js';
import { cleanProgram } from '../src/lib/cad/program.js';
import { TEMPLATES, templateOf, cleanAnyParams } from '../src/lib/cad/catalog.js';
import { designFrom, scaleFactor, checkProgram } from '../src/lib/quickCad.js';
import { TEMPLATE_GUIDE, QUICK_TEMPLATES, cleanQuick, cleanQuickInput, quickPrompt, PROGRAM_GUIDE } from '../base44/shared/quickCad.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ── 1. 치수 식 계산기: 숫자·이름·사칙·괄호·함수만, 나머지는 오류
assert.equal(evalExpr('width/2 - wall', { width: 100, wall: 2 }), 48);
assert.equal(evalExpr('max(2, h*0.1) + -1', { h: 50 }), 4);
assert.equal(evalExpr(12.5), 12.5);
for (const bad of ['process.exit()', 'a;b', 'width +', '2 ** 3', 'constructor', 'x[0]', '1/0']) assert.throws(() => evalExpr(bad, { width: 1 }), Error, bad);
assert.throws(() => evalExpr('nope * 2', {}), /모르는 치수 이름/);
console.log('✓ 치수 식: 허용한 문법만 계산하고 코드·모르는 이름은 막는다');

// ── 2. 프로그램 검사
const warmer = {
  params: [{ key: 'length', label: '길이', def: 100, min: 60, max: 160 }, { key: 'width', label: '폭', def: 60, min: 40, max: 100 }, { key: 'height', label: '두께', def: 22, min: 12, max: 40 }, { key: 'wall', label: '살두께', def: 1.8, min: 1.2, max: 3 }],
  parts: [
    { id: 'body', name: '케이스', material: 'ABS', mold: true, shape: { op: 'fillet', r: 'height*0.35', edges: 'all', of: { op: 'box', w: 'length', d: 'width', h: 'height', r: 'width*0.4' } }, split: { at: 'height*0.45', lower: '아래 케이스', upper: '위 케이스' }, hollow: { wall: 'wall' },
      cuts: [{ op: 'cylinder', d: 9, h: 10, at: ['length*0.25', 0, 'height-4'] }, { op: 'box', w: 8, d: 9.5, h: 3.4, at: ['-length/2', 0, 'height*0.45-1.7'] }] },
    { id: 'button', name: '버튼', material: 'ABS', mold: true, shape: { op: 'cylinder', d: 8.4, h: 4, at: ['length*0.25', 0, 'height-3'] } },
  ],
};
assert.deepEqual(cleanProgram(warmer).errors, []);
assert.match(cleanProgram({ params: [], parts: [{ name: 'x', shape: { op: 'eval', code: 'x' } }] }).errors.join(), /모르는 도형/);
assert.match(cleanProgram({ params: [], parts: [{ name: 'x', shape: { op: 'box', w: 'size', d: 1, h: 1 } }] }).errors.join(), /정의되지 않은 치수 이름: size/);
const deep = { op: 'box', w: 1, d: 1, h: 1 }; let n = deep; for (let i = 0; i < 300; i++) n = { op: 'move', of: n, by: [0, 0, 0] };
assert.match(cleanProgram({ params: [], parts: [{ name: 'x', shape: n }] }).errors.join(), /너무/);
const tp = templateOf({ template: 'program', program: cleanProgram(warmer).program, program_title: '손난로' });
assert.equal(tp.params.length, 6, '치수 4 + 금형 보강 2'); assert.match(tp.label, /손난로/);
assert.equal(templateOf({ template: 'box' }).label, TEMPLATES.box.label);
console.log('✓ 형상 프로그램 검사: 모르는 도형·정의 안 된 치수·지나친 중첩을 걸러 낸다');

// ── 3. 서버 프롬프트의 템플릿 치수 이름은 앱 카탈로그와 같아야 한다
for (const [k, g] of Object.entries(TEMPLATE_GUIDE)) {
  assert.ok(TEMPLATES[k], `카탈로그에 ${k} 없음`);
  const keys = new Set(TEMPLATES[k].params.map((p) => p.key));
  for (const key of Object.keys(g.keys)) assert.ok(keys.has(key), `${k}.${key} 가 카탈로그에 없다`);
}
assert.deepEqual(QUICK_TEMPLATES.filter((t) => t !== 'program').sort(), Object.keys(TEMPLATE_GUIDE).sort());
assert.ok(quickPrompt({ text: '길이 100', imageCount: 2 }).includes('2 image(s)') && PROGRAM_GUIDE.includes('"op":"revolve"'));
console.log('✓ 프롬프트의 템플릿·치수 이름이 앱 카탈로그와 같다');

// ── 4. AI 결과 정리
const ai = {
  title: '충전식 손난로', template: 'handheld', confidence: 1.7, scale_basis: 'REFERENCE',
  template_params: [{ key: 'length', value: '98' }, { key: 'usb', value: 'parting' }, { key: 'hack', value: '1' }, { key: 'material', value: 'PC' }],
  dims: [
    { key: 'length', label: '전체 길이', image_index: 0, a: [100, 500], b: [900, 520], value_mm: 98, basis: 'REFERENCE' },
    { key: 'width', label: '폭', image_index: 3, a: [1, 1], b: [2, 2], value_mm: 60, basis: 'GUESS' },
    { key: 'height', label: '두께', image_index: 0, a: [-50, 2000], b: [10, 10], value_mm: 21, basis: 'GUESS' },
    { key: 'nope', label: '?', image_index: 0, a: [1, 1], b: [2, 2], value_mm: 5 },
    { key: 'length', label: '중복', image_index: 0, a: [1, 1], b: [2, 2], value_mm: 5 },
  ],
};
const q = cleanQuick(ai, 1);
assert.equal(q.confidence, 1);
assert.deepEqual(q.params, { length: 98, usb: 'parting', material: 'PC' });
assert.deepEqual(q.dims.map((d) => d.key), ['length', 'width', 'height']);
assert.equal(q.dims[1].image_index, -1, '없는 이미지 번호의 선은 지운다');
assert.deepEqual(q.dims[2].a, [0, 1000], '좌표는 0~1000 으로 자른다');
const qp = cleanQuick({ template: 'program', program_json: JSON.stringify(warmer), dims: [{ key: 'length', value_mm: 100, image_index: -1 }] }, 0);
assert.equal(qp.program.parts.length, 2); assert.equal(qp.dims[0].key, 'length');
assert.equal(cleanQuick({ template: 'program', program_json: '{oops' }, 0).program_error, '형상 프로그램을 읽지 못했습니다');
assert.equal(cleanQuickInput({}).error, '사진·손그림을 올리거나 만들 제품을 적어 주세요');
assert.equal(cleanQuickInput({ uploads: [{ name: 'a.gif', data: 'x'.repeat(200) }], text: '' }).error, '사진·손그림을 올리거나 만들 제품을 적어 주세요');
assert.match(cleanQuickInput({ uploads: [{ name: 'big.jpg', data: 'A'.repeat(12 * 1024 * 1024) }] }).error, /8MB/);
console.log('✓ AI 결과 정리: 모르는 치수·중복·없는 사진·범위 밖 좌표를 걸러 낸다');

// ── 5. 잰 치수 → 비율
assert.equal(scaleFactor(q.dims, { length: 120 }).toFixed(3), (120 / 98).toFixed(3));
assert.equal(scaleFactor(q.dims, {}), 1);
const d0 = designFrom(q, 'handheld', {});
assert.equal(d0.params.length, 98); assert.equal(d0.params.material, 'PC');
const d1 = designFrom(q, 'handheld', { length: 120 });
assert.equal(d1.params.length, 120, '잰 값은 그대로');
assert.equal(d1.params.width, Math.round(60 * (120 / 98) * 10) / 10, '어림 치수는 같은 비율로');
assert.equal(d1.params.wall, d0.params.wall, '살두께는 비율로 바꾸지 않는다');
const written = { ...q, dims: q.dims.map((d) => (d.key === 'width' ? { ...d, basis: 'WRITTEN' } : d)) };
assert.equal(designFrom(written, 'handheld', { length: 120 }).params.width, 60, '적힌 치수는 비율로 바꾸지 않는다');
const huge = designFrom(q, 'handheld', { length: 2000 });
assert.ok(huge.clamped.includes('length') && huge.params.length === TEMPLATES.handheld.params.find((p) => p.key === 'length').max);
const toBox = designFrom(q, 'box', { length: 120 });
assert.equal(toBox.template, 'box'); assert.ok(toBox.params.width > 0);
const prog = checkProgram(qp);
const dp = designFrom(qp, 'program', { length: 130 }, prog.program);
assert.equal(dp.params.length, 130); assert.equal(dp.params.width, 60 * 1.3, '프로그램 치수도 비율로'); assert.equal(dp.params.wall, 1.8);
console.log('✓ 잰 치수: 한 곳만 재도 나머지는 비율로, 적힌 값·살두께는 그대로, 범위 밖은 자른다');

// ── 6. 솔리드: 프로그램 → 분할·속 비우기 → STEP → 금형 점검
const ocInit = (await import(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.js'))).default;
const R = await import(path.join(root, 'node_modules/replicad/dist/replicad.js'));
R.setOC(await ocInit({ wasmBinary: fs.readFileSync(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.wasm')) }));
const { buildAssembly } = await import('../src/lib/cad/builders.js');
const { analyzeMold } = await import('../src/lib/moldReview/analyzeCore.js');
const { buildMoldReport } = await import('../src/lib/moldReview/report.js');
const occt = await (await import(path.join(root, 'node_modules/occt-import-js/dist/occt-import-js.js'))).default();
const quiet = async (fn) => { const w = process.stdout.write.bind(process.stdout); process.stdout.write = (s, ...a) => (/\*{5}|Step File|WorkSession|Transfer/.test(String(s)) ? true : w(s, ...a)); try { return await fn(); } finally { process.stdout.write = w; } };

const asm = buildAssembly(R, 'program', { length: 110, _bosses: 0, _lip: 0 }, warmer); // 보강은 9번에서 따로 본다
assert.deepEqual(asm.parts.map((p) => p.name), ['아래 케이스', '위 케이스', '버튼']);
assert.deepEqual(asm.notes, []);
const vol = (s) => R.measureVolume(s);
const solid = 110 * 60 * 22;
const shells = vol(asm.parts[0].shape) + vol(asm.parts[1].shape);
assert.ok(shells < solid * 0.3 && shells > solid * 0.05, `속을 비웠다 (${(shells / 1000).toFixed(1)} cm3)`);
const [[x0, , z0], [x1, , z1]] = asm.parts[1].shape.boundingBox.bounds;
assert.ok(Math.abs(x1 - x0 - 110) < 0.5 && Math.abs(z0 - 22 * 0.45) < 0.01 && Math.abs(z1 - 22) < 0.5, '치수·분할 높이가 맞다');
const step = await quiet(async () => new Uint8Array(await R.exportSTEP(asm.parts.map((p) => ({ shape: p.shape, name: p.id, color: p.color })), { unit: 'MM' }).arrayBuffer()));
const back = occt.ReadStepFile(step, null);
assert.ok(back.success && back.meshes.length === 3, 'STEP 을 다시 열면 부품 3개');
const m = asm.parts[1].shape.mesh({ tolerance: 0.05, angularTolerance: 0.1 });
const res = analyzeMold(Float32Array.from(m.vertices), Uint32Array.from(m.triangles), {}, () => {});
const rep = buildMoldReport(res, { materialKey: 'ABS' });
assert.ok(rep.items.length > 0 && res.summary, '위 케이스 금형 점검이 돈다');
console.log(`✓ 프로그램 솔리드: 상·하 케이스 분할 + 살두께 속 비우기 + 버튼 구멍 → STEP 부품 3개 · 금형 점검 (주의 ${rep.counts.mid} / 높음 ${rep.counts.hi})`);

const bottle = { params: [{ key: 'd', label: '지름', def: 70, min: 40, max: 120 }, { key: 'h', label: '높이', def: 200, min: 80, max: 300 }, { key: 'wall', label: '살두께', def: 2, min: 1, max: 4 }],
  parts: [{ id: 'body', name: '몸통', material: 'PP', mold: true, shape: { op: 'revolve', points: [[0, 0], ['d/2', 0], ['d/2', 'h*0.75'], ['d*0.18', 'h*0.9'], ['d*0.18', 'h'], [0, 'h']] }, hollow: { wall: 'wall', open: 'top' } }] };
const b = buildAssembly(R, 'program', {}, bottle);
assert.ok(vol(b.parts[0].shape) < Math.PI * 35 * 35 * 200 * 0.2, '병은 속이 비었다');
assert.ok(Math.abs(b.parts[0].shape.boundingBox.bounds[1][2] - 200) < 0.5);
const loft = { params: [{ key: 'h', label: '높이', def: 120, min: 50, max: 200 }], parts: [{ id: 'shade', name: '갓', material: 'PC', mold: true, shape: { op: 'loft', sections: [{ profile: { shape: 'circle', d: 140 }, z: 0 }, { profile: { shape: 'rrect', w: 80, d: 80, r: 20 }, z: 'h' }] } }] };
assert.ok(vol(buildAssembly(R, 'program', {}, loft).parts[0].shape) > 0);
const filletTooBig = { params: [], parts: [{ id: 'p', name: '판', material: 'ABS', mold: true, shape: { op: 'fillet', r: 50, of: { op: 'box', w: 40, d: 40, h: 4 } } }] };
const fb = buildAssembly(R, 'program', {}, filletTooBig);
assert.ok(fb.parts.length === 1 && fb.notes.some((x) => /모서리 R/.test(x)), '못 만든 R 은 빼고 메모');
assert.throws(() => buildAssembly(R, 'program', {}, { params: [], parts: [{ name: 'x', shape: { op: 'nope' } }] }), /형상 프로그램 오류/);
console.log('✓ 회전체(병·윗면 열림) · 로프트(갓) · 못 만든 R 메모 · 잘못된 프로그램 오류');

// ── 7. 서버 함수
globalThis.__db = {};
const shot = (n) => ({ name: `p${n}.png`, type: 'image/png', data: Buffer.from(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 3, 0x20, 0, 0, 2, 0x58, ...new Array(120).fill(0)])).toString('base64') });
let llmArgs = null;
globalThis.__llm = async (a) => { llmArgs = a; return ai; };
const fn = (await import('../base44/functions/quickCad/entry.ts')).default;
const call = async (body) => { const r = await fn(new Request('https://x', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
globalThis.__user = { id: 'u1', tenant_id: 't1', account_tier: 'client', full_name: '고객' };
assert.equal((await call({ action: 'analyze', text: 'x' })).status, 403, '고객 계정은 못 쓴다');
globalThis.__user = { id: 'u1', tenant_id: 't1', account_tier: 'service', full_name: '김이지' };
assert.equal((await call({ action: 'analyze' })).status, 400);
const an = await call({ action: 'analyze', text: '길이 100 손난로', uploads: [shot(1), shot(2)] });
assert.equal(an.status, 200);
assert.equal(llmArgs.file_urls.length, 2); assert.ok(llmArgs.prompt.includes('길이 100 손난로'));
assert.deepEqual(an.body.result.images.map((i) => [i.width_px, i.height_px]), [[800, 600], [800, 600]]);
assert.equal(an.body.result.template, 'handheld');
assert.equal((globalThis.__db.ProtoProject || []).length, 0, '분석은 아무것도 저장하지 않는다');
assert.equal((await call({ action: 'save', title: '', mold_design: { template: 'box' } })).status, 400);
assert.equal((await call({ action: 'save', title: 'x', mold_design: { template: 'rocket' } })).status, 400);
const sv = await call({ action: 'save', title: '손난로 초안', mold_design: { template: 'program', program: warmer, params: { length: 110, wall: 1.8, 'bad key': 1, x: { y: 1 } }, program_title: '손난로' }, uploads: [shot(1)], quick: { summary: '요약', measured: [{ key: 'length', label: '길이', value: 110 }], unknowns: ['살두께'] } });
assert.equal(sv.status, 200);
const proj = globalThis.__db.ProtoProject[0];
assert.equal(proj.tenant_id, 't1'); assert.equal(proj.stage, 'DESIGN');
assert.equal(proj.dev.mold_design.template, 'program');
assert.deepEqual(proj.dev.mold_design.params, { length: 110, wall: 1.8 }, '이상한 치수 값은 버린다');
assert.equal(proj.dev.mold_design.program.parts.length, 2);
assert.equal(proj.files.length, 1); assert.equal(proj.files[0].category, 'REFERENCE'); assert.equal(proj.files[0].uri, 'private://p1.png');
assert.ok(!('device_name' in proj.dev), '장치 이름 등은 워크벤치 기본값에 맡긴다');
console.log('✓ 서버: 고객 계정 차단 · 분석은 저장 없이 사진 2장을 AI 에 · 저장은 새 시제품 + 설계 값 + 참고 사진');

// ── 8. 2단계: 표준 부품 · 말로 고치기 · 수정 기록
const { STD_PARTS, STD_KEYS, buildStdParts, cleanStd, fastenerIds } = await import('../src/lib/cad/stdParts.js');
const { applyEdit, restoreVersion, diffVersions, dirFromNormal } = await import('../src/lib/cad/cadEdit.js');
const { STD_GUIDE, cleanEdit, cleanEditInput, editPrompt } = await import('../base44/shared/quickCad.ts');
assert.deepEqual(Object.keys(STD_GUIDE).sort(), [...STD_KEYS].sort(), '서버 표준 부품 목록 = 앱 목록');
for (const k of STD_KEYS) {
  const [sp] = buildStdParts(R, [{ std: k, at: [[0, 0, 0]] }]);
  const [[x0, y0, z0], [x1, y1, z1]] = sp.shape.boundingBox.bounds;
  const size = [x1 - x0, y1 - y0, z1 - z0].sort((a, b) => a - b), want = [...STD_PARTS[k].size].sort((a, b) => a - b);
  assert.ok(size.every((v, i) => Math.abs(v - want[i]) < 0.6), `${k} 크기 ${size.map((v) => v.toFixed(1))} ≈ ${want}`);
  assert.ok(z1 < 3.6, `${k}: 몸통은 아래(−Z)로 뻗는다`);
}
const screws = buildStdParts(R, [{ std: 'screw_m3x8', at: [[10, 0, 22], [-10, 0, 22]], dir: '-z' }, { std: 'usb_c', at: [[0, -55, 10]], dir: 'y' }]);
assert.equal(screws[0].name, 'M3×8 나사 ×2'); assert.equal(screws[0].mold, false);
const [[, uy0], [, uy1]] = screws[1].shape.boundingBox.bounds;
assert.ok(Math.abs(uy0 + 55) < 0.01 && Math.abs(uy1 + 55 - 7.3) < 0.01, 'dir y: 몸통이 +Y 로 들어간다');
assert.equal(cleanStd([{ std: 'rocket', at: [[0, 0, 0]] }, { std: 'nut_m3', at: [[1e9, 0, 0]] }, { std: 'nut_m3', at: [[1, 2, 3]], dir: 'up' }]).map((x) => x.dir).join(), '-z');
assert.ok(fastenerIds([{ std: 'screw_m3x8', at: [[0, 0, 0]] }, { std: 'magnet_d6x3', at: [[0, 0, 0]] }]).has('std_1') && !fastenerIds([{ std: 'magnet_d6x3', at: [[0, 0, 0]] }]).has('std_1'));
assert.equal(dirFromNormal([0, 0, 1]), '-z'); assert.equal(dirFromNormal([0, -0.9, 0.1]), 'y');
console.log(`✓ 표준 부품 ${STD_KEYS.length}종: 크기·끼우는 방향·여러 자리 합치기·나사는 간섭 검사 제외`);

// 서버 정리
const mdP = { template: 'program', params: { length: 110, width: 60, height: 22, wall: 1.8 }, program: warmer, std: [] };
assert.equal(cleanEditInput({ mold_design: mdP }).error, '무엇을 고칠지 적거나 말해 주세요');
const ei = cleanEditInput({ instruction: '구멍 키워', mold_design: mdP, pin: { part_id: 'body_upper', point: [27, 0, 22.4], normal: ['x', 0, 1] }, parts: [{ id: 'a', name: 'b', bbox: [0, 0, 0, 1, 1, 1] }] });
assert.deepEqual(ei.value.pin.normal, [0, 0, 1], '법선이 이상하면 위쪽으로 본다');
assert.equal(cleanEditInput({ instruction: 'x', mold_design: mdP, pin: { point: ['a', 0, 0] } }).value.pin, null, '점이 숫자가 아니면 핀 없음');
const ei2 = cleanEditInput({ instruction: '여기', mold_design: mdP, pin: { part_id: 'body_upper', part_name: '위 케이스', point: [27, 0, 22.4], normal: [0, 0, 1] } });
assert.deepEqual(ei2.value.pin.point, [27, 0, 22.4]);
assert.ok(editPrompt({ md: mdP, instruction: '여기', pin: ei2.value.pin, parts: [], hasImage: true }).includes('위 케이스'));
const bigger = JSON.parse(JSON.stringify(warmer)); bigger.parts[0].cuts[0].d = 12; bigger.params.push({ key: 'btn_d', label: '버튼 구멍', def: 12, min: 6, max: 20 });
const ce = cleanEdit({ kind: 'program', program_json: JSON.stringify(bigger), summary: '버튼 구멍 9 → 12', std_changed: true, std_parts: [{ std: 'screw_m3x8', name: '케이스 나사', at: [[30, 20, 22], ['x', 1, 2]], dir: '-z' }, { std: 'warp_drive', at: [[0, 0, 0]] }] }, mdP);
assert.equal(ce.kind, 'program'); assert.equal(ce.std.length, 1); assert.equal(ce.std[0].at.length, 1);
assert.equal(cleanEdit({ kind: 'params', params: [{ key: 'width', value: '80' }] }, mdP).kind, 'none', '형상 프로그램에 치수만 바꾸기는 안 된다');
const cp = cleanEdit({ kind: 'params', params: [{ key: 'width', value: '80' }, { key: 'evil', value: '1' }] }, { template: 'box', params: {} });
assert.deepEqual(cp.params, { width: 80 });
assert.match(cleanEdit({ kind: 'none' }, mdP).error, /바꿀 내용/);
console.log('✓ 수정 요청 정리: 핀·부품 목록·이미지 크기, AI 결과의 프로그램·치수·표준 부품 걸러 내기');

// 적용 · 기록 · 비교 · 되돌리기
const v1 = applyEdit(mdP, ce, { request: '버튼 구멍 키우고 나사', by: '김이지', at: '2026-11-29T10:00:00Z' });
assert.deepEqual(v1.history.map((h) => h.n), [0, 1]);
assert.equal(v1.params.btn_d, 12, '새 치수는 기본값으로'); assert.equal(v1.params.length, 110, '남은 치수는 그대로');
assert.equal(v1.std.length, 1);
const dd = diffVersions(v1.history[0], v1.history[1]).map((x) => x.text);
assert.ok(dd.some((t) => /btn_d|버튼 구멍/.test(t)) && dd.some((t) => /구멍|형상 바뀜/.test(t)) && dd.some((t) => /표준 부품 추가: M3×8/.test(t)), dd.join(' | '));
const v2 = applyEdit(v1, { kind: 'none', std: [] }, { request: '나사 빼기' });
const restored = restoreVersion(v2, 1, { by: '김이지' });
assert.equal(restored.std.length, 1); assert.equal(restored.history.at(-1).request, 'v1 으로 되돌리기'); assert.equal(restored.history.length, 4);
assert.throws(() => applyEdit(mdP, { kind: 'program', program: { params: [], parts: [{ name: 'x', shape: { op: 'nuke' } }] } }), /문제가 있어/);
assert.throws(() => applyEdit({ template: 'box', params: {} }, { kind: 'none', error: '못 고침' }), /못 고침/);
const boxEdit = applyEdit({ template: 'box', params: { width: 100 } }, cp);
assert.equal(boxEdit.params.width, 80); assert.ok(boxEdit.params.depth > 0, '템플릿 치수는 정리해서 채운다');
let many = mdP; for (let i = 0; i < 25; i++) many = applyEdit(many, { kind: 'none', std: [] }, { request: `r${i}` });
assert.equal(many.history.length, 20, '기록은 20개까지');
console.log('✓ 수정 기록: v0 자동 저장 · 바뀐 점 비교 · 되돌리기도 기록 · 잘못된 수정 거부 · 20개 제한');

// 표준 부품이 붙은 조립: 나사는 보스에 박혀도 간섭으로 치지 않는다
const { checkInterference } = await import('../src/lib/cad/interference.js');
const baseAsm = buildAssembly(R, 'box', {});
const boss = baseAsm.parts.find((p) => p.id === 'upper_case');
const [[bx0, by0], [bx1, by1, bz1]] = boss.shape.boundingBox.bounds;
const spot = [bx1 - 18, (by0 + by1) / 2, bz1 + 1]; // 윗면 오른쪽 (버튼 구멍이 없는 곳)
const extra = buildStdParts(R, [{ std: 'screw_m3x8', at: [spot], dir: '-z' }, { std: 'magnet_d6x3', at: [spot], dir: '-z' }]);
const vmesh = (s) => { const m = s.mesh({ tolerance: 0.08, angularTolerance: 0.2 }); return { V: Float32Array.from(m.vertices), F: Uint32Array.from(m.triangles) }; };
const all = [...baseAsm.parts, ...extra].map((p) => ({ id: p.id, name: p.name, group: p.group, ...vmesh(p.shape) }));
const fast = fastenerIds([{ std: 'screw_m3x8', at: [[0, 0, 0]] }, { std: 'magnet_d6x3', at: [[0, 0, 0]] }]);
const it = checkInterference(all, { skip: (a, b) => fast.has(a) || fast.has(b) });
assert.ok(!it.overlaps.some((o) => [o.a, o.b].includes('std_1')), '나사는 빼고');
assert.ok(it.overlaps.some((o) => [o.a, o.b].includes('std_2')), '자석이 케이스에 파고들면 잡는다');
console.log('✓ 표준 부품 간섭: 나사·인서트·너트는 빼고, 자석 같은 부품이 파고들면 잡는다');

// 서버: edit
globalThis.__llm = async (a) => { llmArgs = a; return { kind: 'program', program_json: JSON.stringify(bigger), summary: '버튼 구멍 9 → 12 mm', std_changed: false }; };
const ed = await call({ action: 'edit', instruction: '여기 구멍 12 로', mold_design: mdP, pin: { part_id: 'body_upper', part_name: '위 케이스', point: [27, 0, 22], normal: [0, 0, 1] }, view_image: shot(1).data, parts: [] });
assert.equal(ed.status, 200); assert.equal(ed.body.edit.kind, 'program'); assert.equal(ed.body.edit.std, null);
assert.equal(llmArgs.file_urls.length, 1, '3D 화면을 AI 에 같이 보낸다'); assert.ok(llmArgs.prompt.includes('[27,0,22]'));
assert.equal((await call({ action: 'edit', instruction: 'x', mold_design: { template: 'rocket' } })).status, 400);
console.log('✓ 서버 edit: 3D 화면·찍은 위치를 AI 에, 결과는 저장 없이 돌려준다');

// ── 9. 3단계 ①: 금형 보강 (나사 보스 · 맞물림 턱 · 자동 나사)
const { REINFORCE_PARAMS } = await import('../src/lib/cad/program.js');
const cw = cleanProgram(warmer).program;
assert.ok(REINFORCE_PARAMS.every((r) => cw.params.some((q) => q.key === r.key)), '나누고 속 비운 부품이 있으면 보강 치수를 붙인다');
assert.ok(!cleanProgram(bottle).program.params.some((q) => q.key === '_bosses'), '나누지 않은 병에는 붙이지 않는다');
assert.equal(designFrom(qp, 'program', { length: 200 }, prog.program).params._lip, prog.program.params.find((q) => q.key === '_lip').def, '맞물림 턱은 비율로 바꾸지 않는다');
const plain = buildAssembly(R, 'program', { length: 110, _bosses: 0, _lip: 0 }, warmer);
const strong = buildAssembly(R, 'program', { length: 110 }, warmer);
assert.equal(plain.parts.length, 3); assert.equal(strong.parts.length, 4);
const scr = strong.parts.find((p) => p.fastener);
assert.ok(scr && /체결 나사 ×4/.test(scr.name) && scr.std === 'screw_m2_6x8', scr?.name);
assert.deepEqual(strong.notes, []);
const dv = (i) => vol(strong.parts[i].shape) - vol(plain.parts[i].shape);
assert.ok(dv(0) > 300 && dv(1) > 50, `보스·턱만큼 늘었다 (아래 +${dv(0).toFixed(0)}, 위 +${dv(1).toFixed(0)} mm3)`);
const [[, , lz0], [, , lz1]] = strong.parts[0].shape.boundingBox.bounds;
assert.ok(Math.abs(lz1 - (22 * 0.45 + 1.2)) < 0.05, `아래 케이스 위로 턱 1.2 mm (${lz1.toFixed(2)})`);
const meshOf = (s) => { const m = s.mesh({ tolerance: 0.05, angularTolerance: 0.1 }); return { V: Float32Array.from(m.vertices), F: Uint32Array.from(m.triangles) }; };
const fastS = new Set(strong.parts.filter((p) => p.fastener).map((p) => p.id));
const itS = checkInterference(strong.parts.map((p) => ({ id: p.id, name: p.name, group: p.group, ...meshOf(p.shape) })), { skip: (a, b) => fastS.has(a) || fastS.has(b) });
assert.deepEqual(itS.overlaps, [], '턱과 홈, 위·아래 보스가 서로 파고들지 않는다');
const two = buildAssembly(R, 'program', { _bosses: 2, _lip: 2.5, wall: 1.2 }, warmer);
assert.ok(/×2/.test(two.parts.find((p) => p.fastener).name));
const thin = buildAssembly(R, 'program', { _bosses: 0, _lip: 1.5, wall: 1.0 }, { ...warmer, params: warmer.params.map((q) => (q.key === 'wall' ? { ...q, min: 0.8 } : q)) });
assert.ok(thin.notes.some((n) => /맞물림 턱/.test(n)), '살두께가 얇으면 턱을 빼고 알린다');
const mUp = meshOf(strong.parts[1].shape);
const repUp = buildMoldReport(analyzeMold(mUp.V, mUp.F, {}, () => {}), { materialKey: 'ABS' });
console.log(`✓ 금형 보강: 보스 4·턱 1.2 mm·M2.6 나사 자동, 간섭 없음, 보스 수·턱 치수 조절, 얇으면 턱 빼고 알림 (위 케이스 금형 점검 높음 ${repUp.counts.hi} · 주의 ${repUp.counts.mid})`);

// ── 10. 3단계 ②: 도면(실제 솔리드 3면 투영) · 공차표
const { partDrawingSvg, keyFits, toleranceRows, toleranceCsv, generalTol, shrinkOf } = await import('../src/lib/devkit/partDrawing.js');
assert.deepEqual([2, 5, 20, 60, 200, 500].map(generalTol), [0.1, 0.1, 0.2, 0.3, 0.5, 0.8], 'ISO 2768-m 선형 허용차');
assert.equal(shrinkOf('ABS'), 0.5); assert.equal(shrinkOf('PP'), 1.5); assert.equal(shrinkOf('알루미늄'), null);
const flat = (x) => (Array.isArray(x) ? x.flat(Infinity) : [x]).filter(Boolean);
const { DRAWING_VIEWS } = await import('../src/lib/cad/catalog.js');
// 투영 방향 확인: 윗면 구멍(x −10, y −5)은 평면도 왼쪽 아래에 보이고, 오른쪽면 구멍(y +4)은 우측면도 오른쪽에 보인다
{
  const probe = R.makeBox([-20, -10, 0], [20, 10, 10]).cut(R.makeCylinder(2, 5, [-10, -5, 6], [0, 0, 1])).cut(R.makeCylinder(1, 5, [21, 4, 3], [-1, 0, 0]));
  const arcStart = (v) => { const d = flat(R.drawProjection(probe, DRAWING_VIEWS[v]).visible.toSVGPaths()).find((x) => /A/.test(x)); return d ? d.split(' ').slice(1, 3).map(Number) : null; };
  assert.deepEqual(arcStart('top'), [-8, 5], '평면도: 위에서 보고 앞(−Y)이 아래');
  assert.deepEqual(arcStart('right'), [4, -2], '우측면도: +X 에서 보고 앞이 왼쪽');
}
const projOf = (shape) => Object.fromEntries(['top', 'front', 'right'].map((v) => { const pr = R.drawProjection(shape, DRAWING_VIEWS[v]); const bb = pr.visible.boundingBox.bounds; return [v, { vis: flat(pr.visible.toSVGPaths()), hid: flat(pr.hidden.toSVGPaths()), bb: [[bb[0][0], bb[0][1]], [bb[1][0], bb[1][1]]] }]; }));
const upPart = strong.parts[1];
const upInfo = { name: upPart.name, material: upPart.material, weight: 14.1, bbox: [...upPart.shape.boundingBox.bounds[0], ...upPart.shape.boundingBox.bounds[1]], mold: true };
const views = projOf(upPart.shape);
assert.ok(views.top.vis.length > 5 && views.front.hid.length > 0, '보이는 선·숨은 선(보스·턱)이 나온다');
const mdS = { template: 'program', program: cleanProgram(warmer).program, params: strong.params };
const fitsS = keyFits(mdS, strong.params);
assert.ok(fitsS.some((f) => /보스 나사 구멍/.test(f.item) && f.value === 'Ø2.20') && fitsS.some((f) => /맞물림 턱 높이/.test(f.item)) && fitsS.every((f) => f.item_zh), '맞춤 치수(한·중)');
assert.ok(!keyFits({ template: 'program' }, { wall: 2, _bosses: 0, _lip: 0 }).some((f) => /보스|턱/.test(f.item)), '보강을 끄면 보스·턱 치수도 빠진다');
const dwg = partDrawingSvg({ title: '손난로', part: upInfo, views, fits: fitsS, docNo: 'HW-01', rev: 'v2', date: '2026-11-29', sheet: [2, 2] });
assert.match(dwg.svg, /<svg[^>]+viewBox="0 0 420 297"/);
assert.ok(dwg.svg.includes('110 ±0.3') && dwg.svg.includes('60 ±0.3'), '전체 치수와 일반 공차');
assert.ok(dwg.svg.includes('俯视图') && dwg.svg.includes('第三角') && dwg.svg.includes('ISO 2768-m') && dwg.svg.includes('수축률 약 0.5 %'), '한·중 표기·공차·수축률');
assert.ok(/척도 · 比例<\/text><text[^>]*>1:1 \(A3\)/.test(dwg.svg), `110 mm 부품은 1:1 (${dwg.scale})`);
fs.writeFileSync(path.join(process.env.QC_OUT || '/tmp', 'quickcad-drawing.svg'), dwg.svg);
const trows = toleranceRows(strong.parts.map((p) => ({ ...p, bbox: [...p.shape.boundingBox.bounds[0], ...p.shape.boundingBox.bounds[1]], weight: 10 })));
assert.ok(trows.length === 3 && !trows.some((r) => /나사/.test(r.name)), '사출 부품만 (케이스 2 + 버튼, 나사는 빼고)');
const csv = toleranceCsv({ title: '손난로', rows: trows, fits: fitsS });
const upRow = csv.split('\r\n').find((l) => l.startsWith('"위 케이스"')) || '';
assert.ok(csv.charCodeAt(0) === 0xfeff && /^"위 케이스","ABS","110","0\.3","60","0\.3","[\d.]+","0\.2","0\.5"/.test(upRow) && csv.includes('止口高度'), upRow);
console.log(`✓ 도면: 실제 솔리드 3면 투영(숨은 선 포함) · 전체 치수 ±ISO 2768-m · 맞춤 치수 · 한·중 표제란 (척도 ${dwg.scale}) · 공차표 CSV`);

// ── 11. 3단계 ③: 공장 DFM 회신 반영
const { cleanDfm, cleanDfmInput, cleanReply, cleanReplyInput, dfmPrompt } = await import('../base44/shared/quickCad.ts');
const { addRound, setItem, setReply, roundStats, replyInput, replyText, roundCsv } = await import('../src/lib/cad/dfm.js');
assert.equal(cleanDfmInput({ mold_design: mdP }).error, '공장이 보낸 파일을 올리거나 메시지를 붙여 넣어 주세요');
assert.match(cleanDfmInput({ text: 'x', mold_design: mdP, uploads: [{ name: 'big.pdf', data: 'A'.repeat(12 * 1024 * 1024) }] }).error, /8MB/);
const din = cleanDfmInput({ text: '上壳螺柱根部太厚', mold_design: mdP, uploads: [{ name: 'dfm.pdf', data: 'JVBER'.repeat(40) }, { name: 'x.docx', data: 'A'.repeat(200) }], parts: [{ id: 'body_upper', name: '위 케이스', bbox: [0, 0, 0, 1, 1, 1] }] });
assert.equal(din.value.files.length, 1, 'pdf·이미지만'); assert.equal(din.value.files[0].type, 'application/pdf');
assert.ok(dfmPrompt({ md: mdP, parts: din.value.parts, text: din.value.text, fileCount: 1 }).includes('上壳螺柱'));
const aiDfm = { factory: '东莞某模具', summary: '보스 뿌리 두께와 구배 지적', items: [
  { original: '上壳螺柱根部壁厚太厚，会缩水', title: '보스 뿌리 수축', category: 'RIB_BOSS', severity: 'HIGH', part_id: 'body_upper', location: '오른쪽 아래 보스', point: [30, -20, 20], proposal: '보스 뿌리 살두께 1.6 mm 로', proposal_zh: '螺柱根部壁厚改为1.6mm', instruction: '위 케이스 보스 뿌리를 1.6 으로', auto: true },
  { original: '外观面咬花需要2°拔模', title: '외관 부식 구배', category: 'DRAFT', severity: 'MEDIUM', part_id: 'nope', point: [1, 2, 3], proposal: '구배 2°', instruction: '', auto: true },
  { original: '模具费增加2000元', title: '금형비', category: 'COST', severity: 'LOW', proposal: '', auto: false, decision_needed: '금형비 수용 여부' },
  { original: '', proposal: '' },
] };
const cd = cleanDfm(aiDfm, ['body_upper', 'body_lower']);
assert.equal(cd.items.length, 3, '빈 항목은 버린다');
assert.equal(cd.items[1].part_id, ''); assert.equal(cd.items[1].point, null, '모르는 부품이면 위치도 버린다');
assert.equal(cd.items[1].auto, false, '고칠 문장이 없으면 자동 적용 불가');
assert.deepEqual(cd.items[0].point, [30, -20, 20]); assert.equal(cd.items[0].auto, true);
let mdD = addRound(mdP, { ...cd, sources: ['dfm.pdf'] }, { by: '김이지', at: '2026-11-29T11:00:00Z' });
const rid = mdD.dfm[0].id;
assert.deepEqual(roundStats(mdD.dfm[0]), { OPEN: 3, APPLIED: 0, HOLD: 0, REJECTED: 0, total: 3, high: 1 });
// 적용 흐름: 말로 고치기 결과 → 수정 기록 vN → 항목에 버전
const edited = applyEdit(mdD, { kind: 'program', program: bigger, summary: '보스 뿌리 1.6' }, { request: '공장 DFM #1: 보스 뿌리 수축' });
mdD = setItem(edited, rid, 1, { status: 'APPLIED', version: edited.history.at(-1).n });
mdD = setItem(mdD, rid, 2, { status: 'REJECTED', note: '외관 부식 없음' });
assert.equal(mdD.dfm.length, 1, '설계 수정 뒤에도 DFM 기록이 남는다');
assert.equal(mdD.history.at(-1).request, '공장 DFM #1: 보스 뿌리 수축');
const ri = replyInput(mdD.dfm[0]);
assert.deepEqual(ri.map((x) => x.decision), ['APPLIED', 'REJECTED', 'HOLD'], '대기는 보류로');
assert.equal(ri[0].version, 'v1'); assert.equal(ri[1].note, '외관 부식 없음'); assert.equal(ri[2].note, '금형비 수용 여부');
assert.equal(cleanReplyInput({ items: [] }).error, '회신할 항목이 없습니다');
const replyRes = cleanReply({ intro_zh: '感谢贵司的DFM评审。', items: [{ no: 1, reply_zh: '已将螺柱根部壁厚改为1.6mm（v1）。' }, { no: 9, reply_zh: '??' }], closing_zh: '请确认。' }, [1, 2, 3]);
assert.equal(replyRes.items.length, 1);
mdD = setReply(mdD, rid, replyRes);
const rt = replyText(mdD.dfm[0], { title: '손난로' });
assert.ok(rt.includes('感谢贵司') && rt.includes('1. [已修改] 上壳螺柱根部壁厚太厚') && !rt.includes('(设计版本 v1)') && /v1/.test(rt) && rt.includes('2. [不修改]') && rt.includes('3. [暂缓]'), rt);
assert.ok(roundCsv(mdD.dfm[0]).includes('"반영 안 함"'));
let many2 = mdP; for (let i = 0; i < 12; i++) many2 = addRound(many2, cd); assert.equal(many2.dfm.length, 10, '회차는 10개까지');
// 서버
globalThis.__llm = async (a) => { llmArgs = a; return a.response_json_schema.properties.intro_zh ? { intro_zh: '感谢', items: [{ no: 1, reply_zh: '已修改' }], closing_zh: '请确认' } : aiDfm; };
const sd = await call({ action: 'dfm', text: '上壳螺柱根部太厚', mold_design: mdP, uploads: [{ name: 'dfm.pdf', type: 'application/pdf', data: 'JVBER'.repeat(40) }], parts: [{ id: 'body_upper', name: '위 케이스' }] });
assert.equal(sd.status, 200); assert.equal(sd.body.dfm.items.length, 3); assert.equal(llmArgs.file_urls.length, 1); assert.deepEqual(sd.body.dfm.sources, ['dfm.pdf']);
const sr = await call({ action: 'dfm_reply', title: '손난로', items: ri });
assert.equal(sr.status, 200); assert.equal(sr.body.reply.items[0].reply_zh, '已修改');
console.log('✓ 공장 DFM: 요청 정리(모르는 부품·빈 항목 거름) · 적용 → 수정 기록 vN · 반영/보류/반영 안 함 · 중국어 회신서 · 기록표 · 서버');

// 14. 굽힌 브래킷(모양 고르기) · 늘어놓기 한도 · 떨어진 조각 알림
{
  const { SHAPES, shapeDesign } = await import('../src/lib/cad/shapeLibrary.js');
  const { bracketSpec } = await import('../src/lib/cad/bracket.js');
  const size = (s) => { const [a, b] = s.boundingBox.bounds; return [0, 1, 2].map((i) => Math.round((b[i] - a[i]) * 100) / 100); };
  const NOHOLE = { bh_n: 0, sh_n: 0 };
  const cases = [
    ['bracket_l', { t: 0.5, r_in: 0.3, base: 8, side: 8, width: 5, corner: 0, ...NOHOLE }],
    ['bracket_l', {}],
    ['bracket_l', { t: 6, r_in: 9, base: 200, side: 300, width: 150, corner: 20, bh_d: 13, bh_pitch: 80, bh_pos: 120, sh_d: 13, sh_pitch: 80, sh_pos: 220 }],
    ['bracket_l', { r_in: 0 }],
    ['bracket_u', { t: 0.5, r_in: 0.5, base: 10, side: 6, side2: 6, width: 5, corner: 0, ...NOHOLE }],
    ['bracket_u', {}],
    ['bracket_u', { t: 5, r_in: 8, base: 300, side: 120, side2: 200, width: 160, corner: 15, bh_n: 4, bh_d: 11, bh_pitch: 60, sh_n: 3, sh_d: 11, sh_pitch: 45, sh_pos: 70 }],
  ];
  for (const [key, over] of cases) {
    const d = shapeDesign(key, '스테인리스');
    const p = cleanAnyParams('program', { ...d.params, ...over }, d.program);
    for (const [k, v] of Object.entries(over)) assert.equal(p[k], v, `${key} ${k} 범위 안`);
    const a = buildAssembly(R, 'program', p, d.program), s = a.parts[0].shape;
    const want = bracketSpec(d.program.parts[0].shape, (x) => evalExpr(x, p));
    assert.ok(Math.abs(vol(s) / want.volume - 1) < 1e-4, `${key} 부피 ${vol(s)} / ${want.volume}`);
    assert.deepEqual(size(s), [p.base, p.width, key === 'bracket_u' ? Math.max(p.side, p.side2) : p.side], `${key} 크기`);
    assert.equal(a.parts.length, 1); assert.equal(a.parts[0].mold, false); assert.equal(a.parts[0].material, '스테인리스');
    assert.ok(!a.notes.some((n) => /떨어진 조각/.test(n)));
  }
  // 처음 값은 알릴 것이 없어야 하고, 만들 수 없는 값은 이유와 가능한 범위를 알려 준다
  const build = (key, over) => { const d = shapeDesign(key); return buildAssembly(R, 'program', { ...d.params, ...over }, d.program); };
  for (const s of SHAPES.filter((x) => x.group === 'sheet')) assert.deepEqual(build(s.key, {}).notes, []);
  assert.throws(() => build('bracket_l', { side: 5, r_in: 5, ...NOHOLE }), /세운 판 높이 5 mm 가 너무 짧습니다 \(굽힌 곳이 7 mm 를 차지합니다\)\. 8 mm 이상/);
  assert.throws(() => build('bracket_u', { base: 8, r_in: 5, ...NOHOLE }), /밑판 길이 8 mm .* 15 mm 이상/);
  assert.throws(() => build('bracket_l', { bh_pos: 5 }), /굽힌 곳에 걸립니다\. 6\.25~37\.65 mm/);
  assert.throws(() => build('bracket_l', { bh_pos: 39 }), /판 밖으로 나갑니다/);
  assert.throws(() => build('bracket_l', { sh_n: 5 }), /폭 40 mm 를 벗어납니다/);
  assert.throws(() => build('bracket_l', { corner: 30 }), /끝 모서리 R 30 mm 가 너무 큽니다/);
  assert.ok(build('bracket_l', { bh_pos: 8 }).notes.some((n) => /구멍이 늘어날 수 있습니다/.test(n)), '굽힘에 가까운 구멍');
  assert.ok(build('bracket_l', { r_in: 0.5 }).notes.some((n) => /갈라질 수/.test(n)));
  assert.match(cleanProgram({ params: [], parts: [{ name: 'x', shape: { op: 'bracket', kind: 'Z', t: 1, r: 1, w: 10, base: 20, side: 20 } }] }).errors.join(), /브래킷 종류/);
  assert.match(cleanProgram({ params: [], parts: [{ name: 'x', shape: { op: 'bracket', kind: 'L', t: 1, w: 10, base: 20 } }] }).errors.join(), /치수가 빠졌습니다 \(r, side\)/);
  // 케이스에 붙이기 + STEP 다시 읽기
  const shape = { op: 'bracket', kind: 'L', t: 2, r: 2, w: 20, base: 25, side: 30, base_hole: { d: 4.5, pos: 16 } };
  const withCase = cleanProgram({ params: [], parts: [{ name: '케이스', shape: { op: 'box', w: 100, d: 60, h: 20, at: [0, 0, 30] } }, { name: '브래킷', material: '강판', mold: false, multi: true, shape: { op: 'array', count: 2, step: [60, 0, 0], of: { op: 'move', by: [-30, 0, 0], of: shape } } }] }).program;
  assert.equal(withCase.parts[1].multi, true);
  const wa = buildAssembly(R, 'program', {}, withCase);
  assert.deepEqual(wa.notes.filter((n) => /떨어진/.test(n)), []);
  const one = await R.exportSTEP([{ shape: build('bracket_u', {}).parts[0].shape, name: 'bracket' }]).arrayBuffer();
  const back = await quiet(() => occt.ReadStepFile(new Uint8Array(one), null)); assert.ok(back.success); assert.equal(back.meshes.length, 1);
  // 늘어놓기: 25개 이상도 그대로, 한도(60)를 넘으면 알린다
  const holes = (count) => ({ params: [], parts: [{ name: '판', shape: { op: 'cut', from: { op: 'box', w: 400, d: 10, h: 2 }, tools: [{ op: 'array', count, step: [5, 0, 0], of: { op: 'cylinder', d: 2, h: 4, at: [-190, 0, -1] } }] } }] });
  const cutVol = (n) => Math.round((8000 - vol(buildAssembly(R, 'program', {}, holes(n)).parts[0].shape)) / (Math.PI * 2));
  assert.equal(cutVol(30), 30); assert.equal(cutVol(60), 60);
  const over = buildAssembly(R, 'program', {}, holes(70));
  assert.ok(over.notes.some((n) => /늘어놓기 70개는 한도를 넘어 60개만/.test(n)));
  // 떨어진 조각: 알린다. multi 면 알리지 않는다
  const two2 = (multi) => ({ params: [], parts: [{ name: '블록', ...(multi ? { multi } : {}), shape: { op: 'union', of: [{ op: 'box', w: 5, d: 5, h: 5 }, { op: 'box', w: 5, d: 5, h: 5, at: [20, 0, 0] }] } }] });
  assert.ok(buildAssembly(R, 'program', {}, two2(false)).notes.some((n) => /블록: 서로 떨어진 조각 2개/.test(n)));
  assert.deepEqual(buildAssembly(R, 'program', {}, two2(true)).notes, []);
  console.log('✓ 굽힌 브래킷 ㄱ자·ㄷ자: 부피·크기 일치 · 못 만드는 치수는 이유와 범위 · 케이스에 붙이기 · STEP · 늘어놓기 60개 · 떨어진 조각 알림');
}

// 15. 기어·랙
{
  const { SHAPES, shapeDesign } = await import('../src/lib/cad/shapeLibrary.js');
  const { gearSpec, makeGear, rackSpec, meshGears, meshRack, toothForm } = await import('../src/lib/cad/gear.js');
  const N = Number, near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} / ${b}`);
  const build = (key, over, mat) => { const d = shapeDesign(key, mat); return buildAssembly(R, 'program', { ...d.params, ...over }, d.program); };
  const dist = (n) => Number(/중심거리 ([\d.]+) mm/.exec(n.join())?.[1]);
  const span = (s) => { const [a, b] = s.boundingBox.bounds; return [0, 1, 2].map((i) => b[i] - a[i]); };
  // 부피(공식)·바깥지름: 작은 값, 보통 값, 큰 값, 비틀린 것
  for (const [m, z, h, helix, bore] of [[0.3, 10, 1, 0, 0], [1, 20, 8, 0, 5], [5, 150, 40, 0, 60], [1, 24, 10, 20, 5]]) {
    const s = gearSpec({ m, z, h, helix, bore }, N), o = makeGear(R, s);
    near(vol(o) / s.volume, 1, 1e-3, `기어 ${m}/${z} 부피`); near(span(o)[0], m * z / Math.cos(helix * Math.PI / 180) + 2 * m, 1e-3, '바깥지름'); near(span(o)[2], h, 1e-6, '두께');
    assert.equal(o.solids.length, 1);
  }
  // 비틀림 +는 오른쪽: 앞에서 보아 위로 갈수록 이가 오른쪽(+X)으로 간다
  {
    const s = gearSpec({ m: 1, z: 20, h: 2.3, helix: 20 }, N), o = makeGear(R, s), a = -Math.PI / 2 + s.twist; // -90° 에도 이가 있다 (잇수 20)
    const at = (t) => { try { return vol(o.clone().intersect(R.makeCylinder(0.05, 0.02, [Math.cos(t) * 10.8, Math.sin(t) * 10.8, 2.27]))); } catch { return 0; } };
    assert.ok(s.twist > 0 && at(a) > 1e-4 && at(-Math.PI / 2 - s.twist) < 1e-6, '오른쪽 비틀림');
  }
  // 한 쌍: 중심거리, 3D 로 돌려도 겹치지 않는다. 좁히거나 이가 어긋나면 걸린다
  const hit = (a, b) => { try { return vol(a.clone().intersect(b)); } catch { return 0; } };
  for (const [z1, z2, helix] of [[20, 40, 0], [15, 21, -25]]) {
    const a = build('gear_pair', { z1, z2, helix, h: 4 }), [g1, g2] = a.parts.map((p) => p.shape), c = (z1 + z2) / 2 / Math.cos(helix * Math.PI / 180);
    near(dist(a.notes), c, 0.001, '중심거리'); assert.ok(a.notes.some((n) => /이 하나만큼 돌려 보아 겹치지 않습니다/.test(n)));
    for (const k of [0, 0.3, 0.6]) assert.ok(hit(g1.clone().rotate((360 / z1) * k, [0, 0, 0], [0, 0, 1]), g2.clone().rotate((-360 / z2) * k, [c, 0, 0], [0, 0, 1])) < 1e-6, `${z1}:${z2} 겹침`);
    assert.ok(hit(g1, g2.clone().translate([-0.3, 0, 0])) > 0.01); assert.ok(hit(g1, g2.clone().rotate(180 / z2, [c, 0, 0], [0, 0, 1])) > 0.5);
  }
  const f20 = toothForm(1, 20, 0, 0.1), f40 = toothForm(1, 40, 0, 0.1);
  assert.equal(meshGears(f20, f40, 30).ok, true); assert.equal(meshGears(f20, f40, 29.8).ok, false); near(meshGears(f20, f40, 29.8).depth, 0.0205, 0.002, '0.2 mm 좁힌 깊이');
  assert.equal(meshGears(f20, { ...f40, ra: NaN }, 30).failed, true, '계산 실패를 겹침 없음으로 넘기지 않는다');
  assert.ok(build('gear_pair', { m: 3, z1: 10, z2: 150, bore1: 0, h: 2 }).notes.some((n) => /mm 파고듭니다/.test(n)), '큰 톱니에 적은 잇수');
  // 랙: 어떤 잇수에서도 이가 골에 들어간다
  for (const z1 of [20, 21, 22, 23]) {
    const a = build('gear_rack', { z1, h: 2, len: 40 }), [g, k] = a.parts.map((p) => p.shape);
    assert.ok(hit(g, k) < 1e-6 && hit(g, k.clone().translate([0, 0.3, 0])) > 0.01, `랙 ${z1}`);
    assert.ok(hit(g.clone().rotate(180 / z1, [0, 0, 0], [0, 0, 1]), k.clone().translate([Math.PI / 2, 0, 0])) < 1e-6, '반 이 굴림');
    assert.ok(a.notes.some((n) => /랙과 기어.*겹치지 않습니다/.test(n)));
  }
  { const s = rackSpec({ m: 1, len: 60, h: 3, base: 3, mate: 20 }, N); assert.equal(meshRack(s.partner, s, 9.8).ok, false); }
  // 못 만드는 값은 이유와 범위
  assert.throws(() => gearSpec({ m: 1, z: 8, h: 5 }, N), /잇수 8 로는 만들 수 없습니다\. 10~150/);
  assert.throws(() => gearSpec({ m: 20, z: 20, h: 5 }, N), /모듈 20 .*0\.3~10/);
  assert.throws(() => build('gear', { bore1: 17 }), /축 구멍 17 mm 가 너무 큽니다\. 16\.5 mm 이하/);
  assert.throws(() => build('gear', { gap: 0.8 }), /이 사이 틈 0\.8 mm .*0~0\.4 mm/);
  assert.throws(() => build('rack', { m: 5, len: 10 }), /랙 길이 10 mm/);
  assert.ok(build('gear', { z1: 12 }).notes.some((n) => /잇수 12 는 적은 편/.test(n)));
  { const a = build('gear', { z1: 5 }); assert.equal(a.params.z1, 10); assert.ok(a.notes.some((n) => /잇수 5 은\(는\) 범위\(10~150\)를 벗어나 10 으로/.test(n))); }
  assert.match(cleanProgram({ params: [], parts: [{ name: 'x', shape: { op: 'gear', m: 1, z: 20 } }] }).errors.join(), /기어 치수가 빠졌습니다 \(h\)/);
  // 처음 값: 주의가 없고 화면의 간섭 검사에서도 걸리지 않는다. 플라스틱만 금형 점검
  const { checkInterference } = await import('../src/lib/cad/interference.js');
  for (const s of SHAPES.filter((x) => x.group === 'gear')) {
    const a = build(s.key, {}, 'POM'); assert.equal(a.notes.length, a.parts.length + 1, `${s.key}: ${a.notes.join(' / ')}`); assert.ok(a.parts.every((p) => p.mold));
    { const b = build(s.key, {}, '강철'); assert.ok(b.parts.every((p) => !p.mold)); assert.equal(b.notes.length, b.parts.length); }
    const mesh = a.parts.map((p) => { const m = p.shape.mesh({ tolerance: 0.08, angularTolerance: 0.2 }); return { id: p.id, name: p.name, V: Float32Array.from(m.vertices), F: Uint32Array.from(m.triangles) }; });
    if (mesh.length > 1) assert.deepEqual(checkInterference(mesh, {}).overlaps, [], `${s.key} 간섭`);
  }
  const step = await R.exportSTEP(build('gear_pair', {}).parts.map((p) => ({ shape: p.shape, name: p.name }))).arrayBuffer();
  const back = await quiet(() => occt.ReadStepFile(new Uint8Array(step), null)); assert.ok(back.success); assert.equal(back.meshes.length, 2);
  assert.ok(build('gear', { helix: 20 }, 'POM').notes.some((n) => /돌려서 뺍니다/.test(n)));
  // 사진 배율로 모듈·틈을 늘리지 않는다
  const gp = shapeDesign('gear_pair').program, d2 = designFrom({ dims: [{ key: 'h', value_mm: 8, basis: 'GUESS' }], program: gp }, 'program', { h: 16 }, gp);
  assert.equal(d2.params.m, 1); assert.equal(d2.params.gap, 0.1); assert.equal(d2.params.h, 16); assert.equal(d2.params.bore2, 16);
  console.log('✓ 기어·랙: 부피·바깥지름 일치 · 한 쌍과 랙은 돌려도 안 겹치고 어긋나면 걸림 · 오른쪽 비틀림 · 못 만드는 값 이유와 범위 · 간섭 검사 · STEP · 배율 제외');
}

// 16. 배관·손잡이
{
  const { SHAPES, shapeDesign } = await import('../src/lib/cad/shapeLibrary.js');
  const { pipeSpec, makePipe } = await import('../src/lib/cad/pipe.js');
  const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} / ${b}`);
  const build = (key, over, mat) => { const d = shapeDesign(key, mat); return buildAssembly(R, 'program', { ...d.params, ...over }, d.program); };
  const made = (n) => { const s = pipeSpec(n, Number); const o = makePipe(R, s); near(vol(o) / s.volume, 1, 1e-3, `관 부피 ${JSON.stringify(n)}`); assert.equal(o.solids.length, 1); return [s, o]; };
  // 부피 = 단면적 × 중심선 길이 (손으로 계산한 값과 비교): 작은 값, 보통 값, 큰 값, 입체, 곡선
  { const [s, o] = made({ path: [[0, 0, 0], [0, 0, 100], [80, 0, 100]], d: 20, t: 1.5, r: 40 }); near(vol(o), (Math.PI / 4) * (400 - 289) * (60 + 40 + 20 * Math.PI), 0.5, 'ㄱ자 배관'); near(s.length, 100 + 20 * Math.PI, 1e-6, '중심선'); }
  made({ path: [[0, 0, 0], [6, 0, 0], [6, 5, 2]], d: 1, t: 0.2, r: 1.5 });
  made({ path: [[0, 0, 0], [0, 0, 900], [700, 0, 900], [700, 600, 900]], d: 100, t: 5, r: 200 });
  { const n = 60, c = { curve: true, path: Array.from({ length: n / 5 + 1 }, (_, i) => { const a = (Math.PI * i * 5) / n; return [50 * Math.cos(a), 50 * Math.sin(a), 0]; }), start: [0, 1, 0], end: [0, -1, 0], d: 8 }; const [s] = made(c); near(s.length, 50 * Math.PI, 0.02, '반원을 지나는 곡선 길이'); near(s.minR, 50, 1, '반원 휨'); }
  // 모든 고르기: 처음 값은 알림 없이 만들어지고 금형 점검을 하지 않는다
  for (const s of SHAPES.filter((x) => x.group === 'pipe')) { const a = build(s.key, {}); assert.equal(a.notes.length, 1, `${s.key}: ${a.notes.join(' / ')}`); assert.equal(a.parts[0].mold, false); assert.equal(a.parts[0].shape.solids.length, 1); }
  // 손잡이: 바닥에 닿고, 바깥 높이와 설치 간격이 넣은 값과 같다
  for (const key of ['handle_u', 'handle_arc']) { const [a, b] = build(key, {}).parts[0].shape.boundingBox.bounds; near(a[2], 0, 1e-3, '바닥'); near(b[2], key === 'handle_u' ? 35 : 40, 0.02, '높이'); near(b[0] - a[0], 140, 0.05, '폭'); }
  near(vol(build('handle_u', { eh_d: 0 }).parts[0].shape) - vol(build('handle_u', {}).parts[0].shape), 2 * (Math.PI / 4) * 3.3 ** 2 * 10, 0.05, '끝 구멍');
  // 못 만드는 값은 이유와 범위
  assert.throws(() => build('pipe_l', { r: 5 }), /굽힘 R 5 mm 는 바깥지름의 절반보다 커야 합니다\. 10\.2~80 mm/);
  assert.throws(() => build('pipe_l', { r: 90 }), /점 2·3 사이에 들어가지 않습니다\. 10\.2~80 mm/);
  assert.throws(() => build('pipe_l', { t: 15 }), /관 두께 15 mm .*0\.1~9\.9 mm/);
  assert.throws(() => build('handle_u', { eh_depth: 30 }), /끝의 곧은 부분보다 깊습니다\. 15 mm 이하/);
  assert.throws(() => build('handle_arc', { span: 20, height: 100 }), /봉끼리 겹칩니다/);
  assert.throws(() => build('pipe_points', { n: 5, x4: 80, y4: 0, z4: 0, x5: -60, y5: 0, z5: 20, r: 10 }), /스스로 부딪힙니다|되돌아갑니다/);
  assert.throws(() => pipeSpec({ path: [[0, 0, 0], [100, 0, 0], [100, 50, 0], [50, 50, 0], [50, -50, 0]], d: 12, r: 15 }, Number), /스스로 부딪힙니다/);
  assert.throws(() => pipeSpec({ path: [[0, 0, 0], [50, 0, 0], [10, 0, 0]], d: 5, r: 5 }, Number), /되돌아갑니다/);
  assert.ok(build('pipe_l', { r: 25 }).notes.some((n) => /1\.5배\(30 mm\)보다 작아 굽힐 때 관이 찌그러지거나/.test(n)));
  assert.match(cleanProgram({ params: [], parts: [{ name: 'x', shape: { op: 'pipe', path: [[0, 0, 0]], d: 5 } }] }).errors.join(), /관 치수가 빠졌습니다/);
  assert.match(cleanProgram({ params: [], parts: [{ name: 'x', shape: { op: 'pipe', path: [[0, 0, 0], [0, 0, 'nope'], [9, 0, 9]], d: 5, r: 5 } }] }).errors.join(), /정의되지 않은 치수 이름: nope/);
  // 점 수 줄이기 · 저장했다 여는 형태(JSON) · STEP
  assert.match(build('pipe_points', { n: 2 }).notes[0], /중심선 길이 60 mm$/); assert.match(build('pipe_points', { n: 6 }).notes[0], /굽힘 4곳/);
  const saved = JSON.parse(JSON.stringify(shapeDesign('handle_arc'))); assert.deepEqual(cleanProgram(saved.program).errors, []);
  const step = await R.exportSTEP([{ shape: build('handle_arc', {}).parts[0].shape, name: 'handle' }]).arrayBuffer();
  const back = await quiet(() => occt.ReadStepFile(new Uint8Array(step), null)); assert.ok(back.success); assert.equal(back.meshes.length, 1);
  console.log('✓ 배관·손잡이: 부피·중심선 길이 일치 · 곡선 · 끝 나사 구멍 · 못 만드는 값 이유와 범위 · 스스로 부딪히는 길 · STEP');
}

console.log('\nquick-cad ok');
