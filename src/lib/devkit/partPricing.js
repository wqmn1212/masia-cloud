// 부품 단가 정하기: 요구사항만으로 만든 회로의 부품표 + 기판 밖·기구·포장 부품에 단가를 붙여 원가를 낸다.
// 단가를 찾는 순서 (먼저 찾은 것을 쓴다)
//   1. 직접 넣은 값 (이 시제품)      dev.cost_parts[key] · extra_parts[].unit_krw
//   2. 팀 단가표 (PartPrice)          다른 제품에서 확정한 단가 · 웹에서 찾아 저장한 단가(근거 링크)
//   3. 기본 단가표 (대략)             cost.js PART_PRICE + 아래 표
//   4. 추정 (AI)                     dev.cost_est[key] — '추정'으로 표시, 확인 필요
// 아무 데서도 못 찾으면 null (0원으로 빠짐을 화면이 알린다)
import { FEATURE_KINDS } from './features.js';

/** 부품 열쇠: 부품 번호(없으면 이름)를 대문자·공백·기호 제거로 맞춘다 */
export const normKey = (s) => String(s || '').toUpperCase().replace(/[\s_\-·,()/]+/g, '').slice(0, 80);
export const rowKey = (r) => normKey(r?.lcsc || r?.part_no || r?.search || r?.value || r?.name);

// 기본 단가표 (원, 1천 개 기준 대략). 앞의 것부터 맞춰 본다. 회로 부품의 넓은 규칙(R·C)은 회로 부품표에만 쓴다.
export const TABLE = [
  [/ESP32-S3/i, 4600], [/ESP32-C3/i, 3000], [/ESP32-WROOM/i, 3600], [/MDBT50Q|nRF52840/i, 6500], [/STM32G031/i, 700], [/TYPE-C|USB-C 커넥터/i, 160], [/USBLC6/i, 90], [/ME6211|AP2112/i, 70], [/TPS54202/i, 420],
  [/AL8860/i, 650], [/LM393/i, 60], [/PCF8563/i, 420], [/TP4056/i, 140], [/CH340/i, 380], [/AO340[01]/i, 35], [/S8050/i, 12], [/MMBT5551/i, 15],
  [/MT3608/i, 150], [/UCC27511/i, 600], [/IRFR3410/i, 700], [/AQY212|TLP222/i, 1200], [/SS34/i, 25], [/1N4148/i, 8],
  [/EC11|PEC09/i, 650], [/TS-1187|SKRT/i, 35], [/SS12D|OS1020/i, 90], [/DC-005|DC 잭/i, 160], [/패시브 부저|buzzer/i, 160],
  // 기판 밖·구매 부품
  [/ST7789|LCD 모듈|TFT/i, 4500], [/리튬 배터리|Li-?ion|18650|폴리머 배터리/i, 2500], [/RF 트랜스/i, 1500], [/직류 차단 콘덴서/i, 120], [/금속 전극|전극 헤드|전극 \(/i, 800],
  [/DC 모터|진동 모터/i, 700], [/히터/i, 1800], [/온도 퓨즈/i, 150], [/서보|SG90/i, 1500], [/릴레이/i, 400], [/플로트 스위치/i, 900], [/리드 스위치/i, 150], [/자석/i, 40],
  [/기울기 스위치|SW-520D/i, 60], [/가변저항/i, 120], [/STP16CP05/i, 600], [/7세그먼트/i, 350], [/MCPCB|알루미늄 기판/i, 900], [/미드파워 LED|2835/i, 25],
  [/케이블|하네스/i, 150], [/나사|스크류|screw/i, 15], [/실리콘 패킹|오링|O-?ring|가스켓/i, 80], [/포장 박스|단상자|박스/i, 700], [/설명서|매뉴얼/i, 150], [/충전 케이블|USB 케이블/i, 600],
  [/CR1220|CR2032/i, 110], [/100uF/i, 35],
];
// 회로 부품표에만 쓰는 넓은 규칙 (저항·콘덴서·인덕터·LED·커넥터 등)
const GENERIC = [[/32\.768/, 70], [/uH/, 90], [/uF|nF|pF/, 6], [/LED/, 8], [/B\dB-|XH|PH|SH|SM\d\dB/, 55], [/NTC/, 18], [/^\d[\d.]*[kM]?$|Ω|1%/, 2]];
export function tablePrice(text, { generic = false } = {}) {
  const t = String(text || '');
  const hit = TABLE.find(([re]) => re.test(t)) || (generic ? GENERIC.find(([re]) => re.test(t)) : null);
  return hit ? hit[1] : null;
}

// 기능별 기판 밖 부품 (회로 부품표에는 커넥터만 있다)
export const OFFBOARD_BY_KIND = {
  motor: [['DC 모터', 1]], heater: [['히터 (발열체)', 1], ['온도 퓨즈', 1]], battery: [['리튬 배터리 1S (보호회로 내장)', 1]], servo: [['서보 SG90', 1]],
  relay: [['릴레이 5 V (별도 기판)', 1]], water: [['플로트 스위치', 1]], lid: [['리드 스위치', 1], ['네오디뮴 자석 Ø5×2', 1]], tilt: [['기울기 스위치 SW-520D', 1]],
  analog: [['가변저항 10 kΩ', 1]], lcd: [['LCD 모듈 ST7789 240×240', 1], ['8핀 케이블', 1]], ems: [['금속 전극 (EMS)', 2], ['전극 케이블', 1]],
  mc: [['금속 전극 (미세전류)', 2], ['전극 케이블', 1]], ep: [['금속 전극 (EP)', 2], ['전극 케이블', 1]], photomos: [],
};

/** 기판 밖 부품 후보: 회로가 따로 적은 별도 기판·전극 헤드(hw.offboard) + 기능별 구매 부품 */
export function offboardParts(hw, features) {
  const out = [];
  const add = (name, qty, why) => { const k = normKey(name); const cur = out.find((x) => normKey(x.name) === k); if (cur) cur.qty += qty; else out.push({ name, qty, category: 'offboard', from: 'offboard', note: why }); };
  (hw?.offboard || []).forEach((o) => o.parts.forEach(([n, q]) => add(n, q, o.name)));
  (features || []).forEach((f) => (OFFBOARD_BY_KIND[f.kind] || []).forEach(([n, q]) => add(n, q, f.name)));
  return out;
}

export const CATEGORIES = { offboard: '기판 밖 부품', mech: '기구·체결', purchase: '구매품', pack: '포장·부속' };
export const SOURCE_LABEL = { typed: '직접', book: '팀 단가표', table: '기본표', ai: 'AI 추정', web: '웹', none: '단가 없음' };

/**
 * 단가 한 개 정하기. typed: 직접 넣은 값, keys: 찾아볼 열쇠들, text: 기본표에 맞춰 볼 글, book: Map(key → PartPrice), est: {key: {unit_krw, source, url}}
 */
export function resolvePrice({ typed, keys, text, book, est, generic = false }) {
  const t = Number(typed);
  if (typed !== '' && typed != null && Number.isFinite(t) && t > 0) return { unit: t, source: 'typed' };
  for (const k of keys) { const b = k && book?.get(k); if (b && Number(b.unit_krw) > 0) return { unit: Number(b.unit_krw), source: 'book', book_source: b.source, url: b.url || '', supplier: b.supplier || '', checked_at: b.checked_at || '' }; }
  const tp = tablePrice(text, { generic });
  if (tp != null) return { unit: tp, source: 'table' };
  for (const k of keys) { const e = k && est?.[k]; if (e && Number(e.unit_krw) > 0) return { unit: Number(e.unit_krw), source: e.source === 'web' ? 'web' : 'ai', url: e.url || '', est_note: e.note || '' }; }
  return { unit: null, source: 'none' };
}

export const bookMap = (rows) => new Map((rows || []).filter((r) => r?.key).map((r) => [r.key, r]));

/**
 * 원가에 쓸 부품 단가 계획
 * boms: [{board, rows: hwBom 결과}] · dev: cost_parts(직접) · extra_parts · cost_est(추정)
 * 돌려줌 { circuit: [...], extras: [...], circuitTotal, extrasTotal, unpriced: [이름], estimated: [이름] }
 */
export function pricePlan({ boms = [], dev = {}, book = [] }) {
  const bm = book instanceof Map ? book : bookMap(book);
  const est = dev.cost_est || {};
  const typed = dev.cost_parts || {};
  const circuit = [];
  for (const { board, rows } of boms) {
    for (const r of rows || []) {
      const key = rowKey(r);
      const keys = [key, normKey(r.lcsc), normKey(r.search), normKey(r.value)].filter(Boolean);
      // 커넥터는 값에 기판 밖 부품 이름(예: '진동 모터')이 적혀 있어 부품 번호로만 맞춘다
      const conn = /^(JST_|BarrelJack|USB_C)/.test(r.footprint || '');
      const p = resolvePrice({ typed: typed[key], keys, text: conn ? `${r.search}` : `${r.value} ${r.search} ${r.footprint}`, book: bm, est, generic: true });
      circuit.push({ key, board, refs: r.refs, name: r.value, part_no: r.lcsc || '', search: r.search || '', footprint: r.footprint, qty: r.qty, ...p, total: p.unit != null ? p.unit * r.qty : 0 });
    }
  }
  const extras = (dev.extra_parts || []).filter((x) => x && x.name).map((x) => {
    const key = normKey(x.part_no || x.name);
    const keys = [key, normKey(x.name)].filter(Boolean);
    const qty = Number(x.qty) > 0 ? Number(x.qty) : 1;
    const p = resolvePrice({ typed: x.unit_krw, keys, text: `${x.name} ${x.part_no || ''}`, book: bm, est });
    return { ...x, key, qty, ...p, total: p.unit != null ? p.unit * qty : 0 };
  });
  const sum = (l) => Math.round(l.reduce((n, r) => n + r.total, 0));
  const all = [...circuit, ...extras];
  return {
    circuit, extras, circuitTotal: sum(circuit), extrasTotal: sum(extras),
    unpriced: all.filter((r) => r.unit == null).map((r) => r.name),
    estimated: all.filter((r) => r.source === 'ai').map((r) => r.name),
    bySource: all.reduce((m, r) => ({ ...m, [r.source]: (m[r.source] || 0) + 1 }), {}),
  };
}

/** 웹·AI 로 단가를 찾을 부품 (단가 없음 · AI 추정 · 기본표만 있는 비싼 부품) — 같은 열쇠는 한 번만 */
export function needPrice(plan, { includeTable = false, max = 20 } = {}) {
  const seen = new Set();
  return [...plan.extras, ...plan.circuit]
    .filter((r) => r.source === 'none' || r.source === 'ai' || (includeTable && r.source === 'table' && r.unit >= 100))
    .filter((r) => { if (seen.has(r.key)) return false; seen.add(r.key); return true; })
    .slice(0, max)
    .map((r) => ({ key: r.key, name: r.name, part_no: r.part_no || '', search: r.search || '', qty: r.qty }));
}

/** 새 추가 부품 한 줄 */
export const newExtra = (patch = {}) => ({ id: Math.random().toString(36).slice(2, 10), name: '', part_no: '', qty: 1, category: 'purchase', unit_krw: '', from: 'manual', note: '', ...patch });

/** 기판 밖 부품을 추가 부품 목록에 넣는다 (이미 있는 이름은 건너뜀) */
export function mergeOffboard(extras, cands) {
  const have = new Set((extras || []).map((x) => normKey(x.name)));
  return [...(extras || []), ...cands.filter((c) => !have.has(normKey(c.name))).map((c) => newExtra({ ...c, unit_krw: '' }))];
}

/** 기능 이름 목록 (AI 제안 요청용) */
export const featureBrief = (features) => (features || []).filter((f) => FEATURE_KINDS[f.kind]).map((f) => `${f.name}(${FEATURE_KINDS[f.kind].label})`).join(', ');
