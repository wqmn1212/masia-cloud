// 4차(1): 스프루 · 러너 · 게이트 배치 (빼기 방향 +Z 좌표, 순수 계산 — 워커와 검사 스크립트가 함께 쓴다)
//  게이트 폭 W = n·√A / 30, 깊이 h = n·t (Pye 공식, n = 재질 상수, A = 제품 겉넓이 mm², t = 살 두께)
//  러너 지름 D = √W · ∜L / 3.7 (W = 제품 무게 g, L = 러너 길이 mm), 살 두께 + 1.5mm 이상, 표준 지름으로 올림
//  스프루: 노즐 구멍 3mm + 0.5, 한쪽 1° 테이퍼, 아래 끝은 러너 지름 이상. 스프루 아래 코어에 콜드 슬러그 웰(1.5D)
export const RUNNER_SIZES = [3, 4, 5, 6, 8, 10, 12];
export const GATE_TYPES = [
  ['auto', '자동 (긴 변 가운데 사이드 게이트)'], ['+X', '사이드 게이트 +X 쪽'], ['-X', '사이드 게이트 −X 쪽'],
  ['+Y', '사이드 게이트 +Y 쪽'], ['-Y', '사이드 게이트 −Y 쪽'], ['direct', '직접 게이트 (제품 윗면 가운데)'],
];
const NOZZLE = 3;
const TAPER = Math.tan(Math.PI / 180);
export const r1 = (v) => Math.round(v * 10) / 10;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const upSize = (v, list) => list.find((s) => s >= v) || list[list.length - 1];

export const overlap = (A, B, pad = 0) => [0, 1, 2].every((q) => A[0][q] < B[1][q] + pad && A[1][q] > B[0][q] - pad);
export const cellXY = (hf, k) => { const i = k % hf.nx; return [hf.x0 + (i + 0.5) * hf.g, hf.y0 + ((k - i) / hf.nx + 0.5) * hf.g]; };

/** 제품이 있는 칸의 XY 범위 · 높이 범위 */
export function productExtent(hf) {
  const e = [[Infinity, -Infinity], [Infinity, -Infinity]];
  let zlo = Infinity, zhi = -Infinity;
  for (let k = 0; k < hf.state.length; k++) {
    if (hf.state[k] !== 1) continue;
    const c = cellXY(hf, k);
    for (const q of [0, 1]) { e[q][0] = Math.min(e[q][0], c[q] - hf.g / 2); e[q][1] = Math.max(e[q][1], c[q] + hf.g / 2); }
    zlo = Math.min(zlo, hf.lo[k]); zhi = Math.max(zhi, hf.top[k]);
  }
  return { xy: e, z: [zlo, zhi] };
}

const maxDist = (hf, p) => {
  let m = 0;
  for (let k = 0; k < hf.state.length; k++) if (hf.state[k] === 1) { const c = cellXY(hf, k); m = Math.max(m, Math.hypot(c[0] - p[0], c[1] - p[1])); }
  return m;
};

/** 바깥에서 가운데 줄을 따라 들어가다 처음 만나는, 파팅면에 닿은 제품 옆면 */
function sideEntry(hf, axis, sign, ext) {
  const { nx, ny, g, x0, y0, state, lo, hi, pz } = hf;
  const o = 1 - axis, org = [x0, y0], cnt = [nx, ny];
  const mid = Math.floor(((ext[o][0] + ext[o][1]) / 2 - org[o]) / g);
  for (let off = 0; off < cnt[o] / 2; off++) {
    for (const s of off ? [mid + off, mid - off] : [mid]) {
      if (s < 0 || s >= cnt[o]) continue;
      for (let t = 0; t < cnt[axis]; t++) {
        const a = sign > 0 ? cnt[axis] - 1 - t : t;
        const k = axis === 0 ? s * nx + a : a * nx + s;
        if (state[k] !== 1) continue;
        if (lo[k] > pz + 0.3 || hi[k] < pz - 0.3) break;
        const p = [0, 0];
        p[axis] = org[axis] + (a + (sign > 0 ? 1 : 0)) * g;
        p[o] = org[o] + (s + 0.5) * g;
        return { p, up: hi[k] - pz >= pz - lo[k] };
      }
    }
  }
  return null;
}

function sprueOf(x, y, z0, z1, minBottom) {
  const len = z1 - z0;
  const d1 = r1(Math.max(NOZZLE + 0.5, minBottom + 0.5 - 2 * len * TAPER));
  return { x: r1(x), y: r1(y), z0, z1, d1, d2: r1(d1 + 2 * len * TAPER), len: r1(len) };
}

function sidePlan(hf, side, { ext, gateW, gateH, land, t, weightG, B0, B1, avoid }) {
  const axis = side[1] === 'X' ? 0 : 1, sign = side[0] === '+' ? 1 : -1, o = 1 - axis, pz = hf.pz;
  const e = sideEntry(hf, axis, sign, ext);
  if (!e) return null;
  const edge = e.p[axis];
  const steel = sign > 0 ? B1[axis] - edge : edge - B0[axis];
  const D0 = upSize(Math.max(t + 1.5, 4), RUNNER_SIZES);
  const room = steel - land - 8 - D0 / 2;
  const Lr = r1(clamp(10 + D0, 4, room));
  const D = upSize(Math.max(t + 1.5, 4, (Math.sqrt(weightG) * Math.pow(Lr, 0.25)) / 3.7), RUNNER_SIZES);
  const at = (dist, z = pz) => { const q = [0, 0, z]; q[axis] = edge + sign * dist; q[o] = e.p[o]; return q; };
  const span = (u, v, w, zr) => {
    const A = [0, 0, zr[0]], B = [0, 0, zr[1]];
    A[axis] = Math.min(u, v); B[axis] = Math.max(u, v); A[o] = e.p[o] - w / 2; B[o] = e.p[o] + w / 2;
    return [A, B];
  };
  const gate = span(edge - sign * 0.3, edge + sign * land, gateW, e.up ? [pz, pz + gateH] : [pz - gateH, pz]);
  const sp = at(land + Lr);
  const sprue = sprueOf(sp[0], sp[1], pz, B1[2], D);
  const well = { d: D, depth: r1(1.5 * D) };
  const dir = [0, 0, 0]; dir[axis] = sign;
  const boxes = [
    gate,
    span(edge + sign * (land - 0.2), sp[axis], D, [pz - D / 2, pz + D / 2]),
    [[sp[0] - sprue.d2 / 2, sp[1] - sprue.d2 / 2, pz], [sp[0] + sprue.d2 / 2, sp[1] + sprue.d2 / 2, B1[2]]],
    [[sp[0] - D / 2, sp[1] - D / 2, pz - well.depth], [sp[0] + D / 2, sp[1] + D / 2, pz]],
  ];
  return {
    type: 'side', side, flowFrom: e.p, boxes, room: r1(room),
    clash: boxes.some((b) => avoid.some((a) => overlap(b, a, 1))),
    gate: { box: gate, w: gateW, h: gateH, land, up: e.up, at: e.p.map(r1) },
    runner: { from: at(land - 0.2), dir, len: r1(Lr + 0.2), d: D },
    sprue, well,
  };
}

function directPlan(hf, { ext, t, B1 }) {
  const mid = [(ext[0][0] + ext[0][1]) / 2, (ext[1][0] + ext[1][1]) / 2];
  let best = -1, bd = Infinity;
  for (let k = 0; k < hf.state.length; k++) {
    if (hf.state[k] !== 1) continue;
    const c = cellXY(hf, k), dd = Math.hypot(c[0] - mid[0], c[1] - mid[1]);
    if (dd < bd) { bd = dd; best = k; }
  }
  const c = cellXY(hf, best);
  const z = hf.top[best];
  const sprue = sprueOf(c[0], c[1], z, B1[2], 0);
  const notes = ['직접 게이트는 제품 윗면(캐비티 쪽, 보통 외관면)에 게이트 자국이 남아 뜯어낸 뒤 다듬어야 합니다'];
  if (sprue.d2 > 2 * t + 1) notes.push(`게이트 자국 Ø${sprue.d2}mm 가 살 두께(${t}mm)에 비해 커서 게이트 둘레가 수축 · 함몰될 수 있습니다. 캐비티 위 여유를 줄여 스프루를 짧게 하거나 핀 포인트(3단 금형) · 핫 러너를 검토하세요`);
  return {
    type: 'direct', flowFrom: c, notes, sprue, runner: null, well: null,
    gate: { d: sprue.d2, at: c.map(r1) },
    boxes: [[[c[0] - sprue.d2 / 2, c[1] - sprue.d2 / 2, z], [c[0] + sprue.d2 / 2, c[1] + sprue.d2 / 2, B1[2]]]],
  };
}

/** 게이트 · 러너 · 스프루. avoid = 슬라이드 · 리프터 블록 상자 (겹치는 쪽은 자동에서 건너뛴다) */
export function planFeed(hf, { type = 'auto', wall, weightG, areaMm2, mat, B0, B1, avoid = [] }) {
  const t = Math.max(0.5, wall);
  const { xy: ext, z } = productExtent(hf);
  const ctx = { ext, t, weightG, B0, B1, avoid, land: 1, gateW: r1(clamp((mat.gateN * Math.sqrt(areaMm2)) / 30, 1, 12)), gateH: r1(clamp(mat.gateN * t, 0.5, 3)) };
  const notes = [];
  const long = ext[0][1] - ext[0][0] >= ext[1][1] - ext[1][0];
  const order = type === 'auto' ? (long ? ['+Y', '-Y', '+X', '-X'] : ['+X', '-X', '+Y', '-Y']) : type === 'direct' ? [] : [type];
  let plan = null;
  for (const side of order) {
    const p = sidePlan(hf, side, ctx);
    if (!p) { if (type !== 'auto') notes.push(`${side} 쪽에서 파팅면에 닿는 제품 옆면을 찾지 못했습니다`); continue; }
    if (type === 'auto' && (p.clash || p.room < 6)) continue;
    if (p.clash) notes.push(`${side} 쪽 게이트 · 러너가 슬라이드 · 리프터 블록과 겹칩니다. 다른 쪽을 고르세요`);
    if (p.room < 6) notes.push(`${side} 쪽 옆 강재 여유가 좁아 러너가 ${p.runner.len}mm 로 짧습니다. 2차에서 옆 여유를 늘리세요`);
    plan = p; break;
  }
  if (!plan) {
    if (type !== 'direct') notes.push('옆에서 넣을 수 있는 게이트 자리가 없어 직접 게이트로 바꿨습니다');
    plan = directPlan(hf, ctx);
    notes.push(...plan.notes);
  }
  const L = r1(maxDist(hf, plan.flowFrom) + (z[1] - z[0]));
  const ratio = Math.round(L / t);
  if (ratio > mat.lt) notes.push(`유동 길이 ${L}mm ÷ 살 두께 ${t}mm = ${ratio} — ${mat.name} 참고 한계 ${mat.lt} 를 넘어 끝까지 안 찰 수 있습니다. 게이트를 2곳으로 늘리거나 가운데 직접 게이트 · 살 두께 보강을 검토하세요`);
  if (mat.rubber) notes.push('실리콘은 콜드 러너 · 니들 밸브(LSR) 또는 압축 · 트랜스퍼(HTV) 방식이라 이 러너 치수는 참고용입니다');
  return { ...plan, notes, flow: { length: L, ratio, limit: mat.lt } };
}