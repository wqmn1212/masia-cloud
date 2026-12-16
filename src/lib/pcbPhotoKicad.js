// 기판 사진 배치도 3단계 — 사진에서 잡은 부품 위치를 KiCad 기판(.kicad_pcb)으로 내보낸다.
// 실물 기판을 다시 그리는(역설계) 출발점: 외곽 + 모든 부품 실장 모양을 사진 위치·방향 그대로 놓고, 배선·넷은 비워 둔다.
//
// 좌표: 사진 배치는 기판 왼쪽 위 원점, 오른쪽 +x, 아래 +y (mm). KiCad 도 아래가 +y → (100+x, 100+y).
// 뒷면 사진은 기판을 뒤집어 찍은 것이라 좌우(또는 위아래)가 거울로 보인다 → 앞면 좌표로 되돌려 B 면에 놓는다.
// 실장 모양: KiCad 표준 라이브러리 이름을 붙인다. 앱에 들어 있는 것은 그대로, 없는 것은 표준 치수에 가깝게 만들어 넣는다
// (KiCad 에서 '라이브러리에서 실장 모양 업데이트' 를 하면 정확한 모양으로 바뀐다).
import { q, print } from './hw/sexpr.js';
import { footprintNode, LAYERS, uuidGen } from './hw/kicad.js';
import { PKG, mergeParts, refKind, sortRefs } from './pcbPhoto.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const ascii = (s) => String(s ?? '').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim();

// 2핀 칩·다이오드: [KiCad 이름 꼬리, 패드 중심 x, 패드 가로, 패드 세로, 몸체 가로, 몸체 세로]
const CHIP = {
  '0402': ['0402_1005Metric', 0.51, 0.54, 0.64, 1.0, 0.5], '1005': ['0402_1005Metric', 0.51, 0.54, 0.64, 1.0, 0.5],
  '1608': ['0603_1608Metric', 0.825, 0.8, 0.95, 1.6, 0.8], '2012': ['0805_2012Metric', 0.9125, 1.025, 1.4, 2.0, 1.25],
  '3216': ['1206_3216Metric', 1.4875, 1.125, 1.75, 3.2, 1.6], '3225': ['1210_3225Metric', 1.4875, 1.125, 2.65, 3.2, 2.5],
  '5025': ['2010_5025Metric', 2.3, 1.4, 2.65, 5.0, 2.5], '6432': ['2512_6332Metric', 2.9, 1.5, 3.4, 6.3, 3.2],
};
const DIODE = {
  SOD123: ['Diode_SMD:D_SOD-123', 1.65, 0.9, 1.2, 2.7, 1.6], SOD323: ['Diode_SMD:D_SOD-323', 1.1, 0.6, 0.45, 1.7, 1.3],
  SMA: ['Diode_SMD:D_SMA', 2.0, 2.5, 1.7, 4.3, 2.6], SMB: ['Diode_SMD:D_SMB', 2.15, 2.5, 2.3, 4.3, 3.6], SMC: ['Diode_SMD:D_SMC', 3.4, 2.6, 3.3, 6.8, 5.9],
  LL34: ['Diode_SMD:D_MiniMELF', 1.75, 1.3, 1.7, 3.5, 1.5],
};
const CHIP_LIB = (ref) => {
  const k = refKind(ref);
  return k === '콘덴서' ? ['Capacitor_SMD', 'C_'] : k === '인덕터' ? ['Inductor_SMD', 'L_'] : k === 'LED' ? ['LED_SMD', 'LED_'] : k === '다이오드' ? ['Diode_SMD', 'D_'] : ['Resistor_SMD', 'R_'];
};

/** 패키지 + 참조 → KiCad 실장 모양 이름 */
export function footprintName(pkg, ref = '') {
  if (CHIP[pkg]) { const [lib, pre] = CHIP_LIB(ref); return `${lib}:${pre}${CHIP[pkg][0]}`; }
  if (DIODE[pkg]) return DIODE[pkg][0];
  return {
    SOT23: 'Package_TO_SOT_SMD:SOT-23', 'SOT23-5': 'Package_TO_SOT_SMD:SOT-23-5', 'SOT23-6': 'Package_TO_SOT_SMD:SOT-23-6', SOT89: 'Package_TO_SOT_SMD:SOT-89-3',
    SOT223: 'Package_TO_SOT_SMD:SOT-223-3_TabPin2', DPAK: 'Package_TO_SOT_SMD:TO-252-2', D2PAK: 'Package_TO_SOT_SMD:TO-263-2',
    SOP4: 'Package_SO:SOP-4_4.4x2.6mm_P1.27mm', SOP8: 'Package_SO:SOIC-8_3.9x4.9mm_P1.27mm', SOP16: 'Package_SO:SOIC-16_3.9x9.9mm_P1.27mm', TSSOP20: 'Package_SO:TSSOP-20_4.4x6.5mm_P0.65mm',
    QFN32: 'Package_DFN_QFN:QFN-32-1EP_5x5mm_P0.5mm_EP3.45x3.45mm', LQFP48: 'Package_QFP:LQFP-48_7x7mm_P0.5mm', LQFP64: 'Package_QFP:LQFP-64_10x10mm_P0.5mm', LQFP100: 'Package_QFP:LQFP-100_14x14mm_P0.5mm',
    HOLE: 'MountingHole:MountingHole_3.2mm_M3', TP: 'TestPoint:TestPoint_Pad_3.0x3.0mm', PAD: 'TestPoint:TestPoint_Pad_3.0x3.0mm', XTAL: 'Crystal:Crystal_SMD_3225-4Pin_3.2x2.5mm',
    HDR4: 'Connector_PinHeader_2.54mm:PinHeader_1x04_P2.54mm_Vertical', XH2: 'Connector_JST:JST_XH_B2B-XH-A_1x02_P2.50mm_Vertical',
  }[pkg] || `AEGIS_Photo:${pkg}`;
}

// ── 실장 모양 만들기 (KiCad 표준 치수에 가깝게)
const pad = (num, x, y, w, h, { tht = false, drill = 0, shape = 'roundrect', np = false } = {}) => (np
  ? ['pad', q(''), 'np_thru_hole', 'circle', ['at', r3(x), r3(y)], ['size', w, w], ['drill', drill], ['layers', q('*.Cu'), q('*.Mask')]]
  : tht
    ? ['pad', q(num), 'thru_hole', num === '1' ? 'rect' : 'circle', ['at', r3(x), r3(y)], ['size', r3(w), r3(h)], ['drill', drill], ['layers', q('*.Cu'), q('*.Mask')]]
    : ['pad', q(num), 'smd', shape, ['at', r3(x), r3(y)], ['size', r3(w), r3(h)], ['layers', q('F.Cu'), q('F.Paste'), q('F.Mask')], ...(shape === 'roundrect' ? [['roundrect_rratio', 0.25]] : [])]);
const rect = (layer, x0, y0, x1, y1, w = 0.1) => [['start', x0, y0], ['end', x1, y0], ['start', x1, y0], ['end', x1, y1], ['start', x1, y1], ['end', x0, y1], ['start', x0, y1], ['end', x0, y0]]
  .reduce((out, v, i, a) => (i % 2 ? out : [...out, ['fp_line', a[i], a[i + 1], ['layer', q(layer)], ['width', w]]]), []);

/** 두 줄(SOIC 류): n 핀, 간격 p, 줄 중심 ±x, 패드 크기 */
const dual = (n, p, x, w, h) => Array.from({ length: n }, (_, i) => {
  const half = n / 2, left = i < half, k = left ? i : i - half;
  const y = left ? (k - (half - 1) / 2) * p : ((half - 1) / 2 - k) * p;
  return pad(String(i + 1), left ? -x : x, y, w, h);
});
/** 네 변(QFP·QFN): 한 변 m 핀, 1번은 왼쪽 위, 반시계 */
const quad = (m, p, x, w, h) => {
  const out = [];
  for (let s = 0; s < 4; s++) for (let k = 0; k < m; k++) {
    const t = (k - (m - 1) / 2) * p;
    const [px, py, pw, ph] = [[-x, t, w, h], [t, x, h, w], [x, -t, w, h], [-t, -x, h, w]][s];
    out.push(pad(String(s * m + k + 1), px, py, pw, ph));
  }
  return out;
};
/** 한 줄 커넥터 */
const row = (n, p, w, h, tht = false) => Array.from({ length: n }, (_, i) => pad(String(i + 1), (i - (n - 1) / 2) * p, 0, w, h, tht ? { tht, drill: 1.0 } : {}));

function shapeOf(pkg) {
  const [bw, bh, pins] = PKG[pkg] || PKG.ETC;
  if (CHIP[pkg]) { const [, x, w, h, b1, b2] = CHIP[pkg]; return { pads: [pad('1', -x, 0, w, h), pad('2', x, 0, w, h)], body: [b1, b2], attr: 'smd' }; }
  if (DIODE[pkg]) { const [, x, w, h, b1, b2] = DIODE[pkg]; return { pads: [pad('1', -x, 0, w, h), pad('2', x, 0, w, h)], body: [b1, b2], attr: 'smd', mark: 'k' }; }
  switch (pkg) {
    case 'SOT23': return { pads: [pad('1', -1.1375, -0.95, 1.325, 0.6), pad('2', -1.1375, 0.95, 1.325, 0.6), pad('3', 1.1375, 0, 1.325, 0.6)], body: [1.6, 2.9], attr: 'smd' };
    case 'SOT23-5': return { pads: [pad('1', -1.1375, -0.95, 1.325, 0.6), pad('2', -1.1375, 0, 1.325, 0.6), pad('3', -1.1375, 0.95, 1.325, 0.6), pad('4', 1.1375, 0.95, 1.325, 0.6), pad('5', 1.1375, -0.95, 1.325, 0.6)], body: [1.6, 2.9], attr: 'smd' };
    case 'SOT23-6': return { pads: dual(6, 0.95, 1.1375, 1.325, 0.6), body: [1.6, 2.9], attr: 'smd' };
    case 'SOT89': return { pads: [pad('1', -1.5, -1.5, 1.0, 0.7), pad('2', -0.6, 0, 2.8, 1.6), pad('3', -1.5, 1.5, 1.0, 0.7)], body: [2.5, 4.5], attr: 'smd' };
    case 'SOT223': return { pads: [pad('1', -3.15, -2.3, 2.0, 1.5), pad('2', -3.15, 0, 2.0, 1.5), pad('3', -3.15, 2.3, 2.0, 1.5), pad('2', 3.15, 0, 2.0, 3.8)], body: [3.5, 6.5], attr: 'smd' };
    case 'DPAK': return { pads: [pad('1', -4.2, -2.28, 2.2, 1.2), pad('3', -4.2, 2.28, 2.2, 1.2), pad('2', 2.1, 0, 6.4, 5.8)], body: [6.1, 6.6], attr: 'smd' };
    case 'D2PAK': return { pads: [pad('1', -5.8, -2.54, 4.6, 1.1), pad('3', -5.8, 2.54, 4.6, 1.1), pad('2', 3.4, 0, 10.8, 9.4)], body: [9.2, 10.2], attr: 'smd' };
    case 'SOP4': return { pads: dual(4, 2.54, 3.25, 1.6, 0.7), body: [4.4, 4.3], attr: 'smd' };
    case 'SOP8': return { pads: dual(8, 1.27, 2.475, 1.95, 0.6), body: [3.9, 4.9], attr: 'smd' };
    case 'SOP16': return { pads: dual(16, 1.27, 2.475, 1.95, 0.6), body: [3.9, 9.9], attr: 'smd' };
    case 'TSSOP20': return { pads: dual(20, 0.65, 2.8625, 1.475, 0.4), body: [4.4, 6.5], attr: 'smd' };
    case 'QFN32': return { pads: [...quad(8, 0.5, 2.45, 0.8, 0.25), pad('33', 0, 0, 3.45, 3.45, { shape: 'rect' })], body: [5, 5], attr: 'smd' };
    case 'LQFP48': return { pads: quad(12, 0.5, 4.1625, 1.475, 0.3), body: [7, 7], attr: 'smd' };
    case 'LQFP64': return { pads: quad(16, 0.5, 5.675, 1.45, 0.3), body: [10, 10], attr: 'smd' };
    case 'LQFP100': return { pads: quad(25, 0.5, 7.6625, 1.475, 0.3), body: [14, 14], attr: 'smd' };
    case 'XTAL': return { pads: [pad('1', -1.1, 0.85, 1.4, 1.2), pad('2', 1.1, 0.85, 1.4, 1.2), pad('3', 1.1, -0.85, 1.4, 1.2), pad('4', -1.1, -0.85, 1.4, 1.2)], body: [3.2, 2.5], attr: 'smd' };
    case 'LED3528': return { pads: [pad('1', -1.5, -0.75, 1.0, 0.9), pad('2', 1.5, -0.75, 1.0, 0.9), pad('3', 1.5, 0.75, 1.0, 0.9), pad('4', -1.5, 0.75, 1.0, 0.9)], body: [3.5, 2.8], attr: 'smd' };
    case 'LED5050': return { pads: dual(6, 1.6, 2.45, 1.5, 0.9), body: [5, 5], attr: 'smd' };
    case 'HOLE': return { pads: [pad('', 0, 0, 3.2, 3.2, { np: true, drill: 3.2 })], body: [5.6, 5.6], attr: 'exclude_from_pos_files exclude_from_bom', round: true };
    case 'TP': case 'PAD': return { pads: [pad('1', 0, 0, bw, bh, { shape: 'rect' })], body: [bw, bh], attr: 'exclude_from_pos_files exclude_from_bom' };
    case 'HDR4': return { pads: row(4, 2.54, 1.7, 1.7, true).map((p) => p.map((v) => (Array.isArray(v) && v[0] === 'at' ? ['at', 0, v[1]] : v))), body: [2.5, 10.2], attr: 'through_hole' };
    case 'XH2': return { pads: row(2, 2.5, 1.95, 1.95, true), body: [7.4, 5.8], attr: 'through_hole' };
    case 'XFMR': return { pads: [...[-5, 0, 5].map((y, i) => pad(String(i + 1), -7, y, 2.2, 2.2, { tht: true, drill: 1.1 })), ...[5, 0, -5].map((y, i) => pad(String(i + 4), 7, y, 2.2, 2.2, { tht: true, drill: 1.1 }))], body: [bw, bh], attr: 'through_hole' };
    case 'TACT': return { pads: [pad('1', -2.6, -1.85, 1.4, 1.1), pad('2', 2.6, -1.85, 1.4, 1.1), pad('3', -2.6, 1.85, 1.4, 1.1), pad('4', 2.6, 1.85, 1.4, 1.1)], body: [bw, bh], attr: 'smd' };
    case 'USBC': return { pads: [...row(12, 0.5, 0.3, 1.15).map((p) => p.map((v) => (Array.isArray(v) && v[0] === 'at' ? ['at', v[1], -3.0] : v))), pad('S1', -4.32, 0, 1.0, 2.1), pad('S2', 4.32, 0, 1.0, 2.1)], body: [bw, bh], attr: 'smd' };
    case 'CON2': case 'CON4': case 'CON6': case 'CON10': case 'FPC': {
      // 1.25mm 피치 SMD 커넥터(PicoBlade 류)로 근사: 신호 패드 한 줄 + 양쪽 고정 패드
      const p = 1.25;
      return { pads: [...row(pins, p, 0.8, 1.7).map((x) => x.map((v) => (Array.isArray(v) && v[0] === 'at' ? ['at', v[1], -bh / 2 + 0.6] : v))), pad('MP', -(pins - 1) * p / 2 - 1.8, bh / 2 - 1.2, 1.2, 1.8), pad('MP', (pins - 1) * p / 2 + 1.8, bh / 2 - 1.2, 1.2, 1.8)], body: [Math.max(bw, (pins - 1) * p + 5), bh], attr: 'smd' };
    }
    default: {
      // 인덕터·모터·기타: 몸체 양끝 2패드
      const pw = Math.max(0.8, Math.min(bw * 0.3, 3)), ph = Math.max(0.8, bh * 0.8);
      return { pads: pins >= 2 ? [pad('1', -(bw / 2 - pw / 2), 0, pw, ph), pad('2', bw / 2 - pw / 2, 0, pw, ph)] : [pad('1', 0, 0, Math.min(bw, 2), Math.min(bh, 2))], body: [bw, bh], attr: 'smd' };
    }
  }
}

/** 실장 모양 글(KiCad 라이브러리 형식) — footprintNode 가 읽는 모양 */
export function footprintText(pkg, name) {
  const s = shapeOf(pkg);
  const [bw, bh] = s.body;
  const xs = s.pads.map((p) => { const at = p.find((v) => Array.isArray(v) && v[0] === 'at'); const sz = p.find((v) => Array.isArray(v) && v[0] === 'size'); return [at[1] - sz[1] / 2, at[2] - sz[2] / 2, at[1] + sz[1] / 2, at[2] + sz[2] / 2]; });
  const ext = [Math.min(-bw / 2, ...xs.map((b) => b[0])), Math.min(-bh / 2, ...xs.map((b) => b[1])), Math.max(bw / 2, ...xs.map((b) => b[2])), Math.max(bh / 2, ...xs.map((b) => b[3]))].map((v, i) => r3(v + (i < 2 ? -0.25 : 0.25)));
  const node = ['footprint', q(name.split(':')[1] || name), ['layer', q('F.Cu')],
    ['descr', q('Approximate footprint generated from AEGIS photo layout - update from the KiCad library')],
    ['attr', ...s.attr.split(' ')],
    ['fp_text', 'reference', q('REF**'), ['at', 0, r3(ext[1] - 0.8)], ['layer', q('F.SilkS')], ['effects', ['font', ['size', 0.8, 0.8], ['thickness', 0.12]]]],
    ['fp_text', 'value', q(name), ['at', 0, r3(ext[3] + 0.8)], ['layer', q('F.Fab')], ['effects', ['font', ['size', 0.6, 0.6], ['thickness', 0.1]]]],
    ...(s.round ? [['fp_circle', ['center', 0, 0], ['end', bw / 2, 0], ['layer', q('F.Fab')], ['width', 0.1]]] : rect('F.Fab', -bw / 2, -bh / 2, bw / 2, bh / 2)),
    ...rect('F.CrtYd', ext[0], ext[1], ext[2], ext[3], 0.05),
    // 1번 핀·캐소드 표시
    ...(s.pads.length > 1 && !s.round ? [['fp_circle', ['center', r3(-bw / 2 + 0.3), r3(-bh / 2 + 0.3)], ['end', r3(-bw / 2 + 0.45), r3(-bh / 2 + 0.3)], ['layer', q('F.Fab')], ['width', 0.1]]] : []),
    ...(s.mark === 'k' ? [['fp_line', ['start', r3(-bw / 2), r3(-bh / 2 - 0.2)], ['end', r3(-bw / 2), r3(bh / 2 + 0.2)], ['layer', q('F.SilkS')], ['width', 0.15]]] : []),
    ...s.pads];
  return print(node, 2);
}

/** 앱 안의 KiCad 라이브러리에 있으면 그것, 없으면 만든 것 */
export function footprintLib(lib = {}) {
  const cache = {};
  return {
    get(pkg, ref) {
      const name = footprintName(pkg, ref);
      if (lib.FOOTPRINTS?.[name]) return { id: name, real: true };
      if (!cache[name]) cache[name] = { text: footprintText(pkg, name), smd: true };
      return { id: name, real: false };
    },
    FOOTPRINTS: new Proxy({}, { get: (_, k) => lib.FOOTPRINTS?.[k] || cache[k] }),
  };
}

/** 앞면·뒷면 묶기: 뒷면(side B)은 pair_of 로 앞면을 가리킨다. 짝이 없는 면은 혼자 한 기판 */
export function physicalBoards(boards = []) {
  const ids = new Set(boards.map((b) => b.id));
  const fronts = boards.filter((b) => !(b.side === 'B' && b.pair_of && ids.has(b.pair_of) && b.pair_of !== b.id));
  return fronts.map((f) => ({ front: f, backs: boards.filter((b) => b.side === 'B' && b.pair_of === f.id && b.id !== f.id) }));
}

/** 한 면의 부품 위치 → 앞면 기준 mm 와 KiCad 회전 (뒷면은 거울을 되돌린다) */
export function toFrontCoords(face, front, p) {
  const [W, H] = front.size_mm;
  const [w, h] = face.size_mm;
  if (face === front || face.side !== 'B' || !face.pair_of) {
    // 앞면(또는 혼자인 뒷면은 찍은 그대로 B 면): 화면 시계 방향 회전 → KiCad 반시계 기준
    const solo = face.side === 'B';
    return { x: p.x * (W / w), y: p.y * (H / h), rot: (360 - (p.rot || 0)) % 360, side: solo ? 'B' : 'F' };
  }
  if (face.flip === 'tb') return { x: p.x * (W / w), y: H - p.y * (H / h), rot: (p.rot || 0) % 360, side: 'B' };
  return { x: W - p.x * (W / w), y: p.y * (H / h), rot: ((p.rot || 0) + 180) % 360, side: 'B' };
}

/**
 * 한 기판(앞면 + 뒷면들) → .kicad_pcb
 * @returns { text, placed, outside[], name }
 */
export function photoBoardToKicad(layout, group, lib = {}, { title = '', seed = 'photo' } = {}) {
  const { front, backs } = group;
  const merged = mergeParts(layout);
  const info = new Map(merged.map((m) => [m.ref, m]));
  const fl = footprintLib(lib);
  const uuid = uuidGen(`photo|${seed}|${front.id}`);
  const [W, H] = front.size_mm;
  const X = (x) => r3(100 + x), Y = (y) => r3(100 + y);
  const faces = [front, ...backs];
  const nodes = [];
  const placed = [];
  const seen = new Set();
  for (const face of faces) {
    for (const p of (layout.parts || []).filter((x) => x.board_id === face.id)) {
      const ref = String(p.ref).toUpperCase();
      const m = info.get(ref) || {};
      // 같은 부품을 앞·뒷면 사진 모두에 찍었으면(관통 부품) 앞면 것 하나만
      if (seen.has(ref)) continue;
      seen.add(ref);
      const c = toFrontCoords(face, front, p);
      const fp = fl.get(p.pkg || m.pkg || 'ETC', ref);
      const value = ascii(m.current || p.part || '') || ascii(fp.id.split(':')[1]);
      let node = footprintNode(fl, fp.id, { ref, value, x: X(c.x), y: Y(c.y), rot: c.rot, side: c.side, padNets: {}, netIndex: new Map(), tstamp: uuid(), project: 'photo' });
      const dnp = typeof p.dnp === 'boolean' ? p.dnp : !!m.dnp;
      // 미실장은 좌표·부품표에서 빠지게 (고정 구멍·시험점처럼 원래 빠지는 것은 그대로)
      const attr = (node.find((v) => Array.isArray(v) && v[0] === 'attr') || ['attr', 'smd']).slice(1).map(String);
      const excluded = attr.some((t) => t.startsWith('exclude'));
      node = [...node.filter((v) => !(Array.isArray(v) && v[0] === 'attr')), ['attr', ...attr.filter((t) => !t.startsWith('exclude')), ...(dnp || excluded ? ['exclude_from_pos_files', 'exclude_from_bom'] : [])]];
      // 원래 정보(사진 위치·추정·품번 이력)는 속성으로 남긴다
      node.push(['property', q('AEGIS_Source'), q(`${ascii(face.name) || face.id} ${p.est ? 'estimated' : 'photo'}`)]);
      if (m.changed) node.push(['property', q('AEGIS_PartHistory'), q(ascii(m.part))]);
      if (m.price != null) node.push(['property', q('UnitPriceKRW'), q(String(m.price))]);
      if (m.supplier && ascii(m.supplier)) node.push(['property', q('Supplier'), q(ascii(m.supplier))]);
      nodes.push(node);
      placed.push({ ref, value, fp: fp.id, real: fp.real, x: r3(c.x), y: r3(c.y), rot: c.rot, side: c.side, dnp, est: !!p.est, face: face.id });
    }
  }
  // 이 기판에 안 놓인 BOM 부품: 기판 오른쪽 밖에 줄 세운다 (어디 있는지 몰라도 빠뜨리지 않게)
  const onAny = new Set((layout.parts || []).map((p) => String(p.ref).toUpperCase()));
  const outside = sortRefs(merged.filter((m) => !onAny.has(m.ref) && !m.dnp).map((m) => m.ref));
  if (group.includeUnplaced) {
    let ox = W + 8, oy = 0;
    for (const ref of outside) {
      const m = info.get(ref);
      const pk = PKG[m.pkg] || PKG.ETC;
      if (oy + pk[1] + 2 > H) { ox += 12; oy = 0; }
      const fp = fl.get(m.pkg, ref);
      nodes.push(footprintNode(fl, fp.id, { ref, value: ascii(m.current) || 'unknown', x: X(ox + pk[0] / 2), y: Y(oy + pk[1] / 2 + 1), rot: 0, side: 'F', padNets: {}, netIndex: new Map(), tstamp: uuid(), project: 'photo' }));
      oy += pk[1] + 2.5;
    }
    if (outside.length) nodes.push(['gr_text', q('NOT PLACED (position unknown from photo)'), ['at', X(W + 8), Y(-2), 0], ['layer', q('Cmts.User')], ['tstamp', q(uuid())], ['effects', ['font', ['size', 1, 1], ['thickness', 0.15]], ['justify', 'left']]]);
  }
  // 외곽 (사진 외곽 사각형)
  const pts = [[0, 0], [W, 0], [W, H], [0, H]];
  pts.forEach((pt, i) => { const nx = pts[(i + 1) % 4]; nodes.push(['gr_line', ['start', X(pt[0]), Y(pt[1])], ['end', X(nx[0]), Y(nx[1])], ['stroke', ['width', 0.1], ['type', 'default']], ['layer', q('Edge.Cuts')], ['tstamp', q(uuid())]]); });
  nodes.push(['gr_text', q(`${ascii(title)} ${ascii(front.name)} - reverse engineered from photo, outline is a rectangle ${W}x${H}mm`.trim()), ['at', X(0), Y(H + 3), 0], ['layer', q('Cmts.User')], ['tstamp', q(uuid())], ['effects', ['font', ['size', 1, 1], ['thickness', 0.15]], ['justify', 'left']]]);
  const doc = ['kicad_pcb', ['version', 20221018], ['generator', 'pcbnew'], ['general', ['thickness', 1.6]], ['paper', q('A3')],
    ['title_block', ['title', q(ascii(`${title} ${front.name}`) || 'photo board')], ['rev', q('photo')], ['company', q('AEGIS prototype workbench')]],
    ['layers', ...LAYERS.map(([n, name, type, user]) => (user ? [n, q(name), type, q(user)] : [n, q(name), type]))],
    ['setup', ['pad_to_mask_clearance', 0]],
    ['net', 0, q('')],
    ...nodes];
  return { text: `${print(doc)}\n`, placed, outside, name: ascii(front.name) || front.id };
}

const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (rows) => `﻿${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;

/** JLCPCB 좌표 파일(CPL): 기판 왼쪽 아래 원점, 위 +y */
export function cplCsv(placed, H) {
  return csv([['Designator', 'Mid X', 'Mid Y', 'Layer', 'Rotation'], ...placed.filter((p) => !p.dnp && !/^(H|TP|P)\d/.test(p.ref) && !/MountingHole|TestPoint/.test(p.fp)).map((p) => [p.ref, `${p.x.toFixed(3)}mm`, `${(H - p.y).toFixed(3)}mm`, p.side === 'B' ? 'Bottom' : 'Top', p.rot])]);
}

/** JLCPCB 부품표: 같은 품번·실장 모양을 한 줄로 */
export function bomCsv(placed, merged) {
  const info = new Map(merged.map((m) => [m.ref, m]));
  const g = new Map();
  for (const p of placed.filter((x) => !x.dnp && !/MountingHole|TestPoint/.test(x.fp))) {
    const m = info.get(p.ref) || {};
    const k = `${p.value}|${p.fp}`;
    if (!g.has(k)) g.set(k, { comment: p.value, refs: [], fp: p.fp.split(':')[1] || p.fp, supplier: m.supplier || '', price: m.price });
    g.get(k).refs.push(p.ref);
  }
  return csv([['Comment', 'Designator', 'Footprint', 'Quantity', 'Supplier', 'UnitPriceKRW'], ...[...g.values()].map((x) => [x.comment, sortRefs(x.refs).join(','), x.fp, x.refs.length, x.supplier, x.price ?? ''])]);
}

/** 내보내기 묶음: 기판마다 .kicad_pcb + 좌표(CPL) + 부품표 + 안내 */
export function photoKicadBundle(layout, lib = {}, { title = 'board', includeUnplaced = true } = {}) {
  const groups = physicalBoards(layout.boards || []);
  const merged = mergeParts(layout);
  const enc = new TextEncoder();
  const files = [];
  const report = [];
  const safe = (s) => String(s || 'board').replace(/[^\w가-힣.-]+/g, '_').slice(0, 40) || 'board';
  groups.forEach((g, i) => {
    const res = photoBoardToKicad(layout, { ...g, includeUnplaced: includeUnplaced && i === 0 }, lib, { title, seed: title });
    const base = `${String(i + 1).padStart(2, '0')}_${safe(g.front.name)}`;
    files.push({ name: `${base}/${base}.kicad_pcb`, data: enc.encode(res.text) });
    files.push({ name: `${base}/${base}_CPL.csv`, data: enc.encode(cplCsv(res.placed, g.front.size_mm[1])) });
    files.push({ name: `${base}/${base}_BOM.csv`, data: enc.encode(bomCsv(res.placed, merged)) });
    report.push({ name: g.front.name, faces: [g.front, ...g.backs].map((f) => f.name), size: g.front.size_mm, placed: res.placed.length, approx: res.placed.filter((p) => !p.real).length, est: res.placed.filter((p) => p.est).length, back: res.placed.filter((p) => p.side === 'B').length, outside: i === 0 && includeUnplaced ? res.outside : [] });
  });
  const lines = [
    `${title} - 사진 배치도에서 만든 KiCad 기판 (${new Date().toISOString().slice(0, 10)})`, '',
    '이 파일은 실물 기판 사진에서 잡은 부품 위치로 만든 역설계 출발점입니다.',
    '- 외곽은 사진에서 정한 사각형(가로×세로 mm)입니다. 모서리 둥금·홈·구멍은 실물을 재서 고치세요.',
    '- 배선·넷은 없습니다. 회로도를 그려 넷리스트를 가져오거나(Tools > Update PCB from Schematic) 직접 배선하세요.',
    '- 실장 모양 이름은 KiCad 표준 라이브러리 이름입니다. "AEGIS_Photo:" 로 시작하거나 근사로 만든 것은',
    '  Tools > Update Footprints from Library 또는 Change Footprints 로 정확한 모양으로 바꾸세요.',
    '- 뒷면 사진의 부품은 거울을 되돌려 B 면(B.Cu)에 놓았습니다.',
    '- 위치 추정(사진에서 글자를 못 읽은 것)은 AEGIS_Source 속성에 estimated 로 적혀 있습니다.',
    '- 미실장(삭제·미삽) 부품은 BOM·좌표 파일에서 빠지도록 표시했습니다.',
    '- 위치를 모르는 BOM 부품은 첫 기판 오른쪽 밖에 줄 세워 두었습니다.', '',
    ...report.flatMap((r) => [`[${r.name}] ${r.size[0]}x${r.size[1]}mm · 면: ${r.faces.join(' + ')}`, `  부품 ${r.placed}개 (뒷면 ${r.back}, 근사 실장 모양 ${r.approx}, 위치 추정 ${r.est})${r.outside.length ? ` · 위치 모름 ${r.outside.length}: ${r.outside.join(', ')}` : ''}`]),
  ];
  files.push({ name: 'README.txt', data: enc.encode(`﻿${lines.join('\r\n')}\r\n`) });
  return { files, report };
}

