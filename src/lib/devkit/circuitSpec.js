// 회로 질의 설계 결과(사양)를 워크벤치 설정에 넣는다. 화면과 검산이 같이 쓴다.
import { FEATURE_KINDS, MCUS, makeFeature } from './features.js';

const POWER = { usb: 'USB-C 5 V', battery: '리튬 배터리 1셀 (USB 충전)', dc: 'DC 어댑터' };
export const powerLabel = (p) => `${POWER[p?.source] || POWER.usb}${p?.source === 'dc' ? ` ${p.supply_v} V` : ''}`;

/** 질문에 보낼 '이미 알고 있는 정보' (컨셉 이름·현재 기능) */
export function interviewContext(concept, dev) {
  const lines = [];
  if (concept?.title || concept?.name) lines.push(`컨셉: ${concept.title || concept.name}`);
  const feats = (dev?.features || []).filter((f) => FEATURE_KINDS[f.kind]);
  if (feats.length) lines.push(`이미 넣은 기능: ${feats.map((f) => `${f.name}(${f.kind})`).join(', ')}`);
  return lines.join('\n');
}

/** 답 하나를 문장으로 (여러 개 고르기는 쉼표로, 숫자는 단위를 붙여) */
export function answerText(q, a) {
  if (a == null) return '';
  if (Array.isArray(a)) return a.filter(Boolean).join(', ');
  const s = String(a).trim();
  return q?.kind === 'number' && s && q.unit ? `${s} ${q.unit}` : s;
}

/** 질문·답 → 서버에 보낼 [{question, answer}] */
export const toQa = (questions, answers) => (questions || []).map((q) => ({ question: q.question, answer: answerText(q, answers?.[q.id]) }));

/**
 * 사양 → change() 에 넣을 patch.
 * mode 'replace': 기능 목록을 사양으로 바꾼다. 'append': 같은 종류·이름이 없는 것만 덧붙인다.
 */
export function specPatch(spec, dev, mode = 'replace') {
  const made = (spec?.features || []).filter((f) => FEATURE_KINDS[f.kind]).map((f) => {
    const x = makeFeature(f.kind, f.name);
    if (f.reason) x.note = f.reason.slice(0, 120);
    if ((f.kind === 'heater' || f.kind === 'light') && Number(f.power_w) > 0) x.power_w = Number(f.power_w);
    return x;
  });
  const cur = dev?.features || [];
  const features = mode === 'append' ? [...cur, ...made.filter((m) => !cur.some((c) => c.kind === m.kind && c.name === m.name))] : made;
  const patch = { features };
  if (MCUS[spec?.mcu]) patch.mcu = spec.mcu;
  if (Number(spec?.power?.supply_v) > 0) patch.supply_v = Number(spec.power.supply_v);
  if (spec?.device_name && !(dev?.device_name || '').trim()) patch.device_name = spec.device_name.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20);
  const hw = { ...(dev?.hw || {}) };
  if (Array.isArray(spec?.board_mm) && spec.board_mm.length === 2) hw.board_mm = spec.board_mm;
  patch.hw = hw;
  // 전원 시뮬레이션 설정의 전원 종류도 맞춘다 (배터리·어댑터)
  if (spec?.power?.source) patch.power = { ...(dev?.power || {}), source: spec.power.source === 'dc' ? 'adapter' : spec.power.source, ...(spec.power.source === 'dc' ? { adapter_v: spec.power.supply_v } : {}) };
  return patch;
}

/** 사양 요약 숫자 (화면 꼬리표용) */
export function specCounts(spec) {
  const byKind = {};
  for (const f of spec?.features || []) byKind[f.kind] = (byKind[f.kind] || 0) + 1;
  return { features: (spec?.features || []).length, unsupported: (spec?.unsupported || []).length, byKind };
}
