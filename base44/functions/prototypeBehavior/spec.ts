// 제품 맞춤 작동 시뮬레이터 spec: AI 응답 형식(SCHEMA)과 정리(normalizeSpec)
const S = { type: 'string' };
const N = { type: 'number' };
const B = { type: 'boolean' };
const list = (items) => ({ type: 'array', items });
const obj = (properties) => ({ type: 'object', properties });

// 응답 형식은 겉모양만 정한다 (세부 필드까지 정하면 AI 쪽 문법이 너무 커져 거절된다). 세부 형식은 FORMAT 문장으로 알려 주고 normalizeSpec 이 검사한다
// 빈 객체 형식은 AI 가 {} 로 채우므로, 정의 전체를 JSON 문자열(spec_json) 하나로 받는다
export const SCHEMA = obj({ spec_json: S });
export function parseSpecJson(text: string) {
  const t = String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t); } catch { return null; }
}

export const FORMAT = `응답: spec_json 에 아래 형식의 JSON 객체 하나를 문자열로 넣는다. 최상위 키: title, analysis{product_summary, functions[], open_questions[], assumptions[]}, clock{enabled, start}, vars[], inputs[], rules[], outputs[], scenarios[], issues[]
필드 형식:
- analysis.functions[]: {name, detail, source, status: "MODELED"|"NOT_MODELED", reason}
- vars[]: {id, label, type: "bool"|"number"|"enum", initial(문자열), min, max, step, options[문자열], unit, show(bool), group}
- inputs[]: {id, label, kind: "button"|"switch"|"event", group, var(switch 일 때 bool 상태 id), long_sec(숫자), hint}
- rules[]: {id, label, note, trigger: {type: "input"|"clock"|"timer"|"change"|"start", input, gesture: "tap"|"double"|"long"|"press"|"release", time: "HH:MM", days[0~6 숫자], timer, var}, conditions[]: {var, op: "eq"|"ne"|"gt"|"gte"|"lt"|"lte", value(문자열)}, actions[]: {type: "set"|"add"|"toggle"|"cycle"|"ramp"|"stop_ramp"|"start_timer"|"stop_timer"|"log", var, value(문자열), sec(숫자), timer, text}}
- outputs[]: {id, label, kind: "light"|"indicator"|"display"|"motor"|"sound"|"heater"|"text", on_var, level_var, level_max(숫자), text_var, color("#rrggbb")}
- scenarios[]: {id, title, start_time: "HH:MM", steps[]: {wait_sec(숫자), action: "input"|"set"|"clock", input, gesture, var, value, time, speed(숫자), caption}}
- issues[]: {severity: "HIGH"|"MEDIUM"|"LOW", title, detail, suggestion}`;

const str = (v, n = 300) => (typeof v === 'string' ? v.trim().slice(0, n) : v == null ? '' : String(v).slice(0, n));
const num = (v) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : null);
const arr = (v, n) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').slice(0, n) : []);
const strs = (v, n, len = 300) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, n) : []);
const cleanId = (v) => str(v, 40).replace(/[^\w-]/g, '_');
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;
const PSEUDO = new Set(['$clock_min', '$weekday']);

/** AI 가 만든 spec 을 정리: 없는 상태·입력을 가리키는 규칙·출력을 빼고 개수·길이를 제한한다 */
export function normalizeSpec(raw: any) {
  const r = raw || {};
  const vars = [];
  const seen = new Set();
  for (const v of arr(r.vars, 80)) {
    const id = cleanId(v.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const type = ['bool', 'number', 'enum'].includes(v.type) ? v.type : 'number';
    const options = type === 'enum' ? strs(v.options, 20, 60) : [];
    if (type === 'enum' && !options.length) continue;
    vars.push({ id, label: str(v.label, 60) || id, type, initial: str(v.initial, 60), min: num(v.min), max: num(v.max), step: num(v.step), options, unit: str(v.unit, 12), show: v.show !== false, group: str(v.group, 40) });
  }
  const isVar = (id) => seen.has(id) || PSEUDO.has(id);
  const inputs = [];
  const inIds = new Set();
  for (const x of arr(r.inputs, 40)) {
    const id = cleanId(x.id);
    if (!id || inIds.has(id)) continue;
    const kind = ['button', 'switch', 'event'].includes(x.kind) ? x.kind : 'button';
    const v = cleanId(x.var);
    if (kind === 'switch' && !vars.some((y) => y.id === v && y.type === 'bool')) continue;
    inIds.add(id);
    inputs.push({ id, label: str(x.label, 40) || id, kind, group: str(x.group, 60), var: kind === 'switch' ? v : '', long_sec: Math.min(Math.max(num(x.long_sec) || 0.8, 0.3), 30), hint: str(x.hint, 120) });
  }
  const timers = new Set();
  const rules = [];
  for (const [i, x] of arr(r.rules, 150).entries()) {
    const t = x.trigger || {};
    const type = ['input', 'clock', 'timer', 'change', 'start'].includes(t.type) ? t.type : '';
    const trigger = { type, input: cleanId(t.input), gesture: ['tap', 'double', 'long', 'press', 'release'].includes(t.gesture) ? t.gesture : 'tap', time: str(t.time, 5), days: (Array.isArray(t.days) ? t.days : []).map(Number).filter((d) => d >= 0 && d <= 6), timer: cleanId(t.timer), var: cleanId(t.var) };
    if (!type || (type === 'input' && !inIds.has(trigger.input)) || (type === 'clock' && !TIME.test(trigger.time)) || (type === 'timer' && !trigger.timer) || (type === 'change' && !seen.has(trigger.var))) continue;
    const conditions = arr(x.conditions, 10).map((c) => ({ var: cleanId(c.var), op: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte'].includes(c.op) ? c.op : 'eq', value: str(c.value, 60) })).filter((c) => isVar(c.var));
    const actions = arr(x.actions, 20).map((a) => ({ type: a.type, var: cleanId(a.var), value: str(a.value, 60), sec: num(a.sec), timer: cleanId(a.timer), text: str(a.text, 200) }))
      .filter((a) => (['start_timer', 'stop_timer'].includes(a.type) ? !!a.timer : a.type === 'log' ? !!a.text : ['set', 'add', 'toggle', 'cycle', 'ramp', 'stop_ramp'].includes(a.type) && seen.has(a.var)));
    if (!actions.length) continue;
    actions.forEach((a) => a.type === 'start_timer' && timers.add(a.timer));
    rules.push({ id: cleanId(x.id) || `r${i}`, label: str(x.label, 100), note: str(x.note, 200), trigger, conditions, actions });
  }
  const outputs = arr(r.outputs, 30).map((o, i) => ({
    id: cleanId(o.id) || `o${i}`, label: str(o.label, 40), kind: ['light', 'indicator', 'display', 'motor', 'sound', 'heater', 'text'].includes(o.kind) ? o.kind : 'text',
    on_var: isVar(cleanId(o.on_var)) ? cleanId(o.on_var) : '', level_var: isVar(cleanId(o.level_var)) ? cleanId(o.level_var) : '', level_max: num(o.level_max),
    text_var: cleanId(o.text_var) === '$clock' || isVar(cleanId(o.text_var)) ? cleanId(o.text_var) : '', color: /^#[0-9a-f]{6}$/i.test(str(o.color, 7)) ? str(o.color, 7) : '#f2a65a',
  })).filter((o) => o.on_var || o.level_var || o.text_var);
  const scenarios = arr(r.scenarios, 12).map((s, i) => ({
    id: cleanId(s.id) || `s${i}`, title: str(s.title, 60) || `시나리오 ${i + 1}`, start_time: TIME.test(str(s.start_time, 5)) ? str(s.start_time, 5) : '',
    steps: arr(s.steps, 40).map((st) => ({ wait_sec: Math.max(num(st.wait_sec) || 0, 0), action: st.action, input: cleanId(st.input), gesture: ['tap', 'double', 'long', 'press', 'release'].includes(st.gesture) ? st.gesture : 'tap', var: cleanId(st.var), value: str(st.value, 60), time: str(st.time, 5), speed: num(st.speed), caption: str(st.caption, 200) }))
      .filter((st) => (st.action === 'input' ? inIds.has(st.input) : st.action === 'set' ? seen.has(st.var) : st.action === 'clock' && TIME.test(st.time))),
  })).filter((s) => s.steps.length);
  const a = r.analysis || {};
  return {
    title: str(r.title, 80),
    analysis: {
      product_summary: str(a.product_summary, 1000),
      functions: arr(a.functions, 40).map((f) => ({ name: str(f.name, 80), detail: str(f.detail, 300), source: str(f.source, 120), status: f.status === 'NOT_MODELED' ? 'NOT_MODELED' : 'MODELED', reason: str(f.reason, 200) })).filter((f) => f.name),
      open_questions: strs(a.open_questions, 20), assumptions: strs(a.assumptions, 20),
    },
    clock: { enabled: !!r.clock?.enabled, start: TIME.test(str(r.clock?.start, 5)) ? str(r.clock.start, 5) : '21:00' },
    vars, inputs, rules, outputs, scenarios, timers: [...timers],
    issues: arr(r.issues, 20).map((x) => ({ severity: ['HIGH', 'MEDIUM', 'LOW'].includes(x.severity) ? x.severity : 'MEDIUM', title: str(x.title, 100), detail: str(x.detail, 400), suggestion: str(x.suggestion, 300) })).filter((x) => x.title),
  };
}