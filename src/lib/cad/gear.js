// 기어·랙. 이 곡선(압력각 20° 인벌류트)은 공식으로만 만든다 — 만든 부피가 공식과 1% 넘게 다르면 쓰지 않는다.
// 좌표: 기어 축이 Z, 아랫면이 z = 0. 이 하나의 가운데가 +X(0°)를 본다.
//
// 노드
//   { op: 'gear', m, z, h, bore?, helix?, backlash?, mate?, at? }
//     mate = 상대 기어 잇수. 넣으면 at 에 놓인 잇수 mate 짜리 기어와 +X 쪽에서 맞물리게 스스로 자리를 잡는다
//     (중심거리 · 이 위상 · 반대 방향 비틀림). 비틀림 각은 상대 기어와 같은 값을 그대로 적는다.
//   { op: 'rack', m, len, h, base, backlash?, mate?, at? }
//     이가 +Y 를 보고 X 로 뻗는다. mate 를 넣으면 at 에 놓인 기어의 -Y 쪽에 맞물려 붙는다 (비틀림 없는 기어만).
// m 은 이직각 모듈, backlash 는 한 쌍의 이 사이 틈(피치원 위)이고 기어마다 절반씩 깎는다.

export const GEAR_LIMITS = { mMin: 0.3, mMax: 10, zMin: 10, zMax: 150, helixMax: 45 };
export const DEFAULT_BACKLASH = 0.1;
const L = GEAR_LIMITS, A0 = Math.PI / 9; // 20°
const VOLUME_TOL = 0.01;
const f = (n) => String(Math.round(n * 1000) / 1000);
const rot = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const fail = (m) => { throw new Error(m); };

export function gearMissing(n) {
  return (n.op === 'rack' ? ['m', 'len', 'h', 'base'] : ['m', 'z', 'h']).filter((k) => n[k] === undefined || n[k] === null || n[k] === '');
}

function common(n, v) {
  const m = v(n.m), h = v(n.h), backlash = v(n.backlash ?? DEFAULT_BACKLASH);
  if (!(m >= L.mMin && m <= L.mMax)) fail(`모듈 ${f(m)} 로는 만들 수 없습니다. ${L.mMin}~${L.mMax} 로 넣어 주세요`);
  if (!(h >= 0.5 && h <= 300)) fail(`두께 ${f(h)} mm 로는 만들 수 없습니다. 0.5~300 mm 로 넣어 주세요`);
  if (!(backlash >= 0 && backlash <= m * 0.4)) fail(`이 사이 틈 ${f(backlash)} mm 로는 만들 수 없습니다. 모듈 ${f(m)} 에서는 0~${f(m * 0.4)} mm 로 넣어 주세요`);
  const warnings = [];
  if (backlash < 0.05) warnings.push(`이 사이 틈이 ${f(backlash)} mm 입니다. 사출이나 가공 오차가 있으면 뻑뻑하거나 걸릴 수 있습니다.`);
  return { m, h, backlash, warnings };
}
const teeth = (x, name) => {
  const z = Math.round(x);
  if (!(z >= L.zMin && z <= L.zMax)) fail(`${name} ${f(x)} 로는 만들 수 없습니다. ${L.zMin}~${L.zMax} 로 넣어 주세요`);
  return z;
};

/** 이 모양 (축에 직각인 단면) */
export function toothForm(m, z, helixDeg, backlash) {
  const b = (helixDeg * Math.PI) / 180, mt = m / Math.cos(b), at = Math.atan(Math.tan(A0) / Math.cos(b));
  const r = (mt * z) / 2, rb = r * Math.cos(at), ra = r + m, rf = r - 1.25 * m;
  const half0 = Math.PI / (2 * z) - backlash / (4 * r) + (Math.tan(at) - at); // 기초원에서의 이 반각
  const g = { m, z, mt, at, r, rb, ra, rf, half0, pitch: (2 * Math.PI) / z };
  g.half = (p) => { if (p <= rb) return half0; const a = Math.acos(rb / p); return half0 - (Math.tan(a) - a); };
  return g;
}

export function gearSpec(n, v) {
  const { m, h, backlash, warnings } = common(n, v);
  const z = teeth(v(n.z), '잇수'), helix = v(n.helix ?? 0), bore = v(n.bore ?? 0);
  const mate = n.mate === undefined || n.mate === null || n.mate === '' ? 0 : teeth(v(n.mate), '상대 기어 잇수');
  if (!(Math.abs(helix) <= L.helixMax)) fail(`비틀림 각 ${f(helix)}° 로는 만들 수 없습니다. -${L.helixMax}~${L.helixMax}° 로 넣어 주세요`);
  const g = toothForm(m, z, helix, backlash);
  if (g.half(g.ra) * g.ra < 0.02 * m) fail('이 끝이 뾰족해져 만들 수 없습니다. 이 사이 틈을 줄이거나 잇수를 늘려 주세요');
  const maxBore = 2 * g.rf - Math.max(1, m);
  if (bore < 0) fail('축 구멍은 0 이상이어야 합니다');
  if (bore > maxBore) fail(`축 구멍 ${f(bore)} mm 가 너무 큽니다. ${f(Math.floor(maxBore * 10) / 10)} mm 이하로 넣어 주세요`);
  if (bore > 0 && g.rf - bore / 2 < 2.25 * m) warnings.push(`축 구멍과 이뿌리 사이가 ${f(g.rf - bore / 2)} mm 입니다. 이 높이(${f(2.25 * m)} mm)보다 얇으면 이뿌리가 갈라질 수 있습니다.`);
  if (z <= 16) warnings.push(`잇수 ${z} 는 적은 편이라 이뿌리가 약하고 덜 매끄럽게 돌 수 있습니다. 가능하면 17 이상을 권합니다.`);
  // 비틀림: 오른쪽 나사 방향이 +. 상대 기어는 반대로 비튼다
  const dir = mate ? -1 : 1, twist = (dir * h * Math.tan((helix * Math.PI) / 180)) / g.r;
  const area = z * sectorArea(g), volume = (area - (Math.PI * bore ** 2) / 4) * h;
  const spec = { kind: 'gear', m, z, h, bore, helix, backlash, mate, twist, form: g, volume, warnings, dx: 0, turn: 0, info: [] };
  if (mate) {
    const p = toothForm(m, mate, helix, backlash);
    spec.partner = p; spec.dx = p.r + g.r;
    spec.turn = Math.PI + Math.PI / z; // 상대 기어의 0° 이가 이 기어의 골에 들어가게
    const mesh = meshGears(p, g, spec.dx);
    spec.mesh = mesh;
    spec.info.push(`기어 한 쌍 (잇수 ${mate}·${z}): 중심거리 ${f(spec.dx)} mm, 바깥지름 ${f(2 * p.ra)} · ${f(2 * g.ra)} mm. ${meshText(mesh)}`);
  } else spec.info.push(`기어 (모듈 ${f(m)}, 잇수 ${z}): 피치원 ${f(2 * g.r)} mm, 바깥지름 ${f(2 * g.ra)} mm`);
  return spec;
}

export function rackSpec(n, v) {
  const { m, h, backlash, warnings } = common(n, v);
  const len = v(n.len), base = v(n.base), p = Math.PI * m;
  const mate = n.mate === undefined || n.mate === null || n.mate === '' ? 0 : teeth(v(n.mate), '상대 기어 잇수');
  if (!(len >= p + 0.1 && len <= 1000)) fail(`랙 길이 ${f(len)} mm 로는 만들 수 없습니다. ${f(Math.ceil((p + 0.1) * 10) / 10)}~1000 mm 로 넣어 주세요`);
  if (!(base >= 0.5)) fail(`받침 높이 ${f(base)} mm 가 너무 얇습니다. 0.5 mm 이상으로 넣어 주세요`);
  if (base < m) warnings.push(`랙 받침 높이 ${f(base)} mm 가 모듈보다 얇아 휠 수 있습니다.`);
  // mate 기어의 -Y 쪽에서 가장 가까운 이에 골이 오도록 민다
  const partner = mate ? toothForm(m, mate, 0, backlash) : null;
  const k = mate ? Math.round((-mate) / 4) : 0; // -90° 에 가장 가까운 이
  const shift = mate ? ((k * 2 * Math.PI) / mate + Math.PI / 2) * partner.r + p / 2 : 0;
  const centers = [];
  for (let i = -Math.ceil(len / p) - 1; i <= Math.ceil(len / p) + 1; i++) { const c = shift + i * p; if (Math.abs(c) + p / 2 <= len / 2 + 1e-9) centers.push(c); }
  if (!centers.length) fail(`랙 길이 ${f(len)} mm 에 온전한 이가 들어가지 않습니다. ${f(Math.ceil(2 * p * 10) / 10)} mm 이상으로 넣어 주세요`);
  if (centers.length > 200) fail(`랙 이가 ${centers.length}개로 너무 많습니다. 200개까지 만들 수 있습니다`);
  const w0 = p / 4 - backlash / 4, tan = Math.tan(A0);
  const volume = (len * base + centers.length * 2.25 * m * (2 * w0 + 0.25 * m * tan)) * h;
  const spec = { kind: 'rack', m, h, len, base, backlash, mate, partner, centers, shift, w0, tan, volume, warnings, info: [] };
  if (mate) {
    spec.mesh = meshRack(partner, spec, partner.r);
    spec.info.push(`랙과 기어 (잇수 ${mate}): 랙 피치선은 기어 중심에서 ${f(partner.r)} mm, 기어 한 바퀴에 ${f(Math.PI * 2 * partner.r)} mm 움직입니다. ${meshText(spec.mesh)}`);
  } else spec.info.push(`랙 (모듈 ${f(m)}): 이 ${centers.length}개, 이 간격 ${f(p)} mm, 전체 높이 ${f(base + 2.25 * m)} mm`);
  return spec;
}

// ------------------------------------------------------------------ 이 테두리와 면적 (0° 가운데 이 하나, 공식 그대로)
function outline(g, n = 40) {
  const lo = Math.max(g.rb, g.rf), right = [];
  if (g.rf < g.rb) right.push([g.rf, -g.half0]);
  for (let i = 0; i <= n; i++) { const p = lo + (g.ra - lo) * (i / n) ** 2; right.push([p, -g.half(p)]); }
  const tip = g.half(g.ra), arc = [];
  for (let i = 1; i < 8; i++) arc.push([g.ra, -tip + (2 * tip * i) / 8]);
  return [...right, ...arc, ...right.map(([p, a]) => [p, -a]).reverse()].map(([p, a]) => [p * Math.cos(a), p * Math.sin(a)]);
}
// 이 하나 몫의 부채꼴 면적: 이(중심까지) + 골 바닥 원호
function sectorArea(g) {
  const t = (p) => Math.tan(Math.acos(Math.min(1, g.rb / p)));
  // ∫ half(p)·p dp (이 반쪽) 를 t = tan(압력각) 으로 바꿔 심프슨으로 더한다 (기초원 근처도 매끈하다)
  const t0 = t(Math.max(g.rb, g.rf)), t1 = t(g.ra), N = 64, k = (t1 - t0) / N;
  let s = 0;
  for (let i = 0; i <= N; i++) { const u = t0 + k * i, half = g.half0 - (u - Math.atan(u)); s += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * half * g.rb ** 2 * u; }
  s = (s * k) / 3;
  if (g.rf < g.rb) s += g.half0 * (g.rb ** 2 - g.rf ** 2) / 2;
  return 2 * s + (g.pitch * g.rf ** 2) / 2;
}

// ------------------------------------------------------------------ 맞물림 검사 (평면 계산)
// 이 하나만큼 굴리면서 서로의 테두리 점이 상대 이 속으로 얼마나 들어가는지 잰다.
const near = (a, step) => a - Math.round(a / step) * step;
function depthInGear(g, x, y, turn) {
  const p = Math.hypot(x, y);
  if (p >= g.ra) return 0;
  if (p <= g.rf) return g.rf - p;
  const d = g.half(p) - Math.abs(near(Math.atan2(y, x) - turn, g.pitch));
  return d <= 0 ? 0 : Math.min(d * Math.min(p, g.rb), g.ra - p);
}
const STEPS = 48;
// 계산이 한 번이라도 깨지면 실패로 끝낸다 (뒤의 정상 값에 덮여 '겹침 없음'이 되지 않게)
const deeper = (a, d) => { if (!Number.isFinite(d)) throw new Error('맞물림 계산 실패'); return Math.max(a, d); };
const result = (depth) => ({ ok: depth < 0.001, depth });
function meshText(r) {
  if (r.failed) return '맞물림 계산에 실패해 겹치는지 확인하지 못했습니다. 돌려 보기 전에 꼭 확인하세요.';
  return r.ok ? '이 하나만큼 돌려 보아 겹치지 않습니다.' : `돌리면 이가 ${f(Math.ceil(r.depth * 1000) / 1000)} mm 파고듭니다. 이 사이 틈을 늘리거나 잇수를 늘려 주세요.`;
}

/** a 는 원점(0° 이가 +X), b 는 (dist, 0) */
export function meshGears(a, b, dist) {
  try {
    const A = outline(a), B = outline(b);
    let depth = 0;
    for (let s = 0; s < STEPS; s++) {
      const ta = (a.pitch * s) / STEPS, tb = Math.PI + b.pitch / 2 - (b.pitch * s) / STEPS;
      const each = (g, pts, turn, face, put) => {
        const k0 = Math.round((face - turn) / g.pitch);
        for (let k = k0 - 3; k <= k0 + 3; k++) for (const q of pts) { const w = rot(q, turn + k * g.pitch); depth = deeper(depth, put(w)); }
      };
      each(a, A, ta, 0, ([x, y]) => depthInGear(b, x - dist, y, tb));
      each(b, B, tb, Math.PI, ([x, y]) => depthInGear(a, x + dist, y, ta));
    }
    return result(depth);
  } catch { return { failed: true }; }
}

/** 기어 g 는 원점, 랙 피치선은 y = -dist */
export function meshRack(g, rack, dist) {
  try {
    const { m, w0, tan, shift } = rack, p = Math.PI * m, G = outline(g), cos = Math.cos(A0);
    const inRack = (x, y, move) => { if (y >= m) return 0; if (y <= -1.25 * m) return -1.25 * m - y; const d = w0 - y * tan - Math.abs(near(x - shift - move, p)); return d <= 0 ? 0 : Math.min(d * cos, m - y); };
    const tooth = [];
    for (let i = 0; i <= 40; i++) { const y = -1.25 * m + (2.25 * m * i) / 40; tooth.push([-(w0 - y * tan), y], [w0 - y * tan, y]); }
    for (let i = 1; i < 8; i++) tooth.push([(w0 - m * tan) * (i / 4 - 1), m]);
    let depth = 0;
    for (let s = 0; s < STEPS; s++) {
      const turn = (g.pitch * s) / STEPS, move = turn * g.r; // 기어가 왼쪽으로 돌면 아래쪽 이는 +X 로 간다
      const k0 = Math.round((-Math.PI / 2 - turn) / g.pitch), c0 = Math.round((-shift - move) / p);
      for (let k = -3; k <= 3; k++) {
        for (const q of G) { const [x, y] = rot(q, turn + (k0 + k) * g.pitch); depth = deeper(depth, inRack(x, y + dist, move)); }
        for (const [x, y] of tooth) depth = deeper(depth, depthInGear(g, x + shift + move + (c0 + k) * p, y - dist, turn));
      }
    }
    return result(depth);
  } catch { return { failed: true }; }
}

// ------------------------------------------------------------------ 솔리드 (R = replicad)
function gearPen(R, g) {
  const inv = (t) => rot([g.rb * (Math.cos(t) + t * Math.sin(t)), g.rb * (Math.sin(t) - t * Math.cos(t))], -g.half0);
  const der = (t) => rot([g.rb * t * Math.cos(t), g.rb * t * Math.sin(t)], -g.half0);
  const under = g.rf < g.rb - 1e-6; // 이뿌리가 기초원보다 안쪽이면 그 사이는 곧은 선
  const t0 = under ? 0 : Math.sqrt((g.rf / g.rb) ** 2 - 1), t1 = Math.sqrt((g.ra / g.rb) ** 2 - 1), segs = 2, right = [];
  for (let i = 0; i < segs; i++) {
    const u = t0 + ((t1 - t0) * i) / segs, w = t0 + ((t1 - t0) * (i + 1)) / segs, k = (w - u) / 3;
    const p0 = inv(u), p3 = inv(w), d0 = der(u), d3 = der(w);
    right.push([p0, [p0[0] + d0[0] * k, p0[1] + d0[1] * k], [p3[0] - d3[0] * k, p3[1] - d3[1] * k], p3]);
  }
  const flip = ([x, y]) => [x, -y];
  const left = right.map((q) => q.map(flip).reverse()).reverse();
  const ang = Math.atan2(right[0][0][1], right[0][0][0]), foot = [g.rf * Math.cos(ang), g.rf * Math.sin(ang)];
  const mid = [g.rf * Math.cos(g.pitch / 2), g.rf * Math.sin(g.pitch / 2)];
  let pen = R.draw(foot);
  for (let i = 0; i < g.z; i++) {
    const K = (q) => rot(q, g.pitch * i);
    if (under) pen = pen.lineTo(K(right[0][0]));
    for (const q of right) pen = pen.cubicBezierCurveTo(K(q[3]), K(q[1]), K(q[2]));
    pen = pen.threePointsArcTo(K(left[0][0]), K([g.ra, 0]));
    for (const q of left) pen = pen.cubicBezierCurveTo(K(q[3]), K(q[1]), K(q[2]));
    if (under) pen = pen.lineTo(K(flip(foot)));
    pen = pen.threePointsArcTo(i === g.z - 1 ? foot : K(rot(foot, g.pitch)), K(mid));
  }
  return pen.close();
}

const verify = (R, s, out, name) => {
  if (!(Math.abs(R.measureVolume(out) / s.volume - 1) <= VOLUME_TOL)) throw new Error(`${name} 모양이 계산과 맞지 않아 만들지 않았습니다. 치수를 조금 바꿔 다시 해 보세요`);
  return out;
};

export function makeGear(R, s) {
  const deg = 180 / Math.PI, twist = s.twist * deg;
  let out = gearPen(R, s.form).sketchOnPlane('XY').extrude(s.h, Math.abs(twist) > 1e-6 ? { twistAngle: twist } : undefined);
  if (s.bore > 0.01) out = out.cut(R.makeCylinder(s.bore / 2, s.h + 2, [0, 0, -1]));
  verify(R, s, out, '기어');
  if (s.turn) out = out.rotate(s.turn * deg, [0, 0, 0], [0, 0, 1]);
  return s.dx ? out.translate([s.dx, 0, 0]) : out;
}

export function makeRack(R, s) {
  const { m, w0, tan, len } = s, lo = -1.25 * m, bottom = lo - s.base;
  let pen = R.draw([-len / 2, bottom]).lineTo([len / 2, bottom]).lineTo([len / 2, lo]);
  for (const c of [...s.centers].reverse()) pen = pen.lineTo([c + w0 - lo * tan, lo]).lineTo([c + w0 - m * tan, m]).lineTo([c - w0 + m * tan, m]).lineTo([c - w0 + lo * tan, lo]);
  const out = verify(R, s, pen.lineTo([-len / 2, lo]).close().sketchOnPlane('XY').extrude(s.h), '랙');
  return s.mate ? out.translate([0, -s.partner.r, 0]) : out;
}
