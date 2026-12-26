// 조립한 부품의 전기값: 무엇을 하는 부품인지(역할)와 전압·전류·용량
// 값은 직접 넣은 것 → 데이터시트에서 확인한 것 → 표준 부품의 흔한 값 순서로 쓰고, 어디서 온 값인지 함께 남긴다.
// 모르는 값은 지어내지 않고 '값 필요'로 둔다. 계산에 꼭 필요한데 데이터시트에 잘 안 나오는 것(전지 내부 저항 등)만 어림값(est)을 쓴다.
import { ELEC } from '../../../base44/shared/datasheet.ts';
import { baseKey, partKey } from './model.js';

export const ROLES = {
  battery: { label: '배터리', need: ['v_typ', 'capacity'], fields: ['v_typ', 'capacity', 'i_max', 'res', 'v_min', 'v_max', 't_max'] },
  supply: { label: '외부 전원 단자', need: ['v_typ', 'i_max'], fields: ['v_typ', 'i_max'] },
  board: { label: '기판 (조작 회로)', need: [], fields: ['i_typ', 'v_min', 'v_max', 't_max'] },
  switch: { label: '버튼·스위치', need: [], fields: ['i_max', 'v_max'] },
  led: { label: 'LED', need: ['v_typ', 'i_typ'], fields: ['v_typ', 'i_typ', 'i_max', 'wave', 't_max'] },
  motor: { label: '모터', need: ['v_typ', 'i_typ'], fields: ['v_typ', 'i_typ', 'i_peak', 'v_min', 'v_max', 'rpm', 't_max'] },
  heater: { label: '발열체', need: ['v_typ', 'power'], fields: ['v_typ', 'power', 't_max'] },
  speaker: { label: '스피커·부저', need: ['v_typ', 'i_typ'], fields: ['v_typ', 'i_typ', 't_max'] },
  module: { label: '모듈·센서·화면', need: ['v_typ', 'i_typ'], fields: ['v_typ', 'i_typ', 'i_peak', 'v_min', 'v_max', 't_max'] },
  none: { label: '전기 부품 아님', need: [], fields: [] },
};
/** 전원에서 전류를 받아 일하는 부품 */
export const LOADS = ['led', 'motor', 'heater', 'speaker', 'module'];
const KIND_ROLE = { led: 'led', battery: 'battery', switch: 'switch', motor: 'motor', speaker: 'speaker', module: 'module', sensor: 'module', ic: 'module', display: 'module' };

/** LED 빛깔. vf: 흔한 순방향 전압(20 mA). 회로 시뮬레이터의 색과 같은 이름을 쓴다 */
export const LIGHTS = {
  white: { label: '흰색', vf: 3.0, rgb: [255, 244, 214] }, warm: { label: '전구색', vf: 2.9, rgb: [255, 190, 110] }, red: { label: '빨강', vf: 1.9, rgb: [255, 60, 50] }, yellow: { label: '노랑', vf: 2.0, rgb: [255, 200, 40] },
  green: { label: '초록', vf: 2.1, rgb: [60, 220, 90] }, blue: { label: '파랑', vf: 3.0, rgb: [70, 130, 255] }, violet: { label: '보라', vf: 3.3, rgb: [150, 70, 255] }, ir: { label: '적외선 (눈에 안 보임)', vf: 1.4, rgb: [120, 20, 20] },
};
/** 파장(nm) → 빛깔 */
export const lightOfWave = (nm) => (nm < 440 ? 'violet' : nm < 495 ? 'blue' : nm < 570 ? 'green' : nm < 600 ? 'yellow' : nm < 740 ? 'red' : 'ir');

// 표준 부품의 흔한 값. 같은 이름이라도 제조사마다 다르므로 화면에 '흔한 값'이라고 적는다
const STD = {
  coin_cr2032: { role: 'battery', v: { v_typ: 3, v_max: 3.2, v_min: 2, capacity: 225, i_max: 3, res: 20 } },
  cell_18650: { role: 'battery', v: { v_typ: 3.7, v_max: 4.2, v_min: 3, capacity: 2500, i_max: 2500, res: 0.05 } },
  cell_21700: { role: 'battery', v: { v_typ: 3.7, v_max: 4.2, v_min: 3, capacity: 4000, i_max: 4000, res: 0.04 } },
  lipo_503040: { role: 'battery', v: { v_typ: 3.7, v_max: 4.2, v_min: 3, capacity: 600, i_max: 600, res: 0.18 } },
  lipo_103450: { role: 'battery', v: { v_typ: 3.7, v_max: 4.2, v_min: 3, capacity: 1800, i_max: 1800, res: 0.08 } },
  usb_c: { role: 'supply', v: { v_typ: 5, i_max: 500 } },
  tact_6x6: { role: 'switch', v: { i_max: 50, v_max: 12 } }, tact_12x12: { role: 'switch', v: { i_max: 50, v_max: 12 } },
  led_5mm: { role: 'led', v: { i_typ: 20, i_max: 30 } }, led_3mm: { role: 'led', v: { i_typ: 20, i_max: 30 } },
  vib_motor_10x3: { role: 'motor', v: { v_typ: 3, v_min: 2.5, v_max: 3.5, i_typ: 75, i_peak: 120, rpm: 12000 } },
  speaker_28: { role: 'speaker', v: { v_typ: 2, i_typ: 250 } }, // 8 Ω 0.5 W 를 정격으로 울릴 때
};
// 기본 케이스가 스스로 만든 속 부품. 이름표가 정해져 있어 무엇인지 확실하다
const MADE = [[/^battery$/, 'battery', { v_typ: 3.7, v_max: 4.2, v_min: 3 }], [/^usb$/, 'supply', STD.usb_c.v], [/^pcb$/, 'board', {}], [/^tact_\d+$/, 'switch', STD.tact_6x6.v], [/^button_\d+$/, 'none', {}]];
const madeOf = (src) => (src.kind === 'design' ? MADE.find(([re]) => re.test(src.part)) : null);
/** 기본 케이스의 스위치 위에 얹힌 버튼 머리 */
export const capOf = (item, items) => { const n = item.src.kind === 'design' && /^tact_(\d+)$/.exec(item.src.part)?.[1]; return n ? items.find((i) => i.src.design === item.src.design && i.src.part === `button_${n}`)?.id || null : null; };
const NAMES = [
  ['battery', /배터리|전지|battery|lipo|li-?po|\bcell\b|18650|21700/i], ['supply', /usb|type-?c|전원\s*단자|충전\s*단자|dc\s*잭|dc\s*jack/i], ['led', /\bled|led\b|엘이디|발광/i], ['motor', /모터|motor|\bfan\b|냉각\s*팬/i],
  ['speaker', /스피커|부저|speaker|buzzer/i], ['heater', /히터|발열체|heater/i], ['board', /기판|\bpcb/i], ['switch', /스위치|switch|\btact|버튼|button/i], ['module', /모듈|센서|module|sensor|\blcd\b|\boled\b|디스플레이/i],
];
/** 이름으로 짐작한 역할. 계산에는 쓰지 않고 '맞나요?' 하고 묻는 데만 쓴다 */
export const guessRole = (name) => NAMES.find(([, re]) => re.test(String(name || '')))?.[0] || null;

const KEYS = new Set(ELEC.map((e) => e.key));
export const elecLabel = (k) => ELEC.find((e) => e.key === k);
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** 저장된 전기값 정리 { [부품 id]: { role, v: { key: 숫자 }, light, latch, cap, turns, axis } } */
export function cleanElecMap(raw, ids) {
  const out = {};
  for (const [id, e] of Object.entries(raw || {})) {
    if (!ids.has(id) || !e) continue;
    const v = Object.fromEntries(Object.entries(e.v || {}).filter(([k, x]) => KEYS.has(k) && num(x) !== null && Math.abs(Number(x)) <= 1e7 && (Number(x) >= 0 || ['t_min', 't_max'].includes(k))).map(([k, x]) => [k, Number(x)]));
    const r = {
      ...(ROLES[e.role] ? { role: e.role } : {}), ...(Object.keys(v).length ? { v } : {}), ...(LIGHTS[e.light] ? { light: e.light } : {}), ...(e.latch ? { latch: true } : {}),
      ...(ids.has(e.cap) && e.cap !== id ? { cap: e.cap } : {}), ...(Array.isArray(e.turns) ? { turns: [...new Set(e.turns)].filter((t) => ids.has(t) && t !== id).slice(0, 50) } : {}), ...(['x', 'y', 'z'].includes(e.axis) ? { axis: e.axis } : {}),
    };
    if (Object.keys(r).length) out[id] = r;
  }
  return out;
}

/** 팀 부품에서 연결 단자인데 전원 단자로 보이는 것 */
const sheetRole = (part) => KIND_ROLE[part.recipe.kind] || (part.recipe.kind === 'connector' && guessRole(`${part.name} ${part.part_no}`) === 'supply' ? 'supply' : 'none');

/**
 * 부품 하나의 역할과 값
 * @returns { role, sure, guess, light, latch, vals: { [key]: { v, from: 'hand'|'sheet'|'std'|'calc'|'est', ok } }, missing: [key] }
 *   box: 부품을 감싼 상자. 용량을 모르는 기본 케이스 배터리의 크기를 볼 때만 쓴다
 *   sure: 역할을 확실히 안다. guess: 이름으로 짐작한 역할(아직 쓰지 않음)
 */
export function elecOf(item, asm, box = null) {
  const hand = asm.run?.elec?.[item.id] || {}, part = asm.parts?.[partKey(item.src)], made = madeOf(item.src), std = item.src.kind === 'std' ? STD[item.src.std] : made ? { role: made[1], v: made[2] } : null;
  const known = part ? sheetRole(part) : std ? std.role : item.src.kind === 'std' || item.src.kind === 'group' ? 'none' : item.src.kind === 'block' && item.src.shape === 'board' ? 'board' : null;
  const role = hand.role || known || 'none', vals = {};
  const put = (k, v, from, ok = true) => { if (num(v) !== null && !vals[k]) vals[k] = { v: Number(v), from, ok }; };
  if (role === 'none') return { role, sure: !!(hand.role || known), guess: hand.role || known ? null : guessRole(item.name), light: null, latch: false, vals, missing: [] };
  for (const [k, v] of Object.entries(hand.v || {})) put(k, v, 'hand');
  for (const e of part?.elec || []) put(e.key, e.v, 'sheet', e.ok);
  for (const [k, v] of Object.entries(std && std.role === role ? std.v : {})) put(k, v, 'std');
  const has = (k) => vals[k]?.v > 0, val = (k) => vals[k].v, all = (...ks) => ks.every((k) => !vals[k] || vals[k].ok);
  if (role === 'led') {
    const light = hand.light || (vals.wave ? lightOfWave(vals.wave.v) : 'white');
    if (std && !has('v_typ')) put('v_typ', LIGHTS[light].vf, 'std');
    if (!has('v_typ') && has('v_min') && has('v_max')) put('v_typ', (val('v_min') + val('v_max')) / 2, 'calc', all('v_min', 'v_max'));
    if (!has('i_typ') && has('power') && has('v_typ')) put('i_typ', val('power') / val('v_typ'), 'calc', all('power', 'v_typ'));
    return done(light);
  }
  if (role === 'speaker' && has('power') && has('res')) { put('v_typ', Math.sqrt((val('power') / 1000) * val('res')), 'calc', all('power', 'res')); }
  if (LOADS.includes(role) && !has('i_typ') && has('power') && has('v_typ')) put('i_typ', val('power') / val('v_typ'), 'calc', all('power', 'v_typ'));
  if (LOADS.includes(role) && !has('i_typ') && has('v_typ') && has('res') && role !== 'motor') put('i_typ', (val('v_typ') / val('res')) * 1000, 'calc', all('v_typ', 'res'));
  if (role === 'heater' && !has('power') && has('v_typ') && has('i_typ')) put('power', val('v_typ') * val('i_typ'), 'calc', all('v_typ', 'i_typ'));
  if (role === 'motor') { if (!has('i_peak') && has('res') && has('v_typ')) put('i_peak', (val('v_typ') / val('res')) * 1000, 'calc', all('v_typ', 'res')); if (!has('i_peak') && has('i_typ')) put('i_peak', val('i_typ') * 4, 'est'); }
  if (role === 'battery' && made && box && !has('capacity')) { const n = [0, 1, 2].reduce((a, k) => a * (box[k + 3] - box[k]), 0.1); if (n > 5) put('capacity', Number(n.toPrecision(2)), 'est'); } // 리튬 폴리머는 1 cm³ 에 100 mAh 쯤
  if (role === 'battery' && has('capacity')) { put('i_max', val('capacity'), 'est'); put('res', Math.max(0.03, 110 / val('capacity')), 'est'); }
  return done(null);
  function done(light) { return { role, sure: true, guess: null, light, latch: !!hand.latch, vals, missing: ROLES[role].need.filter((k) => !has(k)) }; }
}

/** 같은 부품: 모양의 출처가 같은 것끼리. 값을 고치면 함께 바꾼다 */
export const sameParts = (items, item) => { const k = baseKey(item.src); return item.src.kind === 'std' || item.src.kind === 'part' ? items.filter((i) => baseKey(i.src) === k) : [item]; };
export const FROM_TEXT = { hand: '직접 넣음', sheet: '데이터시트', std: '흔한 값', calc: '다른 값으로 계산', est: '어림값' };
/** 이름 끝 번호만 다른 부품. 올린 STEP 처럼 하나하나 따로 들어온 LED 를 한꺼번에 정할 때 쓴다 */
const stem = (n) => String(n || '').replace(/[\s_.:#()-]*\d+\)?$/, '').trim();
export const alikeParts = (items, item) => { const same = sameParts(items, item), k = stem(item.name); return same.length > 1 || !k ? same : items.filter((i) => i.id === item.id || (i.src.kind === item.src.kind && i.src.file === item.src.file && !['std', 'part', 'group'].includes(i.src.kind) && stem(i.name) === k)); };
