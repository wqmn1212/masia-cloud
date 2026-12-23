// 형상 프로그램: 템플릿에 맞지 않는 제품을 AI 가 "치수 + 도형 조립" JSON 으로 적고, 앱이 OpenCascade(replicad)로 솔리드를 만든다.
// 코드를 실행하지 않는다 — 정해진 도형·연산만 읽고, 치수는 식 계산기(expr.js)로 계산한다.
// 좌표: 단위 mm, Z 위, 앞 = −Y (builders.js 와 같다). 바닥면이 z = 0.
//
// program = {
//   params: [{ key, label, def, min, max, group?, unit? }],          // 화면 슬라이더가 되는 치수
//   parts:  [{ id, name, material, mold, color?, shape: 노드,
//              split?: { at: 식(높이 z), lower: 이름, upper: 이름 },  // 상·하 케이스로 나누기
//              hollow?: { wall: 식, open?: 'bottom'|'top' },           // 속 비우기 (나눈 면, 없으면 바닥 또는 윗면이 열린다)
//              multi?: true,                                             // 일부러 여러 조각을 한 부품으로 묶은 것 (떨어진 조각 알림을 끈다)
//              cuts?: [노드] }],                                          // 구멍·홈(버튼·단자·통풍구): 나누고 속을 비운 뒤에 깎는다
// 순서: 겉모양 → 나누기 → 속 비우기 → 구멍. 구멍을 먼저 내면 OpenCascade 의 속 비우기(shell)가 자주 실패한다.
// }
// 노드 op: box · cylinder · cone · sphere · extrude · revolve · loft · union · cut · intersect · fillet · chamfer · move · rotate · mirror · array · polar · bracket(굽힌 판, bracket.js) · gear · rack(gear.js) · pipe(pipe.js)
// 값 자리는 숫자 또는 식 문자열 ("width/2 - wall").
import { evalExpr, exprNames } from './expr.js';
import { boss, pin, screwThrough } from './geom.js';
import { buildStdParts } from './stdParts.js';
import { BRACKET_KINDS, bracketMissing, bracketSpec, makeBracket } from './bracket.js';
import { gearMissing, gearSpec, makeGear, makeRack, rackSpec } from './gear.js';
import { makePipe, pipeMissing, pipeSpec } from './pipe.js';

export const PROGRAM_OPS = ['box', 'cylinder', 'cone', 'sphere', 'extrude', 'revolve', 'loft', 'union', 'cut', 'intersect', 'fillet', 'chamfer', 'move', 'rotate', 'mirror', 'array', 'polar', 'bracket', 'gear', 'rack', 'pipe'];
const PROFILE_SHAPES = ['rrect', 'circle', 'ellipse', 'polygon', 'slot'];
const EDGE_SETS = ['all', 'top', 'bottom', 'vertical'];
const MAX_NODES = 240;
const MAX_DEPTH = 24;
const MAX_PARTS = 12;
const MAX_PARAMS = 24;
const MAX_POINTS = 64;
export const MAX_COPIES = 60;
const COLORS = ['#E2DFD9', '#D9D6D0', '#F1F1EE', '#3A3A3A', '#B7BBC0', '#C8C6C1'];
const KEY = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/;
const str = (v, n = 80) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isExpr = (v) => isNum(v) || (typeof v === 'string' && v.trim().length > 0 && v.length <= 200);

/** AI 가 보낸 프로그램을 검사·정리한다. 고칠 수 없는 문제는 errors 에 적는다 */
export function cleanProgram(raw) {
  const errors = [];
  const p = raw && typeof raw === 'object' ? raw : {};
  const params = [];
  const seen = new Set();
  for (const q of (Array.isArray(p.params) ? p.params : []).slice(0, MAX_PARAMS)) {
    const key = str(q?.key, 32);
    if (!KEY.test(key) || seen.has(key)) continue;
    let def = Number(q.def), min = Number(q.min), max = Number(q.max);
    if (!Number.isFinite(def)) continue;
    if (!Number.isFinite(min)) min = Math.min(def, def > 0 ? def * 0.3 : def - 10);
    if (!Number.isFinite(max)) max = Math.max(def, def > 0 ? def * 3 : def + 10);
    if (min > max) [min, max] = [max, min];
    def = Math.min(max, Math.max(min, def));
    seen.add(key);
    params.push({ key, label: str(q.label, 40) || key, def: round(def), min: round(min), max: round(max), unit: str(q.unit, 6) || 'mm', group: str(q.group, 20) || '치수' });
  }
  let count = 0;
  const check = (n, depth, where) => {
    if (!n || typeof n !== 'object') { errors.push(`${where}: 도형이 비어 있습니다`); return; }
    if (++count > MAX_NODES) { if (count === MAX_NODES + 1) errors.push(`도형이 너무 많습니다 (${MAX_NODES}개까지)`); return; }
    if (depth > MAX_DEPTH) { errors.push(`${where}: 도형이 너무 깊게 겹쳐 있습니다`); return; }
    if (!PROGRAM_OPS.includes(n.op)) { errors.push(`${where}: 모르는 도형 '${n.op}'`); return; }
    const kids = n.op === 'cut' ? [n.from, ...(Array.isArray(n.tools) ? n.tools : [])] : ['union', 'intersect'].includes(n.op) ? (Array.isArray(n.of) ? n.of : []) : ['fillet', 'chamfer', 'move', 'rotate', 'mirror', 'array', 'polar'].includes(n.op) ? [n.of] : [];
    if (['union', 'intersect'].includes(n.op) && kids.length < (n.op === 'union' ? 1 : 2)) errors.push(`${where}: ${n.op} 에 넣을 도형이 모자랍니다`);
    if (n.op === 'cut' && kids.length < 2) errors.push(`${where}: cut 에 깎을 도형이 없습니다`);
    if (['extrude', 'loft'].includes(n.op)) {
      const profs = n.op === 'extrude' ? [n.profile] : (Array.isArray(n.sections) ? n.sections.map((s) => s?.profile) : []);
      if (n.op === 'loft' && profs.length < 2) errors.push(`${where}: loft 단면이 2개 이상 있어야 합니다`);
      for (const pr of profs) if (!pr || !PROFILE_SHAPES.includes(pr.shape)) errors.push(`${where}: 단면 모양을 모릅니다 (${pr?.shape})`);
    }
    if (n.op === 'bracket') {
      if (!BRACKET_KINDS.includes(n.kind)) errors.push(`${where}: 브래킷 종류를 모릅니다 (${n.kind})`);
      const missing = bracketMissing(n);
      if (missing.length) errors.push(`${where}: 브래킷 치수가 빠졌습니다 (${missing.join(', ')})`);
    }
    if (n.op === 'gear' || n.op === 'rack') {
      const missing = gearMissing(n);
      if (missing.length) errors.push(`${where}: ${n.op === 'gear' ? '기어' : '랙'} 치수가 빠졌습니다 (${missing.join(', ')})`);
    }
    if (n.op === 'pipe') {
      const missing = pipeMissing(n);
      if (missing.length) errors.push(`${where}: 관 치수가 빠졌습니다 (${missing.join(', ')})`);
    }
    if (n.op === 'revolve' && (!Array.isArray(n.points) || n.points.length < 3)) errors.push(`${where}: revolve 단면 점이 3개 이상 있어야 합니다`);
    kids.forEach((c, i) => check(c, depth + 1, `${where}.${n.op}[${i}]`));
  };
  const parts = [];
  const ids = new Set();
  for (const [i, q] of (Array.isArray(p.parts) ? p.parts : []).slice(0, MAX_PARTS).entries()) {
    let id = str(q?.id, 32).replace(/[^A-Za-z0-9_]/g, '_') || `part_${i + 1}`;
    while (ids.has(id)) id = `${id}_2`;
    ids.add(id);
    check(q?.shape, 0, q?.name || id);
    const cuts = (Array.isArray(q?.cuts) ? q.cuts : []).slice(0, 40);
    cuts.forEach((c, k) => check(c, 1, `${q?.name || id}.cuts[${k}]`));
    const part = { id, name: str(q?.name, 40) || id, material: str(q?.material, 20) || 'ABS', mold: q?.mold !== false, color: /^#[0-9a-f]{6}$/i.test(q?.color || '') ? q.color : COLORS[i % COLORS.length], shape: q?.shape };
    if (q?.split && isExpr(q.split.at)) part.split = { at: q.split.at, lower: str(q.split.lower, 40) || `${part.name} 아래`, upper: str(q.split.upper, 40) || `${part.name} 위` };
    if (q?.multi === true) part.multi = true;
    if (cuts.length) part.cuts = cuts;
    if (q?.hollow && isExpr(q.hollow.wall)) {
      part.hollow = { wall: q.hollow.wall, open: q.hollow.open === 'top' ? 'top' : 'bottom' };
      // inner: 안쪽 빈 공간을 도형으로 직접 준 것 (3면도에서 넘어온 설계). 있으면 껍질 연산 대신 이 도형을 파낸다
      if (q.hollow.inner) { check(q.hollow.inner, 1, `${q?.name || id}.hollow.inner`); part.hollow.inner = q.hollow.inner; }
    }
    parts.push(part);
  }
  if (!parts.length) errors.push('부품이 없습니다');
  // 상·하로 나누고 속을 비운 사출 케이스가 있으면 금형 보강 치수를 붙인다 (나사 보스 수 · 맞물림 턱)
  if (parts.some((q) => q.split && q.hollow)) {
    for (const extra of REINFORCE_PARAMS) if (!params.some((q) => q.key === extra.key)) params.push({ ...extra });
  }
  // 식에 쓰인 이름이 params 에 있는지
  const names = new Set(params.map((q) => q.key));
  // 글자 값(도형 이름·재질·축 등)은 식이 아니다
  const WORD_KEYS = new Set(['op', 'shape', 'edges', 'axis', 'plane', 'name', 'id', 'material', 'color', 'label', 'lower', 'upper', 'group', 'unit', 'key', 'open', 'kind']);
  const missing = new Set();
  const walk = (v) => {
    if (typeof v === 'string') exprNames(v).forEach((n) => { if (!names.has(n)) missing.add(n); });
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (!(typeof x === 'string' && WORD_KEYS.has(k))) walk(x); });
  };
  parts.forEach(walk);
  if (missing.size) errors.push(`정의되지 않은 치수 이름: ${[...missing].join(', ')}`);
  return { program: { params, parts }, errors };
}

const round = (v) => Math.round(v * 100) / 100;

/** 화면 슬라이더용 치수 항목 (템플릿 params 와 같은 모양) */
export function programParams(program) {
  return (program?.params || []).map((q) => {
    const span = Math.abs(q.max - q.min);
    const step = q.key === '_bosses' ? 2 : q.unit === '개' ? 1 : span <= 20 ? 0.1 : span <= 200 ? 0.5 : 1;
    return { key: q.key, label: q.label, unit: q.unit || 'mm', min: q.min, max: q.max, step, def: q.def, group: q.group || '치수' };
  });
}

/** 범위를 벗어난 값은 잘라서 쓴다 */
export function cleanProgramParams(program, params = {}) {
  const out = {};
  for (const q of program?.params || []) {
    const n = Number(params[q.key]);
    out[q.key] = Number.isFinite(n) ? Math.min(q.max, Math.max(q.min, n)) : q.def;
  }
  return out;
}

// ------------------------------------------------------------------ 솔리드 만들기 (R = replicad)

function makeProfile(R, pr, v, z = 0) {
  const sketchAt = (d) => d.sketchOnPlane('XY', z);
  if (pr.shape === 'circle') return sketchAt(R.drawCircle(pos(v(pr.d)) / 2));
  if (pr.shape === 'ellipse') {
    const a = pos(v(pr.w)) / 2, b = pos(v(pr.d)) / 2;
    if (Math.abs(a - b) < 1e-3) return sketchAt(R.drawCircle(a));
    return a >= b ? sketchAt(R.drawEllipse(a, b)) : sketchAt(R.drawEllipse(b, a).rotate(90, [0, 0]));
  }
  if (pr.shape === 'slot') {
    const w = pos(v(pr.w)), d = pos(v(pr.d));
    return sketchAt(R.drawRoundedRectangle(w, d, Math.min(w, d) / 2 - 0.01));
  }
  if (pr.shape === 'polygon') {
    const pts = (pr.points || []).slice(0, MAX_POINTS).map((q) => [v(q[0]), v(q[1])]);
    if (pts.length < 3) throw new Error('다각형 점이 3개 이상 있어야 합니다');
    let pen = R.draw(pts[0]);
    for (const q of pts.slice(1)) pen = pen.lineTo(q);
    return sketchAt(pen.close());
  }
  // rrect
  const w = pos(v(pr.w)), d = pos(v(pr.d));
  const r = Math.max(0, Math.min(v(pr.r ?? 0), w / 2 - 0.05, d / 2 - 0.05));
  return sketchAt(r > 0.05 ? R.drawRoundedRectangle(w, d, r) : R.drawRectangle(w, d));
}

const pos = (n) => { if (!(n > 0)) throw new Error(`크기는 0보다 커야 합니다 (${round(n)})`); return n; };
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

function makeNode(R, n, v, notes, depth = 0) {
  const at = (n.at || [0, 0, 0]).map((q) => v(q ?? 0));
  const sub = (c) => makeNode(R, c, v, notes, depth + 1);
  switch (n.op) {
    case 'box': {
      const w = pos(v(n.w)), d = pos(v(n.d)), h = pos(v(n.h));
      const r = n.r === undefined ? 0 : Math.max(0, Math.min(v(n.r), w / 2 - 0.05, d / 2 - 0.05));
      const base = r > 0.05 ? R.drawRoundedRectangle(w, d, r) : R.drawRectangle(w, d);
      return base.sketchOnPlane('XY', at[2]).extrude(h).translate([at[0], at[1], 0]);
    }
    case 'cylinder': {
      const r = pos(v(n.d)) / 2, h = pos(v(n.h));
      return R.makeCylinder(r, h, at, AXES[n.axis] || AXES.z);
    }
    case 'cone': {
      const r1 = Math.max(0.05, v(n.d1) / 2), r2 = Math.max(0.05, v(n.d2) / 2), h = pos(v(n.h));
      return R.draw([0, 0]).lineTo([r1, 0]).lineTo([r2, h]).lineTo([0, h]).close().sketchOnPlane('XZ').revolve([0, 0, 1]).translate(at);
    }
    case 'sphere': return R.makeSphere(pos(v(n.d)) / 2).translate(at);
    case 'extrude': return makeProfile(R, n.profile, v, at[2]).extrude(pos(v(n.h))).translate([at[0], at[1], 0]);
    case 'revolve': {
      // (반지름 r, 높이 z) 점들을 Z 축으로 돌린다
      const pts = n.points.slice(0, MAX_POINTS).map((q) => [Math.max(0, v(q[0])), v(q[1])]);
      let pen = R.draw(pts[0]);
      for (const q of pts.slice(1)) pen = pen.lineTo(q);
      return pen.close().sketchOnPlane('XZ').revolve([0, 0, 1]).translate(at);
    }
    case 'loft': {
      const secs = n.sections.slice(0, 12).map((s) => makeProfile(R, s.profile, v, at[2] + v(s.z)));
      const [first, ...rest] = secs;
      return first.loftWith(rest, { ruled: !!n.ruled }).translate([at[0], at[1], 0]);
    }
    case 'union': {
      let s = null;
      for (const c of n.of) { const x = sub(c); s = s ? s.fuse(x) : x; }
      return s;
    }
    case 'cut': {
      let s = sub(n.from);
      for (const c of n.tools) s = s.cut(sub(c));
      return s;
    }
    case 'intersect': {
      let s = sub(n.of[0]);
      for (const c of n.of.slice(1)) s = s.intersect(sub(c));
      return s;
    }
    case 'fillet':
    case 'chamfer': {
      const s = sub(n.of);
      const r = v(n.r);
      if (!(r > 0)) return s;
      const edges = EDGE_SETS.includes(n.edges) ? n.edges : 'all';
      const [[, , z0], [, , z1]] = s.boundingBox.bounds;
      const pick = edges === 'all' ? null : (e) => (edges === 'top' ? e.inPlane('XY', z1) : edges === 'bottom' ? e.inPlane('XY', z0) : e.inDirection('Z'));
      const label = `${n.op === 'fillet' ? '모서리 R' : '모따기'} ${round(r)} mm (${{ all: '전체', top: '윗면', bottom: '바닥', vertical: '세로' }[edges]})`;
      try {
        const out = n.op === 'fillet' ? (pick ? s.fillet(r, pick) : s.fillet(r)) : (pick ? s.chamfer(r, pick) : s.chamfer(r));
        if (out) return out;
      } catch { /* 아래 */ }
      notes.push(`${label} 를 만들지 못해 빼고 그렸습니다 (R 을 줄이면 들어갈 수 있습니다).`);
      return s;
    }
    case 'move': return sub(n.of).translate((n.by || [0, 0, 0]).map((q) => v(q ?? 0)));
    case 'rotate': return sub(n.of).rotate(v(n.deg ?? 0), (n.about || [0, 0, 0]).map((q) => v(q ?? 0)), AXES[n.axis] || AXES.z);
    case 'mirror': {
      const s = sub(n.of);
      const m = s.clone().mirror(['YZ', 'XZ', 'XY'].includes(n.plane) ? n.plane : 'YZ');
      return n.keep === false ? m : s.fuse(m);
    }
    case 'array': {
      const s = sub(n.of);
      const k = copies(v(n.count ?? 1), notes);
      const step = (n.step || [0, 0, 0]).map((q) => v(q ?? 0));
      let out = s;
      for (let i = 1; i < k; i++) out = out.fuse(s.clone().translate(step.map((x) => x * i)));
      return out;
    }
    case 'polar': {
      const s = sub(n.of);
      const k = copies(v(n.count ?? 1), notes);
      const total = v(n.deg ?? 360);
      const stepDeg = Math.abs(total) >= 360 ? total / k : total / Math.max(1, k - 1);
      let out = s;
      for (let i = 1; i < k; i++) out = out.fuse(s.clone().rotate(stepDeg * i, [0, 0, 0], [0, 0, 1]));
      return out;
    }
    case 'bracket': {
      const spec = bracketSpec(n, v);
      notes.push(...spec.warnings);
      return makeBracket(R, spec).translate(at);
    }
    case 'gear':
    case 'rack': {
      const spec = n.op === 'gear' ? gearSpec(n, v) : rackSpec(n, v);
      notes.push(...spec.info, ...spec.warnings);
      return (n.op === 'gear' ? makeGear : makeRack)(R, spec).translate(at);
    }
    case 'pipe': {
      const spec = pipeSpec(n, v);
      notes.push(...spec.info, ...spec.warnings);
      return makePipe(R, spec).translate(at);
    }
    default: throw new Error(`모르는 도형: ${n.op}`);
  }
}

// 도형 안에서 정해진 종류의 노드를 모두 찾는다
function findOps(n, ops) {
  if (!n || typeof n !== 'object') return [];
  return [...(ops.includes(n.op) ? [n] : []), ...Object.values(n).flatMap((x) => findOps(x, ops))];
}

// 늘어놓는 수: 한도를 넘으면 알린다 (알리지 않고 줄이면 없는 구멍·이가 있는 줄 안다)
function copies(count, notes) {
  const k = Math.max(1, Math.round(count));
  if (k <= MAX_COPIES) return k;
  notes.push(`늘어놓기 ${k}개는 한도를 넘어 ${MAX_COPIES}개만 만들었습니다. 나머지 ${k - MAX_COPIES}개는 없습니다.`);
  return MAX_COPIES;
}

// 속 비우기: open 높이에 닿은 면을 열고 살두께만 남긴다. 실패하면 속이 찬 채로 두고 메모를 남긴다
function hollowOut(R, shape, wall, openZ, name, notes, inner = null) {
  const before = R.measureVolume(shape);
  if (inner) {
    try {
      const out = shape.clone().cut(inner.clone());
      if (R.measureVolume(out) < before * 0.98) return { shape: out, hollow: true };
    } catch { /* 껍질 연산으로 다시 해 본다 */ }
  }
  try {
    const out = shape.clone().shell(wall, (f) => f.inPlane('XY', openZ));
    // 실패하면 OpenCascade 가 원래 모양을 그대로 돌려주기도 한다 → 부피로 확인
    if (out && R.measureVolume(out) < before * 0.9) return { shape: out, hollow: true };
  } catch { /* 아래 */ }
  notes.push(`${name}: 살두께 ${round(wall)} mm 로 속을 비우지 못해 속이 찬 형상으로 두었습니다 (모서리 R 을 키우거나 살두께를 줄여 보세요).`);
  return { shape, hollow: false };
}

/**
 * 프로그램 → 부품 솔리드. 결과는 builders.js 의 buildAssembly 와 같은 모양
 * @returns {{ parts, motion: null, overall, notes }}
 */
export function buildProgram(R, program, rawParams) {
  const notes = [];
  const params = cleanProgramParams(program, rawParams);
  // 치수 칸에 범위 밖 값을 넣으면 잘라서 만든다 — 칸의 숫자와 모양이 다르다는 것을 알린다
  for (const q of program.params) {
    const n = rawParams?.[q.key];
    if (isNum(n) && Math.abs(n - params[q.key]) > 1e-9) notes.push(`${q.label} ${round(n)} 은(는) 범위(${q.min}~${q.max})를 벗어나 ${params[q.key]} 으로 만들었습니다.`);
  }
  const v = (x) => evalExpr(x, params);
  const out = [];
  for (const p of program.parts) {
    let shape;
    try { shape = makeNode(R, p.shape, v, notes); } catch (e) { throw new Error(`${p.name}: ${e?.message || '솔리드 연산이 실패했습니다'}`); }
    if (!shape) throw new Error(`${p.name}: 형상이 비었습니다`);
    if (p.mold) {
      const toothed = findOps(p.shape, ['gear', 'rack']);
      if (toothed.length) notes.push("플라스틱 기어·랙의 이는 맞물려야 해서 빼기 구배를 넣지 않았습니다. 금형 점검의 '구배' 항목은 금형 업체와 정하세요.");
      if (toothed.some((n) => n.op === 'gear' && Math.abs(v(n.helix ?? 0)) > 0.01)) notes.push("헬리컬 기어는 보통 금형에서 돌려서 뺍니다. 금형 점검의 '언더컷' 슬라이드 수는 참고만 하세요.");
    }
    const wall = p.hollow ? Math.max(0.6, v(p.hollow.wall)) : 0;
    let inner = null;
    if (p.hollow?.inner) { try { inner = makeNode(R, p.hollow.inner, v, []); } catch { inner = null; } }
    const tools = (p.cuts || []).map((c) => { try { return makeNode(R, c, v, notes); } catch (e) { notes.push(`${p.name}: 구멍 하나를 만들지 못해 뺐습니다 (${e?.message || '연산 실패'})`); return null; } }).filter(Boolean);
    const cutAll = (s) => tools.reduce((acc, t) => { try { return acc.cut(t.clone()); } catch { notes.push(`${p.name}: 구멍 하나를 내지 못했습니다`); return acc; } }, s);
    const base = { role: p.hollow ? `살두께 ${round(wall)} mm` : '', material: p.material, color: p.color, mold: !!p.mold, group: 'fixed', pull: null };
    if (p.split) {
      const full = shape.clone(); // 나누기 전 겉모양 (보강 형상이 밖으로 나가지 않게 자른다)
      const [[x0, y0, z0], [x1, y1, z1]] = shape.boundingBox.bounds;
      const at = v(p.split.at);
      if (!(at > z0 + 0.5 && at < z1 - 0.5)) {
        notes.push(`${p.name}: 나누는 높이 ${round(at)} mm 가 형상 밖이라 나누지 않았습니다.`);
      } else {
        const pad = 5;
        const lowBox = R.makeBox([x0 - pad, y0 - pad, z0 - pad], [x1 + pad, y1 + pad, at]);
        const upBox = R.makeBox([x0 - pad, y0 - pad, at], [x1 + pad, y1 + pad, z1 + pad]);
        let lower = shape.clone().intersect(lowBox), upper = shape.intersect(upBox);
        let hollowed = false;
        if (p.hollow) {
          const lo = hollowOut(R, lower, wall, at, p.split.lower, notes, inner), up = hollowOut(R, upper, wall, at, p.split.upper, notes, inner);
          lower = lo.shape; upper = up.shape; hollowed = lo.hollow && up.hollow;
        }
        let screws = null;
        if (hollowed) {
          const rf = reinforce(R, { full, lower, upper, at, wall, bounds: [[x0, y0, z0], [x1, y1, z1]], lip: params._lip ?? 0, bosses: params._bosses ?? 0, name: p.name, notes, lowBox, upBox });
          lower = rf.lower; upper = rf.upper; screws = rf.screws;
        }
        if (p.cuts) {
          lower = cutAll(lower);
          upper = cutAll(upper);
        }
        out.push({ ...base, id: `${p.id}_lower`, name: p.split.lower, shape: lower });
        out.push({ ...base, id: `${p.id}_upper`, name: p.split.upper, shape: upper, color: shade(p.color) });
        if (screws) out.push({ ...screws, id: `std_${p.id}_screws`, name: `${p.name} 체결 나사 ×${screws.count}` });
        continue;
      }
    }
    if (p.hollow) {
      const [[, , z0], [, , z1]] = shape.boundingBox.bounds;
      shape = hollowOut(R, shape, wall, p.hollow.open === 'top' ? z1 : z0, p.name, notes, inner).shape;
    }
    if (p.cuts) shape = cutAll(shape);
    out.push({ ...base, id: p.id, name: p.name, shape });
  }
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of out) {
    if (p.fastener) continue; // 전체 크기는 제품 외형만 (나사 머리는 빼고)
    const [a, b] = p.shape.boundingBox.bounds;
    lo = lo.map((x, i) => Math.min(x, a[i])); hi = hi.map((x, i) => Math.max(x, b[i]));
  }
  const overall = Number.isFinite(lo[0]) ? { x: round(hi[0] - lo[0]), y: round(hi[1] - lo[1]), z: round(hi[2] - lo[2]) } : null;
  // 한 부품이 서로 떨어진 조각이면 알린다 (일부러 묶은 것 multi 와 나사는 빼고)
  const loose = new Set(program.parts.filter((p) => p.multi).flatMap((p) => [p.id, `${p.id}_lower`, `${p.id}_upper`]));
  for (const p of out) {
    const n = p.fastener || loose.has(p.id) ? 1 : p.shape.solids?.length || 1;
    if (n > 1) notes.push(`${p.name}: 서로 떨어진 조각 ${n}개가 한 부품으로 들어 있습니다. 고무발처럼 일부러 나눈 것이 아니면 모양을 고치세요.`);
  }
  return { template: 'program', params, parts: out, motion: null, overall, notes: [...new Set(notes)] };
}

function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.round(c * 0.94));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map(f).map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

// ------------------------------------------------------------------ 금형 보강 (상·하 케이스)

export const REINFORCE_PARAMS = [
  { key: '_bosses', label: '나사 보스 수 (상·하 케이스)', def: 4, min: 0, max: 6, unit: '개', group: '금형 보강' },
  { key: '_lip', label: '맞물림 턱 높이 (0 = 없음)', def: 1.2, min: 0, max: 3, unit: 'mm', group: '금형 보강' },
];
const BOSS = { od: 6, pilot: 2.2, deg: 1, screw: 'screw_m2_6x8' }; // M2.6 태핑 나사 (플라스틱 보스용)

// 겉모양 안쪽 깊이 a~b 사이 띠 (높이 z0~z1). shell 로 바깥에서 a, b 두께 띠를 만들어 뺀다
function wallBand(R, full, z0, z1, a, b) {
  const [[x0, y0], [x1, y1]] = full.boundingBox.bounds;
  const slab = () => full.clone().intersect(R.makeBox([x0 - 5, y0 - 5, z0], [x1 + 5, y1 + 5, z1]));
  const open = (f) => f.either([(g) => g.inPlane('XY', z0), (g) => g.inPlane('XY', z1)]);
  const outer = slab().shell(b, open);
  return a > 0.01 ? outer.cut(slab().shell(a, open)) : outer;
}

// 보스 자리: 안쪽 공간에 보스(Ø6) + 살두께 + 여유가 다 들어가는 모서리 쪽 점
function bossSpots(R, full, at, n, wall, bounds) {
  if (n < 2) return [];
  const [[x0, y0], [x1, y1]] = bounds;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2;
  const rr = BOSS.od / 2 + wall + 1.2;
  const inside = (x, y) => {
    const c = R.makeCylinder(rr, 2, [x, y, at - 1], [0, 0, 1]);
    try { return R.measureVolume(full.clone().intersect(c)) >= 0.97 * Math.PI * rr * rr * 2; } catch { return false; }
  };
  const dirs = n >= 4 ? [[1, 1], [-1, 1], [-1, -1], [1, -1]] : [[1, 1], [-1, -1]];
  const spots = [];
  for (const [sx, sy] of dirs) {
    for (const k of [0.82, 0.74, 0.66, 0.58, 0.5, 0.42]) {
      const x = cx + sx * hx * k, y = cy + sy * hy * k; // 모서리 쪽부터 안으로 들어오며 찾는다
      if (inside(x, y)) { spots.push([round(x), round(y)]); break; }
    }
  }
  // 6개: 긴 변 가운데 2개 더
  if (n >= 6) for (const s of [1, -1]) { const [x, y] = hx >= hy ? [cx, cy + s * hy * 0.8] : [cx + s * hx * 0.8, cy]; for (const k of [1, 0.9, 0.8, 0.7]) { const px = hx >= hy ? x : cx + (x - cx) * k, py = hx >= hy ? cy + (y - cy) * k : y; if (inside(px, py)) { spots.push([round(px), round(py)]); break; } } }
  return spots;
}

// 맞물림 턱(아래 케이스 위로 솟은 안쪽 띠 + 위 케이스 홈)과 나사 보스(위: 나사 구멍, 아래: 통과 구멍·머리 자리)·나사
function reinforce(R, { full, lower, upper, at, wall, bounds, lip, bosses, name, notes, lowBox, upBox }) {
  let screws = null;
  if (lip > 0.2 && wall >= 1.2) {
    try {
      const ridge = wallBand(R, full, at, at + lip, wall / 2, wall);
      const groove = wallBand(R, full, at - 0.01, at + lip + 0.2, wall / 2 - 0.1, wall + 0.6);
      lower = lower.fuse(ridge);
      upper = upper.cut(groove);
    } catch { notes.push(`${name}: 맞물림 턱을 만들지 못해 뺐습니다 (모양이 복잡하면 금형 설계자가 넣습니다).`); }
  } else if (lip > 0.2) notes.push(`${name}: 살두께 ${round(wall)} mm 로는 맞물림 턱(살두께의 절반)을 넣기 어려워 뺐습니다.`);
  const n = Math.round(bosses);
  if (n >= 2) {
    const [[, , z0], [, , z1]] = bounds;
    const spots = bossSpots(R, full, at, n, wall, bounds);
    const lowOuter = full.clone().intersect(lowBox), upOuter = full.clone().intersect(upBox);
    const heads = [];
    for (const [x, y] of spots) {
      try {
        const up = boss(R, x, y, z1 + 1, at + 0.2, BOSS.od, BOSS.pilot, 8, BOSS.deg).intersect(upOuter.clone());
        const lo = pin(R, x, y, z0 - 1, at - 0.3, BOSS.od / 2 + 0.3, BOSS.deg).intersect(lowOuter.clone());
        upper = upper.fuse(up);
        lower = lower.fuse(lo).cut(screwThrough(R, x, y, z0, at - 0.3, wall, BOSS.deg));
        heads.push([x, y, round(z0 + Math.max(0.6, wall - 0.6))]);
      } catch { notes.push(`${name}: (${round(x)}, ${round(y)}) 나사 보스를 만들지 못해 뺐습니다.`); }
    }
    if (spots.length < n) notes.push(`${name}: 안쪽 공간이 좁아 나사 보스를 ${n}개 중 ${spots.length}개만 넣었습니다.`);
    if (heads.length) {
      const [sp] = buildStdParts(R, [{ std: BOSS.screw, at: heads, dir: 'z' }]);
      screws = { ...sp, count: heads.length };
    }
  }
  return { lower, upper, screws };
}
