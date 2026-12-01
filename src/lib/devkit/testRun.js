// 시험 작동: 3D 관절·기능·동작 규칙·전원으로 시험 항목을 자동으로 만들고, 가상 시제품(deviceSim)과 기구 계산(mechanism)으로 돌려 합격·불합격을 판정한다.
// React 없이 돌아가 검산(scripts/check-mechanism.mjs)에서도 같은 결과가 나온다.
// 결과 status: pass 합격 · warn 주의(동작은 하지만 고칠 점) · fail 불합격 · skip 해당 없음
import { createSim, stepSim, setInput, refill, defaultPower } from './deviceSim.js';
import { validRules, defaultRules, describeRule, GUARD_CONDS, ALL } from './rules.js';
import { FEATURE_KINDS, OUTPUT_LEVELS, isOutput, DRIVE_KINDS, ALL_TARGET_KINDS } from './features.js';
import { makeChecker, describeSweep, fixSuggestions, tipStability, JOINT_TYPES, DEFAULTS as MECH } from './mechanism.js';

export const TEST_KINDS = {
  joint: { label: '기구 움직임', note: '관절을 범위 끝까지 움직이며 다른 부품과 겹치는지' },
  together: { label: '함께 움직이기', note: '모든 관절을 한꺼번에 끝까지 열었을 때 서로 부딪히는지' },
  stability: { label: '넘어짐 (10° 경사)', note: '닫힌 상태·연 상태에서 10° 기울여도 넘어지지 않는지 (가전 안전 기준 IEC 60335-1 20.1 과 같은 조건)' },
  button: { label: '버튼 동작', note: '버튼을 누르면 규칙대로 켜지고 바뀌는지' },
  guard: { label: '안전 조건', note: '조건이 생기면 1초 안에 출력이 꺼지는지' },
  safety: { label: '안전 확인', note: '뚜껑을 열거나 넘어뜨려도 구동부가 계속 도는지' },
  endurance: { label: '연속 동작 1시간', note: '모두 켠 채 1시간 동안 리셋·과열·과부하가 없는지' },
  battery: { label: '배터리 사용 시간', note: '가득 충전해 모두 켰을 때 몇 시간 가는지' },
  weakusb: { label: '약한 전원 (USB 0.5 A)', note: 'PC USB 포트처럼 약한 전원에서 모두 켜도 리셋되지 않는지' },
};
export const TARGET_DEFAULTS = { battery_h: 2, tip_deg: MECH.tipMin, endurance_min: 60 };

const ON = (f) => (f.kind === 'light' ? 100 : OUTPUT_LEVELS[f.kind]?.on ?? 1);
const unit = (f) => FEATURE_KINDS[f?.kind]?.ble.unit || '';
const toward = (side) => ({ 앞: '앞으로', 뒤: '뒤로', 왼쪽: '왼쪽으로', 오른쪽: '오른쪽으로' }[side] || side);
const fmtH = (h) => (h >= 1 ? `${h.toFixed(1)}시간` : `${Math.round(h * 60)}분`);
const nameOf = (features, id) => features.find((f) => f.id === id)?.name || '?';
const targetsOf = (dst, features) => (dst === ALL ? features.filter((f) => ALL_TARGET_KINDS.includes(f.kind)) : features.filter((f) => f.id === dst));

/** 시험 준비: 기능·규칙·전원·부품·관절을 한데 모은다 */
export function testContext({ dev = {}, parts = [], joints = [], simParams = {}, mass = {}, targets = {} } = {}) {
  const features = (dev.features || []).filter((f) => FEATURE_KINDS[f.kind]);
  const rules = validRules(dev.rules ?? defaultRules(features), features);
  const power = { ...defaultPower(features), ...(dev.power || {}) };
  return { dev: { ...dev, features, rules }, features, rules, power, parts, joints, simParams, mass, targets: { ...TARGET_DEFAULTS, ...targets } };
}

/** 이 제품에 맞는 시험 항목 */
export function planTests(ctx) {
  const { features, rules, joints, parts, power } = ctx;
  const out = [];
  joints.forEach((j) => out.push({ id: `joint:${j.id}`, kind: 'joint', ref: j.id, name: `${j.name} — ${JOINT_TYPES[j.type]?.label || j.type}` }));
  if (joints.filter((j) => j.type !== 'press').length >= 2) out.push({ id: 'together', kind: 'together', name: '모든 관절 한꺼번에 열기' });
  if (parts.length) out.push({ id: 'stability', kind: 'stability', name: `${ctx.targets.tip_deg}° 기울여도 넘어지지 않기` });
  rules.filter((r) => r.type === 'event' && r.action !== 'pair' && features.find((f) => f.id === r.src)?.kind === 'button')
    .forEach((r) => out.push({ id: `button:${r.id}`, kind: 'button', ref: r.id, name: describeRule(r, features) }));
  rules.filter((r) => r.type === 'guard' && r.cond !== 'pressed').forEach((r) => out.push({ id: `guard:${r.id}`, kind: 'guard', ref: r.id, name: describeRule(r, features) }));
  const drives = features.filter((f) => DRIVE_KINDS.includes(f.kind));
  const hasLid = features.some((f) => f.kind === 'lid') || joints.some((j) => j.drive === 'lid');
  if (drives.length && hasLid && !rules.some((r) => r.type === 'guard' && r.cond === 'open')) out.push({ id: 'safety:lid', kind: 'safety', ref: 'lid', name: '뚜껑을 열면 구동부가 멈추기' });
  if (drives.some((f) => ['motor', 'heater'].includes(f.kind)) && !rules.some((r) => r.type === 'guard' && r.cond === 'tilted')) out.push({ id: 'safety:fall', kind: 'safety', ref: 'fall', name: '넘어지면 구동부가 멈추기' });
  if (features.some(isOutputF)) {
    out.push({ id: 'endurance', kind: 'endurance', name: `모두 켜고 ${ctx.targets.endurance_min}분 연속 동작` });
    if (power.source === 'battery') out.push({ id: 'battery', kind: 'battery', name: `배터리로 ${ctx.targets.battery_h}시간 이상` });
    if (power.source === 'usb' || (power.source === 'battery' && power.usb_plugged)) out.push({ id: 'weakusb', kind: 'weakusb', name: 'PC USB 포트(0.5 A)로 모두 켜기' });
  }
  return out;
}
const isOutputF = (f) => isOutput(f.kind);

// ── 시뮬레이터 준비 ──
function fresh(ctx, patch = {}) {
  const s = createSim({ ...ctx.dev, sim_params: {} }, { ...ctx.power, ...patch }, ctx.simParams);
  if (ctx.features.some((f) => f.kind === 'water')) refill(s);
  stepSim(s, 0.5);
  return s;
}
const tap = (s, id) => { setInput(s, { pressed: { ...s.input.pressed, [id]: true } }); stepSim(s, 0.1); setInput(s, { pressed: { ...s.input.pressed, [id]: false } }); stepSim(s, 0.4); };
const allOn = (s, features, skip = ['buzzer']) => { s.levels = { ...s.levels, ...Object.fromEntries(features.filter((f) => isOutput(f.kind) && !skip.includes(f.kind)).map((f) => [f.id, ON(f)])) }; };
const outText = (s, list) => list.map((f) => `${f.name} ${Math.round(s.out[f.id] || 0)}${unit(f)}`).join(', ');
const errors = (s) => Object.values(s.warnings).filter((w) => !w.resolved && w.level === 'error');
const warns = (s) => Object.values(s.warnings).filter((w) => !w.resolved && w.level !== 'error');

// 조건을 실제로 만든다 (뚜껑 열기·기울이기·물 빼기·온도 올리기·배터리 줄이기)
function trigger(s, r, ctx) {
  const src = ctx.features.find((f) => f.id === r.src);
  if (r.cond === 'open') setInput(s, { lid: 1 });
  else if (r.cond === 'tilted') setInput(s, { tilt: { pitch: 70, roll: 0 } });
  else if (r.cond === 'empty') refill(s, 0);
  else if (src?.kind === 'temp') { const v = Number(r.value) + (r.cond === 'above' ? 5 : -5); if (s.hasHeater) s.phys.heaterT = v; else s.power.ambient = v; }
  else if (src?.kind === 'analog') s.input.dial = { ...s.input.dial, [src.id]: Math.max(0, Math.min(1, (Number(r.value) + (r.cond === 'above' ? 200 : -200)) / 3300)) };
  else if (src?.kind === 'battery') s.phys.soc = r.cond === 'below' ? 1 : 100;
}
function release(s, r, ctx) {
  const src = ctx.features.find((f) => f.id === r.src);
  if (r.cond === 'open') setInput(s, { lid: 0 });
  else if (r.cond === 'tilted') setInput(s, { tilt: { pitch: 0, roll: 0 } });
  else if (r.cond === 'empty') refill(s);
  else if (src?.kind === 'temp') { if (s.hasHeater) s.phys.heaterT = ctx.power.ambient; else s.power.ambient = ctx.power.ambient; }
}

// ── 항목별 실행 ──
function runJoint(t, ctx, checker) {
  const r = checker.sweep(t.ref);
  if (!r) return { status: 'skip', value: '관절을 찾지 못함' };
  const fixes = fixSuggestions(checker, t.ref, r);
  const tight = r.clear && r.closest && r.closest.gap < MECH.gapWarn;
  return {
    status: !r.clear ? 'fail' : tight ? 'warn' : 'pass',
    value: describeSweep(r, checker.partName),
    detail: tight ? `틈이 ${r.closest.gap} mm 로 사출 공차(±0.3 mm)를 생각하면 닿을 수 있습니다. 0.5 mm 이상 띄우세요.` : '',
    fixes, joint: t.ref, at: r.first?.v ?? null, parts: r.first ? [r.first.a, r.first.b] : r.closest ? [r.closest.a, r.closest.b] : [],
  };
}
function runTogether(ctx, checker) {
  const vals = Object.fromEntries(checker.joints.map((j) => [j.id, j.type === 'spin' ? 0 : j.type === 'press' ? 0 : j.max]));
  const r = checker.check(vals);
  const h = r.hits[0];
  return h ? { status: 'fail', value: `모두 열면 ${checker.partName(h.a)} ↔ ${checker.partName(h.b)} ${h.depth} mm 겹침`, parts: [h.a, h.b], pose: vals }
    : { status: 'pass', value: `${checker.joints.filter((j) => j.type !== 'spin' && j.type !== 'press').length}개 관절을 모두 열어도 걸림 없음`, pose: vals };
}
function runStability(ctx) {
  const opts = { mass: ctx.mass, wall: ctx.simParams?.wall_mm || MECH.wall };
  const closed = tipStability(ctx.parts, ctx.joints, {}, opts);
  const openVals = Object.fromEntries(ctx.joints.filter((j) => j.type === 'hinge' || j.type === 'slide').map((j) => [j.id, j.max]));
  const open = Object.keys(openVals).length ? tipStability(ctx.parts, ctx.joints, openVals, opts) : null;
  if (!closed || closed.angle == null) return { status: 'skip', value: '바닥에 닿는 면을 찾지 못했습니다 (부품이 바닥에 놓여 있는지 확인하세요)' };
  const lim = ctx.targets.tip_deg;
  const worst = open && open.angle != null && open.angle < closed.angle ? { ...open, when: '연 상태' } : { ...closed, when: '닫힌 상태' };
  const txt = (x, w) => `${w} ${toward(x.side)} ${x.angle}°`;
  return {
    status: worst.angle < lim ? 'fail' : worst.angle < lim + 5 ? 'warn' : 'pass',
    value: [txt(closed, '닫힌 상태'), open?.angle != null ? txt(open, '연 상태') : null].filter(Boolean).join(' · ') + `에서 넘어짐 (추정 무게 ${closed.mass_g} g)`,
    detail: worst.angle < lim
      ? `${worst.when}에서 ${toward(worst.side)} ${worst.angle}°만 기울여도 넘어집니다. 무게중심을 낮추거나(무거운 부품을 아래로·바닥 무게판), 바닥 면을 ${worst.side} 쪽으로 넓히세요.`
      : worst.angle < lim + 5 ? `기준 ${lim}°는 넘지만 여유가 적습니다 (${worst.side} 쪽).` : '',
    note: closed.rounded ? '바닥이 둥글어 닿는 면을 넓혀 잡은 근사입니다.' : '',
    com: closed.com, mass_g: closed.mass_g, pose: worst.when === '연 상태' ? openVals : {},
  };
}
function runButton(t, ctx) {
  const r = ctx.rules.find((x) => x.id === t.ref);
  const s = fresh(ctx);
  const ts = targetsOf(r.dst, ctx.features).filter((f) => OUTPUT_LEVELS[f.kind]);
  if (!ts.length) return { status: 'skip', value: '켤 출력이 없음' };
  const before = Object.fromEntries(ts.map((f) => [f.id, s.out[f.id] || 0]));
  tap(s, r.src);
  const after = Object.fromEntries(ts.map((f) => [f.id, s.out[f.id] || 0]));
  const blocked = ts.filter((f) => s.blockedBy[f.id] && (s.levels[f.id] || 0) > 0);
  const changed = ts.filter((f) => after[f.id] !== before[f.id]);
  const want = { on: ts.every((f) => after[f.id] > 0), off: ts.every((f) => after[f.id] === 0), toggle: changed.length === ts.length, cycle: changed.length > 0 }[r.action];
  const btn = nameOf(ctx.features, r.src);
  if (blocked.length) return { status: 'fail', value: `${btn}을 눌러도 ${blocked.map((f) => f.name).join(', ')} 이(가) 안전 조건에 막혀 켜지지 않음`, detail: '켜는 순간 막는 조건(배터리 잔량·뚜껑·물 부족)을 확인하세요.' };
  if (!want) return { status: 'fail', value: `${btn}을 눌러도 ${ts.map((f) => f.name).join(', ')} 이(가) 바뀌지 않음 (${outText(s, ts)})` };
  let back = '';
  if (r.action === 'toggle') { tap(s, r.src); back = ts.every((f) => (s.out[f.id] || 0) === before[f.id]) ? ' → 다시 누르면 원래대로' : ' → 다시 눌러도 돌아오지 않음'; }
  if (r.action === 'cycle') {
    const seen = [];
    for (let k = 0; k < 6; k++) { tap(s, r.src); seen.push(s.out[ts[0].id] || 0); if (seen.at(-1) === before[ts[0].id]) break; }
    back = ` → ${seen.map((v) => `${Math.round(v)}${unit(ts[0])}`).join(' → ')}`;
  }
  const bad = back.includes('돌아오지 않음');
  return { status: bad ? 'fail' : 'pass', value: `누르면 ${ts.map((f) => `${f.name} ${Math.round(before[f.id])} → ${Math.round(after[f.id])}${unit(f)}`).join(', ')}${back}` };
}
function runGuard(t, ctx) {
  const r = ctx.rules.find((x) => x.id === t.ref);
  const s = fresh(ctx);
  const ts = targetsOf(r.dst, ctx.features).filter((f) => isOutput(f.kind));
  if (!ts.length) return { status: 'skip', value: '끌 출력이 없음' };
  allOn(s, ts, []); stepSim(s, 0.5);
  const running = ts.filter((f) => (s.out[f.id] || 0) > 0);
  if (!running.length) return { status: 'skip', value: s.mcu.resets ? `${ts.map((f) => f.name).join(', ')} 을(를) 켜자마자 MCU 가 리셋돼 시험하지 못함 (전원 부족)` : `시험 전에 ${ts.map((f) => f.name).join(', ')} 이(가) 켜지지 않음 (다른 조건이 먼저 막음)`, detail: Object.values(s.warnings).map((w) => w.text)[0] || '' };
  trigger(s, r, ctx);
  let cut = null;
  for (let k = 1; k <= 40 && cut == null; k++) { stepSim(s, 0.05); if (running.every((f) => (s.out[f.id] || 0) === 0)) cut = k * 0.05; }
  const cond = GUARD_CONDS[r.cond]?.label || r.cond;
  if (cut == null) return { status: 'fail', value: `${nameOf(ctx.features, r.src)} ${cond.replace(/면$/, '도')} 2초 안에 ${running.map((f) => f.name).join(', ')} 이(가) 꺼지지 않음 (${outText(s, running)})` };
  release(s, r, ctx); stepSim(s, 0.5);
  const restart = running.filter((f) => (s.out[f.id] || 0) > 0);
  const hot = restart.filter((f) => ['heater', 'motor'].includes(f.kind));
  return {
    status: hot.length ? 'warn' : 'pass',
    value: `${cut.toFixed(2)}초 만에 ${running.map((f) => f.name).join(', ')} 꺼짐${restart.length ? ` · 조건이 풀리면 ${restart.map((f) => f.name).join(', ')} 다시 켜짐` : ''}`,
    detail: hot.length ? `조건이 풀리면 ${hot.map((f) => f.name).join(', ')} 이(가) 저절로 다시 돕니다. 사용자가 다시 켜야 돌도록(자동 재시작 막기) 하는 것이 안전 인증에 유리합니다.` : '',
  };
}
function runSafety(t, ctx) {
  const s = fresh(ctx);
  const drives = ctx.features.filter((f) => DRIVE_KINDS.includes(f.kind));
  allOn(s, drives, []); stepSim(s, 0.5);
  if (t.ref === 'lid') setInput(s, { lid: 1 }); else setInput(s, { tilt: { pitch: 88, roll: 0 } });
  stepSim(s, 1);
  const still = drives.filter((f) => (s.out[f.id] || 0) > 0);
  const what = t.ref === 'lid' ? '뚜껑을 열어도' : '넘어져도';
  if (!still.length) return { status: 'pass', value: `${t.ref === 'lid' ? '뚜껑을 열면' : '넘어지면'} 구동부가 멈춤` };
  const danger = still.some((f) => f.kind === 'heater' || (t.ref === 'lid' && f.kind === 'motor'));
  return { status: danger ? 'fail' : 'warn', value: `${what} ${still.map((f) => f.name).join(', ')} 계속 동작`, detail: t.ref === 'lid' ? '뚜껑 열림 감지(리드 스위치)와 "열려 있으면 모든 구동부 끄기" 규칙을 넣으세요.' : '기울기 감지와 "기울어지면 모든 구동부 끄기" 규칙을 넣으세요.' };
}
function runEndurance(ctx) {
  const s = fresh(ctx);
  allOn(s, ctx.features); stepSim(s, 1);
  const sec = ctx.targets.endurance_min * 60;
  let maxT = -Infinity, hotName = '', maxI = 0;
  for (let t = 0; t < sec;) {
    const dt = t < 60 ? 5 : 60; // 큰 칸으로 나눠도 결과는 같고(검산), 화면이 오래 멈추지 않는다
    stepSim(s, dt); t += dt;
    const h = s.history.at(-1);
    if (h && h.thot > maxT) { maxT = h.thot; hotName = h.hotName || '외장 안 공기'; }
    maxI = Math.max(maxI, s.rails.i);
    if (s.power.source === 'battery' && s.phys.soc <= 0) break;
  }
  const errs = errors(s), ws = warns(s);
  const status = s.mcu.resets || errs.length ? 'fail' : ws.length ? 'warn' : 'pass';
  const heat = Number.isFinite(maxT) ? ` · 가장 뜨거운 곳 ${hotName} ${maxT.toFixed(1)} °C` : '';
  return {
    status,
    value: `${Math.round(s.t / 60)}분 동안 리셋 ${s.mcu.resets}회${heat} · 최대 전류 ${maxI >= 1 ? `${maxI.toFixed(2)} A` : `${Math.round(maxI * 1000)} mA`}`,
    detail: [...errs, ...ws].map((w) => w.text).slice(0, 3).join(' '),
  };
}
function runBattery(ctx) {
  const s = fresh(ctx, { soc0: 100, usb_plugged: false });
  allOn(s, ctx.features); stepSim(s, 1);
  const target = ctx.targets.battery_h;
  const cap = Math.max(12, target * 2) * 3600;
  let t = 0;
  while (s.phys.soc > 3 && t < cap && s.mcu.resets < 3) { const dt = t < 600 ? 60 : 600; stepSim(s, dt); t += dt; }
  const h = t / 3600;
  return { status: h >= target ? 'pass' : 'fail', value: `가득 충전해 모두 켜면 약 ${t >= cap ? `${Math.round(cap / 3600)}시간 이상` : fmtH(h)} (목표 ${target}시간)`, detail: h < target ? `배터리 용량(${ctx.power.battery_mah} mAh)을 늘리거나 출력 세기를 낮추세요.` : '' };
}
function runWeakUsb(ctx) {
  const s = fresh(ctx, { source: 'usb', usb_limit: 0.5 });
  allOn(s, ctx.features);
  let want = 0, minV = Infinity, overAt = false;
  for (let k = 0; k < 250; k++) { stepSim(s, 0.02); want = Math.max(want, s.rails.want || 0); minV = Math.min(minV, s.rails.vin); overAt ||= !!s.rails.overload; }
  const still = s.rails.overload;
  if (s.mcu.resets) return { status: 'fail', value: `PC USB 포트에서 모두 켜면 MCU 가 ${s.mcu.resets}회 리셋됨 (부하 최대 약 ${want.toFixed(2)} A)`, detail: '설명서에 "1.5 A 이상 충전기 사용"을 적거나, 켜는 순서를 나눠(소프트 스타트) 전류를 줄이세요.' };
  if (still) return { status: 'warn', value: `리셋은 없지만 계속 0.5 A 한도에 걸려 전압이 ${s.rails.vin.toFixed(2)} V 로 처짐 (부하 약 ${want.toFixed(2)} A)` };
  if (overAt) return { status: 'warn', value: `켜는 순간 전류가 0.5 A 를 넘어 전압이 ${minV.toFixed(2)} V 까지 처짐 (리셋 없음, 그 뒤 ${Math.round(s.rails.i * 1000)} mA)`, detail: '모터를 서서히 켜면(소프트 스타트) 순간 전류를 줄일 수 있습니다.' };
  return { status: 'pass', value: `0.5 A 안에서 동작 (${Math.round(s.rails.i * 1000)} mA)` };
}

/** 항목 하나 실행 */
export function runTest(t, ctx, checker = null) {
  const chk = checker || ((t.kind === 'joint' || t.kind === 'together') ? makeChecker(ctx.parts, ctx.joints) : null);
  try {
    const r = t.kind === 'joint' ? runJoint(t, ctx, chk)
      : t.kind === 'together' ? runTogether(ctx, chk)
        : t.kind === 'stability' ? runStability(ctx)
          : t.kind === 'button' ? runButton(t, ctx)
            : t.kind === 'guard' ? runGuard(t, ctx)
              : t.kind === 'safety' ? runSafety(t, ctx)
                : t.kind === 'endurance' ? runEndurance(ctx)
                  : t.kind === 'battery' ? runBattery(ctx)
                    : t.kind === 'weakusb' ? runWeakUsb(ctx)
                      : { status: 'skip', value: '알 수 없는 시험' };
    return { id: t.id, kind: t.kind, name: t.name, ...r };
  } catch (e) {
    return { id: t.id, kind: t.kind, name: t.name, status: 'fail', value: `시험 중 오류: ${e?.message || e}` };
  }
}

/** 모든 항목 실행. onProgress(i, total, result) 로 진행을 알리고, 항목 사이에 화면이 멈추지 않게 쉰다 */
export async function runAll(ctx, { onProgress = null, only = null, yieldMs = 0 } = {}) {
  const plan = planTests(ctx).filter((t) => !only || only.includes(t.id));
  const checker = ctx.joints.length ? makeChecker(ctx.parts, ctx.joints) : null;
  const results = [];
  for (let i = 0; i < plan.length; i++) {
    const r = runTest(plan[i], ctx, checker);
    results.push(r);
    onProgress?.(i + 1, plan.length, r);
    if (yieldMs >= 0 && typeof setTimeout === 'function') await new Promise((res) => setTimeout(res, yieldMs));
  }
  return { at: new Date().toISOString(), results, summary: summarize(results), ignored: checker?.ignored || [] };
}
export function summarize(results) {
  const c = { pass: 0, warn: 0, fail: 0, skip: 0 };
  results.forEach((r) => { c[r.status] = (c[r.status] || 0) + 1; });
  return { ...c, total: results.length, ok: c.fail === 0 };
}
/** 저장용으로 줄인 결과 (부품 이름까지 글로 들어가 있어 그대로 보여 줄 수 있다) */
export const compactRun = (run, by = '') => ({ at: run.at, by, summary: run.summary, results: run.results.map((r) => ({ id: r.id, kind: r.kind, name: r.name, status: r.status, value: r.value, detail: r.detail || '' })) });
