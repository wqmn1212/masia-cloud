// 제품 맞춤 작동 시뮬레이터 실행기: AI 가 만든 spec(상태·입력·규칙·시나리오)을 제품과 상관없이 그대로 돌린다.
// 시간은 시뮬레이션 초(s.t)와 시계(s.clock: 주 시작부터 초, 0=일요일 0시)로 따로 센다.
const DAY = 86400;
export const GESTURES = { tap: '짧게', double: '두 번', long: '길게', press: '누름', release: '뗌' };
export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
export const hhmm = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return ((h || 0) * 60 + (m || 0)) % 1440; };
export const clockText = (sec) => { const m = Math.floor(((sec % DAY) + DAY) % DAY / 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const weekdayOf = (sec) => Math.floor((((sec % (7 * DAY)) + 7 * DAY) % (7 * DAY)) / DAY);

function coerce(raw, v) {
  if (!v) return Number.isFinite(Number(raw)) ? Number(raw) : raw;
  if (v.type === 'bool') return raw === true || String(raw).toLowerCase() === 'true' || raw === '1';
  if (v.type === 'enum') return v.options.includes(raw) ? raw : v.options[0];
  const n = Number(raw);
  return clamp(Number.isFinite(n) ? n : 0, v);
}
const clamp = (n, v) => Math.min(v.max ?? Infinity, Math.max(v.min ?? -Infinity, n));
const varOf = (s, id) => s.varMap[id];
export const valueOf = (s, id) => (id === '$clock_min' ? Math.floor((((s.clock % DAY) + DAY) % DAY) / 60) : id === '$weekday' ? weekdayOf(s.clock) : s.vars[id]);

function log(s, text, kind = 'rule') {
  s.log.unshift({ t: s.t, clock: s.spec.clock?.enabled ? `${WEEKDAYS[weekdayOf(s.clock)]} ${clockText(s.clock)}` : null, text, kind });
  if (s.log.length > 200) s.log.length = 200;
}

function holds(s, c) {
  const v = varOf(s, c.var);
  const a = valueOf(s, c.var);
  const b = coerce(c.value, v);
  switch (c.op) {
    case 'ne': return a !== b;
    case 'gt': return a > b;
    case 'gte': return a >= b;
    case 'lt': return a < b;
    case 'lte': return a <= b;
    default: return a === b;
  }
}

function setVar(s, id, value, changed) {
  if (s.vars[id] === value) return;
  s.vars[id] = value;
  changed.add(id);
}

function apply(s, a, changed) {
  const v = varOf(s, a.var);
  const cur = s.vars[a.var];
  if (a.type === 'set') { delete s.ramps[a.var]; setVar(s, a.var, coerce(a.value, v), changed); }
  else if (a.type === 'add') { if (v.type !== 'number') return; delete s.ramps[a.var]; setVar(s, a.var, clamp(Number(cur) + Number(a.value || 0), v), changed); }
  else if (a.type === 'toggle') setVar(s, a.var, !cur, changed);
  else if (a.type === 'cycle') {
    if (v.type === 'enum') setVar(s, a.var, v.options[(v.options.indexOf(cur) + 1) % v.options.length], changed);
    else if (v.type === 'bool') setVar(s, a.var, !cur, changed);
    else { const next = Number(cur) + (v.step || 1); setVar(s, a.var, next > (v.max ?? Infinity) ? (v.min ?? 0) : next, changed); }
  } else if (a.type === 'ramp') {
    const to = coerce(a.value, v);
    if (!(a.sec > 0)) setVar(s, a.var, to, changed);
    else s.ramps[a.var] = { from: Number(cur) || 0, to: Number(to), t0: s.t, dur: a.sec };
  } else if (a.type === 'stop_ramp') delete s.ramps[a.var];
  else if (a.type === 'start_timer') s.timers[a.timer] = s.t + Math.max(Number(a.sec) || 0, 0);
  else if (a.type === 'stop_timer') delete s.timers[a.timer];
  else if (a.type === 'log') log(s, a.text);
}

/** 조건을 먼저 모두 따진 뒤(같은 입력의 켜기·끄기 규칙이 연달아 걸리지 않게) 맞은 규칙을 순서대로 실행한다 */
function fire(s, match, depth = 0) {
  if (depth > 12) return;
  const hits = s.spec.rules.filter((r) => match(r.trigger) && r.conditions.every((c) => holds(s, c)));
  const changed = new Set();
  for (const r of hits) {
    r.actions.forEach((a) => apply(s, a, changed));
    if (r.label) log(s, r.label);
  }
  changed.forEach((id) => fire(s, (t) => t.type === 'change' && t.var === id, depth + 1));
  return hits.length;
}

export function createRun(spec, { weekday = new Date().getDay(), start } = {}) {
  const varMap = Object.fromEntries(spec.vars.map((v) => [v.id, v]));
  const s = { spec, varMap, t: 0, clock: weekday * DAY + hhmm(start || spec.clock?.start || '21:00') * 60, vars: {}, timers: {}, ramps: {}, log: [] };
  spec.vars.forEach((v) => { s.vars[v.id] = coerce(v.initial, v); });
  fire(s, (t) => t.type === 'start');
  return s;
}

export function press(s, input, gesture) {
  log(s, `${input.label} ${GESTURES[gesture] || gesture}`, 'input');
  if (!fire(s, (t) => t.type === 'input' && t.input === input.id && t.gesture === gesture) && gesture !== 'press' && gesture !== 'release') log(s, '반응 없음 (이 상태에서 정해진 동작이 없습니다)', 'none');
}

export function setSwitch(s, input, on) {
  const changed = new Set();
  setVar(s, input.var, !!on, changed);
  log(s, `${input.label}: ${on ? '켬' : '끔'}`, 'input');
  changed.forEach((id) => fire(s, (t) => t.type === 'change' && t.var === id));
}

export function setValue(s, id, raw) {
  const changed = new Set();
  setVar(s, id, coerce(raw, varOf(s, id)), changed);
  changed.forEach((x) => fire(s, (t) => t.type === 'change' && t.var === x));
}

export function setClock(s, time, weekday = weekdayOf(s.clock)) {
  s.clock = weekday * DAY + hhmm(time) * 60;
  log(s, `시각을 ${WEEKDAYS[weekday]} ${time} 로 맞춤`, 'input');
}

/** dt 시뮬레이션 초만큼 진행: 서서히 바뀌는 값, 타이머, 시계 규칙 */
export function tick(s, dt) {
  let left = dt;
  while (left > 0) {
    const due = Object.values(s.timers).filter((t) => t > s.t);
    const step = Math.min(left, 30, ...due.map((t) => t - s.t));
    const prev = s.clock;
    s.t += step; s.clock += step; left -= step;
    const changed = new Set();
    for (const [id, r] of Object.entries(s.ramps)) {
      const k = Math.min((s.t - r.t0) / r.dur, 1);
      const v = varOf(s, id);
      const val = r.from + (r.to - r.from) * k;
      setVar(s, id, v?.step ? Math.round(val / v.step) * v.step : Math.round(val * 100) / 100, changed);
      if (k >= 1) delete s.ramps[id];
    }
    changed.forEach((id) => fire(s, (t) => t.type === 'change' && t.var === id));
    for (const [id, at] of Object.entries(s.timers)) {
      if (at <= s.t + 1e-9) { delete s.timers[id]; fire(s, (t) => t.type === 'timer' && t.timer === id); }
    }
    if (s.spec.clock?.enabled) {
      const day0 = Math.floor(prev / DAY) * DAY;
      fire(s, (t) => t.type === 'clock' && [0, DAY].some((d) => {
        const at = day0 + d + hhmm(t.time) * 60;
        return at > prev && at <= s.clock && (!t.days?.length || t.days.includes(weekdayOf(at)));
      }));
    }
  }
}

/** 입력마다 규칙에 쓰인 제스처 (두 번 누르기가 없으면 짧게 누르기를 기다리지 않는다) */
export const gesturesOf = (spec, inputId) => new Set(spec.rules.filter((r) => r.trigger.type === 'input' && r.trigger.input === inputId).map((r) => r.trigger.gesture));

/** 표시용 값 */
export function display(s, id) {
  if (id === '$clock') return clockText(s.clock);
  const v = varOf(s, id);
  const x = valueOf(s, id);
  if (v?.type === 'bool') return x ? '켜짐' : '꺼짐';
  return `${typeof x === 'number' ? Math.round(x * 100) / 100 : x ?? '-'}${v?.unit ? ` ${v.unit}` : ''}`;
}