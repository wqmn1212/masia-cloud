// 실제 STEP 금형 2·3차 (OpenCascade · replicad B-rep 연산)
// split: 제품 솔리드를 빼기 방향이 +Z 가 되게 돌리고 수축률만큼 키운 뒤, 금형 블록에서 빼서 코어(가동측) · 캐비티(고정측)로 나눈다.
//        나누는 면은 제품 바깥에서는 파팅 평면, 제품 안쪽에서는 높이맵(제품 살 속)을 따라가므로 컵 모양 안쪽 강재는 코어로 간다.
// mech:  슬라이드 · 리프터 블록을 잘라내고 이젝터 핀 구멍 · 핀을 넣는다.
import opencascade from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import * as R from 'replicad';
import { buildHeightfield, coreRects } from './heightfield.js';
import { placeEjectors, ejectStroke, defaultPinCount } from './ejectors.js';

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
  const pz = Math.min(mx[2] - 0.05, Math.max(mn[2] + 0.05, c[2] + (d.partingH - c[2]) * xf.f + (d.offset || 0)));
  const { side, top, bottom } = d.margin;
  const B0 = [mn[0] - side, mn[1] - side, mn[2] - bottom];
  const B1 = [mx[0] + side, mx[1] + side, mx[2] + top];
  progress('제품 높이맵으로 파팅면 찾는 중');
  const pm = meshOf(product, 0.05);
  const hf = buildHeightfield(pm.positions, pm.indices, [mn, mx], pz);
  const rects = coreRects(hf);
  progress('금형 블록에서 제품 자리 빼는 중');
  const hollow = box(B0, B1).cut(product.clone());
  progress(`파팅면으로 코어 · 캐비티 나누는 중 (높이 조정 구역 ${rects.length}개)`);
  let region = box(B0, [B1[0], B1[1], pz]);
  const up = rects.filter((r) => r.h > pz).map((r) => box([r.x[0], r.y[0], pz], [r.x[1], r.y[1], r.h]));
  const down = rects.filter((r) => r.h < pz).map((r) => box([r.x[0], r.y[0], r.h], [r.x[1], r.y[1], pz]));
  if (up.length) region = region.fuse(R.makeCompound(up));
  if (down.length) region = region.cut(R.makeCompound(down));
  const core = hollow.clone().intersect(region.clone());
  const cavity = hollow.cut(region);
  cur = { base: { core: core.clone(), cavity: cavity.clone() }, core, cavity, product, hf, xf, B0, B1, pz, mechs: [], pins: [] };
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
      a[2] = B0[2];
      if (b[2] > pz + 0.5) notes.push('언더컷이 파팅면보다 위(캐비티 쪽)에 있어 리프터로 빼기 어렵습니다');
      const angle = (Math.atan(depth / stroke) * 180) / Math.PI;
      if (angle > 12) notes.push(`리프터 각도 ${r1(angle)}° — 12° 를 넘으면 마모 · 걸림이 생깁니다. 이젝터 행정을 늘리거나 형상을 바꾸세요`);
      const body = core.clone().intersect(box(a, b));
      core = core.cut(box(a, b));
      if (vol(body) > 0.01) mechs.push({ kind: 'lifter', no: n + 1, shape: body, stroke: depth, angle: r1(angle), notes, size: [0, 1, 2].map((q) => r1(b[q] - a[q])) });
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

self.onmessage = async (event) => {
  const { id, cmd, ...d } = event.data || {};
  const progress = (p) => post({ id, progress: p });
  try {
    if (cmd === 'split' || cmd === 'mech') {
      const [result, transfer] = cmd === 'split' ? await split(d, progress) : mech(d, progress);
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