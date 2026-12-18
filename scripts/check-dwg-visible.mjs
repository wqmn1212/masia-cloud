// DWG 미리보기: AutoCAD 에서 안 보이는 요소를 빼는지 검사
// 실행: npm run check:dwg-visible
import assert from 'node:assert/strict';
import { visibleDrawing } from '../base44/shared/dwgVisible.ts';

const line = (layer, x = 0, extra = {}) => ({ type: 'line', layer, start: { x, y: 0 }, end: { x: x + 10, y: 0 }, ...extra });
const drawing = {
  layers: [{ name: '0', on: true }, { name: 'BORDER', on: true }, { name: 'attrib', on: false }, { name: 'ice', on: true, frozen: true }],
  blocks: {
    EMPTY: { name: 'EMPTY', entities: [] },
    ONLY_OFF: { name: 'ONLY_OFF', entities: [line('attrib')] },
    NESTED_EMPTY: { name: 'NESTED_EMPTY', entities: [{ type: 'insert', layer: '0', blockName: 'EMPTY' }] },
    PART: { name: 'PART', entities: [line('0'), line('attrib')] },
  },
  entities: [
    line('BORDER'),
    line('attrib', 9e5),
    line('ice', 9e5),
    line('0', 9e5, { invisible: true }),
    { type: 'point', layer: '0', position: { x: -4e5, y: 0 } },
    { type: 'text', layer: 'attrib', text: 'TAG', attribute: 'attdef', position: { x: 2e5, y: 0 } },
    { type: 'mtext', layer: '0', text: '{\\fGulim|b0|i0|c129|p50;   }', position: { x: 1e5, y: 0 } },
    { type: 'mtext', layer: '0', text: '{\\fGulim|b0;회사로고 위치}', position: { x: 5, y: 5 } },
    { type: 'insert', layer: '0', blockName: 'EMPTY' },
    { type: 'insert', layer: '0', blockName: 'ONLY_OFF' },
    { type: 'insert', layer: '0', blockName: 'NESTED_EMPTY' },
    { type: 'insert', layer: '0', blockName: 'PART' },
  ],
};

const { drawing: out, hidden } = visibleDrawing(drawing);
assert.deepEqual(out.entities.map(e => e.type + ':' + (e.blockName || e.text || e.layer)), ['line:BORDER', 'mtext:{\\fGulim|b0;회사로고 위치}', 'insert:PART']);
assert.equal(hidden, 9);
assert.equal(out.blocks.PART.entities.length, 1, '블록 안 꺼진 레이어 요소는 빠진다');
assert.equal(drawing.entities.length, 12, '원본은 바꾸지 않는다');
console.log('dwg-visible ok (4)');
