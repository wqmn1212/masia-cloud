// 실제 STEP 금형 2·3차 (OpenCascade · replicad B-rep 연산)
// split: 제품 솔리드를 빼기 방향이 +Z 가 되게 돌리고 수축률만큼 키운 뒤, 금형 블록에서 빼서 코어(가동측) · 캐비티(고정측)로 나눈다.
//        나누는 면은 제품 바깥에서는 파팅 평면, 제품 안쪽에서는 높이맵(제품 살 속)을 따라가므로 컵 모양 안쪽 강재는 코어로 간다.
// mech:  슬라이드 · 리프터 블록을 잘라내고 이젝터 핀 구멍 · 핀을 넣는다.
import opencascade from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import * as R from 'replicad';
import { buildHeightfield, ringRects } from './heightfield.js';
import { placeEjectors, ejectStroke, defaultPinCount } from './ejectors.js';
import { planFeed } from './feedPlan.js';
import { planCooling } from './coolPlan.js';
import { applyOps, boxShape } from './editOps.js';

let ready = null;
let cur = null; // { base{core, cavity}, product, hf, xf, B0, B1, pz, core, cavity, mechs[], pins[] }
const init = () => {
  if (!ready) { ready = opencascade({ locateFile: () => wasmUrl }).then((oc) => R.setOC(oc)); ready.catch(() => { ready = null; }); }
  return ready;
};
const post = (msg, transfer) => self.postMessage(msg, transfer || []);
const ROT = { 'z+': null, 'z-': [180, [1, 0, 0]], 'x+': [-90, [0, 1, 0]], 'x-': [90, [0, 1, 0]], 'y+': [90, [1, 0, 0]], 'y-': [-90, [1, 0, 0]] };
const rotV = (v, rot) => {
  if (!rot) return v.slice();
  const a = (rot[0] * Math.PI) / 180, co = Math.cos(a), s = Math.sin(a);
  const [x, y, z] = v;
  return rot[1][0] ? [x, y * co - z * s, y * s + z * co] : [x * co + z * s, y, -x * s + z * co];
};
const tp = (p, xf) => rotV(p, xf.rot).map((v, k) => xf.c[k] + (v - xf.c[k]) * xf.f);
const tBox = (b, xf) => {
  const pts = [];
  for (const x of [b[0][0], b[1][0]]) for (const y of [b[0][1], b[1][1]]) for (const z of [b[0][2], b[1][2]]) pts.push(tp([x, y, z], xf));
  return [[0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]))), [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])))];
};
const meshOf = (shape, tol = 0.05) => {
  const m = shape.mesh({ tolerance: tol, angularTolerance: 0.15 });
  return { positions: Float32Array.from(m.vertices), indices: Uint32Array.from(m.triangles) };
};
const meshArea = ({ positions: V, indices: F }) => {
  let s = 0;
  for (let t = 0; t < F.length; t += 3) {
    const a = F[t] * 3, b = F[t + 1] * 3, c = F[t + 2] * 3;
    const u = [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]], v = [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]];
    s += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return s;
};
// 스프루처럼 위아래 지름이 다른 원뿔대 (z0 에서 지름 d0, z1 에서 d1)
const cone = (x, y, z0, z1, d0, d1) => R.drawCircle(d0 / 2).translate(x, y).sketchOnPlane('XY', z0)
  .loftWith(R.drawCircle(d1 / 2).translate(x, y).sketchOnPlane('XY', z1));
const vol = (s) => { try { return s ? R.measureVolume(s) : 0; } catch { return 0; } };
const box = (a, b) => R.makeBox(a, b);
const r1 = (v) => Math.round(v * 10) / 10;

function pickSolid(shape, target) {
  const solids = shape.solids?.length ? shape.solids : [shape];
  const score = (s) => { const [a, b] = s.boundingBox.bounds; return [0, 1, 2].reduce((t, k) => t + Math.abs(a[k] - target[0][k]) + Math.abs(b[k] - target[1][k]), 0); };
  return solids.reduce((best, s) => (score(s) < score(best) ? s : best));
}

async function split(d, progress) {
  await init();
  progress('실제 STEP 솔리드 읽는 중');
  const shape = await R.importSTEP(new Blob([d.buffer]));
  let solid = pickSolid(shape, d.target);
  const rot = ROT[d.axis];
  if (rot) solid = solid.rotate(rot[0], [0, 0, 0], rot[1]);
  const [mn0, mx0] = solid.boundingBox.bounds;
  const c = [0, 1, 2].map((k) => (mn0[k] + mx0[k]) / 2);
  const xf = { rot, c, f: 1 + d.shrinkPct / 100 };
  progress(`수축률 ${d.shrinkPct}% 만큼 키우는 중`);
  const product = solid.scale(xf.f, c);
  const [mn, mx] = product.boundingBox.bounds;
  let pz = Math.min(mx[2], Math.max(mn[2], c[2] + (d.partingH - c[2]) * xf.f + (d.offset || 0)));
  // 제품 끝면 0.3mm 안쪽이면 끝면에 딱 맞춘다: 0.05mm 같은 얇은 틈이 남으면 OCC 불리언이 조용히 틀린 결과를 낸다
  if (pz - mn[2] < 0.3) pz = mn[2];
  else if (mx[2] - pz < 0.3) pz = mx[2];
  const { side, top, bottom } = d.margin;
  const B0 = [mn[0] - side, mn[1] - side, mn[2] - bottom];
  const B1 = [mx[0] + side, mx[1] + side, mx[2] + top];
  progress('제품 높이맵으로 파팅면 찾는 중');
  const pm = meshOf(product, 0.05);
  const hf = buildHeightfield(pm.positions, pm.indices, [mn, mx], pz);
  const rects = ringRects(hf);
  progress('금형 블록에서 제품 자리 빼는 중');
  const hollow = box(B0, B1).cut(product.clone());
  // 높이맵 칸 수천 개를 상자로 합치면 휜 제품에서 수십 분이 걸린다. 파팅 평면 아래 블록을 코어로 두고,
  // 제품 테두리에서 바깥과 이어지는 통로(아치 · 구멍 밑 · 파팅보다 낮은 끝단)만 상자 몇 개로 올리고 내린 뒤,
  // 캐비티 중 블록 윗면에 닿지 않는 덩어리(제품 안쪽에 갇힌 강재)는 코어로 보낸다
  progress(`파팅면으로 코어 · 캐비티 나누는 중 (테두리 계단 ${rects.length}곳)`);
  const up = rects.filter((r) => r.kind === 'up' && r.h > pz + 0.01).map((r) => box([r.x[0], r.y[0], pz - 0.01], [r.x[1], r.y[1], r.h]));
  const down = rects.filter((r) => r.kind === 'dn' && r.h < pz - 0.01).map((r) => box([r.x[0], r.y[0], r.h], [r.x[1], r.y[1], pz + 0.01]));
  let core = box(B0, [B1[0], B1[1], pz]);
  if (up.length) core = core.fuse(R.makeCompound(up));
  if (down.length) core = core.cut(R.makeCompound(down));
  core = core.cut(product.clone());
  let cavity = hollow.cut(core.clone());
  const solidsOf = (sh) => (sh && sh.solids && sh.solids.length ? sh.solids : sh ? [sh] : []).filter((x) => vol(x) > 0.01);
  const pieces = solidsOf(cavity);
  // 블록 윗면에 닿지 않는 덩어리 중 "들어 올리면 제품에 걸리고, 내리면 걸리지 않는" 것만 코어로 보낸다 (제품 밑에 갇힌 강재)
  const hits = (x, dz) => { try { return vol(x.clone().translate([0, 0, dz]).intersect(product.clone())); } catch { return 0; } };
  const trapped = pieces.filter((x) => Math.abs(x.boundingBox.bounds[1][2] - B1[2]) > 0.01 && hits(x, 0.5) > hits(x, -0.5) + 0.01);
  if (trapped.length && trapped.length < pieces.length) {
    core = trapped.reduce((a, b) => a.fuse(b), core);
    cavity = pieces.filter((x) => !trapped.includes(x)).reduce((a, b) => a.fuse(b));
  }
  cur = {
    base: { core: core.clone(), cavity: cavity.clone() }, after: { core: core.clone(), cavity: cavity.clone() },
    core, cavity, product, hf, xf, B0, B1, pz, area: meshArea(pm), mechs: [], pins: [], pinPlan: [], avoid: [], feed: null,
  };
  progress('화면용 형상 만드는 중');
  const meshes = { cavity: meshOf(cavity), core: meshOf(core), product: pm };
  const result = {
    meshes, parting_z: pz, raised: rects.length,
    block_mm: [0, 1, 2].map((k) => r1(B1[k] - B0[k])),
    cavity_h: r1(B1[2] - pz), core_h: r1(pz - B0[2]),
    vol: { cavity: vol(cavity), core: vol(core), product: vol(product) },
    product_mm: [0, 1, 2].map((k) => Math.round((mx[k] - mn[k]) * 100) / 100),
  };
  return [result, Object.values(meshes).flatMap((m) => [m.positions.buffer, m.indices.buffer])];
}

function mech(d, progress) {
  if (!cur) throw new Error('먼저 코어 · 캐비티를 만들어 주세요');
  const { xf, B0, B1, pz, product, hf } = cur;
  let core = cur.base.core.clone();
  let cavity = cur.base.cavity.clone();
  const stroke = ejectStroke(hf);
  const mechs = [];
  const avoid = [];
  for (const [n, u] of d.undercuts.entries()) {
    progress(`${u.kind === 'slide' ? '슬라이드' : '리프터'} ${n + 1} 잘라내는 중`);
    const ub = tBox(u.box, xf);
    const r = rotV(u.release, xf.rot);
    const a = ub[0].map((v) => v - 1), b = ub[1].map((v) => v + 1);
    a[2] = Math.max(a[2], B0[2]); b[2] = Math.min(b[2], B1[2]);
    const depth = Math.ceil((u.depth * xf.f + 2) * 2) / 2;
    const notes = [];
    if (u.kind === 'slide') {
      const k = Math.abs(r[0]) >= Math.abs(r[1]) ? 0 : 1;
      const sign = r[k] >= 0 ? 1 : -1;
      if (Math.abs(r[2]) > 0.7) notes.push('빼는 방향이 금형 여는 방향에 가깝습니다. 슬라이드보다 형상 수정이 나을 수 있습니다');
      if (sign > 0) b[k] = B1[k]; else a[k] = B0[k];
      const pa = a.slice(), pb = b.slice();
      if (sign > 0) pa[k] = ub[1][k] + 0.5; else pb[k] = ub[0][k] - 0.5;
      const blocked = pa[k] < pb[k] && vol(product.clone().intersect(box(pa, pb))) > 1;
      if (blocked) notes.push('슬라이드가 빠지는 길에 제품이 걸립니다. 형상 수정이 필요합니다');
      const pieces = [core.clone().intersect(box(a, b)), cavity.clone().intersect(box(a, b))].filter((s) => vol(s) > 0.01);
      core = core.cut(box(a, b)); cavity = cavity.cut(box(a, b));
      const body = pieces.length === 2 ? pieces[0].fuse(pieces[1]) : pieces[0];
      if (body) mechs.push({ kind: 'slide', no: n + 1, shape: body, axis: k, sign, stroke: depth, blocked, notes, size: [0, 1, 2].map((q) => r1(b[q] - a[q])) });
    } else {
      const k = Math.abs(r[0]) >= Math.abs(r[1]) ? 0 : 1;
      const liftDir = { axis: k, sign: r[k] >= 0 ? 1 : -1 };
      a[2] = B0[2];
      if (b[2] > pz + 0.5) notes.push('언더컷이 파팅면보다 위(캐비티 쪽)에 있어 리프터로 빼기 어렵습니다');
      const angle = (Math.atan(depth / stroke) * 180) / Math.PI;
      if (angle > 12) notes.push(`리프터 각도 ${r1(angle)}° — 12° 를 넘으면 마모 · 걸림이 생깁니다. 이젝터 행정을 늘리거나 형상을 바꾸세요`);
      const body = core.clone().intersect(box(a, b));
      core = core.cut(box(a, b));
      if (vol(body) > 0.01) mechs.push({ kind: 'lifter', no: n + 1, shape: body, ...liftDir, stroke: depth, angle: r1(angle), notes, size: [0, 1, 2].map((q) => r1(b[q] - a[q])) });
    }
    avoid.push([a, b]);
  }
  progress('이젝터 핀 자리 고르는 중');
  const lifters = mechs.filter((m) => m.kind === 'lifter').length;
  const count = d.pinCount || defaultPinCount(hf, lifters);
  const plan = placeEjectors(hf, { count, dia: d.pinDia || null, minWall: d.minWall || 0.8, avoid });
  const pins = plan.pins.map((p) => R.makeCylinder(p.d / 2, p.z - B0[2], [p.x, p.y, B0[2]], [0, 0, 1]));
  if (pins.length) { progress(`이젝터 핀 ${pins.length}개 구멍 뚫는 중`); core = core.cut(R.makeCompound(pins.map((s) => s.clone()))); }
  cur.core = core; cur.cavity = cavity; cur.mechs = mechs; cur.pins = pins;
  cur.after = { core: core.clone(), cavity: cavity.clone() }; cur.pinPlan = plan.pins; cur.avoid = avoid; cur.feed = null; cur.preEdit = null;
  progress('화면용 형상 만드는 중');
  const meshes = { core: meshOf(core), cavity: meshOf(cavity) };
  const out = {
    meshes,
    mechs: mechs.map(({ shape, ...m }) => ({ ...m, mesh: meshOf(shape) })),
    pins: plan.pins.map((p, i) => ({ x: r1(p.x), y: r1(p.y), d: p.d, mesh: meshOf(pins[i], 0.1) })),
    pin_dia: plan.dia, pin_target: count, pin_note: plan.note, eject_stroke: stroke,
  };
  const transfer = [meshes.core, meshes.cavity, ...out.mechs.map((m) => m.mesh), ...out.pins.map((p) => p.mesh)].flatMap((m) => [m.positions.buffer, m.indices.buffer]);
  return [out, transfer];
}

// 4차: 스프루 · 러너 · 게이트를 코어 · 캐비티에 파고, 냉각 회로 · 버블러 구멍을 뚫는다 (3차 결과 위에 매번 새로)
function feed(d, progress) {
  if (!cur) throw new Error('먼저 코어 · 캐비티를 만들어 주세요');
  const { hf, B0, B1, pz, product } = cur;
  let core = cur.after.core.clone();
  let cavity = cur.after.cavity.clone();
  const weightG = (vol(product) / 1000) * d.material.density;
  progress('게이트 · 러너 자리 고르는 중');
  const fp = planFeed(hf, { type: d.gate, wall: d.wall, weightG, areaMm2: cur.area, mat: d.material, B0, B1, avoid: cur.avoid });
  const s = fp.sprue;
  const shapes = [cone(s.x, s.y, s.z0 - (fp.type === 'direct' ? 0.3 : 0), s.z1 + 1, s.d2, s.d1)];
  if (fp.type === 'side') {
    shapes.push(box(fp.gate.box[0], fp.gate.box[1]));
    shapes.push(R.makeCylinder(fp.runner.d / 2, fp.runner.len, fp.runner.from, fp.runner.dir));
    shapes.push(R.makeCylinder(fp.well.d / 2, fp.well.depth, [s.x, s.y, pz - fp.well.depth], [0, 0, 1]));
  }
  progress('스프루 · 러너 · 게이트 파는 중');
  const feedShape = R.makeCompound(shapes);
  core = core.cut(feedShape.clone()); cavity = cavity.cut(feedShape.clone());
  progress('냉각 회로 자리 고르는 중');
  const pinBoxes = cur.pinPlan.map((p) => [[p.x - p.d / 2, p.y - p.d / 2, B0[2]], [p.x + p.d / 2, p.y + p.d / 2, p.z]]);
  const cp = planCooling(hf, { wall: d.wall, B0, B1, dia: d.coolDia || null, avoid: [...cur.avoid, ...pinBoxes, ...fp.boxes] });
  const chan = (l) => {
    const loc = [0, 0, l.z], dir = [0, 0, 0];
    loc[l.axis] = B0[l.axis] - 1; loc[1 - l.axis] = l.u; dir[l.axis] = 1;
    return R.makeCylinder(l.d / 2, B1[l.axis] - B0[l.axis] + 2, loc, dir);
  };
  const coolCore = [...cp.lines.filter((l) => l.side === 'core').map(chan), ...cp.bubblers.map((b) => R.makeCylinder(b.d / 2, b.z1 - b.z0 + 1, [b.x, b.y, b.z0 - 1], [0, 0, 1]))];
  const coolCav = cp.lines.filter((l) => l.side === 'cavity').map(chan);
  progress(`냉각 회로 ${cp.lines.length}줄 · 버블러 ${cp.bubblers.length}개 뚫는 중`);
  const cc = coolCore.length ? R.makeCompound(coolCore) : null;
  const cv = coolCav.length ? R.makeCompound(coolCav) : null;
  if (cc) core = core.cut(cc.clone());
  if (cv) cavity = cavity.cut(cv.clone());
  cur.core = core; cur.cavity = cavity; cur.feed = { feedShape, coolCore: cc, coolCavity: cv }; cur.preEdit = null;
  progress('화면용 형상 만드는 중');
  const meshes = { core: meshOf(core), cavity: meshOf(cavity), feed: meshOf(feedShape, 0.1) };
  if (cc) meshes.coolCore = meshOf(cc, 0.2);
  if (cv) meshes.coolCavity = meshOf(cv, 0.2);
  const out = {
    meshes, weight_g: r1(weightG), area_cm2: r1(cur.area / 100),
    feed: { type: fp.type, side: fp.side || null, gate: { ...fp.gate, box: undefined }, runner: fp.runner && { d: fp.runner.d, len: fp.runner.len }, sprue: fp.sprue, well: fp.well, flow: fp.flow, notes: fp.notes },
    cool: cp,
  };
  return [out, Object.values(meshes).flatMap((m) => [m.positions.buffer, m.indices.buffer])];
}

// 제품 수정: 원본 STEP 솔리드에 수정 레시피를 적용하고, 수정본 STEP 과 화면용 형상을 돌려준다 (금형 상태 cur 와는 따로)
async function edit(d, progress) {
  await init();
  progress('원본 STEP 솔리드 읽는 중');
  const solid = pickSolid(await R.importSTEP(new Blob([d.buffer])), d.target);
  progress(`수정 ${d.ops.length}건 적용 중`);
  const r = applyOps(solid, d.ops);
  progress('수정본 STEP 만드는 중');
  const step = await R.exportSTEP([{ shape: r.shape, name: d.name || 'PRODUCT_edited', color: '#cccccc' }], { unit: 'MM' }).arrayBuffer();
  const mesh = meshOf(r.shape, 0.05);
  const [mn, mx] = r.shape.boundingBox.bounds;
  return [{ mesh, step, log: r.log, volume_cm3: Math.round(r.volume / 10) / 100, size: [0, 1, 2].map((k) => Math.round((mx[k] - mn[k]) * 100) / 100) }, [mesh.positions.buffer, mesh.indices.buffer, step]];
}

// 금형 부품 수정: 3·4차가 끝난 코어 · 캐비티에 상자 단위로 강재를 더하거나 뺀다 (매번 수정 전 상태에서 새로)
function moldEdit(d, progress) {
  if (!cur) throw new Error('먼저 코어 · 캐비티를 만들어 주세요');
  if (!cur.preEdit) cur.preEdit = { core: cur.core.clone(), cavity: cur.cavity.clone() };
  const out = { core: cur.preEdit.core.clone(), cavity: cur.preEdit.cavity.clone() };
  const log = [];
  for (const op of d.ops) {
    progress(`${op.part === 'core' ? '코어' : '캐비티'} ${op.kind === 'cut' ? '강재 빼기' : '강재 더하기'}`);
    try {
      const b = boxShape(op);
      out[op.part] = op.kind === 'cut' ? out[op.part].cut(b) : out[op.part].fuse(b.intersect(box(cur.B0, cur.B1)));
      log.push({ ok: true });
    } catch { log.push({ ok: false, msg: '솔리드 연산 실패 (상자 위치 · 크기를 바꿔 보세요)' }); }
  }
  cur.core = out.core; cur.cavity = out.cavity;
  const meshes = { core: meshOf(out.core), cavity: meshOf(out.cavity) };
  return [{ meshes, log, vol: { core: vol(out.core), cavity: vol(out.cavity) } }, Object.values(meshes).flatMap((m) => [m.positions.buffer, m.indices.buffer])];
}

// 작동 검토: 움직이는 부품을 실제로 옮겨 놓고 제품과 겹치는 부피(B-rep 교차)를 잰다. 0.5mm³ 넘으면 간섭
function motion(d, progress) {
  if (!cur) throw new Error('먼저 코어 · 캐비티를 만들어 주세요');
  const { product, core, cavity, mechs, pins } = cur;
  const over = (a, b) => Math.round(vol(a.clone().intersect(b.clone())) * 10) / 10;
  const mv = (s, v) => s.clone().translate(v);
  const checks = [];
  const add = (key, label, v, note) => checks.push({ key, label, ok: v <= 0.5, overlap_mm3: v, note });
  progress('형개: 캐비티가 제품에서 빠지는지');
  add('cavity', '형개 — 캐비티 ↔ 제품', over(mv(cavity, [0, 0, 1]), product), '캐비티를 1mm 열었을 때 제품과 겹치면 캐비티 쪽 언더컷이 남은 것입니다');
  const slides = mechs.filter((m) => m.kind === 'slide');
  for (const m of slides) {
    progress(`슬라이드 ${m.no} 후퇴 경로`);
    const worst = Math.max(...[0.3, 0.6, 1].map((f) => { const v = [0, 0, 0]; v[m.axis] = m.sign * m.stroke * f; return over(mv(m.shape, v), product); }));
    add(`slide${m.no}`, `슬라이드 ${m.no} 후퇴 (${m.stroke}mm) ↔ 제품`, worst, '후퇴하는 동안 제품을 긁거나 끌고 가면 간섭입니다');
  }
  const s = d.ejectStroke;
  const slideOut = slides.map((m) => { const v = [0, 0, 0]; v[m.axis] = m.sign * (m.stroke + 3); return mv(m.shape, v); });
  for (const f of [0.5, 1]) {
    progress(`이젝트 ${Math.round(f * 100)}%: 제품이 코어에서 빠지는지`);
    const p = mv(product, [0, 0, s * f]);
    add(`eject${f}`, `이젝트 ${Math.round(s * f * 10) / 10}mm — 제품 ↔ 코어`, over(core, p), '밀어낼 때 코어에 걸리면 코어 쪽 언더컷 · 구배 부족입니다');
    if (slideOut.length) add(`ejectSlide${f}`, `이젝트 ${Math.round(s * f * 10) / 10}mm — 제품 ↔ 후퇴한 슬라이드`, Math.max(...slideOut.map((x) => over(x, p))), '슬라이드 행정이 모자라면 제품이 걸립니다');
  }
  for (const m of mechs.filter((x) => x.kind === 'lifter')) {
    progress(`리프터 ${m.no} 경로`);
    const v = [0, 0, s]; v[m.axis] = -m.sign * m.stroke;
    add(`lifter${m.no}`, `리프터 ${m.no} (위 ${s}mm · 안쪽 ${m.stroke}mm) ↔ 제품`, over(mv(m.shape, v), mv(product, [0, 0, s])), '이젝트 끝에서 리프터가 언더컷에서 빠져나와야 제품을 꺼낼 수 있습니다');
  }
  if (pins.length) add('pins', `이젝터 핀 ${pins.length}개 ↔ 제품 (밀기 전)`, over(R.makeCompound(pins.map((x) => x.clone())), product), '핀 끝이 제품 안으로 들어가 있으면 자국 · 변형이 생깁니다');
  return [{ checks }, []];
}

self.onmessage = async (event) => {
  const { id, cmd, ...d } = event.data || {};
  const progress = (p) => post({ id, progress: p });
  try {
    if (cmd === 'edit' || cmd === 'moldEdit' || cmd === 'motion') {
      const [result, transfer] = cmd === 'edit' ? await edit(d, progress) : cmd === 'moldEdit' ? moldEdit(d, progress) : motion(d, progress);
      post({ id, done: true, result }, transfer);
      return;
    }
    if (cmd === 'split' || cmd === 'mech' || cmd === 'feed') {
      const [result, transfer] = cmd === 'split' ? await split(d, progress) : cmd === 'mech' ? mech(d, progress) : feed(d, progress);
      post({ id, done: true, result }, transfer);
      return;
    }
    if (cmd === 'step') {
      if (!cur) throw new Error('먼저 코어 · 캐비티를 만들어 주세요');
      const list = [
        { shape: cur.cavity, name: 'CAVITY_fixed', color: '#d97a3a' },
        { shape: cur.core, name: 'CORE_moving', color: '#3a7ad9' },
        ...cur.mechs.map((m) => ({ shape: m.shape, name: `${m.kind === 'slide' ? 'SLIDE' : 'LIFTER'}_${m.no}`, color: m.kind === 'slide' ? '#3aa86b' : '#a83a9b' })),
        ...cur.pins.map((s, i) => ({ shape: s, name: `EJECTOR_PIN_${i + 1}`, color: '#555555' })),
        ...(cur.feed ? [
          { shape: cur.feed.feedShape, name: 'FEED_sprue_runner_gate', color: '#e0b030' },
          cur.feed.coolCore && { shape: cur.feed.coolCore, name: 'COOLING_core_side', color: '#2090e0' },
          cur.feed.coolCavity && { shape: cur.feed.coolCavity, name: 'COOLING_cavity_side', color: '#20c0e0' },
        ].filter(Boolean) : []),
        { shape: cur.product, name: 'PRODUCT_shrink_scaled', color: '#cccccc' },
      ];
      const buf = await R.exportSTEP(list, { unit: 'MM' }).arrayBuffer();
      post({ id, done: true, result: buf }, [buf]);
      return;
    }
    throw new Error(`알 수 없는 명령: ${cmd}`);
  } catch (error) {
    post({ id, error: typeof error === 'number' || !error?.message ? '솔리드 연산이 실패했습니다 (여유 두께 · 파팅 높이 · 핀 지름을 조금 바꿔 다시 해 보세요)' : error.message });
  }
};