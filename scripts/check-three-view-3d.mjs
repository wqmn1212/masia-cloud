// 3면도 → 3D 설계 넘기기 검산: 넘긴 형상 프로그램을 OpenCascade 로 실제로 만들어, 3면도 화면의 3D(치수표에서 바로 만든 것)와
// 부품마다 자리·크기·부피를 맞춰 본다. 옮기지 못한 것은 빠짐없이 메모로 나오는지도 본다.
// 실행: npm run check:three-view-3d
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { programFromThreeView } from '../src/lib/cad/fromThreeView.js';
import { cleanProgramParams } from '../src/lib/cad/program.js';
import { threeViewStep, verifyStep, screenBody, stepFileName } from '../src/lib/cad/threeViewStep.js';
import { shellGeometries, partSolid } from '../src/components/quickcad/threeViewMesh.js';
import { cleanBrief, copiesOf } from '../base44/shared/threeView.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ocInit = (await import(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.js'))).default;
const R = await import(path.join(root, 'node_modules/replicad/dist/replicad.js'));
R.setOC(await ocInit({ wasmBinary: fs.readFileSync(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.wasm')) }));
const { buildAssembly } = await import('../src/lib/cad/builders.js');
const { programToStep } = await import('../src/lib/cad/programStep.js');
const occt = await (await import(path.join(root, 'node_modules/occt-import-js/dist/occt-import-js.js'))).default();

const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a.toFixed(2)} ≠ ${b.toFixed(2)} (±${tol.toFixed(2)})`);
// three 메시: 부피와 외곽 상자 (three X, 높이, −Y → 형상 프로그램 좌표)
function measure(g) {
  const p = g.attributes.position, ix = g.index; let vol = 0; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; const n = ix ? ix.count : p.count;
  const at = (i) => { const k = ix ? ix.getX(i) : i; return [p.getX(k), -p.getZ(k), p.getY(k)]; };
  for (let i = 0; i < n; i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
  }
  return { vol: Math.abs(vol), lo, hi };
}
const F = (o) => ({ id: 'a', name: '부품', type: 'button', face: 'top', kind: 'round', ...o });
const box = { title: '스피커', shape: 'box', width: 120, depth: 80, height: 35, corner_r: 8, split_z: 15, wall: 2, edge_top: 3, edge_bottom: 2 };
const NOBOSS = { _bosses: 0, _lip: 0 };

function compare(name, brief, { volTol = 0.02 } = {}) {
  const b = cleanBrief(brief);
  const c = programFromThreeView(b);
  const asm = buildAssembly(R, 'program', { ...c.params, ...NOBOSS }, c.program);
  assert.deepEqual(asm.notes, [], `${name}: 만들지 못한 형상이 없어야 한다`);
  const shells = shellGeometries(b);
  const want = b.split_z > 0 ? [['하판', shells.lower.geo], ['상판', shells.upper.geo]] : b.wall > 0 ? [] : [['몸통', shells.body.geo]];
  for (const [label, geo] of want) {
    const got = asm.parts.find((p) => p.name === label); assert.ok(got, `${name}: ${label}`);
    const m = measure(geo), [lo, hi] = got.shape.boundingBox.bounds, v = R.measureVolume(got.shape);
    for (let k = 0; k < 3; k++) { near(lo[k], m.lo[k], 0.05, `${name} ${label} 시작 ${'XYZ'[k]}`); near(hi[k], m.hi[k], 0.05, `${name} ${label} 끝 ${'XYZ'[k]}`); }
    near(v, m.vol, m.vol * volTol, `${name} ${label} 부피`);
  }
  for (const f of b.features.filter((x) => x.protrude > 0)) {
    const got = asm.parts.find((p) => p.name === f.name); assert.ok(got, `${name}: ${f.name}`);
    const m = measure(partSolid(b, f, 0, f.protrude, { edge: f.edge })), [lo, hi] = got.shape.boundingBox.bounds;
    const curved = b.shape === 'cylinder' && !['top', 'bottom'].includes(f.face); const n = { left: 0, right: 0, front: 1, back: 1 }[f.face];
    for (let k = 0; k < 3; k++) {
      if (!(curved && k === n && (f.face === 'right' || f.face === 'back'))) near(lo[k], m.lo[k], 0.05, `${name} ${f.name} 시작 ${'XYZ'[k]}`);
      if (!(curved && k === n && (f.face === 'left' || f.face === 'front'))) near(hi[k], m.hi[k], 0.05, `${name} ${f.name} 끝 ${'XYZ'[k]}`);
    }
    if (!curved) near(R.measureVolume(got.shape), m.vol, m.vol * 0.03, `${name} ${f.name} 부피`);
    else assert.ok(R.measureVolume(got.shape) >= m.vol * 0.98, `${name} ${f.name}: 곡면까지 붙어 있어야 한다`);
  }
  return { c, asm, b };
}

// ── 1. 사각 케이스: 여섯 면의 버튼·포트·구멍 배열이 같은 자리에 같은 크기로
const speaker = { ...box, features: [
  F({ id: 'b1', name: '버튼', x: 40, y: 30, d: 8, protrude: 1.5, edge: 0.5 }),
  F({ id: 'u', name: 'USB', type: 'port', face: 'back', kind: 'rect', x: 45, z: 9, w: 9, h: 3.5, r: 1.5, protrude: -6 }),
  F({ id: 'g', name: '그릴', type: 'hole', face: 'front', x: 60, z: 25, d: 2, protrude: -4, nu: 30, nv: 3, pu: 3, pv: 3 }),
  F({ id: 'l', name: '왼쪽 스위치', face: 'left', kind: 'rect', y: 30, z: 9, w: 14, h: 5, protrude: 2 }),
  F({ id: 'r', name: '오른쪽 창', type: 'window', face: 'right', kind: 'rect', y: 50, z: 24, w: 20, h: 6, r: 1, protrude: 1 }),
  F({ id: 'k', name: '뒤 버튼', face: 'back', x: 80, z: 22, d: 6, protrude: 1 }),
  F({ id: 'ft', name: '고무발', type: 'foot', face: 'bottom', x: 60, y: 40, d: 8, protrude: 1, nu: 2, nv: 2, pu: 80, pv: 44 }),
  F({ id: 't', name: '터치', type: 'touch', x: 80, y: 40, d: 12, protrude: 0 }),
] };
const s1 = compare('사각 케이스', speaker);
assert.equal(copiesOf(s1.b.features[2]), 90);
assert.ok(s1.c.notes.some((n) => n.startsWith('터치')), '형상이 없는 표시는 메모로 알린다');
assert.ok(s1.c.notes.some((n) => n.includes('나사 보스')), '3면도에 없던 보강은 메모로 알린다');
assert.ok(s1.c.program.params.length <= 26 && ['width', 'depth', 'height', 'corner_r', 'split', 'wall'].every((k) => s1.c.program.params.some((p) => p.key === k)), '몸통 치수는 모두 치수 칸으로');
assert.deepEqual([s1.c.params.width, s1.c.params.depth, s1.c.params.height, s1.c.params.corner_r, s1.c.params.split, s1.c.params.wall], [120, 80, 35, 8, 15, 2]);
console.log('✓ 사각 케이스: 상·하판, 여섯 면 부품, 구멍 90개 배열의 자리·크기·부피가 3면도와 같다');

// ── 2. 테두리·벽 조합 (R = 벽 두께, R 0, 모따기, 통짜)
compare('각진 모서리', { ...box, corner_r: 0, features: [] });
compare('테두리 없음', { ...box, edge_top: 0, edge_bottom: 0, features: [] });
compare('모따기', { ...box, edge_type: 'chamfer', edge_top: 2, edge_bottom: 1, features: [] });
compare('모서리 R 보다 큰 모따기', { ...box, edge_type: 'chamfer', edge_top: 10, edge_bottom: 8, features: [] });
compare('모서리 R 보다 큰 테두리', { ...box, edge_top: 10, edge_bottom: 8, features: [] });
compare('속 찬 통짜', { ...box, wall: 0, split_z: 0, features: [F({ id: 'h', name: '홈', type: 'hole', x: 60, y: 40, d: 20, protrude: -3 })] });
const solid1 = programFromThreeView({ ...box, split_z: 0, features: [] });
const open = buildAssembly(R, 'program', solid1.params, solid1.program).parts[0];
assert.ok(R.measureVolume(open.shape) < 120 * 80 * 35 * 0.25, '나누지 않은 케이스는 바닥을 열어 속을 비운다');
assert.ok(solid1.notes.some((n) => n.includes('바닥을 열어')));
console.log('✓ 테두리 R·모따기·벽 두께·통짜 조합이 모두 만들어진다');

// ── 3. 원통: 옆면 부품은 곡면에 틈 없이 붙는다
compare('원통', { title: '가습기', shape: 'cylinder', width: 90, height: 160, wall: 2, split_z: 120, edge_top: 5, edge_bottom: 3, features: [
  F({ id: 'n', name: '분무구', type: 'hole', x: 45, y: 45, d: 20, protrude: -5 }),
  F({ id: 'p', name: '전원', face: 'front', x: 45, z: 60, d: 10, protrude: 2 }),
  F({ id: 'q', name: '옆 버튼', face: 'right', kind: 'rect', y: 45, z: 60, w: 20, h: 10, protrude: 2 }),
] });
console.log('✓ 원통: 몸통과 옆면 부품이 3면도와 같은 자리에 붙는다');

// ── 4. 넘긴 뒤 치수 칸으로 고쳐도 위치 기준(왼쪽·앞·바닥)이 그대로
const wide = buildAssembly(R, 'program', cleanProgramParams(s1.c.program, { ...s1.c.params, ...NOBOSS, width: 140 }), s1.c.program);
const btn = wide.parts.find((p) => p.name === '버튼').shape.boundingBox.bounds;
near((btn[0][0] + btn[1][0]) / 2, -70 + 40, 0.05, '폭을 늘려도 버튼은 왼쪽에서 40');
console.log('✓ 폭을 바꿔도 버튼은 왼쪽에서 잰 거리를 지킨다');

// ── 5. 한도: 부품·치수가 많으면 묶고, 무엇이 달라졌는지 알린다
const many = programFromThreeView({ ...box, features: Array.from({ length: 24 }, (_, i) => F({ id: `m${i}`, name: `버튼 ${i + 1}`, type: i % 2 ? 'button' : 'other', x: 14 + (i % 8) * 13, y: 15 + Math.floor(i / 8) * 20, d: 6, protrude: 1 })) });
assert.ok(many.program.parts.length <= 12); assert.ok(many.program.params.length <= 26);
assert.ok(many.notes.some((n) => n.includes('종류별로')) && many.notes.some((n) => n.includes('고정값')));
const mv = buildAssembly(R, 'program', { ...many.params, ...NOBOSS }, many.program).parts.filter((p) => /12종/.test(p.name)).reduce((a, p) => a + R.measureVolume(p.shape), 0);
near(mv, 24 * Math.PI * 9, 5, '묶어도 부품 24개의 부피는 그대로');
console.log('✓ 부품 24개도 넘어가고, 묶은 것과 고정값이 된 것을 알린다');

// ── 6. STEP 바로 내려받기: 화면에 보이는 그대로 (보강을 더하지 않고, 바닥을 열거나 벽을 두껍게 바꾸지 않는다)
const run = (program, params) => programToStep(R, program, params);
async function direct(name, brief, names) {
  const r = await threeViewStep(brief, run); // 화면·다시 읽기 비교에서 다르면 여기서 멈춘다
  const f = occt.ReadStepFile(new Uint8Array(r.buffer), null); assert.ok(f.success, `${name}: 다른 읽기 프로그램에서도 열린다`);
  assert.deepEqual(r.parts, names, `${name}: 부품`);
  // 배열로 놓인 부품은 묶음이라 읽기 프로그램이 낱개에 이름을 붙이지 않는다 → 파일에 적힌 부품 이름을 본다
  const text = Buffer.from(r.buffer).toString('utf8');
  for (const n of names) assert.ok(new RegExp(`PRODUCT\\('[^']* ${n}'`).test(text), `${name}: STEP 안의 부품 이름 ${n}`);
  assert.ok(!r.notes.some((n) => /보스|턱|넘어갑니다|넘기세요/.test(n)), `${name}: 넘기기용 안내가 섞이면 안 된다`);
  return r;
}
const d1 = await direct('스피커', { ...speaker, features: [...speaker.features, F({ id: 'led', name: '상태 LED', type: 'led', x: 100, y: 60, d: 5, protrude: 1 })] }, ['하판', '상판', '버튼', '왼쪽 스위치', '오른쪽 창', '뒤 버튼', '고무발', '상태 LED']);
assert.ok(d1.notes.some((n) => n.startsWith('터치') && n.includes('STEP 에 들어가지 않습니다')) && d1.notes.some((n) => n.startsWith('상태 LED')), '담지 못한 것과 바꿔 담은 것을 알린다');
const d2 = await direct('통짜', { ...box, split_z: 0, features: [] }, ['몸통']);
assert.ok(d2.notes.some((n) => n.includes('막힌 채로')));
await direct('얇은 벽', { ...box, wall: 0.4, features: [] }, ['하판', '상판']);
await direct('원통', { title: '가습기', shape: 'cylinder', width: 90, height: 160, wall: 2, split_z: 120, edge_top: 5, edge_bottom: 3, features: [F({ id: 'p', name: '전원', face: 'front', x: 45, z: 60, d: 10, protrude: 2 })] }, ['하판', '상판', '전원']);
await direct('원통 통짜', { title: '컵', shape: 'cylinder', width: 60.25, height: 91.7, wall: 1.85, split_z: 0, edge_top: 1, edge_bottom: 4, features: [] }, ['몸통']);
await direct('큰 모따기', { ...box, edge_type: 'chamfer', edge_top: 10, edge_bottom: 8, features: [] }, ['하판', '상판']);
await direct('속 찬 덩어리', { ...box, wall: 0, split_z: 0, features: [F({ id: 'h', name: '홈', type: 'hole', x: 60, y: 40, d: 20, protrude: -3 })] }, ['몸통']);
await direct('두꺼운 벽', { ...box, wall: 17, split_z: 0, features: [] }, ['몸통']);
await direct('얇은 돌출', { ...box, features: [F({ id: 'a', name: '표시', x: 60, y: 40, d: 6, protrude: 0.05 })] }, ['하판', '상판', '표시']);
// 모양이 다르면 파일을 주지 않는다: 바닥을 연 형상(넘기기용)을 화면과 비교하면 걸려야 한다
const wrong = await programToStep(R, solid1.program, solid1.params);
assert.throws(() => verifyStep(wrong, screenBody(cleanBrief({ ...box, split_z: 0, features: [] })), 1), /화면과 STEP/);
assert.equal(stepFileName('가습기/시안', 2), '가습기_시안_R02.step'); assert.equal(stepFileName('가습기', null), '가습기_미저장.step');
console.log('✓ STEP 바로 내려받기: 화면과 같은 모양·이름으로 만들고, 다르면 주지 않는다');
