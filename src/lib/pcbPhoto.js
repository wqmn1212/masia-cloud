// 기판 사진 배치 (시제품 PCB 탭) — 실물 사진 위에 부품 위치를 찍고 BOM · 단가 · 공급사를 붙인다.
// 화면·엑셀 내보내기·점검 스크립트가 함께 쓰는 순수 함수 모음 (브라우저·node 공용)
import { expandRefs } from './pcb.js';

/** 패키지 크기 (가로, 세로 mm, 핀 수) — 배치도 그림용 근사치 */
export const PKG = {
  '0402': [1.0, 0.5, 2], '1005': [1.0, 0.5, 2], '1608': [1.6, 0.8, 2], '2012': [2.0, 1.25, 2], '3216': [3.2, 1.6, 2], '3225': [3.2, 2.5, 2], '5025': [5.0, 2.5, 2], '6432': [6.4, 3.2, 2],
  SOD123: [3.7, 1.6, 2], SOD323: [2.5, 1.3, 2], SMA: [5.2, 2.6, 2], SMB: [5.4, 3.6, 2], SMC: [7.9, 5.9, 2], LL34: [3.5, 1.5, 2],
  SOT23: [2.9, 2.4, 3], 'SOT23-5': [2.9, 2.8, 5], 'SOT23-6': [2.9, 2.8, 6], SOT89: [4.5, 4.1, 3], SOT223: [6.5, 7.0, 4], DPAK: [6.6, 9.8, 3], D2PAK: [10.2, 15.0, 3],
  SOP4: [4.4, 6.8, 4], SOP8: [4.9, 6.0, 8], SOP16: [9.9, 6.0, 16], TSSOP20: [6.5, 6.4, 20], QFN32: [5.0, 5.0, 32], LQFP48: [9.0, 9.0, 48], LQFP64: [12.0, 12.0, 64], LQFP100: [16.0, 16.0, 100],
  LED3528: [3.5, 2.8, 4], LED5050: [5.0, 5.0, 6], 'CHIP-L': [2.0, 1.25, 2], LQH43: [4.5, 3.2, 2], IND5: [5.0, 5.0, 2], IND8: [8.0, 8.0, 2], IND10: [10.0, 10.0, 2],
  XFMR: [16.0, 16.5, 6], XTAL: [3.2, 2.5, 4], CON2: [5.5, 4.2, 2], CON4: [7.9, 4.2, 4], CON6: [10.4, 4.2, 6], CON10: [15.4, 4.2, 10], XH2: [7.4, 5.8, 2], FPC: [8.0, 4.0, 8],
  USBC: [8.9, 7.3, 12], HDR4: [2.5, 10.2, 4], TACT: [5.2, 5.2, 4], TP: [3.0, 3.0, 1], PAD: [3.6, 3.6, 1], HOLE: [5.6, 5.6, 0], MOTOR: [10.0, 10.0, 0], ETC: [3.0, 3.0, 2],
};
export const PKG_NAMES = Object.keys(PKG);

const PKG_HINTS = [
  [/LQFP-?100/i, 'LQFP100'], [/LQFP-?64|F303R|F103R|F030R/i, 'LQFP64'], [/LQFP-?48|F103C|F030C/i, 'LQFP48'], [/QFN/i, 'QFN32'], [/TSSOP/i, 'TSSOP20'], [/SOP-?16|SOIC-?16/i, 'SOP16'],
  [/SOP-?4\b|AQY2|TLP\d/i, 'SOP4'], [/SOP-?8|SOIC-?8|SO-?8\b|W25Q|WTV|TP4056|8S\b/i, 'SOP8'], [/SOT-?223|DCY|1117/i, 'SOT223'], [/SOT-?89/i, 'SOT89'],
  [/SOT-?23-?6|MT3608/i, 'SOT23-6'], [/SOT-?23-?5|DBV/i, 'SOT23-5'], [/DPAK|TO-?252|LK3|AOD\d/i, 'DPAK'], [/D2PAK|TO-?263/i, 'D2PAK'],
  [/SOT-?23|AO34|MMBT|KR[AC]\d|BSS|2N7002|APX8/i, 'SOT23'], [/SOD-?123|1N5819W|1N4148W/i, 'SOD123'], [/SOD-?323/i, 'SOD323'], [/LL-?34|1N4148D/i, 'LL34'],
  [/SMC\b|DO-?214AB/i, 'SMC'], [/SMB\b|DO-?214AA|6SMB/i, 'SMB'], [/SMA\b|DO-?214AC|SMAJ|SS[1-3]4|SS14/i, 'SMA'], [/3528/i, 'LED3528'], [/5050/i, 'LED5050'],
  [/LQH43/i, 'LQH43'], [/XAL80|PA4342|1050|IND/i, 'IND10'], [/USB/i, 'USBC'], [/XH-?2|B2B-XH/i, 'XH2'], [/53398-10|-1071/i, 'CON10'], [/53398-04|-0471/i, 'CON4'], [/53398-02|-0271/i, 'CON2'],
  [/HEADER|HDR|2\.54/i, 'HDR4'], [/TM-0520|FPC|FFC/i, 'FPC'], [/TACT|A06-|SW-?/i, 'TACT'], [/HOLE/i, 'HOLE'], [/TP-|TEST/i, 'TP'], [/VM\d|MOTOR/i, 'MOTOR'], [/TRANS/i, 'XFMR'],
  [/BMC-|0805|2012/i, '2012'], [/6432|2512/i, '6432'], [/5025|2010/i, '5025'], [/3225|1210/i, '3225'], [/3216|1206/i, '3216'], [/1608|0603/i, '1608'], [/1005|0402/i, '1005'],
];

/** 품번·참조로 패키지 추정 */
export function guessPkg(part, ref = '') {
  const p = String(part || '');
  for (const [re, name] of PKG_HINTS) if (re.test(p)) return name;
  const r = String(ref).toUpperCase();
  if (/^H\d/.test(r)) return 'HOLE';
  if (/^(TP|P)\d/.test(r)) return 'TP';
  if (/^(SW|S)\d/.test(r)) return 'TACT';
  if (/^(J|CN|P)\d/.test(r)) return 'CON4';
  if (/^U\d/.test(r)) return 'SOP8';
  if (/^Q\d/.test(r)) return 'SOT23';
  if (/^(D|LED)\d/.test(r)) return 'SOD123';
  if (/^(R|C|L|FB)\d/.test(r)) return '1608';
  return 'ETC';
}

/** 부품 종류 (참조 접두어) */
export function refKind(ref) {
  const r = String(ref || '').toUpperCase();
  if (/^LED/.test(r)) return 'LED';
  const m = r.match(/^[A-Z]+/);
  const k = m ? m[0] : '';
  return { R: '저항', C: '콘덴서', L: '인덕터', FB: '인덕터', D: '다이오드', Q: '트랜지스터', U: 'IC', IC: 'IC', J: '커넥터', CN: '커넥터', P: '커넥터·테스트', JP: '커넥터', SW: '스위치', T: '트랜스', H: '기구', M: '모터', BZ: '부저', Y: '크리스털', X: '크리스털', F: '퓨즈' }[k] || '기타';
}
export const KIND_COLOR = { 저항: '#b45309', 콘덴서: '#2563eb', 인덕터: '#7c3aed', 다이오드: '#dc2626', LED: '#db2777', 트랜지스터: '#059669', IC: '#0f172a', 커넥터: '#0891b2', '커넥터·테스트': '#0891b2', 스위치: '#65a30d', 트랜스: '#9333ea', 기구: '#64748b', 모터: '#475569', 크리스털: '#ca8a04', 기타: '#6b7280' };

/** 참조 정렬용 (R2 < R10) */
export const refSortKey = (ref) => String(ref || '').toUpperCase().replace(/\d+/g, (d) => d.padStart(5, '0'));
export const sortRefs = (refs) => [...refs].sort((a, b) => refSortKey(a).localeCompare(refSortKey(b)));

/** 변경 이력이 있는 품번 'A -> B -> C' 의 현재 품번 */
export const currentPart = (part) => String(part ?? '').split(/->|→/).pop().trim();

const cellText = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
const isRefList = (s) => /^[A-Za-z]{1,4}\d+/.test(s) && expandRefs(s).every((r) => /^[A-Za-z_]{1,5}\d{1,4}[A-Za-z]?$/.test(r));
const DNP_WORDS = /삭제|미삽|미실장|DNP|DNI|N\.?C\b|NOT ?USED|no ?pop/i;

const HEAD = {
  ref: /^(reference|references|ref\.?|ref ?des|designator|designators|위치|참조|부품 ?번호|location)$/i,
  part: /^(part|parts|value|comment|품번|규격|부품명|품명|part ?(no|number|#)|mpn|description|사양)$/i,
  qty: /^(quantity|qty|수량|ea)$/i,
  price: /^(단가|unit ?price|price|가격|unit ?cost|개당 ?단가)$/i,
  supplier: /^(공급사|공급처|구매처|supplier|vendor|업체|거래처|distributor)$/i,
  maker: /^(제조사|maker|manufacturer|mfr|brand|메이커)$/i,
  note: /^(비고|note|notes|remark|remarks|메모|변경)$/i,
};

/** 머리글 줄과 열 번호 찾기 */
export function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const r = rows[i] || [];
    const cols = {};
    r.forEach((v, c) => {
      const t = cellText(v);
      for (const [k, re] of Object.entries(HEAD)) if (cols[k] == null && re.test(t)) cols[k] = c;
    });
    if (cols.ref != null && cols.part != null) {
      // 머리글이 비어 있는 품번 바로 옆 열은 비고로 본다 (OrCAD BOM 에 손으로 적은 '삭제/변경')
      if (cols.note == null && cellText(r[cols.part + 1]) === '') cols.note = cols.part + 1;
      return { row: i, cols };
    }
  }
  return null;
}

const toNum = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = cellText(v).replace(/[,₩원\s]/g, '');
  if (!t || !/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
};

/**
 * BOM 시트(2차원 배열) → 줄 목록 [{ refs[], part, qty, note, price, supplier, maker, dnp_refs[] }]
 * - 참조만 있고 품번이 빈 줄은 앞 줄의 이어지는 참조
 * - 나중 줄에 같은 참조가 다시 나오면 나중 줄이 우선 (예: R36 1M → 280K 변경)
 * - 비고에 삭제·미삽이 있으면 미실장. 비고에 참조가 적혀 있으면('D5 삭제') 그 참조만
 */
export function parseBom(rows = []) {
  const head = findHeader(rows);
  if (!head) throw new Error('BOM 머리글(Reference · Part)을 찾지 못했습니다');
  const { cols } = head;
  const lines = [];
  let cur = null;
  for (let i = head.row + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const refText = cellText(r[cols.ref]);
    const part = cellText(r[cols.part]);
    if (!refText && !part) continue;
    if (refText && !isRefList(refText)) continue;
    const refs = expandRefs(refText).map((x) => x.toUpperCase());
    if (!part) {
      if (cur && refs.length) cur.refs.push(...refs);
      continue;
    }
    if (!refs.length) continue;
    const note = cols.note != null ? cellText(r[cols.note]) : '';
    cur = {
      row: i + 1, refs, part, qty: toNum(r[cols.qty]), note,
      price: cols.price != null ? toNum(r[cols.price]) : null,
      supplier: cols.supplier != null ? cellText(r[cols.supplier]) : '',
      maker: cols.maker != null ? cellText(r[cols.maker]) : '',
    };
    lines.push(cur);
  }
  // 나중 줄 우선: 앞 줄에서 같은 참조 제거
  const seen = new Set();
  for (let k = lines.length - 1; k >= 0; k--) {
    lines[k].refs = [...new Set(lines[k].refs)].filter((ref) => !seen.has(ref));
    lines[k].refs.forEach((ref) => seen.add(ref));
  }
  for (const l of lines) {
    if (DNP_WORDS.test(l.note)) {
      const named = expandRefs(l.note.replace(DNP_WORDS, ' ')).map((x) => x.toUpperCase()).filter((x) => l.refs.includes(x));
      l.dnp_refs = named.length ? named : [...l.refs];
    } else l.dnp_refs = [];
  }
  return lines.filter((l) => l.refs.length);
}

/** 여러 시트 중 BOM 머리글이 있는 첫 시트 */
export function pickBomSheet(sheets = []) {
  for (const s of sheets) if (findHeader(s.rows)) return s;
  return null;
}

/** 단가표 줄 → { [현재 품번]: { price, supplier, maker, src } } (앞에 나온 값 우선) */
export function priceMap(lines = [], src = '단가표') {
  const map = {};
  for (const l of lines) {
    if (l.price == null && !l.supplier && !l.maker) continue;
    for (const key of [currentPart(l.part), l.part]) {
      if (!key || map[key]) continue;
      map[key] = { price: l.price, supplier: l.supplier || '', maker: l.maker || '', src };
    }
  }
  return map;
}

/**
 * 품번의 단가 찾기: ① 현재 품번 그대로 ② 품번 앞부분이 같은 항목 ③ 같은 계열 칩저항 단가(일반 0.9원 · 정밀 1.1원, 추정)
 * @returns { price, supplier, maker, src }
 */
export function lookupPrice(part, prices = {}) {
  const cp = currentPart(part);
  for (const k of [cp, part]) if (k && prices[k]) return { ...prices[k] };
  const head = cp.split(/[\s(]/)[0];
  if (head.length >= 4) {
    const k = Object.keys(prices).find((key) => key.startsWith(head) && prices[key].price != null);
    if (k) return { ...prices[k], src: `${prices[k].src || '단가표'} (유사 품번 ${k})` };
  }
  if (/^[\d.]+[KMR]?\d*\/(F\/)?(1608|0603)$/i.test(cp)) return { price: /\/F\//i.test(cp) ? 1.1 : 0.9, supplier: '', maker: '', src: '동급 저항 단가 추정' };
  return { price: null, supplier: '', maker: '', src: '' };
}

/** 사진 픽셀 ↔ 기판 mm (box = 사진 속 기판 외곽 [x0,y0,x1,y1], size = [가로mm, 세로mm]) */
export function photoToMm(board, px, py) {
  const [x0, y0, x1, y1] = board.box;
  const [w, h] = board.size_mm;
  return [round2(((px - x0) / (x1 - x0)) * w), round2(((py - y0) / (y1 - y0)) * h)];
}
export function mmToPhoto(board, mx, my) {
  const [x0, y0, x1, y1] = board.box;
  const [w, h] = board.size_mm;
  return [x0 + (mx / w) * (x1 - x0), y0 + (my / h) * (y1 - y0)];
}
const round2 = (v) => Math.round(v * 100) / 100;

/** 사진 속 기판 크기를 이미 아는 부품 두 점 거리로 잡기: 픽셀 거리 dpx 가 실제 mm 이면 → mm/px */
export const mmPerPx = (dpx, mm) => (dpx > 0 && mm > 0 ? mm / dpx : null);

/** 빈 배치 자료 */
export const emptyLayout = () => ({ boards: [], parts: [], lines: [], prices: {}, edits: {}, files: {}, reads: {} });

/**
 * 참조별 부품 정보 합치기
 * @param layout pcb_photo 자료 { boards, parts, lines, prices, edits }
 * @returns [{ ref, kind, part, current, note, dnp, qty_line, price, price_src, supplier, maker, placed, board_id, x, y, pkg, rot, est }]
 */
export function mergeParts(layout = {}) {
  const { parts = [], lines = [], prices = {}, edits = {} } = layout;
  // 한 부품이 여러 면에 보일 수 있다 (관통 구멍·스루홀 부품) → 참조별 배치 목록, 첫 배치가 대표
  const placed = new Map();
  for (const p of parts) {
    const ref = String(p.ref).toUpperCase();
    if (!placed.has(ref)) placed.set(ref, []);
    placed.get(ref).push(p);
  }
  const where = (ref) => {
    const list = placed.get(ref) || [];
    const p = list[0];
    return { placements: list, placed: !!p, board_id: p?.board_id || '', x: p?.x, y: p?.y, rot: p?.rot || 0, est: !!p?.est, p };
  };
  const out = [];
  const inBom = new Set();
  for (const l of lines) {
    const cur = currentPart(l.part);
    for (const ref of l.refs) {
      inBom.add(ref);
      const base = l.price != null || l.supplier || l.maker ? { price: l.price, supplier: l.supplier, maker: l.maker, src: 'BOM' } : lookupPrice(l.part, prices);
      const e = edits[cur] || {};
      const w = where(ref);
      out.push({
        ref, kind: refKind(ref), part: l.part, current: cur, note: l.note, changed: /->|→/.test(l.part),
        dnp: w.p?.dnp ?? l.dnp_refs.includes(ref),
        price: e.price ?? base.price ?? null, price_src: e.price != null ? '직접 입력' : base.src || '',
        supplier: e.supplier ?? base.supplier ?? '', maker: e.maker ?? base.maker ?? '',
        ...w, pkg: w.p?.pkg || guessPkg(cur, ref), p: undefined,
      });
    }
  }
  // BOM 에 없는데 사진에만 찍은 부품
  for (const [ref, list] of placed) {
    if (inBom.has(ref)) continue;
    const w = where(ref);
    const part = list.find((x) => x.part)?.part || '';
    const e = edits[part] || {};
    out.push({ ref, kind: refKind(ref), part, current: part, note: 'BOM 에 없음', changed: false, dnp: !!w.p.dnp, price: e.price ?? null, price_src: e.price != null ? '직접 입력' : '', supplier: e.supplier || '', maker: e.maker || '', ...w, pkg: w.p.pkg || guessPkg(part, ref), p: undefined, extra: true });
  }
  return out.sort((a, b) => refSortKey(a.ref).localeCompare(refSortKey(b.ref)));
}

/** 한 면에 그릴 부품: 그 면의 배치 + 부품 정보 */
export function boardItems(layout = {}, merged = [], boardId = '') {
  const info = new Map(merged.map((m) => [m.ref, m]));
  return (layout.parts || []).filter((p) => p.board_id === boardId).map((p) => {
    const ref = String(p.ref).toUpperCase();
    const m = info.get(ref) || { ref, kind: refKind(ref), current: '', part: '' };
    return { ...m, board_id: boardId, x: p.x, y: p.y, rot: p.rot || 0, est: !!p.est, pkg: p.pkg || m.pkg || guessPkg('', ref), dnp: typeof p.dnp === 'boolean' ? p.dnp : !!m.dnp };
  });
}

/** 합계: 보드별 · 전체 (미실장 제외) */
export function summarize(merged = [], boards = []) {
  const live = merged.filter((m) => !m.dnp);
  const sum = (arr) => arr.reduce((s, m) => s + (Number(m.price) || 0), 0);
  const byBoard = boards.map((b) => {
    const items = live.filter((m) => m.board_id === b.id);
    return { id: b.id, name: b.name, count: items.length, cost: sum(items), noPrice: items.filter((m) => m.price == null).length };
  });
  return {
    total: merged.length, live: live.length, dnp: merged.length - live.length,
    placed: live.filter((m) => m.placed).length, unplaced: live.filter((m) => !m.placed).map((m) => m.ref),
    noPrice: live.filter((m) => m.price == null).length, noSupplier: live.filter((m) => !m.supplier).length,
    cost: sum(live), byBoard,
  };
}

/** 품번별 묶음 (구매용): [{ part, refs[], qty, price, amount, supplier, maker, src }] */
export function groupByPart(merged = []) {
  const map = new Map();
  for (const m of merged) {
    if (m.dnp) continue;
    const g = map.get(m.current) || { part: m.current, refs: [], qty: 0, price: m.price, supplier: m.supplier, maker: m.maker, src: m.price_src };
    g.refs.push(m.ref);
    g.qty += 1;
    map.set(m.current, g);
  }
  return [...map.values()].map((g) => ({ ...g, refs: sortRefs(g.refs), amount: g.price != null ? g.price * g.qty : null })).sort((a, b) => refSortKey(a.refs[0]).localeCompare(refSortKey(b.refs[0])));
}

/** 엑셀 내보내기용 시트들 */
export function exportSheets(layout, title = '기판') {
  const merged = mergeParts(layout);
  const boards = layout.boards || [];
  const bname = new Map(boards.map((b) => [b.id, b.name]));
  const sum = summarize(merged, boards);
  const n = (v) => (v == null || v === '' ? '' : Math.round(Number(v) * 100) / 100);
  const parts = [['참조', '종류', '면', 'X(mm)', 'Y(mm)', '패키지', '회전', '품번(현재)', '품번 이력', '단가(원)', '단가 근거', '공급사', '제조사', '상태', '비고']];
  for (const m of merged) parts.push([m.ref, m.kind, bname.get(m.board_id) || '', n(m.x), n(m.y), m.pkg, m.rot || 0, m.current, m.changed ? m.part : '', n(m.price), m.price_src, m.supplier, m.maker, m.dnp ? '미실장' : m.placed ? (m.est ? '위치 추정' : '배치') : '위치 미지정', [m.note, m.placements?.length > 1 ? `다른 면에도 표시: ${m.placements.slice(1).map((p) => bname.get(p.board_id) || '').join(', ')}` : ''].filter(Boolean).join(' · ')]);
  const groups = [['품번', '참조', '수량(1세트)', '단가(원)', '금액(원)', '공급사', '제조사', '단가 근거']];
  for (const g of groupByPart(merged)) groups.push([g.part, g.refs.join(', '), g.qty, n(g.price), n(g.amount), g.supplier, g.maker, g.src]);
  const summary = [['항목', '값'], ['기판', title], ['BOM 부품 수', sum.total], ['실장 부품', sum.live], ['미실장(삭제·미삽)', sum.dnp], ['사진에 배치', sum.placed], ['위치 미지정', sum.unplaced.length], ['단가 없음', sum.noPrice], ['공급사 미기재', sum.noSupplier], ['1세트 부품비(원)', n(sum.cost)]];
  for (const b of sum.byBoard) summary.push([`${b.name} 부품비(원) · ${b.count}개`, n(b.cost)]);
  if (sum.unplaced.length) summary.push(['위치 미지정 참조', sum.unplaced.join(', ')]);
  return [
    { name: '요약', rows: summary, widths: [28, 60] },
    { name: '부품별', rows: parts, widths: [8, 10, 18, 8, 8, 10, 6, 26, 30, 10, 18, 16, 16, 10, 20] },
    { name: '품번별(구매)', rows: groups, widths: [28, 40, 10, 10, 12, 16, 16, 18] },
  ];
}

/** 저장 전 정리 (크기 제한·형식) */
export function cleanLayout(l = {}) {
  const str = (v, n = 120) => String(v ?? '').slice(0, n);
  const num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : 0);
  const boards = (l.boards || []).slice(0, 12).map((b) => ({
    id: str(b.id, 40), name: str(b.name, 60), photo_file_id: str(b.photo_file_id, 80), photo_name: str(b.photo_name, 120),
    box: Array.isArray(b.box) && b.box.length === 4 ? b.box.map(num) : null,
    size_mm: Array.isArray(b.size_mm) ? [Math.max(1, num(b.size_mm[0])), Math.max(1, num(b.size_mm[1]))] : [50, 50],
    // 3단계 KiCad 내보내기: 앞(F)·뒤(B) 면, 뒷면이면 짝 앞면과 뒤집은 방향(lr 좌우 · tb 위아래)
    ...(b.side === 'B' ? { side: 'B', pair_of: str(b.pair_of, 40), flip: b.flip === 'tb' ? 'tb' : 'lr' } : {}),
  }));
  const ids = new Set(boards.map((b) => b.id));
  const seen = new Set();
  const parts = (l.parts || []).filter((p) => {
    const k = `${p.board_id}|${String(p.ref).toUpperCase()}`;
    if (!ids.has(p.board_id) || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 2000).map((p) => ({
    ref: str(p.ref, 20).toUpperCase(), board_id: p.board_id, x: num(p.x), y: num(p.y), pkg: PKG[p.pkg] ? p.pkg : 'ETC', rot: ((Math.round(num(p.rot)) % 360) + 360) % 360,
    ...(p.est ? { est: true } : {}), ...(typeof p.dnp === 'boolean' ? { dnp: p.dnp } : {}), ...(p.part ? { part: str(p.part, 80) } : {}),
  }));
  const lines = (l.lines || []).slice(0, 1500).map((x) => ({
    refs: (x.refs || []).slice(0, 400).map((r) => str(r, 20)), part: str(x.part, 160), qty: x.qty ?? null, note: str(x.note, 120),
    price: x.price ?? null, supplier: str(x.supplier, 80), maker: str(x.maker, 80), dnp_refs: (x.dnp_refs || []).map((r) => str(r, 20)),
  }));
  const pick = (m, n) => Object.fromEntries(Object.entries(m || {}).slice(0, n).map(([k, v]) => [str(k, 160), {
    ...(v.price != null && v.price !== '' ? { price: num(v.price) } : {}), ...(v.supplier ? { supplier: str(v.supplier, 80) } : {}), ...(v.maker ? { maker: str(v.maker, 80) } : {}), ...(v.src ? { src: str(v.src, 40) } : {}),
  }]));
  // 사진 글자 읽기 마지막 결과 (면별 확인 사항)
  const reads = Object.fromEntries(Object.entries(l.reads || {}).filter(([k]) => ids.has(k)).map(([k, r]) => [k, {
    at: str(r?.at, 40), by: str(r?.by, 60), found: Number(r?.found) || 0, applied: Number(r?.applied) || 0, same: Number(r?.same) || 0,
    issues: (r?.issues || []).slice(0, 60).map((i) => ({ type: str(i.type, 20), ref: str(i.ref, 20), text: str(i.text, 200) })),
  }]));
  return { boards, parts, lines, prices: pick(l.prices, 2000), edits: pick(l.edits, 2000), files: l.files || {}, reads };
}
