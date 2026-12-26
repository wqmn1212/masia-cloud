// 작동 계획 → 회로 시뮬레이터 회로. 회로도에서 저항이나 소자를 바꿔 가며 더 자세히 볼 때 쓴다.
// 기판(조작 회로)이 켜는 것은 스위치로, 모터와 발열체는 정격에서의 저항으로, 드라이버와 모듈은 정해진 전류로 바꿔 그린다.
import { makePart } from '../circuit/parts.js';
import { LIGHTS } from './elec.js';

const COLOR = { violet: 'blue', ir: 'red' }, MAX_ROW = 10;

/** @param on 켜 둘 묶음 id 모음 (없으면 모두) @returns { version, parts, dt, cut: 다 그리지 못한 LED 줄 수, tap: { [묶음 id]: [대표 부품 id] } } */
export function circuitOf(plan, { soc = null, emf = null, on = null } = {}) {
  const { src } = plan, outs = plan.outs.filter((o) => o.ready), parts = [], tap = {}, P = (...a) => { const p = makePart(...a); parts.push(p); return p; };
  if (!src?.ok || !outs.length) return { version: 1, parts, dt: 1e-5, cut: 0, tap };
  const deep = Math.max(16, ...outs.map((o) => 10 + (o.role === 'led' ? o.ser * 4 : 4))), v = emf ?? src.v;
  P('dcv', 0, deep, 0, 4, { v: Math.round(v * 1000) / 1000 }); P('resistor', 0, 4, 0, 0, { r: Math.max(0.001, src.r) }); P('ground', 0, deep, 0, deep + 1);
  let x = 6, end = 0, cut = 0;
  const line = (x2) => { P('wire', end, 0, x2, 0); P('wire', end, deep, x2, deep); end = x2; };
  for (const o of outs) {
    line(x);
    const open = on && !on.has(o.id);
    let y = 0;
    if (o.sw) { P('switch', x, 0, x, 4, { closed: !open }); y = 4; }
    if (o.role === 'led') {
      const rows = Math.min(MAX_ROW, o.str); cut += o.str - rows; tap[o.id] = [];
      for (let k = 0; k < rows; k++) {
        const c = x + k * 5;
        if (k) P('wire', c - 5, y, c, y);
        const n = Math.min(o.ser, o.n - k * o.ser);
        if (o.how === 'cc') P('dci', c, y, c, y + 4, { i: o.aim }); else P('resistor', c, y, c, y + 4, { r: Math.max(0.001, o.r) });
        for (let j = 0; j < n; j++) { const l = P('led', c, y + 4 + j * 4, c, y + 8 + j * 4, { color: LIGHTS[o.light] && !COLOR[o.light] ? o.light : COLOR[o.light] || 'white', vf: o.v, itest: o.i, imax: o.i }); if (!j) tap[o.id].push(l.id); }
        const low = y + 4 + n * 4;
        if (low < deep) P('wire', c, low, c, deep);
        if (k) P('wire', c - 5, deep, c, deep);
      }
      x += rows * 5 + 4;
      continue;
    }
    for (let k = 0; k < Math.min(MAX_ROW, o.n); k++) {
      const c = x + k * 5;
      if (k) { P('wire', c - 5, y, c, y); P('wire', c - 5, deep, c, deep); }
      const p = o.role === 'module' ? P('dci', c, y, c, y + 4, { i: o.i }) : P('resistor', c, y, c, y + 4, { r: Math.round((o.role === 'heater' ? o.rh : o.v / o.i) * 1000) / 1000 });
      (tap[o.id] ||= []).push(p.id);
      P('wire', c, y + 4, c, deep);
    }
    cut += Math.max(0, o.n - MAX_ROW);
    x += Math.min(MAX_ROW, o.n) * 5 + 4;
  }
  return { version: 1, parts, dt: 1e-5, cut, tap, ...(soc !== null ? { soc } : {}) };
}
/** 회로도 설명 글 */
export const circuitNote = (plan, cut) => [`통합 설계실 작동에서 만든 회로입니다. 전원 ${plan.src.name}`, ...plan.outs.filter((o) => o.ready).map((o) => `${o.name} ← ${o.sw ? plan.sws.find((s) => s.id === o.sw)?.name || '버튼' : '늘 켜짐'}`), '모터와 발열체는 정격에서의 저항으로 바꿔 놓았습니다', cut ? `너무 많아 ${cut}줄은 그리지 않았습니다` : ''].filter(Boolean).join('. ') + '.';
