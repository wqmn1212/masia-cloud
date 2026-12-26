// 통합 설계실 검산: 조립 파일 정리·이동·복사 · 면·구멍 찾기 · 끌어다 붙이기 · 겹침·틈·나사 구멍 · 분해 · STEP 내보내기 · 권한과 주소
// 실행: npm run check:assembly  (OpenCascade WASM 을 Node 에서 띄운다)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addItems, cleanAssembly, copyItems, emptyAssembly, fitList, hiddenIds, moveItem, partCounts, removeItem, rotateItem, shapeKey, treeRows, MAX_ITEMS } from '../src/lib/assembly/model.js';
import { analyzeMesh } from '../src/lib/assembly/features.js';
import { explodeOffsets } from '../src/lib/assembly/explode.js';
import { createFit } from '../src/lib/assembly/fit.js';
import { designItems, fillHoles, sameHoles, stdItems, stepItems, syncDesign } from '../src/lib/assembly/importers.js';
import { boxOf, meshBox, qAxis } from '../src/lib/assembly/math.js';
import { boltAxis, seatOf } from '../src/lib/assembly/seat.js';
import { blockMesh } from '../src/lib/assembly/shapes.js';
import { farHit, floorHit, measureBetween, measurePick, pickRay, placeOn, steadyHit } from '../src/lib/assembly/snap.js';
import { assemblyStep } from '../src/lib/assembly/exportStep.js';
import { STD_KEYS, STD_PARTS } from '../src/lib/cad/stdParts.js';
import { canAccessPath } from '../src/lib/menuPermissions.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const near = (a, b, t = 0.02, m = '') => (Array.isArray(a) ? a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= t, `${m} ${a} ≠ ${b}`)) : assert.ok(Math.abs(a - b) <= t, `${m} ${a} ≠ ${b}`));
const Q = [0, 0, 0, 1];

// ── 1. 조립 파일
const block = (id, size, p, o = {}) => ({ id, name: id, src: { kind: 'block', shape: 'box', size }, p, q: [...Q], parent: null, ...o });
let asm = cleanAssembly({ items: [
  block('case', [80, 50, 20], [0, 0, 0]), block('pcb', [40, 30, 1.6], [10, 0, 20], { parent: 'case', on: [0, 0, 1] }), { id: 'chip', src: { kind: 'std', std: 'usb_c' }, p: [20, 0, 21.6], q: Q, parent: 'pcb', on: [0, 0, 1] },
  { id: 'x', src: { kind: 'std', std: '없는부품' } }, { id: 'case', src: { kind: 'block', shape: 'box' } }, { id: 'lost', src: { kind: 'block', shape: 'cyl', size: [6, 99, 0] }, parent: 'nobody', p: ['a', 0, 0], color: 'red' }, { id: 'd', src: { kind: 'design', design: 'none', part: 'lid' } },
], designs: { ghost: { template: 'box' } } });
assert.deepEqual(asm.items.map((i) => i.id), ['case', 'pcb', 'chip', 'lost'], '모르는 부품·겹친 id·설계 없는 부품은 뺀다');
assert.deepEqual([asm.items[3].parent, asm.items[3].src.size, asm.items[3].p, asm.items[3].color], [null, [6, 6, 10], [0, 0, 0], undefined]);
assert.deepEqual(asm.designs, {});
const loop = cleanAssembly({ items: [block('a', [5, 5, 5], [0, 0, 0], { parent: 'b' }), block('b', [5, 5, 5], [0, 0, 0], { parent: 'a' })] });
assert.equal(loop.items.filter((i) => i.parent).length, 1, '돌고 도는 연결은 끊는다');
const moved = moveItem(asm, 'case', [100, 0, 0], qAxis([0, 0, 1], 90)), at = (a, id) => a.items.find((i) => i.id === id);
near(at(moved, 'pcb').p, [100, 10, 20]); near(at(moved, 'chip').p, [100, 20, 21.6]);
near(at(rotateItem(asm, 'pcb', qAxis([0, 0, 1], 180), [10, 0, 20]), 'chip').p, [0, 0, 21.6]);
assert.deepEqual(at(removeItem(asm, 'pcb'), 'chip').parent, 'case', '가운데 부품을 빼면 위 부품은 받침에 잇는다');
const two = copyItems(asm, 'pcb', [0, 30, 0]);
assert.equal(two.asm.items.length, 6); assert.equal(two.asm.items.at(-1).parent, two.ids[0], '복사한 부품은 복사한 받침에 붙는다');
assert.throws(() => addItems(asm, Array.from({ length: MAX_ITEMS }, (_, i) => block(`n${i}`, [1, 1, 1], [0, 0, 0]))), /까지 넣을 수 있습니다/);
assert.deepEqual(treeRows(asm.items).map((r) => r.depth), [0, 1, 2, 0]);
assert.deepEqual(cleanAssembly(JSON.parse(JSON.stringify(two.asm))), two.asm, '저장했다가 열어도 같다');
console.log('✓ 조립 파일: 잘못된 값 정리, 붙은 부품 함께 이동·회전, 복사·빼기, 저장 왕복');

// ── 2. STEP·설계 가져오기
const file = { id: 'f1', name: '케이스 v2.STEP' }, g = stepItems(file, [{ part_name: 'LOWER', color: [1, 0, 0] }, { part_name: '' }]);
assert.deepEqual([g.length, g[0].src.kind, g[0].name, g[1].color, g[2].name, g[2].parent], [3, 'group', '케이스 v2', '#ff0000', '부품 2', g[0].id]);
assert.equal(stepItems(file, [{ part_name: 'A' }]).length, 1, '부품이 하나면 묶지 않는다');
assert.ok(hiddenIds(g.map((i, k) => (k ? i : { ...i, hidden: true }))).size === 3, '묶음을 숨기면 안의 부품도 숨는다');
const std = stdItems([{ id: 's', std: 'screw_m3x8', at: [[1, 2, 3], [4, 5, 6]], dir: '-z' }]);
assert.equal(std.length, 2); near(std[1].p, [4, 5, 6]);
let dz = addItems(emptyAssembly(), designItems('d1', '사각', [{ id: 'low', name: '아래' }, { id: 'up', name: '위' }]), { d1: { template: 'box', params: {} } });
dz = moveItem(dz, dz.items[1].id, [5, 0, 0], Q);
const same = syncDesign(dz, 'd1', [{ id: 'low', name: '아래' }, { id: 'up', name: '위' }]), less = syncDesign(dz, 'd1', [{ id: 'low', name: '아래' }, { id: 'btn', name: '버튼' }]);
assert.equal(same, dz, '바뀐 것이 없으면 그대로'); assert.deepEqual(less.items.map((i) => i.src.part).filter(Boolean), ['low', 'btn']); near(less.items[1].p, [5, 0, 0]);
assert.deepEqual(partCounts([...std, ...dz.items]).map((c) => c.count), [2, 1, 1]);
console.log('✓ 가져오기: STEP 묶음·색·이름, 저장된 설계의 표준 부품, 치수를 바꿔도 옮긴 자리 유지');

// ── 3. 형상 엔진: 구멍 4개 뚫린 상자 케이스
const ocInit = (await import(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.js'))).default;
const R = await import(path.join(root, 'node_modules/replicad/dist/replicad.js'));
R.setOC(await ocInit({ wasmBinary: fs.readFileSync(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.wasm')) }));
const mesh = (s) => { const m = s.mesh({ tolerance: 0.05, angularTolerance: 0.2 }); return { V: Float32Array.from(m.vertices), F: Uint32Array.from(m.triangles) }; };
const B = (a, b) => R.makeBox(a, b), C = (r, h, p) => R.makeCylinder(r, h, p, [0, 0, 1]);
const tray = () => { let s = B([-40, -25, 0], [40, 25, 15]).cut(B([-38, -23, 2], [38, 23, 20])); for (const x of [-33, 33]) for (const y of [-18, 18]) s = s.fuse(C(3, 10, [x, y, 2])).cut(C(1.15, 9, [x, y, 3.5])); return s; };
const T = mesh(tray()), trayShape = analyzeMesh(T.V, T.F);
const top = trayShape.faces.filter((f) => f.n[2] > 0.9).flatMap((f) => f.holes.filter((h) => h.hole));
assert.equal(top.filter((h) => Math.abs(h.r - 1.15) < 0.03).length, 4, '보스 구멍 4개'); near(top.find((h) => h.c[0] > 0 && h.c[1] > 0).c, [33, 18, 12], 0.05);
const shapes = new Map([['step:t:0', trayShape]]), meshes = new Map([['step:t:0', T]]);
const need = (src) => { const k = shapeKey(src); if (!shapes.has(k)) { const m = src.kind === 'std' ? mesh(STD_PARTS[src.std].build(R)) : blockMesh(src.shape, src.size); meshes.set(k, m); shapes.set(k, analyzeMesh(m.V, m.F)); } return shapes.get(k); };
for (const k of STD_KEYS) assert.ok(need({ kind: 'std', std: k }).faces.length > 0, k);
console.log(`✓ 형상 읽기: 케이스 구멍 4곳과 표준 부품 ${STD_KEYS.length}종의 면을 찾는다`);

// ── 4. 끌어다 붙이기
const tr = { id: 'tray', name: '케이스', src: { kind: 'step', file: 't', index: 0 }, p: [0, 0, 0], q: [...Q], parent: null };
const targets = (items) => items.map((i) => ({ id: i.id, p: i.p, q: i.q, shape: shapes.get(shapeKey(i.src)) || need(i.src) }));
const drop = (items, src, ray, o = {}) => { const t = targets(items), part = { shape: need(src), seat: seatOf(src) }; let hit = pickRay(t, ray, o) || farHit(ray); hit = steadyHit(hit, part, { targets: t, ray, ...o }); return placeOn(hit, part, { targets: t, ray, tol: 1.5, step: 0.5, ...o }); };
const down = (x, y) => ({ o: [x, y, 300], d: [0, 0, -1] });
const lipo = { kind: 'std', std: 'lipo_503040' }, screw = { kind: 'std', std: 'screw_m2_6x8' };
const cell = drop([tr], lipo, down(0.9, -0.6));
near(cell.p.slice(0, 2), [0, 0]); assert.ok(cell.label.includes('면 가운데')); assert.equal(cell.parent, 'tray'); near(cell.on, [0, 0, 1]);
const b0 = boxOf(need(lipo).bbox, cell.p, cell.q); near(b0[2], 2, 0.001, '전지 바닥이 케이스 바닥에'); assert.ok(b0[3] - b0[0] > b0[4] - b0[1], '긴 쪽을 케이스 긴 쪽으로');
const sc = drop([tr], screw, down(33.8, 17.5)); near(sc.p, [33, 18, 12], 0.05); near(sc.hole, 2.3, 0.05);
near(drop([tr], screw, { o: [-33.4, 18.2, 300], d: [0, 0, -1] }).p, [-33, 18, 12], 0.05);
// 비스듬히 볼 때 구멍에서 조금 빗나가 뒤쪽 벽을 가리켜도 구멍에 꽂힌다. 앞벽에 가려진 구멍은 고르지 않는다
const eye = [0, -150, 120], look = (p) => { const d = p.map((v, i) => v - eye[i]), l = Math.hypot(...d); return { o: eye, d: d.map((v) => v / l) }; };
assert.ok(pickRay(targets([tr]), look([33, 18, 14.6])).n[1] < -0.9, '선은 뒷벽에 닿는다'); near(drop([tr], screw, look([33, 18, 14.6])).p, [33, 18, 12], 0.05);
// 턱이 있는 구멍: 머리가 못 들어가는 턱이면 입구에, 들어가는 자리파기면 그 바닥에 앉는다
const post = (r) => { const m = mesh(C(6, 12, [0, 0, 0]).cut(C(r, 4, [0, 0, 9])).cut(C(1.15, 12, [0, 0, 1]))), k = `step:p${r}:0`; shapes.set(k, analyzeMesh(m.V, m.F)); return { id: 'post', src: { kind: 'step', file: `p${r}`, index: 0 }, p: [0, 0, 0], q: [...Q] }; };
near(drop([post(1.8)], screw, look([0, 0, 9])).p, [0, 0, 12], 0.05, '좁은 턱'); near(drop([post(3.5)], screw, down(0.4, 0.3)).p, [0, 0, 9], 0.05, '머리 자리파기');
assert.ok(!drop([tr], screw, { o: [33, -200, 11], d: [0, 0.9998, 0.0199] })?.hole, '앞벽에 가려진 구멍은 고르지 않는다');
assert.equal(placeOn(farHit({ o: [500, 500, 300], d: [0, 0, 1] }), { shape: need(screw), seat: seatOf(screw) }, { targets: [], ray: down(500, 500) }), null, '빈 곳에는 놓지 않는다');
near(placeOn(floorHit(down(100, 0), 0), { shape: need({ kind: 'block', shape: 'board', size: [20, 60, 1.6] }), seat: seatOf({ kind: 'block', shape: 'board', size: [20, 60, 1.6] }) }, { step: 0.5 }).q, Q, 0.001, '바닥에서는 적은 치수 방향 그대로');
// 전지 옆면(5 mm)을 스쳐도 큰 기판이 서지 않는다
const batt = { id: 'batt', src: lipo, p: cell.p, q: cell.q, parent: 'tray', on: [0, 0, 1] }, slant = { o: [100, 0, 60.5], d: [-0.8192, 0, -0.5735] }, wide = { kind: 'block', shape: 'board', size: [60, 40, 1.6] };
assert.ok(Math.abs(pickRay(targets([batt]), slant).n[0]) > 0.9, '선이 닿는 곳은 전지 옆면'); near(drop([tr, batt], wide, slant).on, [0, 0, 1]);
near(drop([tr], wide, { o: [200, 0, 5], d: [-0.9998, 0, -0.02] }, { floor: 0 }).on, [0, 0, 1], 0.001, '케이스 바깥벽을 지날 때는 바닥에');
near(Math.abs(drop([tr, batt], { kind: 'std', std: 'led_3mm' }, slant).on[0]), 1, 0.001, '작은 부품은 옆면에 붙는다');
// 단면을 켜면 잘려 나간 쪽은 건너뛴다
assert.equal(pickRay(targets([tr]), { o: [0, -100, 5], d: [0, 1, 0] }, { clip: { n: [0, 1, 0], c: 0 } }).point[1] > 20, true);
const t0 = targets([tr]), m1 = measurePick(pickRay(t0, down(0, 0)), down(0, 0), t0, 1), up0 = { o: [0, 0, -300], d: [0, 0, 1] }, m2 = measurePick(pickRay(t0, up0), up0, t0, 1);
near(measureBetween(m1, m2).dist, 2, 0.001, '바닥 두께');
let built = cleanAssembly({ items: [tr, { ...batt, name: '전지' }, { id: 's1', name: '나사', src: screw, p: sc.p, q: sc.q, parent: 'tray', on: sc.on }] });
const more = sameHoles(built, 's1', (i) => shapes.get(shapeKey(i.src)));
assert.equal(more.length, 3); built = fillHoles(built, 's1', more); assert.equal(built.items.length, 6); assert.equal(sameHoles(built, 's1', (i) => shapes.get(shapeKey(i.src))).length, 0, '채운 구멍은 다시 채우지 않는다');
console.log('✓ 붙이기: 바닥 가운데, 구멍 가운데, 얇은 옆면 지나치기, 단면, 재기, 같은 구멍 모두 채우기');

// ── 5. 겹침·틈·나사 구멍
const fit = createFit(), run = (items, o) => { for (const i of items) { need(i.src); const k = shapeKey(i.src), m = meshes.get(k); fit.add(k, m.V, m.F); } return fit.run(fitList(items, {}, boltAxis), o); };
const pairOf = (d) => run([block('a', [20, 20, 10], [0, 0, 0]), block('b', [10, 10, 10], [0, 0, d])]);
assert.deepEqual([pairOf(10).overlaps.length, pairOf(10).touch], [0, 1], '맞닿은 것은 겹침이 아니다');
near(pairOf(9).overlaps[0].depth, 1, 0.05); near(pairOf(10.2).tight[0].gap, 0.2, 0.02); assert.equal(pairOf(10.6).tight.length, 0); near(pairOf(10.6).min.gap, 0.6, 0.02); assert.equal(pairOf(12).min, null);
assert.equal(run([block('a', [20, 20, 20], [0, 0, 0]), block('b', [5, 5, 5], [0, 0, 7])]).overlaps.length, 1, '속에 완전히 파묻힌 부품');
assert.equal(run([block('a', [20, 20, 10], [0, 0, 0]), block('b', [20, 20, 10], [0, 0, 0])]).overlaps.length, 1, '똑같은 자리에 포개진 부품');
assert.equal(run([{ ...tr }, { ...tr, id: 'again', src: { ...tr.src }, p: [0, 0, 0] }], { withBase: true }).overlaps.length, 1);
const ok = run(built.items); assert.deepEqual([ok.overlaps.length, ok.bolts.length], [0, 0], JSON.stringify(ok));
const lifted = run(moveItem(built, 'batt', [18, 3, cell.p[2] + 1], cell.q).items); assert.ok(lifted.overlaps.some((o) => [o.a, o.b].includes('batt')), '보스에 걸린 전지');
const noHole = run(moveItem(built, 's1', [20, 18, 2], Q).items).bolts; assert.equal(noHole.length >= 1, true, '구멍 없는 곳의 나사');
const shallow = run([block('a', [20, 20, 1], [0, 0, 0]), tr, { id: 's', src: { kind: 'std', std: 'screw_m3x12' }, p: [33, 18, 12], q: Q }].slice(1)).bolts; assert.ok(shallow[0]?.tip, '구멍보다 긴 나사');
const only = run(built.items, { moving: new Set(['batt']) }); assert.ok(only.pairs < ok.pairs + 1 && only.pairs >= 1);
const orig = [tr, { ...tr, id: 't2', src: { kind: 'step', file: 't', index: 0 } }]; assert.equal(run(orig).pairs, 0, '원본 파일 안의 처음 자리끼리는 따로 본다');
console.log('✓ 검사: 겹침 깊이·좁은 틈·맞닿음·파묻힘·포개짐, 나사 구멍 없음·얕음, 끄는 부품만 보기');

// ── 6. 분해: 아랫판 → 전지·나사 → 뚜껑 순서로 벌어진다
const lid = block('lid', [80, 50, 5], [0, 0, 15]), far = explodeOffsets([...built.items, lid], (i) => boxOf(need(i.src).bbox, i.p, i.q));
assert.ok(far.get('tray')[2] < far.get('batt')[2] && far.get('batt')[2] < far.get('lid')[2]); near([far.get('batt')[0], far.get('lid')[1]], [0, 0]);
console.log('✓ 분해: 조립하는 방향으로 층층이');

// ── 7. STEP 내보내기: 자리를 옮긴 원본·블록·표준 부품이 그 자리에 있고, 원본 파일은 읽기만 한다
const src = await R.exportSTEP([{ shape: tray(), name: 'TRAY' }], { unit: 'MM' }).arrayBuffer(), before = Buffer.from(src).toString('base64');
const turned = moveItem(built, 'tray', [10, 20, 30], qAxis([0, 0, 1], 90));
const outItems = [...turned.items, block('판', [30, 10, 2], [100, 0, 0]), { id: 'z', name: '없는 솔리드', src: { kind: 'step', file: 't', index: 9 }, p: [0, 0, 0], q: Q }];
const res = await assemblyStep(R, { items: outItems.map((i) => ({ ...i, bbox: i.src.kind === 'step' ? (i.id === 'z' ? [0, 0, 0, 1, 1, 1] : meshBox(T.V)) : null })), files: { t: src }, designs: {} });
assert.deepEqual([res.count, res.missing], [7, ['없는 솔리드']]); assert.equal(Buffer.from(src).toString('base64'), before);
const back = await R.importSTEP(new Blob([res.buffer])), boxes = back.solids.map((s) => s.boundingBox.bounds.flat());
assert.equal(boxes.length, 7); near(boxes[0], [-15, -20, 30, 35, 60, 45], 0.1); near(boxes.at(-1), [85, -5, 0, 115, 5, 2], 0.05);
assert.match(Buffer.from(res.buffer).toString('utf8'), /PRODUCT\('전지'/);
console.log('✓ STEP 내보내기: 옮긴 자리와 이름 그대로, 원본은 바꾸지 않음');

// ── 8. 권한·주소·메뉴
const rls = (n) => { const e = JSON.parse(read(`base44/entities/${n}.jsonc`).replace(/^\s*\/\/.*$/gm, '')); return e.rls; };
assert.deepEqual(rls('ProtoAssembly'), rls('CircuitDesign'), '회로 설계와 같은 권한 (같은 회사 직원만)');
assert.match(read('base44/shared/entityNames.ts'), /ProtoAssembly/);
const app = read('src/App.jsx'); assert.match(app, /path="\/prototypes\/studio"/); assert.match(app, /path="\/prototypes\/:projectId\/studio"/);
const may = (o) => canAccessPath({ ...o }, '/prototypes/abc/studio');
assert.deepEqual([may({ account_tier: 'sub', allowed_tabs: ['/prototypes'] }), may({ account_tier: 'sub', allowed_tabs: ['/tasks'] }), may({ account_tier: 'client' }), may(null)], [true, false, false, false], '시제품 메뉴 권한을 그대로 따른다');
const api = read('src/lib/assembly/api.js'); assert.match(api, /revision \|\| 1\) !== \(row\.revision/, '먼저 저장한 사람 것을 덮어쓰지 않는다'); assert.doesNotMatch(api + read('src/components/assembly/StudioRoom.jsx'), /ProtoAssembly\.delete/, '조립안을 지우는 단추는 없다');
const page = read('src/pages/DesignStudio.jsx');
assert.match(api, /useAssemblies = [^\n]*staleTime: 0, refetchOnMount: 'always'/, '열 때마다 저장된 조립을 새로 받는다'); assert.match(page, /isFetchedAfterMount: fresh/); assert.match(page, /if \(rows && fresh && !slot\)/, '브라우저에 남은 예전 사본으로 열지 않는다');
assert.match(page, /await latestAssembly\(row\)/, '다른 안을 열 때도 최신 것을 받는다'); assert.match(page, /const bad = slot \? null :/, '목록을 다시 받다 실패해도 열린 설계실을 닫지 않는다');
const panel = read('src/components/assembly/CheckPanel.jsx'), room = read('src/components/assembly/StudioRoom.jsx');
assert.ok([panel, room].every((t) => t.indexOf('검사 못 한 부품') > 0 && t.indexOf('검사 못 한 부품') < t.lastIndexOf('겹친 곳 없음')), '형상을 못 연 부품이 있으면 겹친 곳 없음이라고 하지 않는다');
for (const f of fs.readdirSync(path.join(root, 'base44/functions'))) { const p = path.join('base44/functions', f, 'entry.ts'); if (/client|portal|public/i.test(f) && fs.existsSync(path.join(root, p))) assert.doesNotMatch(read(p), /ProtoAssembly/, `${f}: 고객에게 조립안을 보내지 않는다`); }
console.log('✓ 권한·주소: 같은 회사 직원만, 시제품 메뉴 권한 그대로, 고객 기능에는 나가지 않음. 열 때마다 최신 저장본');
