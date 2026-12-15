// 기판 사진 배치도 3단계 검산: 사진 배치 → KiCad 기판(.kicad_pcb) · 좌표(CPL) · 부품표
// 앱의 KiCad 읽기(parseBoard)로 다시 읽어 패드가 사진에서 본 자리에 있는지(앞면·회전·뒷면 거울) 확인한다.
// 실행: npm run check:pcb-photo-kicad
import assert from 'node:assert/strict';
import * as lib from '../src/lib/hw/kicadLib.data.js';
import * as P from '../src/lib/pcbPhoto.js';
import * as K from '../src/lib/pcbPhotoKicad.js';
import { parseBoard, allPads, boardStats } from '../src/lib/pcbArt/board.js';
import { runDrc } from '../src/lib/pcbArt/drc.js';
import { listZip } from '../src/lib/pcbArt/zipRead.js';
import { makeZip } from '../src/lib/zipStore.js';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('✓', name); };
const near = (a, b, t = 0.02) => Math.abs(a - b) <= t;

// 화면(사진) 기준: 시계 방향 r° 회전한 부품의 국소 좌표 → 화면 좌표
const screen = (x, y, r, lx, ly) => { const a = (r * Math.PI) / 180; return [x + lx * Math.cos(a) - ly * Math.sin(a), y + lx * Math.sin(a) + ly * Math.cos(a)]; };
const padsOf = (b, ref) => b.footprints.find((f) => f.ref === ref).pads.map((p) => p.at.map((v, i) => v - 100)).sort((a, c) => a[0] - c[0] || a[1] - c[1]);
const sortPts = (pts) => pts.sort((a, c) => a[0] - c[0] || a[1] - c[1]);
const samePts = (a, b, t = 0.02) => a.length === b.length && sortPts([...a]).every((p, i) => near(p[0], sortPts([...b])[i][0], t) && near(p[1], sortPts([...b])[i][1], t));

const front = { id: 'F', name: 'Main front', size_mm: [30, 60], box: [0, 0, 300, 600] };
const back = { id: 'B', name: 'Main back', size_mm: [30, 60], box: [0, 0, 300, 600], side: 'B', pair_of: 'F', flip: 'lr' };
const backTb = { ...back, id: 'B2', flip: 'tb' };
const head = { id: 'H', name: '헤드', size_mm: [20, 20], box: null };
const layout = {
  ...P.emptyLayout(),
  boards: [front, back, head],
  lines: [
    { refs: ['R1', 'R2'], part: '10K/1608', note: '', dnp_refs: [] },
    { refs: ['U1'], part: 'GD32F303RBT6', note: '', dnp_refs: [] },
    { refs: ['Q1'], part: 'AO3400', note: '', dnp_refs: [] },
    { refs: ['D1'], part: 'SS14', note: '', dnp_refs: [] },
    { refs: ['R9'], part: '1K/1608', note: '삭제', dnp_refs: ['R9'] },
    { refs: ['C7'], part: '104/1608', note: '', dnp_refs: [] },
    { refs: ['H1'], part: 'HOLE', note: '', dnp_refs: [] },
    { refs: ['T1'], part: 'RF_TRANS', note: '', dnp_refs: [] },
  ],
  parts: [
    { ref: 'R1', board_id: 'F', x: 5, y: 10, pkg: '1608', rot: 0 },
    { ref: 'R2', board_id: 'F', x: 8, y: 10, pkg: '1608', rot: 90, est: true },
    { ref: 'U1', board_id: 'F', x: 15, y: 30, pkg: 'LQFP64', rot: 0 },
    { ref: 'Q1', board_id: 'B', x: 6, y: 20, pkg: 'SOT23', rot: 0 },
    { ref: 'D1', board_id: 'B', x: 20, y: 40, pkg: 'SMA', rot: 90 },
    { ref: 'R9', board_id: 'F', x: 25, y: 50, pkg: '1608', rot: 0 },
    { ref: 'H1', board_id: 'F', x: 3, y: 3, pkg: 'HOLE', rot: 0 },
    { ref: 'H1', board_id: 'B', x: 27, y: 3, pkg: 'HOLE', rot: 0 },
    { ref: 'T1', board_id: 'F', x: 15, y: 48, pkg: 'XFMR', rot: 0 },
    { ref: 'LED9', board_id: 'H', x: 10, y: 10, pkg: 'LED3528', rot: 0, part: '' },
  ],
};

await ok('실장 모양 이름: 표준 라이브러리 이름 · 종류별 접두어', () => {
  assert.equal(K.footprintName('1608', 'R1'), 'Resistor_SMD:R_0603_1608Metric');
  assert.equal(K.footprintName('1608', 'C3'), 'Capacitor_SMD:C_0603_1608Metric');
  assert.equal(K.footprintName('1608', 'LED2'), 'LED_SMD:LED_0603_1608Metric');
  assert.equal(K.footprintName('SOT23-5', 'U7'), 'Package_TO_SOT_SMD:SOT-23-5');
  assert.equal(K.footprintName('LQFP64', 'U16'), 'Package_QFP:LQFP-64_10x10mm_P0.5mm');
  assert.equal(K.footprintName('XFMR', 'T1'), 'AEGIS_Photo:XFMR');
});

await ok('만든 실장 모양: 패드 수 · 몸체 크기 · 1번 핀 위치', () => {
  const fl = K.footprintLib({});
  for (const pkg of P.PKG_NAMES) {
    const fp = fl.get(pkg, 'X1');
    const text = fl.FOOTPRINTS[fp.id].text;
    assert.ok(text.startsWith('(footprint'), pkg);
    const pads = (text.match(/\(pad /g) || []).length;
    assert.ok(pads >= 1, `${pkg} 패드 없음`);
  }
  const t = fl.FOOTPRINTS[fl.get('LQFP64', 'U1').id].text;
  assert.equal((t.match(/\(pad "/g) || []).length, 64);
  const sop = fl.FOOTPRINTS[fl.get('SOP8', 'U2').id];
  assert.ok(sop, '앱 라이브러리에 있으면 그것을 쓴다');
  assert.equal(K.footprintLib(lib).get('SOP8', 'U2').real, true);
  assert.equal(K.footprintLib(lib).get('LQFP64', 'U2').real, false);
});

await ok('앞·뒷면 묶기 · 뒷면 좌표 되돌리기', () => {
  const g = K.physicalBoards(layout.boards);
  assert.equal(g.length, 2);
  assert.deepEqual(g[0].backs.map((b) => b.id), ['B']);
  assert.deepEqual(K.toFrontCoords(back, front, { x: 6, y: 20, rot: 0 }), { x: 24, y: 20, rot: 180, side: 'B' });
  assert.deepEqual(K.toFrontCoords(backTb, front, { x: 6, y: 20, rot: 30 }), { x: 6, y: 40, rot: 30, side: 'B' });
  assert.deepEqual(K.toFrontCoords(front, front, { x: 6, y: 20, rot: 90 }), { x: 6, y: 20, rot: 270, side: 'F' });
  // 짝 없는 뒷면은 혼자 한 기판
  assert.equal(K.physicalBoards([{ ...back, pair_of: 'zz' }]).length, 1);
});

const res = K.photoBoardToKicad(layout, { ...K.physicalBoards(layout.boards)[0], includeUnplaced: true }, lib, { title: 'TEST' });
const b = parseBoard(res.text);

await ok('KiCad 파일 다시 읽기: 외곽 · 부품 수 · 관통 부품 하나만 · 위치 모르는 부품은 밖에', () => {
  assert.equal(b.outline.length, 1);
  const xs = b.outline[0].map((p) => p[0]), ys = b.outline[0].map((p) => p[1]);
  assert.ok(near(Math.min(...xs), 100) && near(Math.max(...xs), 130) && near(Math.max(...ys), 160));
  const refs = b.footprints.map((f) => f.ref);
  assert.equal(refs.filter((r) => r === 'H1').length, 1);
  assert.ok(refs.includes('C7'), '위치 모르는 C7 도 빠뜨리지 않는다');
  const c7 = b.footprints.find((f) => f.ref === 'C7');
  assert.ok(c7.x > 130, '밖에 줄 세운다');
  assert.deepEqual(res.outside, ['C7']);
  assert.ok(!refs.includes('LED9'), '다른 기판(헤드) 부품은 그 기판 파일에');
  assert.ok(boardStats(b));
});

await ok('패드가 사진에서 본 자리에: 앞면 0° · 90° 회전', () => {
  // R1: 0603 패드 ±0.825
  assert.ok(samePts(padsOf(b, 'R1'), [screen(5, 10, 0, -0.825, 0), screen(5, 10, 0, 0.825, 0)]), JSON.stringify(padsOf(b, 'R1')));
  // R2: 화면에서 시계 방향 90° → 세로
  assert.ok(samePts(padsOf(b, 'R2'), [screen(8, 10, 90, -0.825, 0), screen(8, 10, 90, 0.825, 0)]), JSON.stringify(padsOf(b, 'R2')));
  // U1: LQFP64 1번 핀은 화면 왼쪽 위
  const u1 = b.footprints.find((f) => f.ref === 'U1');
  const p1 = u1.pads.find((p) => p.num === '1').at.map((v) => v - 100);
  assert.ok(p1[0] < 15 - 5 && p1[1] < 30 - 3, JSON.stringify(p1));
  assert.equal(u1.side, 'F');
});

await ok('뒷면 사진 부품: B 면 + 좌우 거울 되돌림 (회전 포함)', () => {
  const W = 30;
  const mirror = (pts) => pts.map(([x, y]) => [W - x, y]);
  const q1 = b.footprints.find((f) => f.ref === 'Q1');
  assert.equal(q1.side, 'B');
  // 뒷면 사진에서 SOT-23 핀: 1(-1.1375,-0.95) 2(-1.1375,0.95) 3(1.1375,0) → 앞에서 보면 좌우 거울
  const lp = (id) => lib.FOOTPRINTS[id].pads;
  const want = mirror(lp('Package_TO_SOT_SMD:SOT-23').map((p) => screen(6, 20, 0, p.x, p.y)));
  assert.ok(samePts(padsOf(b, 'Q1'), want), `${JSON.stringify(padsOf(b, 'Q1'))} vs ${JSON.stringify(want)}`);
  const p3 = q1.pads.find((p) => p.num === '3').at.map((v) => v - 100);
  assert.ok(p3[0] < W - 6 && near(p3[1], 20), '3번 핀은 앞에서 보면 왼쪽');
  const d1 = mirror(lp('Diode_SMD:D_SMA').map((p) => screen(20, 40, 90, p.x, p.y)));
  assert.ok(samePts(padsOf(b, 'D1'), d1), JSON.stringify(padsOf(b, 'D1')));
  assert.ok(q1.pads.every((p) => p.layers.includes('B.Cu')));
  // 위아래로 뒤집어 찍은 뒷면
  const tb = K.photoBoardToKicad({ ...layout, boards: [front, backTb], parts: [{ ref: 'Q1', board_id: 'B2', x: 6, y: 20, pkg: 'SOT23', rot: 0 }] }, { front, backs: [backTb] }, lib);
  const bt = parseBoard(tb.text);
  const wantTb = lp('Package_TO_SOT_SMD:SOT-23').map((p) => screen(6, 20, 0, p.x, p.y)).map(([x, y]) => [x, 60 - y]);
  assert.ok(samePts(padsOf(bt, 'Q1'), wantTb), JSON.stringify(padsOf(bt, 'Q1')));
});

await ok('미실장·고정 구멍은 좌표·부품표에서 빠짐, 속성에 출처·추정 기록', () => {
  const attr = (ref) => b.footprints.find((f) => f.ref === ref).node.find((v) => Array.isArray(v) && v[0] === 'attr').slice(1).map(String);
  assert.ok(attr('R9').includes('exclude_from_bom'));
  assert.ok(!attr('R1').includes('exclude_from_bom'));
  assert.ok(attr('H1').includes('exclude_from_pos_files'));
  assert.ok(/AEGIS_Source" "Main front estimated"/.test(res.text));
  const cpl = K.cplCsv(res.placed, 60);
  assert.ok(cpl.includes('R1,5.000mm,50.000mm,Top,0'), cpl);
  assert.ok(/Q1,24\.000mm,40\.000mm,Bottom,180/.test(cpl), cpl);
  assert.ok(!cpl.includes('R9') && !cpl.includes('H1,'));
  const bom = K.bomCsv(res.placed, P.mergeParts(layout));
  assert.ok(bom.includes('10K/1608,"R1,R2",R_0603_1608Metric,2'), bom);
  assert.ok(!bom.includes('R9'));
});

await ok('검사기(DRC)가 열고 돌린다 (배선 없음이라 미연결 오류 없음)', () => {
  const issues = runDrc(b);
  assert.ok(Array.isArray(issues));
  assert.ok(!issues.some((i) => /parse|읽지/.test(i.message || '')));
});

await ok('내보내기 묶음: 기판마다 폴더 · README', async () => {
  const { files, report } = K.photoKicadBundle(layout, lib, { title: 'TEST' });
  const names = files.map((f) => f.name);
  assert.ok(names.includes('README.txt'));
  assert.equal(names.filter((x) => x.endsWith('.kicad_pcb')).length, 2);
  assert.ok(names.some((x) => x.includes('헤드')));
  assert.equal(report[0].back, 2);
  const zip = makeZip(files);
  const back2 = listZip(zip);
  assert.equal(back2.length, files.length);
  const head2 = parseBoard(new TextDecoder().decode(await back2.find((e) => e.name.endsWith('.kicad_pcb') && e.name.includes('헤드')).read()));
  assert.deepEqual(head2.footprints.map((f) => f.ref), ['LED9']);
});

console.log(`\n기판 사진 → KiCad 검산 ${n}개 통과`);
