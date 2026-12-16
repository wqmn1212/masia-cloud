// 기판 사진 배치 검산: 엑셀 읽기·쓰기, BOM 해석(이어지는 줄·나중 줄 우선·삭제·변경 이력), 단가 찾기, 사진↔mm 변환, 합계·내보내기
// 실행: npm run check:pcb-photo   (PCB_PHOTO_BOM=... PCB_PHOTO_PRICE=... 를 주면 실제 파일로도 읽어 본다)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readXlsx, writeXlsx, parseCsv, readSheets, colIndex } from '../src/lib/xlsxLite.js';
import { listZip } from '../src/lib/pcbArt/zipRead.js';
import * as P from '../src/lib/pcbPhoto.js';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('✓', name); };

// OrCAD 식 BOM (제목 줄 · 머리글 · 비어 있는 비고 열 · 이어지는 줄 · 나중 줄 덮어쓰기)
const BOM = [
  ['TEST BOARD  Revised: 2026'],
  [],
  ['Item', 'Quantity', 'Reference', 'Part'],
  [],
  [1, 1, 'BZ1', 'BMA-4003', '삭제'],
  [2, 8, 'C1,C4,C6,', '10uF/6.3V/1608'],
  [null, null, 'C15'],
  [3, 3, 'D5,D11,D12', '1N4148D', 'D5 삭제'],
  [4, 1, 'L3', 'LSE1050 -> XAL8050 -> PA4342.223ANLT', '변경'],
  [5, 3, 'R36,R40,R50', '1M/F/1608'],
  [null, null, 'R36', '280K/F/1608', '변경'],
  [6, 2, 'SW1~SW2', 'A06-C1'],
  [7, 1, 'U2', 'W25Q32JVSSIQ', '미삽'],
  [8, 1, 'U16', 'GD32F303RBT6'],
  ['추가', null, 'R53, R54', '22R/1608'],
  [null, null, 'R56', '100K/1608'],
  ['노란색은 SKIP'],
];
const PRICE = [
  ['Item', 'Quantity', 'Reference', 'Part', null, '필요수량', '단가', '공급사'],
  [1, 8, 'C1', '10uF/6.3V/1608', null, 100, 15.5, '디바이스마트'],
  [2, 1, 'L3', 'XAL8050 -> PA4342.223ANLT', null, 1, 1230, ''],
  [3, 2, 'SW1', 'A06-C1', null, 2, '1,200', 'ICbanq'],
  [4, 1, 'U16', 'GD32F303RBT6', null, 1, 1360, 'LCSC'],
  [5, 1, 'R1', '1M/F/1608', null, 1, 1.1, ''],
  [6, 1, 'R2', '22R/1608', null, 1, 0.9, ''],
  [7, 1, 'D11', '1N4148D 원복', null, 1, 12, ''],
];

await ok('xlsx 쓰기 → 읽기 (문자열·숫자·빈 칸·특수문자·한글 시트명)', async () => {
  const bytes = writeXlsx([{ name: 'BOM', rows: BOM }, { name: '단가/기타', rows: [['a&b <c>', 1.5], [null, '"따옴표"']] }]);
  const names = listZip(bytes).map((e) => e.name);
  assert.ok(names.includes('xl/workbook.xml') && names.includes('xl/worksheets/sheet2.xml'));
  const sheets = await readXlsx(bytes);
  assert.equal(sheets.length, 2);
  assert.equal(sheets[1].name, '단가 기타');
  assert.deepEqual(sheets[1].rows[0], ['a&b <c>', 1.5]);
  assert.equal(sheets[1].rows[1][1], '"따옴표"');
  assert.equal(sheets[0].rows[5][2], 'C1,C4,C6,');
  assert.equal(sheets[0].rows[5][0], 2);
  assert.equal(colIndex('AB12'), 27);
});

await ok('CSV 읽기 (따옴표 안 쉼표·줄바꿈, 숫자)', async () => {
  const rows = parseCsv('Reference,Part,Qty\r\n"R1,R2","10K/1608",2\n"C1","a ""b""\nc",1\n');
  assert.deepEqual(rows[1], ['R1,R2', '10K/1608', 2]);
  assert.equal(rows[2][1], 'a "b"\nc');
  const sheets = await readSheets(new TextEncoder().encode('﻿위치,품번,단가\nR1,10K,0.9\n'), 'x.csv');
  assert.equal(P.parseBom(sheets[0].rows)[0].price, 0.9);
  await assert.rejects(() => readSheets(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), 'old.xls'), /xlsx/);
});

const lines = P.parseBom(BOM);
const byRef = (ls) => Object.fromEntries(ls.flatMap((l) => l.refs.map((r) => [r, l])));

await ok('BOM 해석: 이어지는 줄 · 범위 · 나중 줄 우선 · 머리글 없는 비고 열', () => {
  const m = byRef(lines);
  assert.deepEqual(m.C15.refs, ['C1', 'C4', 'C6', 'C15']);
  assert.equal(m.R36.part, '280K/F/1608');
  assert.deepEqual(m.R40.refs, ['R40', 'R50']);
  assert.ok(m.SW1 && m.SW2 && m.SW1 === m.SW2);
  assert.ok(m.R53 && m.R54 && m.R56);
  assert.equal(m.R56.part, '100K/1608');
  assert.ok(!m.노란색은);
  assert.equal(m.L3.note, '변경');
});

await ok('BOM 해석: 삭제·미삽 → 미실장, 비고에 참조가 있으면 그 참조만', () => {
  const m = byRef(lines);
  assert.deepEqual(m.BZ1.dnp_refs, ['BZ1']);
  assert.deepEqual(m.D11.dnp_refs, ['D5']);
  assert.deepEqual(m.U2.dnp_refs, ['U2']);
  assert.deepEqual(m.L3.dnp_refs, []);
});

await ok('머리글을 못 찾으면 알려 준다', () => {
  assert.throws(() => P.parseBom([['a', 'b'], [1, 2]]), /머리글/);
  assert.equal(P.pickBomSheet([{ name: 'x', rows: [['메모']] }, { name: 'bom', rows: BOM }]).name, 'bom');
});

const prices = P.priceMap(P.parseBom(PRICE), '단가표');

await ok('단가 찾기: 현재 품번 · 이력 · 유사 품번 · 칩저항 추정 · 공급사', () => {
  assert.equal(P.currentPart('A -> B → C'), 'C');
  assert.equal(P.lookupPrice('LSE1050 -> XAL8050 -> PA4342.223ANLT', prices).price, 1230);
  assert.equal(P.lookupPrice('A06-C1', prices).price, 1200);
  assert.equal(P.lookupPrice('A06-C1', prices).supplier, 'ICbanq');
  assert.equal(P.lookupPrice('1N4148D', prices).price, 12);
  assert.match(P.lookupPrice('1N4148D', prices).src, /유사 품번/);
  const r = P.lookupPrice('100K/1608', prices);
  assert.equal(r.price, 0.9);
  assert.match(r.src, /추정/);
  assert.equal(P.lookupPrice('4.7K/F/1608', prices).price, 1.1);
  assert.equal(P.lookupPrice('UNKNOWN-PART', prices).price, null);
});

await ok('패키지 추정', () => {
  const cases = { '10uF/6.3V/1608': '1608', 'SMAJ150A': 'SMA', 'GD32F303RBT6': 'LQFP64', 'AO3400': 'SOT23', 'MT3608': 'SOT23-6', 'UCC27518DBVT': 'SOT23-5', 'TLV1117LV33DCYR': 'SOT223', 'GAQY210S': 'SOP4', '1N5819W/SOD-123': 'SOD123', 'HOLE-4.0X5.5': 'HOLE', 'AOD4184A': 'DPAK', '22uF/25V/2012': '2012' };
  for (const [part, pkg] of Object.entries(cases)) assert.equal(P.guessPkg(part), pkg, part);
  assert.equal(P.guessPkg('', 'Q5'), 'SOT23');
  assert.equal(P.refKind('LED2'), 'LED');
  assert.equal(P.refKind('R10'), '저항');
});

await ok('사진 픽셀 ↔ mm (외곽 사각형 기준) 왕복', () => {
  const b = { box: [292, 92, 447, 985], size_mm: [25, 150] };
  assert.deepEqual(P.photoToMm(b, 292, 92), [0, 0]);
  assert.deepEqual(P.photoToMm(b, 447, 985), [25, 150]);
  const [x, y] = P.mmToPhoto(b, 12.5, 75);
  assert.ok(Math.abs(x - 369.5) < 1e-9 && Math.abs(y - 538.5) < 1e-9);
  const back = P.photoToMm(b, ...P.mmToPhoto(b, 3.33, 120.07));
  assert.deepEqual(back, [3.33, 120.07]);
});

const layout = {
  ...P.emptyLayout(),
  boards: [{ id: 'A', name: '앞면', box: [0, 0, 100, 100], size_mm: [20, 20] }, { id: 'B', name: '뒷면', box: null, size_mm: [20, 20] }],
  parts: [
    { ref: 'U16', board_id: 'A', x: 10, y: 10, pkg: 'LQFP64', rot: 0 },
    { ref: 'C1', board_id: 'A', x: 2, y: 3, pkg: '1608', rot: 90, est: true },
    { ref: 'L3', board_id: 'B', x: 5, y: 5, pkg: 'IND10', rot: 0 },
    { ref: 'BZ1', board_id: 'B', x: 1, y: 1, pkg: 'ETC', rot: 0 },
    { ref: 'R36', board_id: 'A', x: 4, y: 4, pkg: '1608', rot: 0, dnp: true },
    { ref: 'TP9', board_id: 'B', x: 9, y: 9, pkg: 'TP', rot: 0, part: '' },
  ],
  lines, prices,
  edits: { 'GD32F303RBT6': { supplier: '직접 기재' }, '10uF/6.3V/1608': { price: 20 } },
};
const merged = P.mergeParts(layout);
const M = Object.fromEntries(merged.map((m) => [m.ref, m]));

await ok('결합: 배치·미실장(BOM·직접)·직접 고친 단가·공급사·BOM 없는 부품', () => {
  assert.equal(M.U16.supplier, '직접 기재');
  assert.equal(M.U16.price, 1360);
  assert.equal(M.C4.price, 20);
  assert.equal(M.C4.price_src, '직접 입력');
  assert.equal(M.C1.est, true);
  assert.equal(M.BZ1.dnp, true);
  assert.equal(M.R36.dnp, true);
  assert.equal(M.R40.dnp, false);
  assert.equal(M.D5.dnp, true);
  assert.equal(M.D11.dnp, false);
  assert.equal(M.TP9.extra, true);
  assert.equal(M.L3.changed, true);
  assert.equal(M.L3.current, 'PA4342.223ANLT');
  assert.equal(M.U2.placed, false);
  assert.deepEqual(merged.slice(0, 3).map((m) => m.ref), ['BZ1', 'C1', 'C4']);
});

await ok('합계: 미실장 제외 · 면별 · 위치 미지정 · 단가 없음', () => {
  const s = P.summarize(merged, layout.boards);
  const live = merged.filter((m) => !m.dnp);
  assert.equal(s.live, live.length);
  assert.equal(s.dnp, merged.length - live.length);
  assert.ok(Math.abs(s.cost - live.reduce((a, m) => a + (m.price || 0), 0)) < 1e-9);
  const A = s.byBoard.find((b) => b.id === 'A');
  assert.equal(A.count, 2);
  assert.ok(Math.abs(A.cost - (1360 + 20)) < 1e-9);
  assert.ok(s.unplaced.includes('C4') && !s.unplaced.includes('U2'));
  assert.ok(s.noPrice >= 1);
});

await ok('엑셀 내보내기: 요약·부품별·품번별 시트, 다시 읽어도 같은 값', async () => {
  const sheets = P.exportSheets(layout, '시험 기판');
  const back = await readXlsx(writeXlsx(sheets));
  assert.deepEqual(back.map((s) => s.name), ['요약', '부품별', '품번별(구매)']);
  const parts = back[1].rows;
  assert.equal(parts.length, merged.length + 1);
  const u16 = parts.find((r) => r[0] === 'U16');
  assert.equal(u16[2], '앞면');
  assert.equal(u16[9], 1360);
  assert.equal(u16[11], '직접 기재');
  const g = back[2].rows.find((r) => r[0] === '10uF/6.3V/1608');
  assert.equal(g[2], 4);
  assert.equal(g[4], 80);
  assert.ok(!back[2].rows.some((r) => r[0] === 'BMA-4003'));
});

await ok('한 부품을 두 면에: 원가는 한 번, 면마다 따로 그림', () => {
  const two = { ...layout, parts: [...layout.parts, { ref: 'U16', board_id: 'B', x: 1, y: 2, pkg: 'LQFP64', rot: 90 }] };
  const m2 = P.mergeParts(two);
  assert.equal(m2.filter((m) => m.ref === 'U16').length, 1);
  assert.equal(m2.find((m) => m.ref === 'U16').placements.length, 2);
  assert.equal(P.summarize(m2, two.boards).cost, P.summarize(merged, layout.boards).cost);
  const onB = P.boardItems(two, m2, 'B');
  const u = onB.find((m) => m.ref === 'U16');
  assert.deepEqual([u.x, u.y, u.rot, u.board_id, u.price], [1, 2, 90, 'B', 1360]);
  assert.equal(P.boardItems(two, m2, 'A').find((m) => m.ref === 'U16').x, 10);
  assert.equal(P.cleanLayout({ ...two, parts: [...two.parts, { ref: 'u16', board_id: 'B', x: 5, y: 5 }] }).parts.length, two.parts.length);
});

await ok('저장 정리: 형식·잘못된 면의 부품 제거·회전 범위', () => {
  const c = P.cleanLayout({ ...layout, parts: [...layout.parts, { ref: 'x1', board_id: 'ZZ', x: 1, y: 1 }, { ref: 'r1', board_id: 'A', x: '3.456', y: 1, pkg: '없는패키지', rot: -90 }] });
  assert.equal(c.parts.length, layout.parts.length + 1);
  const r1 = c.parts.find((p) => p.ref === 'R1');
  assert.equal(r1.x, 3.46);
  assert.equal(r1.pkg, 'ETC');
  assert.equal(r1.rot, 270);
  assert.equal(c.boards[1].box, null);
  assert.equal(c.edits['10uF/6.3V/1608'].price, 20);
  assert.ok(JSON.stringify(c).length < 200000);
});

// 실제 파일 (선택)
if (process.env.PCB_PHOTO_BOM) {
  await ok('실제 BOM · 단가표 읽기', async () => {
    const bom = P.parseBom(P.pickBomSheet(await readXlsx(fs.readFileSync(process.env.PCB_PHOTO_BOM))).rows);
    const pr = process.env.PCB_PHOTO_PRICE ? P.priceMap(P.parseBom(P.pickBomSheet(await readXlsx(fs.readFileSync(process.env.PCB_PHOTO_PRICE))).rows)) : {};
    const m = P.mergeParts({ lines: bom.map((l) => ({ ...l, price: null })), prices: pr });
    const s = P.summarize(m, []);
    console.log(`   BOM ${bom.length}줄 · 부품 ${s.total}개 · 미실장 ${s.dnp} · 단가 없음 ${s.noPrice} · 1세트 ₩${s.cost.toFixed(1)}`);
    assert.ok(s.total > 0);
  });
}

console.log(`\n기판 사진 배치 검산 ${n}개 통과`);
