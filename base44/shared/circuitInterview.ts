// 회로 질의 설계 — circuitInterview 함수와 검산이 같이 쓴다.
// 1) questions: 용도 문장 → 회로 설계에 꼭 필요한 것만 묻는 질문 6~10개
// 2) spec: 질문·답 → 워크벤치 기능 목록(앱이 회로로 만들 수 있는 종류만) + 전원·MCU·기판 크기 + 아직 만들 수 없는 요구
// AI 는 회로를 그리지 않는다. 앱의 검증된 회로 블록 중에서 고르기만 하고, 없는 것은 unsupported 로 따로 적는다.

// 워크벤치 기능 종류 (src/lib/devkit/features.js FEATURE_KINDS 와 같아야 한다 — 검산이 확인)
export const KIND_GUIDE: Record<string, string> = {
  button: '버튼 입력 (택트 스위치)',
  led: '표시 LED (상태등, 작은 LED 1개)',
  motor: 'DC 모터 속도 제어 (진동 모터·팬 등, MOSFET 로우사이드)',
  heater: '히터 세기 제어 (저항 발열체, MOSFET)',
  buzzer: '부저 (안내음)',
  servo: '서보 모터 각도',
  relay: '릴레이 켜기/끄기 (외부 AC·DC 부하)',
  tilt: '기울기 스위치 (넘어짐 감지)',
  lid: '뚜껑·문 열림 감지 (리드·마이크로 스위치)',
  water: '물 높이 감지',
  temp: '온도 감지 (NTC 서미스터)',
  analog: '아날로그 입력 (가변저항 등)',
  battery: '리튬 배터리 1셀 + USB 충전 + 잔량 감지',
  light: '고휘도 LED 조명 정전류 구동 (밝기 조절)',
  display: '시간 표시 (4자리 7세그먼트)',
  switch: '토글 스위치 (켜짐/꺼짐 유지)',
  encoder: '로터리 엔코더 (돌려서 조절 + 누름)',
  custom: '앱↔기기 자유 명령 (블루투스, 회로 없음)',
  rf: 'RF 고주파 1 MHz 출력 (피부 온열, 바이폴라 전극 헤드, 승압 전원)',
  ems: 'EMS 저주파 근육 자극 (양방향 펄스, 최대 30 mA, 전극 2개)',
  mc: '미세전류 MC (1 mA 이하, 극성 교대, 전극 2개)',
  ep: '일렉트로포레이션 EP (1 kHz 버스트 펄스, 최대 10 mA)',
  photomos: '포토모스 릴레이 (절연 스위치, 전극 채널 전환·외부 회로 켜기)',
  lcd: 'LCD 컬러 화면 (ST7789 SPI 모듈, 세기·상태 표시)',
};
// 기능 하나가 쓰는 MCU 핀 수 (src/lib/devkit/features.js pinsOf 와 같아야 한다 — 검산이 확인)
export const PIN_COUNT: Record<string, number> = { button: 1, led: 1, motor: 1, heater: 1, buzzer: 1, servo: 1, relay: 1, tilt: 1, lid: 1, water: 1, temp: 1, analog: 1, battery: 1, light: 1, display: 4, switch: 1, encoder: 3, custom: 0, rf: 3, ems: 4, mc: 4, ep: 4, photomos: 1, lcd: 5 };
const HV = ['rf', 'ems', 'mc', 'ep'];
/** 핀이 모자라면 MCU 를 키운다 (C3 는 쓸 수 있는 핀 약 11개, 시계·출력 전원 핀 포함) */
export const pinNeed = (features: { kind: string }[]) => features.reduce((a, f) => a + (PIN_COUNT[f.kind] || 0), 0) + (features.some((f) => HV.includes(f.kind)) ? 1 : 0);
const C3_PINS = 10;
export const KINDS = Object.keys(KIND_GUIDE);
export const MCU_KEYS = ['esp32c3', 'esp32s3', 'esp32', 'nrf52840', 'stm32g031'];
const Q_KINDS = ['choice', 'multi', 'text', 'number'];

const str = (v: unknown, n = 200) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export const QUESTION_SCHEMA = {
  type: 'object',
  properties: {
    understanding: { type: 'string' },
    questions: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, question: { type: 'string' }, why: { type: 'string' },
      kind: { type: 'string', enum: Q_KINDS }, options: { type: 'array', items: { type: 'string' } }, unit: { type: 'string' },
    } } },
  },
};

export const SPEC_SCHEMA = {
  type: 'object',
  properties: {
    device_name: { type: 'string' },
    summary: { type: 'string' },
    power: { type: 'object', properties: {
      source: { type: 'string', enum: ['usb', 'battery', 'dc'] }, supply_v: { type: 'number' }, note: { type: 'string' } } },
    mcu: { type: 'string', enum: MCU_KEYS },
    board_mm: { type: 'array', items: { type: 'number' } },
    features: { type: 'array', items: { type: 'object', properties: {
      kind: { type: 'string', enum: KINDS }, name: { type: 'string' }, reason: { type: 'string' }, power_w: { type: 'number' } } } },
    unsupported: { type: 'array', items: { type: 'object', properties: { need: { type: 'string' }, reason: { type: 'string' }, suggestion: { type: 'string' } } } },
    assumptions: { type: 'array', items: { type: 'string' } },
    checks: { type: 'array', items: { type: 'string' } },
  },
};

const guide = () => KINDS.map((k) => `- ${k}: ${KIND_GUIDE[k]}`).join('\n');

export function questionPrompt(purpose: string, context = '') {
  return `당신은 소형 전자제품(뷰티 디바이스·생활가전·IoT 기기) 회로 설계자입니다. 고객이 적은 제품 용도를 보고, 회로도와 기판을 설계하기 전에 꼭 확인해야 할 것만 질문합니다.

[제품 용도]
${purpose}
${context ? `\n[이미 알고 있는 정보]\n${context}\n` : ''}
[앱이 회로로 만들 수 있는 기능 블록]
${guide()}
(MCU 는 ESP32-C3·S3·클래식(블루투스·와이파이), nRF52840(블루투스 저전력, 웨어러블·배터리 오래가는 기기), STM32G031(무선 없음, 가장 저렴) 중에서 고르고, 전원은 USB-C 5 V · 리튬 배터리 1셀 · DC 잭 중에서 고릅니다. RF·EMS·MC·EP 출력은 공용 승압(최대 28 V)에서 전원을 받습니다.)

규칙:
- 질문은 6~10개. 한국어로, 전자공학을 모르는 기획자도 답할 수 있게 쉬운 말로 씁니다.
- 전원(배터리/USB/어댑터), 사용자 입력(버튼 개수·종류), 출력(무엇을 움직이고 켜는지), 표시·알림, 안전(과열·넘어짐 등), 기판이 들어갈 공간 크기(가로×세로 mm), 무선 연결 여부를 빠짐없이 다룹니다. 용도 문장에 이미 분명히 나온 것은 묻지 않습니다.
- 뷰티 디바이스면 피부 출력 종류(RF·EMS·미세전류·EP·LED 광원·온열·진동)와 세기 단계, 화면(LCD) 여부를 묻습니다.
- 각 질문: id(q1, q2…), question, why(왜 묻는지 한 줄), kind(choice 하나 고르기 · multi 여러 개 고르기 · number 숫자 · text 짧은 글), options(choice·multi 일 때 3~6개, 마지막은 '모름 · 추천해 주세요'), unit(number 일 때 단위).
- understanding: 용도를 어떻게 이해했는지 두 문장.`;
}

export function specPrompt(purpose: string, qa: { question: string; answer: string }[], context = '') {
  return `당신은 소형 전자제품 회로 설계자입니다. 고객의 제품 용도와 질의 답을 보고, 앱이 회로도·기판을 자동으로 만들 수 있게 사양을 정리합니다.

[제품 용도]
${purpose}
${context ? `\n[이미 알고 있는 정보]\n${context}\n` : ''}
[질의 답]
${qa.map((x, i) => `${i + 1}. ${x.question}\n   → ${x.answer || '(답 없음)'}`).join('\n')}

[앱이 회로로 만들 수 있는 기능 블록 — features 의 kind 는 반드시 이 중에서]
${guide()}

규칙:
- features: 위 블록으로 표현할 수 있는 요구만 넣습니다. 같은 종류가 여러 개면 따로 넣습니다(버튼 2개 → button 2개). name 은 한국어로 짧게(예: '전원 버튼'), reason 은 어떤 답에서 나왔는지. heater·light·rf 는 power_w(W) 를 추정해 넣습니다.
- 배터리로 동작하면 battery 블록을 꼭 넣습니다.
- unsupported: 위 블록으로 만들 수 없는 요구(예: 초음파·HIFU, 카메라, 28 V 넘는 고전압, 양방향 모터 드라이버, 특정 MCU 지정, 의료용 정밀 측정 등)를 빠짐없이 적고, reason(왜 지금 자동으로 못 만드는지)과 suggestion(설계자가 따로 붙일 방법)을 씁니다. 억지로 비슷한 블록에 끼워 넣지 않습니다.
- power: source(usb · battery · dc), supply_v(부하 구동 전압, USB·배터리면 5, 어댑터면 그 전압), note.
- mcu: 보통은 esp32c3, 기능이 많거나 핀이 모자라면 esp32s3. 배터리로 오래 쓰는 웨어러블·소형 기기(코인셀·작은 리튬)면 nrf52840, 앱·무선이 필요 없고 원가가 가장 중요하면 stm32g031 (custom 블록은 쓰지 않음). RF(핀 3)·EMS·MC·EP(핀 4)·LCD(핀 5) 는 핀을 많이 씁니다.
- board_mm: 답에 기판이 들어갈 공간 크기가 있으면 [가로, 세로] mm, 모르면 [].
- assumptions: 답이 없거나 '모름'이라 가정한 것. checks: 설계자가 꼭 확인할 것(인증·안전·발열 등).
- device_name: 영문 대문자·숫자·하이픈만 20자 이내. summary: 한국어 두세 문장.
- 지어내지 말고, 답에 없는 숫자는 assumptions 에 가정으로 적습니다.`;
}

export function cleanQuestions(raw: any) {
  const qs = (Array.isArray(raw?.questions) ? raw.questions : []).slice(0, 12).map((q: any, i: number) => {
    const options = Array.isArray(q?.options) ? q.options.map((o: unknown) => str(o, 60)).filter(Boolean).slice(0, 8) : [];
    let kind = Q_KINDS.includes(q?.kind) ? q.kind : 'text';
    if ((kind === 'choice' || kind === 'multi') && options.length < 2) kind = 'text';
    const pick = kind === 'choice' || kind === 'multi';
    return {
      id: str(q?.id, 12) || `q${i + 1}`, question: str(q?.question, 200), why: str(q?.why, 160),
      kind, options: pick ? options : [], unit: kind === 'number' ? str(q?.unit, 12) : '',
    };
  }).filter((q: any) => q.question);
  const seen = new Set<string>();
  qs.forEach((q: any, i: number) => { if (seen.has(q.id)) q.id = `q${i + 1}_${i}`; seen.add(q.id); });
  return { understanding: str(raw?.understanding, 400), questions: qs };
}

export function cleanSpec(raw: any) {
  const source = ['usb', 'battery', 'dc'].includes(raw?.power?.source) ? raw.power.source : 'usb';
  let supply = num(raw?.power?.supply_v);
  if (!Number.isFinite(supply)) supply = 5;
  supply = source === 'dc' ? clamp(supply, 5, 48) : 5;
  const features = (Array.isArray(raw?.features) ? raw.features : []).filter((f: any) => KINDS.includes(f?.kind)).slice(0, 24).map((f: any) => {
    const out: any = { kind: f.kind, name: str(f.name, 40) || KIND_GUIDE[f.kind].split(' (')[0], reason: str(f.reason, 160) };
    const w = num(f.power_w);
    if ((f.kind === 'heater' || f.kind === 'light' || f.kind === 'rf') && Number.isFinite(w) && w > 0) out.power_w = clamp(Math.round(w * 10) / 10, 0.5, f.kind === 'rf' ? 20 : 200);
    return out;
  });
  if (source === 'battery' && !features.some((f: any) => f.kind === 'battery')) features.push({ kind: 'battery', name: '배터리 잔량', reason: '배터리 전원이라 충전·잔량 블록을 넣었습니다' });
  const bm = Array.isArray(raw?.board_mm) ? raw.board_mm.map(num) : [];
  const board = bm.length >= 2 && bm.slice(0, 2).every((v: number) => Number.isFinite(v) && v >= 10 && v <= 300) ? [Math.round(bm[0] * 10) / 10, Math.round(bm[1] * 10) / 10] : null;
  const list = (v: unknown, n: number, len = 200) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, n) : []);
  const name = str(raw?.device_name, 40).toUpperCase().replace(/[^A-Z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20);
  let mcu = MCU_KEYS.includes(raw?.mcu) ? raw.mcu : 'esp32c3';
  const need = pinNeed(features);
  const assumptions = list(raw?.assumptions, 12);
  if (mcu === 'esp32c3' && need > C3_PINS) { mcu = 'esp32s3'; assumptions.push(`핀이 ${need}개 필요해 ESP32-C3 대신 ESP32-S3 로 바꿨습니다.`); }
  if (mcu === 'stm32g031' && features.some((f: any) => f.kind === 'custom')) { mcu = 'nrf52840'; assumptions.push('앱 명령(블루투스)이 필요해 무선이 없는 STM32 대신 nRF52840 으로 바꿨습니다.'); }
  return {
    device_name: name || 'DEVICE',
    summary: str(raw?.summary, 500),
    power: { source, supply_v: supply, note: str(raw?.power?.note, 200) },
    mcu,
    board_mm: board,
    features,
    unsupported: (Array.isArray(raw?.unsupported) ? raw.unsupported : []).slice(0, 20).map((u: any) => ({ need: str(u?.need, 120), reason: str(u?.reason, 200), suggestion: str(u?.suggestion, 200) })).filter((u: any) => u.need),
    assumptions,
    checks: list(raw?.checks, 12),
  };
}

/** 질의 답 정리: [{question, answer}] — 화면이 보낸 것을 길이 제한 */
export function cleanQa(v: unknown) {
  return (Array.isArray(v) ? v : []).slice(0, 14).map((x: any) => ({ question: str(x?.question, 200), answer: str(x?.answer, 400) })).filter((x) => x.question);
}

// ── 부품 추가 제안 (AI) · 웹에서 단가 찾기 ──
const CATS = ['offboard', 'mech', 'purchase', 'pack'];
export const PARTS_SCHEMA = {
  type: 'object',
  properties: {
    parts: { type: 'array', items: { type: 'object', properties: {
      name: { type: 'string' }, part_no: { type: 'string' }, qty: { type: 'number' }, category: { type: 'string', enum: CATS },
      unit_krw_low: { type: 'number' }, unit_krw_high: { type: 'number' }, reason: { type: 'string' },
    } } },
  },
};
export function partsPrompt(purpose: string, features: string, have: string[], boardMm: number[] | null) {
  return `당신은 소형 전자제품 양산 원가 담당자입니다. 아래 제품을 실제로 만들 때, 회로 기판 부품표 말고 더 사야 하는 부품을 빠짐없이 적습니다.

[제품 용도]
${purpose}

[회로 기능]
${features || '(없음)'}
${boardMm ? `\n[기판 크기] ${boardMm[0]} × ${boardMm[1]} mm\n` : ''}
[이미 목록에 있는 부품 — 다시 적지 않음]
${have.length ? have.map((h) => `- ${h}`).join('\n') : '(없음)'}

규칙:
- category: offboard(기판 밖 전기 부품: 배터리·모터·전극·디스플레이·케이블 등) · mech(기구·체결: 나사·자석·패킹·렌즈·스프링·방열 패드 등) · purchase(완제품으로 사는 것: 충전 어댑터·충전 거치대 등) · pack(포장·부속: 단상자·설명서·보호 비닐·USB 케이블 등).
- 사출 외장(케이스 상·하판, 버튼 캡 등 금형으로 만드는 것)은 금형 원가에 따로 들어가므로 적지 않습니다.
- qty 는 제품 1대에 드는 수, unit_krw_low·unit_krw_high 는 1천 대 주문 기준 개당 원화 단가 범위(대략). reason 은 왜 필요한지 한 줄.
- part_no 는 흔한 규격·모델명이 있으면(예: 'M2×6 태핑', '18650', 'ST7789 1.3"'), 없으면 빈 칸.
- 8~20개, 한국어.`;
}
export function cleanParts(raw: any, have: string[]) {
  const seen = new Set(have.map((h) => h.toUpperCase().replace(/\s+/g, '')));
  return (Array.isArray(raw?.parts) ? raw.parts : []).slice(0, 30).map((p: any) => {
    const lo = num(p?.unit_krw_low), hi = num(p?.unit_krw_high);
    const low = Number.isFinite(lo) && lo > 0 ? Math.round(lo) : null, high = Number.isFinite(hi) && hi > 0 ? Math.round(hi) : null;
    const q = num(p?.qty);
    return {
      name: str(p?.name, 60), part_no: str(p?.part_no, 40), qty: Number.isFinite(q) && q > 0 ? clamp(Math.round(q), 1, 200) : 1,
      category: CATS.includes(p?.category) ? p.category : 'purchase', reason: str(p?.reason, 160),
      unit_krw_low: low, unit_krw_high: high && low && high < low ? low : high,
      unit_krw: low && high ? Math.round((low + Math.max(low, high)) / 2) : low || high || null,
    };
  }).filter((p: any) => { const k = p.name.toUpperCase().replace(/\s+/g, ''); if (!p.name || seen.has(k)) return false; seen.add(k); return true; });
}

export const PRICE_SCHEMA = {
  type: 'object',
  properties: {
    prices: { type: 'array', items: { type: 'object', properties: {
      key: { type: 'string' }, unit_price: { type: 'number' }, currency: { type: 'string', enum: ['KRW', 'USD', 'CNY'] }, qty_basis: { type: 'number' },
      supplier: { type: 'string' }, url: { type: 'string' }, matched_part: { type: 'string' }, note: { type: 'string' }, confidence: { type: 'string', enum: ['HIGH', 'MEDIUM', 'LOW'] },
    } } },
  },
};
export function pricePrompt(items: { key: string; name: string; part_no: string; search: string; qty: number }[]) {
  return `웹에서 아래 전자부품·구매 부품의 현재 판매 단가를 찾아 주세요. 양산 원가 추정에 씁니다.

찾는 곳: 전자부품은 LCSC(lcsc.com) · JLCPCB 부품 · Mouser · DigiKey 를 먼저, 모듈·배터리·전극·기구 부품은 AliExpress · 1688 · 국내 쇼핑몰(디바이스마트·엘레파츠 등)을 봅니다.
수량: 가능하면 1,000개 주문 가격(가격표의 1k 구간). 없으면 가장 큰 수량 구간 가격과 그 수량을 qty_basis 에 적습니다.

[부품] (key 는 그대로 돌려주세요)
${items.map((it) => `- key=${it.key} · ${it.name}${it.part_no ? ` · 부품번호 ${it.part_no}` : ''}${it.search ? ` · 검색어 ${it.search}` : ''} · 1대에 ${it.qty}개`).join('\n')}

규칙:
- unit_price 는 찾은 페이지에 적힌 개당 가격 그대로, currency 는 그 통화(KRW·USD·CNY 중, 다른 통화면 USD 로 환산). 세금·배송비는 빼고 note 에 조건을 적습니다.
- url 은 가격을 실제로 본 상품 페이지 주소, supplier 는 판매처, matched_part 는 찾은 상품의 모델명.
- 같은 부품을 못 찾았으면 그 key 는 빼고, 비슷한 대체품이면 confidence LOW 와 note 에 차이를 적습니다. 가격을 지어내지 마세요.`;
}
const FX_FALLBACK: Record<string, number> = { KRW: 1, USD: 1380, CNY: 195 };
export function cleanPrices(raw: any, keys: string[], fx: Record<string, number> = FX_FALLBACK) {
  const want = new Set(keys);
  const out: any[] = [];
  for (const p of Array.isArray(raw?.prices) ? raw.prices : []) {
    const key = str(p?.key, 80);
    const price = num(p?.unit_price);
    if (!want.has(key) || !Number.isFinite(price) || price <= 0) continue;
    const currency = ['KRW', 'USD', 'CNY'].includes(p?.currency) ? p.currency : 'USD';
    const rate = Number(fx[currency]) > 0 ? Number(fx[currency]) : FX_FALLBACK[currency];
    const url = str(p?.url, 400);
    const qb = num(p?.qty_basis);
    out.push({
      key, unit_orig: Math.round(price * 10000) / 10000, currency, fx: rate, unit_krw: Math.max(1, Math.round(price * rate)),
      qty_basis: Number.isFinite(qb) && qb > 0 ? Math.round(qb) : null, supplier: str(p?.supplier, 60), url: /^https?:\/\//.test(url) ? url : '',
      matched_part: str(p?.matched_part, 80), note: str(p?.note, 200), confidence: ['HIGH', 'MEDIUM', 'LOW'].includes(p?.confidence) ? p.confidence : 'LOW',
    });
    want.delete(key);
  }
  return out;
}
export function cleanPriceItems(v: unknown) {
  return (Array.isArray(v) ? v : []).slice(0, 20).map((x: any) => ({ key: str(x?.key, 80), name: str(x?.name, 80), part_no: str(x?.part_no, 60), search: str(x?.search, 80), qty: Math.max(1, Math.round(num(x?.qty) || 1)) })).filter((x) => x.key && x.name);
}
