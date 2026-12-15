// 기판 사진 배치도 2단계 검산: 사진 조각 나누기 · EXIF 회전 · 조각 자르기·키우기 · AI 결과 좌표 환산 · 중복 합치기 · BOM 비교 · 서버 함수(가짜 SDK)
// 실행: npm run check:pcb-photo-read
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import * as P from '../src/lib/pcbPhoto.js';
import * as R from '../src/lib/pcbPhotoRead.js';

await import('./fnmock/register.mjs');
const S = await import('../base44/shared/pcbRead.ts');

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('✓', name); };

// 시험 사진: 400×300, 왼쪽 위 빨강 · 오른쪽 위 초록 · 왼쪽 아래 파랑 · 오른쪽 아래 흰색
const W = 400, H = 300;
const rgba = new Uint8Array(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const o = (y * W + x) * 4, L = x < W / 2, T = y < H / 2;
  const c = T ? (L ? [255, 0, 0] : [0, 255, 0]) : (L ? [0, 0, 255] : [255, 255, 255]);
  rgba.set([...c, 255], o);
}
const near = (a, b, t = 40) => a.every((v, i) => Math.abs(v - b[i]) <= t);
const px = (t, x, y) => Array.from(t.data.slice((y * t.width + x) * 4, (y * t.width + x) * 4 + 3));

await ok('EXIF 회전 반영: 화면 좌표 → 원본 좌표 (1·3·6·8)', () => {
  const v6 = S.orientedView(W, H, 6);
  assert.deepEqual([v6.W, v6.H], [H, W]);
  // 6: 시계 방향 90° → 화면 오른쪽 위 = 원본 왼쪽 위
  assert.deepEqual(v6.at(H - 1, 0), [0, 0]);
  const v8 = S.orientedView(W, H, 8);
  assert.deepEqual(v8.at(0, W - 1), [0, 0]);
  assert.deepEqual(S.orientedView(W, H, 3).at(0, 0), [W - 1, H - 1]);
  assert.deepEqual(S.orientedView(W, H, 1).at(5, 7), [5, 7]);
});

await ok('조각 자르기·키우기 (방향별 색 위치)', () => {
  const t = S.cropTile(rgba, W, H, 1, [0, 0, 100, 50], 512);
  assert.deepEqual([t.width, t.height], [512, 256]);
  assert.ok(near(px(t, 10, 10), [255, 0, 0]));
  const whole = S.cropTile(rgba, W, H, 1, [0, 0, W, H], 400);
  assert.ok(near(px(whole, 390, 290), [255, 255, 255]));
  // 방향 6 이면 화면에서는 왼쪽 위가 파랑(원본 왼쪽 아래)
  const r6 = S.cropTile(rgba, W, H, 6, [0, 0, H, W], 400);
  assert.deepEqual([r6.width, r6.height], [300, 400]);
  assert.ok(near(px(r6, 5, 5), [0, 0, 255]), JSON.stringify(px(r6, 5, 5)));
  assert.ok(near(px(r6, 295, 5), [255, 0, 0]));
});

await ok('JPEG EXIF 방향 읽기', () => {
  const enc = jpeg.encode({ data: rgba, width: W, height: H }, 80).data;
  assert.equal(S.jpegOrientation(enc), 1);
  // APP1 Exif (빅엔디언, 방향 6) 를 SOI 뒤에 끼운다
  const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const app1 = [0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
  const withExif = new Uint8Array([0xff, 0xd8, ...app1, ...enc.slice(2)]);
  assert.equal(S.jpegOrientation(withExif), 6);
  assert.equal(S.jpegOrientation(new Uint8Array([0x89, 0x50])), 1);
});

await ok('조각 요청 정리 · 글자 정리 · 좌표 환산', () => {
  assert.deepEqual(S.cleanTiles([[10, 10, 5, 400], [0, 0, 100, 100], [1, 2, 3], 'x'], 300, 300), [[0, 0, 100, 100]]);
  assert.equal(S.cleanTiles(Array(10).fill([0, 0, 50, 50]), 100, 100).length, S.MAX_TILES_PER_CALL);
  assert.equal(S.normRef(' r 12 '), 'R12');
  assert.equal(S.normRef('U1O'), 'U10');
  assert.equal(S.normRef('LEDI'), 'LED1');
  assert.equal(S.normRef('103'), '');
  assert.equal(S.normRef('GND'), '');
  const items = S.mapItems({ items: [
    { text: 'R5', label_box: [100, 100, 200, 150], part_box: [100, 200, 300, 300], populated: 'YES', marking: '', confidence: 'HIGH' },
    { text: 'C3', label_box: [995, 10, 1000, 40], part_box: [], confidence: 'HIGH' },
    { text: '???', label_box: [0, 0, 10, 10] },
    { text: 'U1', label_box: 'bad' },
  ] }, [100, 200, 300, 400], 2);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0].label_px, [120, 220, 140, 230]);
  assert.deepEqual(items[0].part_px, [120, 240, 160, 260]);
  assert.equal(items[0].tile, 2);
  assert.equal(items[1].confidence, 'MEDIUM');
  assert.equal(items[1].part_px, null);
  assert.ok(S.readPrompt(['R1', 'U16']).includes('U16'));
});

// MISSHA 메인 A면과 같은 크기의 시험 기판: 사진 765×1020, 외곽 (292,92)-(447,985), 25×150mm
const board = { id: 'A', name: '앞면', box: [292, 92, 447, 985], size_mm: [25, 150], photo_file_id: 'ph' };
const natural = { w: 765, h: 1020 };

await ok('조각 나누기: 외곽 전체를 덮고 겹치며 개수 제한', () => {
  const tiles = R.planTiles(board, natural);
  assert.ok(tiles.length >= 5 && tiles.length <= 10, String(tiles.length));
  const xs = tiles.map((t) => t[0]), ys = tiles.map((t) => t[1]);
  assert.ok(Math.min(...xs) <= 292 && Math.max(...tiles.map((t) => t[2])) >= 447);
  assert.ok(Math.min(...ys) <= 92 && Math.max(...tiles.map((t) => t[3])) >= 985);
  for (let k = 1; k < tiles.length; k++) assert.ok(tiles[k][1] < tiles[k - 1][3], '세로로 겹쳐야 한다');
  assert.equal(R.planTiles({ ...board, size_mm: [25, 1500] }, natural).length <= 48, true);
  assert.equal(R.planTiles({ id: 'h', box: [150, 385, 555, 800], size_mm: [23, 23] }, { w: 750, h: 1000 }).length, 1);
  assert.deepEqual(R.chunk([1, 2, 3, 4, 5, 6, 7], 6), [[1, 2, 3, 4, 5, 6], [7]]);
});

const sx = (447 - 292) / 25, sy = (985 - 92) / 150;
const at = (mx, my) => [292 + mx * sx, 92 + my * sy];
const rd = (ref, mx, my, extra = {}) => { const [x, y] = at(mx, my); return { ref, label_px: [x - 5, y - 12, x + 5, y - 6], part_px: [x - 4, y - 3, x + 4, y + 3], populated: 'YES', marking: '', confidence: 'HIGH', edge: false, ...extra }; };

await ok('겹친 조각의 같은 글자 합치기 (신뢰도·부품 상자 우선), 멀리 떨어진 같은 글자는 둘 다', () => {
  const m = R.mergeReads([
    rd('R1', 5, 5, { confidence: 'MEDIUM' }), rd('R1', 5.3, 5.1, { confidence: 'HIGH' }), rd('R1', 5, 5.2, { confidence: 'HIGH', part_px: null }),
    rd('C2', 10, 40), rd('C2', 10, 120),
  ], sx);
  const r1 = m.filter((x) => x.ref === 'R1');
  assert.equal(r1.length, 1);
  assert.equal(r1[0].confidence, 'HIGH');
  assert.ok(r1[0].part_px);
  assert.equal(r1[0].seen, 3);
  assert.equal(m.filter((x) => x.ref === 'C2').length, 2);
  assert.ok(m.find((x) => x.ref === 'C2').dup);
});

// BOM: R1 R2 U1(GD32F303RBT6) Q7(삭제) C9 / 배치: R2 는 이미 (10,20), C9 는 (3,3) 인데 사진은 (3,10)
const layout = { ...P.emptyLayout(), boards: [board], lines: [
  { refs: ['R1', 'R2'], part: '10K/1608', note: '', dnp_refs: [] },
  { refs: ['U1'], part: 'GD32F303RBT6', note: '', dnp_refs: [] },
  { refs: ['Q7'], part: 'MMBT2222A', note: '삭제', dnp_refs: ['Q7'] },
  { refs: ['C9'], part: '104/1608', note: '', dnp_refs: [] },
], parts: [{ ref: 'R2', board_id: 'A', x: 10, y: 20, pkg: '1608', rot: 0 }, { ref: 'C9', board_id: 'A', x: 3, y: 3, pkg: '1608', rot: 0 }] };
const merged = P.mergeParts(layout);
const onBoard = P.boardItems(layout, merged, 'A');
const reads = R.mergeReads([
  rd('R1', 12, 60), rd('R2', 10.3, 20.2), rd('C9', 3, 10), rd('U1', 12, 100, { marking: 'STM32F103' }),
  rd('Q7', 20, 130), rd('R99', 5, 140, { populated: 'NO', confidence: 'MEDIUM' }), rd('R2', 50, 20), rd('C9', 3.5, 10.2, { populated: 'NO', part_px: null, confidence: 'LOW' }),
], sx);

await ok('BOM·배치와 비교: 새로 놓기 · 위치 고치기 · 이미 맞음 · BOM 에 없음 · 확인 사항', () => {
  const res = R.compareReads(reads, { board, geom: { box: board.box }, merged, onBoard });
  const kinds = Object.fromEntries(res.proposals.map((p) => [p.ref, p.kind]));
  assert.equal(kinds.R1, 'new');
  assert.equal(kinds.U1, 'new');
  assert.equal(kinds.C9, 'move');
  assert.equal(kinds.R99, 'extra');
  assert.ok(!('R2' in kinds), '이미 맞는 R2 는 제안하지 않는다 (2.5mm 안)');
  const other = R.compareReads([rd('R2', 8, 8)], { board: { ...board, id: 'B' }, geom: { box: board.box }, merged, onBoard: P.boardItems(layout, merged, 'B') });
  assert.equal(other.proposals[0].kind, 'other', '다른 면에 이미 있는 부품은 따로 묶는다');
  assert.deepEqual(res.same, ['R2']);
  const r1 = res.proposals.find((p) => p.ref === 'R1');
  assert.ok(Math.abs(r1.x - 12) < 0.05 && Math.abs(r1.y - 60) < 0.05, `${r1.x},${r1.y}`);
  assert.equal(r1.est, false);
  const types = res.issues.map((i) => `${i.type}:${i.ref}`);
  assert.ok(types.includes('dnp_populated:Q7'));
  assert.ok(types.includes('not_in_bom:R99'));
  assert.ok(types.includes('marking:U1'));
  assert.ok(!types.some((t) => t.startsWith('live_empty')), '합쳐진 C9 는 선명한 쪽(실장)을 쓴다');
  // 밖으로 벗어난 글자는 버린다
  assert.equal(R.compareReads([{ ...rd('R1', 12, 60), part_px: [10, 10, 12, 12], label_px: [10, 10, 12, 12] }], { board, geom: { box: board.box }, merged, onBoard }).proposals.length, 0);
});

await ok('인쇄 글자 비교 · 제안 반영 · 읽기 요약 저장', () => {
  assert.equal(R.markingDiffers('GD32F303', 'GD32F303RBT6'), false);
  assert.equal(R.markingDiffers('STM32F103', 'GD32F303RBT6'), true);
  assert.equal(R.markingDiffers('A7W', 'AO3400'), false, '짧은 약어 인쇄는 비교하지 않는다');
  const res = R.compareReads(reads, { board, geom: { box: board.box }, merged, onBoard });
  const pick = res.proposals.filter((p) => ['R1', 'C9', 'R99'].includes(p.ref));
  const next = R.applyProposals(layout, 'A', pick, (ref) => (ref === 'R1' ? '1608' : 'ETC'));
  const byRef = Object.fromEntries(next.parts.map((p) => [p.ref, p]));
  assert.equal(next.parts.length, 4);
  assert.equal(byRef.R1.pkg, '1608');
  assert.ok(Math.abs(byRef.C9.y - 10) < 0.1);
  assert.equal(byRef.R99.part, '');
  assert.equal(byRef.R99.est, true);
  const sum = R.readSummary({ ...res, found: reads.length, applied: 3 }, '시험');
  const clean = P.cleanLayout({ ...next, reads: { A: sum, ZZ: sum } });
  assert.deepEqual(Object.keys(clean.reads), ['A']);
  assert.equal(clean.reads.A.applied, 3);
  assert.ok(clean.reads.A.issues.length >= 3);
});

// 서버 함수 (가짜 SDK): 권한·파일 확인, 사진 풀기, 조각 → AI → 화면 좌표
const photo = jpeg.encode({ data: rgba, width: W, height: H }, 85).data;
globalThis.__db = { ProtoProject: [{ id: 'p1', tenant_id: 't1', files: [{ id: 'f1', name: 'b.jpg', uri: 'private://b.jpg', category: 'PHOTO' }, { id: 'f2', name: 'x.pdf', uri: 'private://x.pdf', category: 'REFERENCE' }] }] };
globalThis.__user = { id: 'u1', tenant_id: 't1', account_tier: 'service', full_name: '시험' };
const llmCalls = [];
globalThis.__llm = async (a) => { llmCalls.push(a); return { items: [{ text: 'R7', label_box: [0, 0, 100, 100], part_box: [400, 400, 600, 600], populated: 'YES', marking: '', confidence: 'HIGH' }], notes: '' }; };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => (String(url).includes('b.jpg') ? new Response(photo) : realFetch(url));
const fn = (await import('../base44/functions/pcbPhotoRead/entry.ts')).default;
const call = async (body) => { const res = await fn(new Request('https://x', { method: 'POST', body: JSON.stringify(body) })); return { status: res.status, data: await res.json() }; };

await ok('서버 함수: 권한 · 파일 확인 · 조각 읽기 · 좌표 환산', async () => {
  assert.equal((await call({ project_id: 'p1' })).status, 400);
  assert.equal((await call({ project_id: 'p1', file_id: 'f2', tiles: [[0, 0, 100, 100]] })).status, 404);
  globalThis.__user = { ...globalThis.__user, tenant_id: 'other' };
  assert.equal((await call({ project_id: 'p1', file_id: 'f1', tiles: [[0, 0, 100, 100]] })).status, 403);
  globalThis.__user = { ...globalThis.__user, tenant_id: 't1' };
  assert.equal((await call({ project_id: 'p1', file_id: 'f1', tiles: [] })).status, 400);
  const r = await call({ project_id: 'p1', file_id: 'f1', tiles: [[0, 0, 200, 150], [200, 150, 400, 300]], refs: ['R7', 'bad ref', 'U1'], display_w: W, display_h: H });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.items.length, 2);
  assert.deepEqual(r.data.items[0].part_px, [80, 60, 120, 90]);
  assert.deepEqual(r.data.items[1].part_px, [280, 210, 320, 240]);
  assert.equal(llmCalls.length, 2);
  assert.equal(llmCalls[0].file_urls.length, 1);
  assert.ok(llmCalls[0].prompt.includes('R7, U1') && !llmCalls[0].prompt.includes('bad ref'));
  // 화면이 절반 크기로 봤다면 결과도 그 크기로 돌려준다
  const half = await call({ project_id: 'p1', file_id: 'f1', tiles: [[0, 0, 100, 75]], display_w: W / 2, display_h: H / 2 });
  assert.deepEqual(half.data.items[0].part_px, [40, 30, 60, 45]);
  // AI 실패한 조각은 표시하고 나머지는 돌려준다
  let k = 0;
  globalThis.__llm = async () => { if (k++ === 0) throw new Error('timeout'); return { items: [] }; };
  const part = await call({ project_id: 'p1', file_id: 'f1', tiles: [[0, 0, 100, 100], [100, 100, 200, 200]] });
  assert.equal(part.status, 200);
  assert.deepEqual(part.data.tiles.map((t) => t.ok).sort(), [false, true]);
});

await ok('서버 함수: 사진이 아닌 파일은 알려 준다', async () => {
  globalThis.fetch = async () => new Response(new Uint8Array([1, 2, 3, 4, 5]));
  const r = await call({ project_id: 'p1', file_id: 'f1', tiles: [[0, 0, 50, 50]] });
  assert.equal(r.status, 415);
  globalThis.fetch = realFetch;
});

console.log(`\n기판 사진 글자 읽기 검산 ${n}개 통과`);
