// 작동: 조립한 부품을 이어 켜 본다. 전원 → 버튼 → LED·모터·모듈의 전압과 전류, 배터리 시간, 발열을 어림으로 계산한다.
// 배선을 그리지 않는다. 어느 버튼이 무엇을 켜는지만 정하면(작동 묶음 out) 나머지는 전기값에서 나온다.
// 값은 정격 근처의 어림 계산이다: 전선·기판 저항, 온도에 따른 변화, 전파·소음은 보지 않는다. 시제품 시험을 대신하지 않는다.
// 안에서는 V·A·Ω·W, 저장하는 값은 데이터시트처럼 V·mA·mAh 를 쓴다.
import { ocv } from '../devkit/deviceSim.js';
import { capOf, cleanElecMap, elecOf, LIGHTS, LOADS, ROLES } from './elec.js';
import { baseKey } from './model.js';
import { cleanMoves } from './motion.js';

export const ACTS = { toggle: '누를 때마다 켜고 끔', hold: '누르는 동안만', steps: '누를 때마다 약 → 중 → 강 → 끔' };
export const HOWS = { r: '저항으로', cc: '전용 드라이버로 (정전류)', none: '바로 연결' };
const STEPS = [0, 0.3, 0.6, 1];
const N2VT = 2 * 8.617333e-5 * 300.15; // LED 이상 계수 2, 27 °C (회로 시뮬레이터와 같은 모델)
const DRIVER = 0.85, AMP = 0.8, DROP = 0.2, USABLE = 0.9, IDLE = 0.05; // 드라이버·앰프 효율, 전압 조정기가 먹는 전압, 쓸 수 있는 용량, 기판 대기 전류(mA)
const H_OUT = 10, H_IN = 8, H_PART = 12, R_MOUNT = 40, G_WIRE = 0.003; // 공기로 빠지는 열 (W/m²K), 부품에서 기판으로 (K/W), 전선 두 가닥으로 (W/K)
export const TOUCH_MAX = 48; // 계속 쥐는 플라스틱 겉면의 흔한 기준(°C)
const LIMITS = { led: 85, motor: 70, battery: 60, module: 85, board: 105, speaker: 70 };

const num = (v, lo, hi) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.min(hi, Math.max(lo, Number(v))));
const text = (v, n) => String(v ?? '').trim().slice(0, n);
const E24 = [1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
/** 살 수 있는 저항값 중 r 보다 작지 않은 첫 값 */
export function e24up(r) {
  if (!(r > 0)) return 1;
  const k = 10 ** Math.floor(Math.log10(r)), hit = E24.find((e) => e * k >= r * 0.999);
  return Number(((hit || 10) * k).toPrecision(3));
}

/** 저장된 작동 설정 정리. 부품이 빠지면 그 부품을 쓰던 설정도 뺀다 */
export function cleanRun(raw, ids) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {}, elec = cleanElecMap(raw.elec, ids), seen = new Set(), oid = new Set();
  const outs = (Array.isArray(raw.outs) ? raw.outs : []).slice(0, 100).map((o) => {
    const items = [...new Set(Array.isArray(o?.items) ? o.items : [])].filter((i) => ids.has(i) && !seen.has(i)), id = text(o?.id, 40);
    if (!items.length || !id || oid.has(id)) return null;
    items.forEach((i) => seen.add(i)); oid.add(id);
    const r = { id, items };
    if (text(o.name, 30)) r.name = text(o.name, 30);
    if (o.sw === null || ids.has(o.sw)) r.sw = o.sw;
    if (ACTS[o.act]) r.act = o.act;
    if (HOWS[o.how]) r.how = o.how;
    for (const [k, lo, hi] of [['r', 0, 1e6], ['ma', 0.1, 1e5], ['ser', 1, 50], ['duty', 1, 100]]) { const v = num(o[k], lo, hi); if (v !== null) r[k] = k === 'ser' ? Math.round(v) : v; }
    return r;
  }).filter(Boolean);
  if (Object.keys(elec).length) out.elec = elec;
  if (outs.length) out.outs = outs;
  if (ids.has(raw.src) || raw.src === 'adapter') out.src = raw.src;
  if (raw.src === 'adapter') { out.dc_v = num(raw.dc_v, 0.5, 60) ?? 5; out.dc_a = num(raw.dc_a, 0.01, 50) ?? 1; }
  if (['board', 'wire'].includes(raw.via)) out.via = raw.via;
  for (const [k, lo, hi] of [['use', 0, 1440], ['amb', -20, 60], ['idle', 0, 1000]]) { const v = num(raw[k], lo, hi); if (v !== null) out[k] = v; }
  if (typeof raw.shut === 'boolean') out.shut = raw.shut;
  const moves = cleanMoves(raw.moves, ids);
  if (moves.length) out.moves = moves;
  return Object.keys(out).length ? out : null;
}

const V = (e, k) => e.vals[k]?.v ?? null;
/** 조립 → 작동 계획. 정하지 않은 것은 여기서 흔한 방식으로 채운다 (auto) */
export function planOf(asm, boxes = null) {
  const run = asm.run || {}, info = new Map(asm.items.map((i) => [i.id, elecOf(i, asm, boxes?.get(i.id))])), at = (id) => info.get(id), item = (id) => asm.items.find((i) => i.id === id);
  const by = (role) => asm.items.filter((i) => at(i.id).role === role);
  const srcs = [...by('battery'), ...by('supply')].map((i) => ({ id: i.id, name: i.name, kind: at(i.id).role }));
  const pick = run.src === 'adapter' ? null : srcs.find((s) => s.id === run.src) || srcs[0];
  let src = null;
  if (run.src === 'adapter') src = { kind: 'adapter', id: null, name: '어댑터', v: run.dc_v || 5, vmin: run.dc_v || 5, vmax: run.dc_v || 5, imax: run.dc_a || 1, r: 0.05, ok: true };
  else if (pick) {
    const e = at(pick.id), v = V(e, 'v_typ'), li = v && Math.abs(v / Math.max(1, Math.round(v / 3.7)) - 3.7) <= 0.15, cells = li ? Math.max(1, Math.round(v / 3.7)) : 1;
    src = pick.kind === 'battery'
      ? { ...pick, v, li, cells, vmax: V(e, 'v_max') ?? (li ? 4.2 * cells : v && v * 1.05), vmin: V(e, 'v_min') ?? (li ? 3 * cells : v && v * 0.67), cap: (V(e, 'capacity') || 0) / 1000, imax: (V(e, 'i_max') || 0) / 1000, r: V(e, 'res') || 0, ok: !e.missing.length }
      : { ...pick, v, vmin: v, vmax: v, imax: (V(e, 'i_max') || 0) / 1000, r: 0.05, ok: !e.missing.length };
  }
  const sws = by('switch').sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })).map((i) => { const e = at(i.id); return { id: i.id, name: i.name, latch: e.latch, cap: run.elec?.[i.id]?.cap || capOf(i, asm.items), imax: (V(e, 'i_max') || 0) / 1000 }; });
  const boards = asm.items.filter((i) => at(i.id).role === 'board').map((i) => i.id);
  const via = run.via || (boards.length || by('module').length ? 'board' : 'wire');

  // 작동 묶음: 정해 둔 것 + 새로 넣은 부품. 같은 부품은 한 묶음이다
  const loads = asm.items.filter((i) => LOADS.includes(at(i.id).role)), ids = new Set(loads.map((i) => i.id)), used = new Set();
  const same = (i) => { const e = at(i.id); return `${e.role}|${e.light || ''}|${['std', 'part'].includes(i.src.kind) ? baseKey(i.src) : `${V(e, 'v_typ')}|${V(e, 'i_typ')}|${V(e, 'power')}`}`; };
  const outs = [];
  for (const o of run.outs || []) {
    const mine = o.items.filter((i) => ids.has(i) && !used.has(i)), role = mine[0] && at(mine[0]).role, items = mine.filter((i) => at(i).role === role);
    if (!items.length) continue;
    items.forEach((i) => used.add(i)); outs.push({ ...o, items, role });
  }
  for (const i of loads) {
    if (used.has(i.id)) continue;
    const k = same(i), o = outs.find((x) => same(item(x.items[0])) === k);
    if (o) o.items = [...o.items, i.id]; else outs.push({ id: `o_${i.id}`, items: [i.id], role: at(i.id).role, auto: true });
  }
  // 목록 차례대로 늘어놓는다. 하나를 고쳐 저장해도 나머지의 버튼이 바뀌지 않는다
  const place = new Map(asm.items.map((i, k) => [i.id, k])), first = (o) => Math.min(...o.items.map((i) => place.get(i)));
  outs.sort((a, b) => first(a) - first(b));
  const driven = outs.filter((o) => o.role !== 'module');
  const full = outs.map((o) => {
    const e = at(o.items[0]), n = o.items.length, k = driven.indexOf(o), auto = o.role === 'module' || !sws.length ? null : sws[sws.length >= driven.length ? k : 0]?.id || null;
    const sw = o.sw === null ? null : sws.some((s) => s.id === o.sw) ? o.sw : auto;
    const r = { ...o, n, sw, act: ACTS[o.act] ? o.act : 'toggle', duty: (o.duty ?? 100) / 100, name: o.name || `${item(o.items[0]).name.replace(/ \d+$/, '')}${n > 1 ? ` ${n}개` : ''}`, light: e.light, elec: e, ready: !e.missing.length };
    if (!r.ready) return r;
    r.v = V(e, 'v_typ'); r.i = (V(e, 'i_typ') || 0) / 1000; r.imax = V(e, 'i_max') ? V(e, 'i_max') / 1000 : null; r.vlo = V(e, 'v_min'); r.vhi = V(e, 'v_max');
    if (o.role === 'led') {
      r.how = HOWS[o.how] ? o.how : 'r'; r.ser = Math.min(n, Math.max(1, o.ser || 1)); r.str = Math.ceil(n / r.ser); r.aim = o.ma ? o.ma / 1000 : r.i;
      r.rAuto = src?.ok ? autoR(r, src) : null; r.r = r.how === 'r' ? o.r ?? r.rAuto ?? 0 : 0;
    }
    if (o.role === 'motor') { const stall = Math.max(r.i * 1.05, (V(e, 'i_peak') || 0) / 1000); r.rm = r.v / stall; r.e0 = r.v - r.i * r.rm; r.rpm = V(e, 'rpm'); r.stall = stall; }
    if (o.role === 'speaker') r.amp = via === 'board'; // 기판이 있으면 앰프가 울린다고 본다
    if (o.role === 'heater') r.rh = r.v ** 2 / (V(e, 'power') / 1000);
    if (o.role === 'module') { r.reg = via === 'board' && !!src?.ok && src.vmax > (r.vhi ?? r.v * 1.1) + 1e-9; r.vlo ??= r.v * 0.9; }
    return r;
  });
  return { asm, info, byId: new Map(asm.items.map((i) => [i.id, i])), src, srcs, sws, boards, via, outs: full, idle: (run.idle ?? (via === 'board' ? IDLE : 0)) / 1000, use: run.use ?? 30, amb: run.amb ?? 25, shut: run.shut, moves: run.moves || [], elec: run.elec || {}, waiting: outs.length - full.filter((o) => o.ready).length };
}
/** LED 저항: 기준 전압에서 정격 전류, 꽉 찼을 때도 최대 전류를 넘지 않게 */
function autoR(o, src) {
  const top = o.imax || o.i * 1.2, a = (src.v - o.ser * ledV(o, o.aim)) / o.aim, b = (src.vmax - o.ser * ledV(o, top)) / top - src.r;
  const r = Math.max(a, b);
  return r > 0 ? e24up(r) : null;
}

// ── 부품 하나하나의 전압·전류
const ledV = (o, i) => o.v + N2VT * Math.log(i / o.i);
/** LED 한 줄(ser 개 + 저항)에 전압 v 를 걸었을 때 흐르는 전류 */
export function stringI(o, v, r = o.r) {
  const f = (i) => o.ser * ledV(o, i) + i * r - v;
  let a = Math.log(1e-12), b = Math.log(o.i * 50);
  if (f(Math.exp(b)) < 0) return Math.exp(b);
  if (f(Math.exp(a)) > 0) return 0;
  for (let k = 0; k < 60; k++) { const m = (a + b) / 2; if (f(Math.exp(m)) > 0) b = m; else a = m; }
  return Math.exp((a + b) / 2);
}
/** 묶음 하나가 전원 전압 v 에서 쓰는 전류와 하는 일. lv: 켠 세기 0~1, w: 모터 빠르기(정격 = 1). null 이면 자리 잡은 뒤 */
function draw(o, v, lv, w, off) {
  if (!o.ready || !(lv > 0) || off) return { i: 0, on: false, lv: 0 };
  if (o.role === 'led') {
    if (o.how === 'cc') { if (v < 2.2) return { i: 0, on: false, lv }; const p = o.n * ledV(o, o.aim) * o.aim * lv; return { i: p / DRIVER / v, on: true, lv, one: o.aim, light: (o.aim / o.i) * lv, w: p, loss: p / DRIVER - p }; }
    const one = stringI(o, v), k = o.n / o.ser; // 마지막 줄이 짧아도 평균으로 본다
    return { i: one * k * lv, on: one > o.i * 0.02, lv, one, light: (one / o.i) * lv, w: o.n * ledV(o, Math.max(one, 1e-12)) * one * lv, loss: one * one * o.r * k * lv };
  }
  if (o.role === 'motor') {
    // 도는 데 드는 전류: 빨라질수록 공기와 마찰이 커진다 (정격에서 i, 막 움직일 때 그 40%)
    const ve = v * lv, k = o.i * o.rm, run = ve > 0.4 * k + 1e-9, top = run ? (Math.sqrt(o.e0 ** 2 + 2.4 * k * (ve - 0.4 * k)) - o.e0) / (1.2 * k) : 0, s = w ?? top, i = w === null && !run ? ve / o.rm : Math.max(0, (ve - o.e0 * s) / o.rm);
    return { i: i * lv * o.n, on: true, lv, one: i, speed: s, stuck: !run, w: ve * i * o.n };
  }
  if (o.role === 'heater') return { i: (v / o.rh) * lv * o.n, on: true, lv, one: v / o.rh, light: (v / o.v) ** 2 * lv, w: (v * v * lv * o.n) / o.rh };
  if (o.role === 'speaker') { const p = o.v * o.i * lv * o.n; return !o.amp ? { i: (v / o.v) * o.i * lv * o.n, on: true, lv, w: (v * v * o.i * lv * o.n) / o.v } : { i: p / AMP / v, on: true, lv, w: p, loss: p / AMP - p }; }
  const got = o.reg ? Math.min(o.v, v - DROP) : v;
  return { i: o.i * lv * o.n, on: true, lv, got, weak: got < o.vlo - 1e-9, w: got * o.i * lv * o.n, loss: (v - got) * o.i * lv * o.n };
}
/** 잔량(%) → 전지 전압 */
export function emfOf(src, soc) {
  if (src.kind !== 'battery') return src.v;
  if (src.li) return Math.min(src.vmax, ocv(soc) * src.cells);
  const pts = [[0, src.vmin / src.v], [5, 0.8], [10, 0.87], [20, 0.92], [50, 0.97], [90, 1], [100, Math.max(1, src.vmax / src.v)]], s = Math.min(100, Math.max(0, soc)), k = Math.max(1, pts.findIndex((p) => s <= p[0]));
  const [a, va] = pts[k - 1], [b, vb] = pts[k];
  return src.v * (va + ((vb - va) * (s - a)) / (b - a));
}
/**
 * 전원 전압을 푼다: 부하 전류 때문에 내려간 전압에서 다시 전류를 구해 맞아떨어지는 점
 * @param lv { [묶음]: 0~1 } · w { [묶음]: 모터 빠르기 } 없으면 자리 잡은 뒤 · off 꺼진(전압 부족) 모듈
 */
export function solve(plan, { lv = {}, soc = 100, w = null, off = null } = {}) {
  const src = plan.src;
  if (!src?.ok) return { v: 0, i: 0, outs: {}, e: 0 };
  const e = emfOf(src, soc), idle = plan.idle, outsAt = (v) => plan.outs.map((o) => draw(o, v, (lv[o.id] || 0) * o.duty, w ? w[o.id] || 0 : null, off?.has(o.id))), sum = (v) => outsAt(v).reduce((a, d) => a + d.i, idle), f = (v) => e - src.r * sum(v) - v;
  let hi = e, lo = 0;
  if (src.r > 0) {
    const N = 40; // 드라이버는 전압이 내려가면 전류가 늘어 답이 둘일 수 있다. 높은 쪽을 찾는다
    for (let k = 1; k <= N; k++) { const v = e * (1 - k / N); if (f(v) >= 0) { lo = v; break; } hi = v; }
    for (let k = 0; k < 45; k++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
  } else lo = hi;
  const v = (lo + hi) / 2, list = outsAt(v), i = list.reduce((a, d) => a + d.i, idle);
  return { v, i, e, idle, outs: Object.fromEntries(plan.outs.map((o, k) => [o.id, list[k]])) };
}
export const allOn = (plan) => Object.fromEntries(plan.outs.filter((o) => o.ready).map((o) => [o.id, 1]));
/** 버튼과 상관없이 늘 켜져 있는 것 */
export const alwaysOn = (plan) => Object.fromEntries(plan.outs.filter((o) => o.ready && !o.sw).map((o) => [o.id, 1]));

/** 켠 채로 두면 배터리가 얼마나 가나 { h, end: 'empty'|'low', i: 평균 전류(A), half: LED 가 절반 밝기가 되는 잔량 } */
export function lifeOf(plan, lv, from = 100) {
  const src = plan.src;
  if (src?.kind !== 'battery' || !src.ok) return null;
  let h = 0, q = 0, end = 'empty', half = null;
  const led = plan.outs.find((o) => o.role === 'led' && lv[o.id]), top = led && solve(plan, { lv, soc: 100 }).outs[led.id].light;
  for (let s = from; s > 0; s -= 2) {
    const r = solve(plan, { lv, soc: s - 1 });
    if (r.v < src.vmin) { end = 'low'; break; }
    if (led && half === null && r.outs[led.id].light < Math.min(1, top) * 0.5) half = s;
    const dq = src.cap * 0.02 * USABLE;
    h += dq / Math.max(r.i, 1e-9); q += dq;
  }
  return { h, end, half, i: h > 0 ? q / h : solve(plan, { lv, soc: 100 }).i };
}
/** 하루 use 분 쓸 때 며칠 가나, 켜지 않고 두면 며칠 가나 */
export function daysOf(plan, lv = allOn(plan)) {
  const on = lifeOf(plan, lv), rest = lifeOf(plan, alwaysOn(plan));
  if (!on || !rest) return null;
  const cap = plan.src.cap * USABLE, h = plan.use / 60;
  return { days: cap / Math.max(1e-12, on.i * h + rest.i * (24 - h)), rest: cap / Math.max(1e-12, rest.i) / 24, restI: rest.i };
}

// ── 발열
const areaOf = (b) => { const [x, y, z] = [b[3] - b[0], b[4] - b[1], b[5] - b[2]].map((v) => Math.max(0.2, v) / 1000); return 2 * (x * y + y * z + z * x); };
const seals = new WeakMap(); // 자리가 바뀌지 않으면 다시 세지 않는다 (매 순간 부른다)
/** 전기 부품이 안에 든 부품(케이스)이 있나 */
export function housed(plan, boxes) {
  const was = seals.get(plan);
  if (was?.boxes === boxes) return was.in;
  const now = inside(plan, boxes);
  seals.set(plan, { boxes, in: now });
  return now;
}
function inside(plan, boxes) {
  const live = plan.asm.items.filter((i) => plan.info.get(i.id).role !== 'none' && boxes.get(i.id));
  return plan.asm.items.some((c) => { const b = boxes.get(c.id); return b && plan.info.get(c.id).role === 'none' && live.some((i) => { const a = boxes.get(i.id), m = [0, 1, 2].map((k) => (a[k] + a[k + 3]) / 2); return m.every((v, k) => v > b[k] && v < b[k + 3]); }); });
}
/** 속을 가리는 큰 부품(케이스, 뚜껑). 작동을 볼 때 비쳐 보이게 한다. 나사나 버튼 머리는 넣지 않는다 */
export function shellsOf(plan, boxes) {
  if (!housed(plan, boxes)) return [];
  const span = (b) => Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]), top = Math.max(...[...boxes.values()].map(span));
  return plan.asm.items.filter((i) => boxes.get(i.id) && plan.info.get(i.id).role === 'none' && span(boxes.get(i.id)) > top * 0.4).map((i) => i.id);
}
/**
 * 지금 상태로 오래 두었을 때 주변보다 얼마나 뜨거워지나 (°C)
 * 부품 → (붙은 기판) → 케이스 안 공기 → 케이스 겉면 → 바깥 공기. 열이 빠지는 넓이는 부품을 감싸는 상자로 어림한다
 * @returns { total: 안에서 나는 열(W), surf, air, items: { [id]: { w, own, base } } }  부품 온도 = 주변 + air + base + own
 */
export function heatOf(plan, sol, boxes) {
  const q = new Map(), put = (id, w) => { if (id && w > 0) q.set(id, (q.get(id) || 0) + w); }, item = (id) => plan.byId.get(id);
  const carrier = (id) => { const p = item(id)?.parent; return p && boxes.get(p) && plan.info.get(p)?.role !== 'none' ? p : null; };
  let loose = 0;
  const lose = (id, w) => { const c = carrier(id) || plan.boards[0]; if (c) put(c, w); else loose += w; }; // 저항·드라이버는 기판에 있다고 본다
  for (const o of plan.outs) {
    const d = sol.outs[o.id];
    if (!d?.on) continue;
    const share = o.role === 'led' ? 0.7 : 1; // LED 는 들어간 전기의 30% 쯤이 빛이 된다. 나머지는 모두 열로 본다
    for (const id of o.items) { put(id, (d.w * share) / o.n); if (d.loss) lose(id, d.loss / o.n); }
  }
  if (plan.src?.id) put(plan.src.id, sol.i * sol.i * plan.src.r);
  const total = [...q.values()].reduce((a, w) => a + w, loose), whole = [...boxes.values()].reduce((a, b) => (a ? a.map((v, k) => (k < 3 ? Math.min(v, b[k]) : Math.max(v, b[k]))) : b), null);
  const shut = plan.shut ?? housed(plan, boxes), area = whole ? areaOf(whole) : 1, surf = shut ? total / (H_OUT * area) : 0, air = shut ? surf + total / (H_IN * area) : 0;
  const film = (id) => { const a = areaOf(boxes.get(id)); return 1 / (H_PART * Math.min(2.2, Math.max(1, (0.05 / Math.sqrt(a / 6)) ** 0.25)) * a); }, // 작은 부품일수록 같은 넓이로 열을 더 잘 내보낸다
    wired = (id) => 1 / (1 / film(id) + G_WIRE), items = {}, load = new Map();
  for (const [id, w] of q) { const c = carrier(id); load.set(id, (load.get(id) || 0) + (c ? 0 : w)); if (c) load.set(c, (load.get(c) || 0) + w); }
  for (const id of new Set([...q.keys(), ...load.keys()])) {
    if (!boxes.get(id)) continue;
    const w = q.get(id) || 0, c = carrier(id);
    if (!c) { items[id] = { w, own: (load.get(id) || 0) * wired(id), base: 0 }; continue; }
    const base = (load.get(c) || 0) * film(c), spread = Math.max(0, 1 / (H_PART * 2 * Math.PI * 0.02 ** 2) - film(c)), self = film(id), via = R_MOUNT + spread; // 열은 기판에서 반지름 2 cm 쯤 퍼진다
    items[id] = { w, own: w * ((self * via) / (self + via)), base };
  }
  return { total, surf, air, shut, items };
}
export const limitOf = (plan, id) => { const e = plan.info.get(id); return e?.vals.t_max?.v ?? LIMITS[e?.role] ?? null; };

// ── 켜 보기
const TAU = { own: 20, base: 120, air: 600 }; // 데워지는 데 걸리는 시간(초)
export const createRun = (plan, { soc = 100 } = {}) => ({ t: 0, soc, step: {}, press: {}, latch: {}, w: {}, turn: {}, off: new Set(), rise: { items: {}, air: 0, surf: 0 }, dead: false, peak: { i: 0, v: Infinity }, sol: solve(plan, { lv: {}, soc }), heat: null });
/** 지금 켜져 있는 세기 */
export function levels(plan, s) {
  const lv = {};
  for (const o of plan.outs) {
    if (!o.ready || s.dead) { lv[o.id] = 0; continue; }
    if (!o.sw) { lv[o.id] = 1; continue; }
    const sw = plan.sws.find((x) => x.id === o.sw), closed = sw.latch ? !!s.latch[sw.id] : !!s.press[sw.id];
    lv[o.id] = plan.via === 'wire' || sw.latch || o.act === 'hold' ? (closed ? 1 : 0) : o.act === 'steps' ? STEPS[s.step[o.id] || 0] : s.step[o.id] ? 1 : 0;
  }
  return lv;
}
/** 버튼 누르기·떼기. 같은 버튼에 이은 묶음은 함께 바뀐다 */
export function press(plan, s, id, down) {
  const sw = plan.sws.find((x) => x.id === id);
  if (!sw || !!s.press[id] === down) return;
  s.press[id] = down;
  if (!down) return;
  if (sw.latch) { s.latch[id] = !s.latch[id]; return; }
  const mine = plan.outs.filter((o) => o.sw === id && o.act !== 'hold'), any = mine.some((o) => s.step[o.id]);
  for (const o of mine) s.step[o.id] = o.act === 'steps' ? ((s.step[o.id] || 0) + 1) % STEPS.length : any ? 0 : 1;
}
/** 시간을 dt 초 보낸다. fast: 배터리와 온도만 빨리 감는 배수 */
export function step(plan, s, dt, { fast = 1, boxes = null } = {}) {
  s.t += dt * fast;
  const lv = levels(plan, s);
  s.sol = solve(plan, { lv, soc: s.soc, w: s.w, off: s.off });
  // 전압이 모자라면 모듈이 꺼지고, 넉넉해지면 다시 켜진다
  let flip = false;
  for (const o of plan.outs) if (o.role === 'module' && lv[o.id]) {
    const got = o.reg ? Math.min(o.v, s.sol.v - DROP) : s.sol.v;
    if (!s.off.has(o.id) && got < o.vlo) { s.off.add(o.id); flip = true; } else if (s.off.has(o.id) && got > o.vlo * 1.03) { s.off.delete(o.id); flip = true; }
  }
  if (flip) s.sol = solve(plan, { lv, soc: s.soc, w: s.w, off: s.off });
  s.lv = lv;
  for (const o of plan.outs) if (o.role === 'motor') { // 멈춰 있다가 약 0.15초에 걸쳐 빨라진다. 그동안 큰 전류가 흐른다
    const to = lv[o.id] ? draw(o, s.sol.v || s.sol.e || 0, lv[o.id] * o.duty, null).speed || 0 : 0;
    s.w[o.id] = (s.w[o.id] || 0) + (to - (s.w[o.id] || 0)) * (1 - Math.exp(-dt / (to ? 0.15 : 0.5)));
    s.turn[o.id] = ((s.turn[o.id] || 0) + s.w[o.id] * dt * 540) % 360; // 실제로는 너무 빨라 보이지 않으므로 1초에 한 바퀴 반으로 보인다
  }
  if (s.sol.i > s.peak.i) s.peak.i = s.sol.i;
  if (s.sol.v && s.sol.v < s.peak.v) s.peak.v = s.sol.v;
  if (plan.src?.kind === 'battery' && plan.src.ok && !s.dead) {
    s.soc = Math.max(0, s.soc - (s.sol.i * dt * fast * 100) / (plan.src.cap * 3600 * USABLE));
    if (s.soc <= 0 || emfOf(plan.src, s.soc) < plan.src.vmin) s.dead = true;
  }
  if (boxes) {
    s.heat = heatOf(plan, s.sol, boxes);
    const near = (a, b, tau) => a + (b - a) * (1 - Math.exp((-dt * fast) / tau));
    s.rise.air = near(s.rise.air, s.heat.air, TAU.air); s.rise.surf = near(s.rise.surf, s.heat.surf, TAU.air);
    for (const id of new Set([...Object.keys(s.rise.items), ...Object.keys(s.heat.items)])) { const c = s.rise.items[id] || { own: 0, base: 0 }, h = s.heat.items[id] || { own: 0, base: 0 }; s.rise.items[id] = { own: near(c.own, h.own, TAU.own), base: near(c.base, h.base, TAU.base) }; }
  }
  return s;
}
export const tempOf = (plan, s, id) => { const r = s.rise.items[id]; return plan.amb + s.rise.air + (r ? r.own + r.base : 0); };

// ── 문제 찾기
const f1 = (v) => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('ko-KR');
const mA = (a) => (a >= 1 ? `${(Math.round(a * 100) / 100).toLocaleString('ko-KR')} A` : a * 1000 < 1 ? `${Math.round(a * 1e5) / 100} mA` : `${f1(a * 1000)} mA`), vt = (v) => `${Math.round(v * 100) / 100} V`;
export { mA as ampText, vt as voltText };
/**
 * 켜 보지 않고도 알 수 있는 문제. 꽉 찼을 때와 거의 닳았을 때, 모터가 막 돌기 시작할 때를 모두 본다
 * @returns [{ key, level: 'bad'|'warn'|'info', ids, title, text, fix?: { label, out?, set?, run? } }]
 */
export function liveIssues(plan, boxes) {
  const out = [], push = (key, level, ids, title, body, fix) => out.push({ key, level, ids: ids.filter(Boolean), title, text: body, ...(fix ? { fix } : {}) });
  const { src, asm } = plan, name = (id) => asm.items.find((i) => i.id === id)?.name || '';
  for (const o of plan.outs) if (!o.ready) push(`need${o.id}`, 'bad', o.items, o.name, `${o.elec.missing.map((k) => ({ v_typ: '전압', i_typ: '전류', power: '전력' })[k] || k).join(', ')} 값이 있어야 켜 볼 수 있습니다.`);
  if (!plan.outs.length) { push('none', 'info', [], '켜 볼 부품이 없습니다', 'LED, 모터, 스피커, 모듈을 넣거나, 올린 STEP 부품을 눌러 무엇인지 알려 주세요.'); return out; }
  if (!src) { push('src', 'bad', [], '전원이 없습니다', '배터리나 USB 단자를 넣거나, 아래 전원에서 어댑터를 고르세요.', { label: '5 V 어댑터로 보기', run: { src: 'adapter', dc_v: 5, dc_a: 1 } }); return out; }
  if (!src.ok) { push('srcval', 'bad', [src.id], src.name, src.kind === 'battery' ? '배터리의 전압과 용량이 있어야 합니다.' : '전원 단자의 전압과 최대 전류가 있어야 합니다.'); return out; }
  const ready = plan.outs.filter((o) => o.ready), batt = src.kind === 'battery', on = allOn(plan), full = solve(plan, { lv: on, soc: 100 }), low = solve(plan, { lv: on, soc: batt ? 20 : 100 });
  const still = Object.fromEntries(ready.filter((o) => o.role === 'motor').map((o) => [o.id, 0])), start = solve(plan, { lv: on, soc: batt ? 50 : 100, w: still });

  if (!plan.sws.length && ready.some((o) => o.role !== 'module')) push('nosw', 'info', [], '버튼이 없습니다', '전원을 이으면 모두 켜져 있는 것으로 봅니다.');
  for (const o of ready) {
    if (o.role === 'led') {
      const one = solve(plan, { lv: { [o.id]: 1 }, soc: 100 }).outs[o.id], weak = solve(plan, { lv: { [o.id]: 1 }, soc: batt ? 20 : 100 }).outs[o.id], need = o.ser * o.v, cc = { label: '드라이버로 바꾸기', out: o.id, set: { how: 'cc' } };
      if (o.how !== 'cc' && need > src.v - 0.05 && one.light < 0.5) push(`vf${o.id}`, 'bad', o.items, o.name, `LED에 ${vt(need)}가 필요한데 전원은 ${vt(src.v)}입니다. 전압을 올려 주는 LED 드라이버가 필요합니다.`, cc);
      else if (o.how !== 'cc' && one.one > (o.imax || o.i * 1.5) * 1.005) push(`imax${o.id}`, 'bad', o.items, o.name, `${batt ? '배터리가 꽉 찼을 때 ' : ''}LED 하나에 ${mA(one.one)}가 흘러 ${o.imax ? `최대 ${mA(o.imax)}` : `정격 ${mA(o.i)}의 1.5배`}를 넘습니다.`, o.rAuto ? { label: `저항 ${f1(o.rAuto)} Ω으로`, out: o.id, set: { how: 'r', r: o.rAuto } } : cc);
      else if (batt && o.how !== 'cc' && weak.light < Math.min(1, one.light) * 0.6) push(`dim${o.id}`, 'warn', o.items, o.name, `배터리가 20% 남으면 밝기가 처음의 ${Math.round((weak.light / Math.max(1e-6, Math.min(1, one.light))) * 100)}%로 줄어듭니다. 끝까지 같은 밝기가 필요하면 LED 드라이버를 쓰세요.`, cc);
      if (o.how === 'cc' && o.imax && o.aim > o.imax * 1.001) push(`aim${o.id}`, 'bad', o.items, o.name, `정한 전류 ${mA(o.aim)}가 최대 ${mA(o.imax)}를 넘습니다.`, { label: `${mA(o.i)}로`, out: o.id, set: { ma: o.i * 1000 } });
      if (o.ser > 1 && o.n % o.ser) push(`ser${o.id}`, 'warn', o.items, o.name, `${o.n}개를 ${o.ser}개씩 이으면 남는 줄이 생겨 밝기가 고르지 않습니다.`);
    }
    if (o.role === 'motor') {
      const top = src.vmax * o.duty, lim = o.vhi ?? o.v * 1.15;
      if (top > lim * 1.005) push(`vm${o.id}`, 'warn', o.items, o.name, `${batt ? '배터리가 꽉 차면 ' : ''}모터에 ${vt(top)}가 걸려 ${o.vhi ? `최대 ${vt(o.vhi)}` : `정격 ${vt(o.v)}`}를 넘습니다. 수명이 줄고 뜨거워집니다.`, { label: `세기 ${Math.floor((lim / src.vmax) * 20) * 5}%로`, out: o.id, set: { duty: Math.max(5, Math.floor((lim / src.vmax) * 20) * 5) } });
      if (low.outs[o.id].stuck || full.outs[o.id].stuck) push(`stuck${o.id}`, 'bad', o.items, o.name, '전압이 모자라 모터가 돌기 시작하지 못합니다.');
    }
    if (o.role === 'heater' && Math.abs(src.v / o.v - 1) > 0.15) push(`vh${o.id}`, 'warn', o.items, o.name, `정격 ${vt(o.v)}인데 전원이 ${vt(src.v)}라 열이 정격의 ${Math.round((src.v / o.v) ** 2 * 100)}%로 납니다.`);
    if (o.role === 'module') {
      const lim = o.vhi ?? o.v * 1.1;
      if (!o.reg && src.vmax > lim * 1.005) push(`vx${o.id}`, 'bad', o.items, o.name, `전원이 ${vt(src.vmax)}까지 올라가 이 부품의 최대 ${vt(lim)}를 넘습니다. 전압을 낮춰 주는 회로가 필요합니다.`);
      else if (o.reg) push(`reg${o.id}`, 'info', o.items, o.name, `기판에 ${vt(o.v)} 전압 조정기가 있어야 합니다. 있는 것으로 보고 계산했습니다.`);
      if (low.outs[o.id].weak) push(`weak${o.id}`, 'bad', o.items, o.name, `${batt ? '배터리가 20% 남은 채 모두 켜면 ' : '모두 켜면 '}${vt(low.outs[o.id].got)}까지 내려가 꺼질 수 있습니다 (최소 ${vt(o.vlo)}).`);
      else if (start.outs[o.id].weak) push(`dip${o.id}`, 'bad', o.items, o.name, `모터가 돌기 시작할 때 전압이 ${vt(start.outs[o.id].got)}까지 내려가 잠깐 꺼질 수 있습니다 (최소 ${vt(o.vlo)}).`);
    }
  }
  // 버튼
  for (const s of plan.sws) {
    const mine = ready.filter((o) => o.sw === s.id);
    if (!mine.length) { push(`swfree${s.id}`, 'info', [s.id], s.name, '이 버튼으로 켜는 것이 없습니다.'); continue; }
    if (plan.via === 'wire' && s.imax) { const i = solve(plan, { lv: Object.fromEntries(mine.map((o) => [o.id, 1])), soc: 100, w: still }).i; if (i > s.imax * 1.005) push(`swi${s.id}`, 'bad', [s.id], s.name, `버튼으로 ${mA(i)}가 바로 흐릅니다. 이 버튼은 ${mA(s.imax)}까지 버팁니다. 기판의 트랜지스터로 켜야 합니다.`, { label: '기판이 켜는 것으로', run: { via: 'board' } }); }
    if (plan.via === 'wire' && !s.latch && mine.some((o) => o.act !== 'hold')) push(`swh${s.id}`, 'info', [s.id], s.name, '누르는 동안만 켜집니다. 한 번 눌러 켜 두려면 기판(조작 회로)이나 눌러서 유지되는 스위치가 필요합니다.', { label: '기판이 켜는 것으로', run: { via: 'board' } });
  }
  // 전원
  const most = Math.max(full.i, low.i), what = batt ? '배터리가 계속 낼 수 있는' : '전원이 낼 수 있는';
  if (src.imax && most > src.imax * 1.005) push('imax', 'bad', [src.id], src.name, `모두 켜면 ${mA(most)}를 써서 ${what} ${mA(src.imax)}를 넘습니다.`);
  else if (src.imax && start.i > src.imax * 1.5) push('ipeak', 'warn', [src.id], src.name, `모터가 돌기 시작할 때 잠깐 ${mA(start.i)}가 흐릅니다 (${what} ${mA(src.imax)}).`);
  if (batt && low.v < src.vmin && low.i <= src.imax * 1.005) push('sag', 'warn', [src.id], src.name, `배터리가 20% 남은 채 모두 켜면 전압이 ${vt(low.v)}까지 내려가 보호 회로가 끊을 수 있습니다.`);
  if (batt) {
    const d = daysOf(plan);
    if (d && d.rest < 30) push('rest', 'warn', [src.id], '꺼 두어도 배터리가 닳습니다', `켜지 않아도 ${mA(d.restI)}가 계속 흘러 ${d.rest < 1 ? `${Math.max(1, Math.round(d.rest * 24))}시간` : `${Math.round(d.rest)}일`} 만에 다 닳습니다.${ready.some((o) => !o.sw) ? ' 쓰지 않을 때 끄는 방법이 필요합니다.' : ''}`);
  }
  // 발열: 모두 켠 채 오래 두었을 때
  if (boxes?.size) {
    const h = heatOf(plan, full, boxes);
    for (const [id, t] of Object.entries(h.items)) { const max = limitOf(plan, id), at = plan.amb + h.air + t.own + t.base; if (max && at > max) push(`hot${id}`, 'bad', [id], name(id), `모두 켠 채 두면 약 ${Math.round(at)} °C로 한계 ${max} °C를 넘습니다.`); }
    if (h.shut && plan.amb + h.surf > TOUCH_MAX) push('touch', 'bad', [], '손에 뜨겁습니다', `케이스 겉이 평균 약 ${Math.round(plan.amb + h.surf)} °C까지 올라갑니다. 계속 쥐는 플라스틱은 ${TOUCH_MAX} °C 아래가 흔한 기준입니다. 안에서 나는 열은 ${f1(h.total)} W입니다.`);
  }
  if (batt && plan.info.get(src.id)?.vals.capacity?.from === 'est') push('cap', 'info', [src.id], src.name, `용량을 크기로 어림해 ${f1(src.cap * 1000)} mAh로 보았습니다. 쓸 배터리가 정해지면 눌러서 용량을 넣으세요.`);
  // 확인하지 않은 값
  const loose = [...plan.info.entries()].filter(([, e]) => e.role !== 'none' && ROLES[e.role].need.some((k) => e.vals[k] && !e.vals[k].ok)).map(([id]) => id);
  if (loose.length) push('loose', 'warn', loose, `확인하지 않은 값 ${loose.length}개`, '데이터시트에서 읽기만 하고 아직 확인하지 않은 전기값으로 계산했습니다.');
  const rank = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
export const glowOf = (o) => LIGHTS[o.light]?.rgb || LIGHTS.white.rgb;
/** 온도 → 색 [r, g, b]: 25 °C 회색빛 파랑 → 45 °C 노랑 → 85 °C 빨강 */
export function heatRgb(t) {
  const pts = [[20, [120, 150, 190]], [32, [120, 190, 170]], [45, [240, 210, 90]], [60, [245, 150, 50]], [85, [215, 45, 40]]], k = pts.findIndex((p) => t <= p[0]);
  if (k === 0) return pts[0][1];
  if (k < 0) return pts[pts.length - 1][1];
  const [a, ca] = pts[k - 1], [b, cb] = pts[k];
  return ca.map((v, i) => Math.round(v + ((cb[i] - v) * (t - a)) / (b - a)));
}
/** 시간(시) → 읽기 쉬운 말 */
export function spanText(h) {
  if (!Number.isFinite(h)) return '아주 오래';
  if (h < 1 / 60) return `${Math.round(h * 3600)}초`;
  if (h < 1) return `${Math.round(h * 60)}분`;
  if (h < 48) { const m = Math.round(h * 60); return m >= 600 ? `${Math.round(h)}시간` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`; }
  if (h < 24 * 60) return `${Math.round(h / 24)}일`;
  return h < 24 * 365 * 2 ? `${Math.round(h / 24 / 30.4)}개월` : `${Math.min(10, Math.round(h / 24 / 365))}년${h > 24 * 365 * 10 ? ' 넘게' : ''}`;
}
