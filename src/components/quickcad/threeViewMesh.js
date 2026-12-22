import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import { faceInfo, copyCentres, copiesOf, shellOf } from '../../../base44/shared/threeView.ts';

// 3면도 치수표(brief) → 3D 형상. 모양은 모두 치수표 값으로만 만든다.
// 표시용 장식(버튼 둘레 틈·터치 링·USB 안쪽 단자·로고 글자)은 '무엇인지 알아보기 위한 그림'이고 도면·검사·STL 에는 들어가지 않는다.
// 좌표: 모델 X(폭)·Y(깊이, 앞→뒤)·Z(높이) → three (X − W/2, Z, D/2 − Y)

export const AXIS3 = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 0, -1), z: new THREE.Vector3(0, 1, 0) };
export const toThree = (b, p) => new THREE.Vector3(p.x - b.width / 2, p.z, b.depth / 2 - p.y);
export const toModel = (b, v) => ({ x: v.x + b.width / 2, y: b.depth / 2 - v.z, z: v.y });
export const partColor = { button: 0xf08c4a, touch: 0x22b8cf, led: 0xffe066, port: 0x343a40, hole: 0x343a40, window: 0x10161d, foot: 0x343a40, mark: 0x495057, other: 0xf08c4a };
const FINISH = {
  matte: { roughness: 0.72, metalness: 0 }, gloss: { roughness: 0.18, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.12 }, metal: { roughness: 0.32, metalness: 0.92 },
  rubber: { roughness: 0.95, metalness: 0 }, clear: { roughness: 0.12, metalness: 0, transparent: true, opacity: 0.45 },
};
export const finishOf = (k) => FINISH[k] || {};

// 둘레(점 고리)를 높이별로 쌓아 닫힌 덩어리를 만든다. rings = [{ h, pts: [[u, v]…] }] 아래 → 위, 점 수가 같아야 한다
function loft(rings) {
  const n = rings[0].pts.length; const pos = [];
  const P = (r, i) => { const [u, v] = rings[r].pts[(i + n) % n]; return [u, v, rings[r].h]; };
  const tri = (a, b, c) => {
    const x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    if (Math.hypot(x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]) > 1e-9) pos.push(...a, ...b, ...c); // 넓이 0 은 뺀다
  };
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < n; i++) { tri(P(r, i), P(r, i + 1), P(r + 1, i + 1)); tri(P(r, i), P(r + 1, i + 1), P(r + 1, i)); }
  const top = rings.length - 1;
  const mid = (r) => { const s = rings[r].pts.reduce((m, p) => [m[0] + p[0] / n, m[1] + p[1] / n], [0, 0]); return [s[0], s[1], rings[r].h]; };
  const m0 = mid(0), m1 = mid(top);
  for (let i = 0; i < n; i++) { tri(m0, P(0, i + 1), P(0, i)); tri(m1, P(top, i), P(top, i + 1)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}
const circle = (r, seg) => Array.from({ length: seg }, (_, i) => { const a = (i / seg) * Math.PI * 2; return [r * Math.cos(a), r * Math.sin(a)]; });
function roundRect(w, h, r, seg) {
  const pts = [];
  [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]].forEach(([sx, sy, a0]) => { for (let i = 0; i <= seg; i++) { const a = ((a0 + (i / seg) * 90) * Math.PI) / 180; pts.push([sx * (w / 2 - r) + r * Math.cos(a), sy * (h / 2 - r) + r * Math.sin(a)]); } });
  return pts;
}
// 위·아래 끝을 둥글리거나 깎는 높이 단계: [높이, 안쪽으로 들어간 양]
function levels(h0, h1, eb, et, type, seg = 8) {
  const out = []; const steps = type === 'chamfer' ? 1 : seg;
  if (eb > 0) for (let i = 0; i < steps; i++) { const a = (i / steps) * (Math.PI / 2); out.push(type === 'chamfer' ? [h0, eb] : [h0 + eb * (1 - Math.cos(a)), eb * (1 - Math.sin(a))]); }
  out.push([h0 + eb, 0]);
  if (h1 - et - (h0 + eb) > 1e-6) out.push([h1 - et, 0]);
  if (et > 0) for (let i = 1; i <= steps; i++) { const a = (i / steps) * (Math.PI / 2); out.push(type === 'chamfer' ? [h1, et] : [h1 - et * (1 - Math.sin(a)), et * (1 - Math.cos(a))]); }
  return out;
}
function smooth(g, deg = 32) {
  const out = toCreasedNormals(g, (deg * Math.PI) / 180);
  // 평평한 면은 완전히 평평하게 — 둥근 테두리의 명암이 넓은 면까지 번지지 않게
  const p = out.attributes.position, nm = out.attributes.normal; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c).normalize();
    if (Math.max(Math.abs(b.x), Math.abs(b.y), Math.abs(b.z)) > 0.99999) for (let k = 0; k < 3; k++) nm.setXYZ(i + k, b.x, b.y, b.z);
  }
  return out;
}

// 몸통 기둥 z0 ~ z1. inset = 벽 안쪽 빈 곳을 만들 때 줄이는 양. 위·아래 테두리는 몸통 끝에 닿은 쪽에만
export function prism(b, z0, z1, inset = 0, eb = 0, et = 0) {
  const w = b.width - inset * 2, d = b.depth - inset * 2, R = Math.max(0, Math.min((b.corner_r || 0) - inset, w / 2, d / 2));
  const rings = levels(z0, z1, eb, et, b.edge_type).map(([h, i]) => ({ h, pts: b.shape === 'cylinder' ? circle(Math.max(0.01, w / 2 - i), 96) : roundRect(Math.max(0.02, w - i * 2), Math.max(0.02, d - i * 2), Math.max(0, R - i), 14) }));
  return smooth(loft(rings).applyMatrix4(new THREE.Matrix4().makeBasis(AXIS3.x, AXIS3.y, AXIS3.z)));
}

// 면 위 좌표(u, v, 바깥 방향) → three 로 돌리는 행렬
function faceMatrix(fi) { return new THREE.Matrix4().makeBasis(AXIS3[fi.u], AXIS3[fi.v], AXIS3[fi.n].clone().multiplyScalar(fi.out)); }
function onFace(geo, fi) {
  const m = faceMatrix(fi); geo.applyMatrix4(m);
  if (m.determinant() < 0) { const p = geo.attributes.position; const t = new THREE.Vector3(), q = new THREE.Vector3(); for (let i = 0; i < p.count; i += 3) { t.fromBufferAttribute(p, i + 1); q.fromBufferAttribute(p, i + 2); p.setXYZ(i + 1, q.x, q.y, q.z); p.setXYZ(i + 2, t.x, t.y, t.z); } }
  return geo;
}
const segOf = (f) => { const n = copiesOf(f); return n > 60 ? 10 : n > 12 ? 16 : 48; };
const outline = (f, grow = 0, seg = segOf(f)) => (f.kind === 'round' ? circle(Math.max(0.02, f.d / 2 + grow), seg) : roundRect(Math.max(0.04, f.w + grow * 2), Math.max(0.04, f.h + grow * 2), Math.max(0, Math.min((f.r || 0) + (f.r ? grow : 0), Math.min(f.w, f.h) / 2 + grow)), f.r > 0 ? Math.max(3, Math.round(seg / 5)) : 1));
// 낱개 덩어리 (면 위 좌표계, 높이 h0 ~ h1)
function solid(f, h0, h1, { edge = 0, grow = 0, dome = 0 } = {}) {
  const seg = segOf(f); let lv = levels(h0, h1, 0, edge, 'round', 6);
  if (dome > 0) { const r = f.d / 2; lv = [[h0, 0], ...Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * (Math.PI / 2); return [h1 - dome + dome * Math.sin(a), r * (1 - Math.cos(a))]; })].filter(([h], i) => !i || h > h0 + 1e-6); }
  return loft(lv.map(([h, i]) => ({ h, pts: outline(f, grow - i, seg) })));
}
// 배열이면 낱개를 모두 놓아 한 덩어리로 합친다 (면 높이 at 포함)
function place(b, f, unit) {
  const fi = faceInfo(b, f.face); const g = onFace(unit, fi);
  const list = copyCentres(f).map((c) => { const p = toThree(b, { ...c, [fi.n]: fi.at }); return g.clone().translate(p.x, p.y, p.z); });
  g.dispose();
  const out = list.length === 1 ? list[0] : mergeGeometries(list);
  if (list.length > 1) list.forEach((x) => x.dispose());
  return out;
}
export const partSolid = (b, f, h0, h1, opt) => smooth(place(b, f, solid(f, h0, h1, opt)));

function edgesOf(geo) { const e = new THREE.EdgesGeometry(geo, 28); geo.dispose(); return e; }
export const shellParts = (sh) => [sh.geo, ...sh.lines];
export const shellKeyOf = (b) => JSON.stringify([b.shape, b.width, b.depth, b.height, b.corner_r, b.split_z, b.wall, b.edge_type, b.edge_top, b.edge_bottom, (b.features || []).filter((f) => f.protrude < 0).map((f) => [f.face, f.kind, f.x, f.y, f.z, f.d, f.w, f.h, f.protrude, f.r, f.nu, f.nv, f.pu, f.pv])]);

// 상판·하판(또는 통짜 몸통): 벽 두께가 있으면 속을 비우고, 파인 부품(구멍·홈)은 실제로 파낸다
export function shellGeometries(b) {
  const H = b.height, s = b.split_z > 0 && b.split_z < H ? b.split_z : 0, t = b.wall > 0 ? b.wall : 0, eT = b.edge_top || 0, eB = b.edge_bottom || 0;
  const ev = new Evaluator(); ev.attributes = ['position', 'normal']; ev.useGroups = false;
  const parts = s ? [['lower', 0, s], ['upper', s, H]] : [['body', 0, H]];
  const cutters = (b.features || []).filter((f) => f.protrude < 0).map((f) => { const br = new Brush(partSolid(b, f, f.protrude, 0.6)); br.updateMatrixWorld(); return { f, br, box: new THREE.Box3().setFromObject(br) }; });
  const out = {};
  for (const [name, z0, z1] of parts) {
    const eb = z0 === 0 ? eB : 0, et = z1 === H ? eT : 0; const inner = (e) => Math.max(0, e - t);
    let body = new Brush(prism(b, z0, z1, 0, eb, et)); body.updateMatrixWorld();
    // 안쪽 빈 곳: 바닥·윗면 벽은 남기고, 나눈 쪽은 열어 둔다
    const i0 = name === 'upper' ? z0 - 1 : t, i1 = name === 'lower' ? z1 + 1 : H - t;
    const hollow = t && i1 - i0 > inner(eb) + inner(et) && Math.min(b.width, b.depth) > t * 2 + 0.1;
    if (hollow) { const h = new Brush(prism(b, i0, i1, t, inner(eb), inner(et))); h.updateMatrixWorld(); body = ev.evaluate(body, h, SUBTRACTION); }
    const mine = cutters.filter(({ box }) => box.max.y >= z0 - 0.01 && box.min.y <= z1 + 0.01); // 나누는 선에 걸친 포트는 두 판 모두에서
    for (const { br } of mine) body = ev.evaluate(body, br, SUBTRACTION);
    // 모서리 선은 파낸 결과가 아니라 원래 덩어리에서 뽑는다 — 면 위에 사선이 생기지 않게
    const lines = [edgesOf(prism(b, z0, z1, 0, eb, et))];
    if (hollow) lines.push(edgesOf(prism(b, name === 'upper' ? z0 : t, name === 'lower' ? z1 : H - t, t, inner(eb), inner(et))));
    for (const { f } of mine) lines.push(edgesOf(partSolid(b, f, f.protrude, 0)));
    out[name] = { geo: body.geometry, lines };
  }
  cutters.forEach(({ br }) => br.geometry.dispose());
  return out;
}

// 튀어나오거나 면에 붙은 부품의 본체
export function partGeometry(b, f) {
  const t = f.protrude > 0 ? f.protrude : 0.12;
  if (f.type === 'led' && f.kind === 'round') { const h = Math.max(t, f.d * 0.16); return partSolid(b, f, 0, h, { dome: Math.min(h, f.d / 2) }); }
  return partSolid(b, f, 0, t, { edge: f.protrude > 0 ? Math.min(f.edge || 0, t) : 0 });
}

// 알아보기 쉽게 하는 장식 — [{ geo, color, … }]
export function partDecor(b, f) {
  const out = []; const small = f.kind === 'round' ? f.d : Math.min(f.w, f.h);
  if (!(small > 0) || copiesOf(f) > 24) return out;
  const flat = (part, h0, h1, opt) => partSolid(b, { ...f, ...part }, h0, h1, opt);
  const sized = (k) => (f.kind === 'round' ? { d: f.d * k } : { w: f.w - small * (1 - k), h: f.h - small * (1 - k), r: Math.max(0, (f.r || 0) - (small * (1 - k)) / 2) });
  if (f.type === 'button' && f.protrude > 0) {
    out.push({ geo: flat({}, 0, 0.05, { grow: Math.min(0.5, small * 0.05) }), color: 0x212529 }); // 둘레 틈
    if (f.kind === 'round' && !(f.edge > small * 0.3)) out.push({ geo: flat({ d: Math.min(f.d * 0.62, f.d - (f.edge || 0) * 2 - 0.2) }, f.protrude, f.protrude + 0.03), color: 0xffffff, opacity: 0.22 }); // 눌리는 면
  }
  if (f.type === 'touch') { out.push({ geo: flat(sized(0.86), 0.12, 0.17), color: 0x0b3b44 }, { geo: flat(sized(0.72), 0.17, 0.2), color: 'part' }, { geo: flat({ kind: 'round', d: small * 0.18 }, 0.2, 0.24), color: 0xffffff, emissive: 0xffffff }); }
  if (f.type === 'led') out.push({ geo: flat({}, 0, 0.06, { grow: Math.min(0.6, small * 0.12) }), color: 0x495057, metal: true });
  if (f.type === 'window' && small > 4) out.push({ geo: flat({ ...sized(0.8), r: (f.r || 0) * 0.5 }, Math.max(0.12, f.protrude), Math.max(0.12, f.protrude) + 0.02), color: 0x1c3a57, emissive: 0x17324d });
  if (f.type === 'port' && f.protrude < 0) {
    const deep = f.protrude;
    if (f.kind === 'rect' && f.w >= f.h * 2) out.push({ geo: flat({ w: f.w * 0.72, h: f.h * 0.24, r: 0 }, deep, deep * 0.25), color: 0x868e96, metal: true });
    if (f.kind === 'round') out.push({ geo: flat({ d: f.d * 0.3 }, deep, deep * 0.2), color: 0xced4da, metal: true });
    out.push({ geo: flat({}, deep, deep + 0.05, { grow: -0.02 }), color: 0x212529 });
  }
  return out;
}

// 로고: 부품 이름을 글자로 (면 위 평면 + 캔버스 그림)
export function markMesh(b, f, mats, clip) {
  const fi = faceInfo(b, f.face); const w = f.kind === 'round' ? f.d : f.w, h = f.kind === 'round' ? f.d : f.h;
  const dark = b.color && new THREE.Color(b.color).getHSL({}).l < 0.35; const ink = f.color || (dark ? '#f1f3f5' : '#343a40');
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mats.get('Standard', { mark: [f.name, r2(w / h), ink], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }, clip, () => {
    const c = document.createElement('canvas'); c.height = 128; c.width = Math.max(64, Math.min(1024, Math.round((128 * w) / h)));
    const g = c.getContext('2d'); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    let px = 92; do { g.font = `700 ${px}px sans-serif`; px -= 4; } while (px > 12 && g.measureText(f.name).width > c.width * 0.94);
    g.fillText(f.name, c.width / 2, 68);
    return c;
  }));
  // 밖에서 봤을 때 바로 읽히는 방향 (윗면·바닥면은 앞쪽이 아래)
  const N = AXIS3[fi.n].clone().multiplyScalar(fi.out); const up = fi.n === 'z' ? new THREE.Vector3(0, 0, fi.out > 0 ? -1 : 1) : new THREE.Vector3(0, 1, 0);
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, N), up, N));
  m.position.copy(toThree(b, { x: f.x, y: f.y, z: f.z, [fi.n]: fi.at })).addScaledVector(N, Math.max(0.03, f.protrude + 0.03));
  return m;
}

const r2 = (v) => Math.round(v * 100) / 100;
// 재질 보관함: 장면을 다시 만들 때 재질을 재사용한다. 매번 새로 만들면 셰이더를 다시 컴파일해 화면이 끊긴다
export class MatStore {
  constructor() { this.map = new Map(); this.used = new Set(); }
  begin() { this.used.clear(); }
  // extra = 재질에 넣지 않고 구별에만 쓰는 값은 mark·text 로 받는다. draw = 글자 그림(캔버스)
  get(type, params, clip = null, draw = null) {
    const key = type + JSON.stringify(params); let m = this.map.get(key);
    if (!m) {
      const p = { ...params }; delete p.mark; delete p.text;
      if (draw) { p.map = new THREE.CanvasTexture(draw()); p.map.colorSpace = THREE.SRGBColorSpace; p.map.anisotropy = 4; }
      m = new THREE[type === 'Sprite' ? 'SpriteMaterial' : type.startsWith('Line') ? `${type}Material` : `Mesh${type}Material`](p); m.userData.kept = true; this.map.set(key, m);
    } else { this.map.delete(key); this.map.set(key, m); } // 최근에 쓴 것을 뒤로
    if (clip) m.clippingPlanes = clip;
    this.used.add(m);
    return m;
  }
  // 오래 안 쓴 것부터 비운다 (끄는 동안 좌표 글자가 계속 새로 생기므로)
  trim(max = 160) { for (const [k, m] of this.map) { if (this.map.size <= max) break; if (!this.used.has(m)) { m.map?.dispose(); m.dispose(); this.map.delete(k); } } }
  dispose() { for (const m of this.map.values()) { m.map?.dispose(); m.dispose(); } this.map.clear(); }
}
export function disposeAll(obj, keep = new Set()) {
  obj.traverse((o) => { if (o.geometry && !keep.has(o.geometry) && !o.isSprite) o.geometry.dispose(); if (o.material && !o.material.userData.kept) { o.material.map?.dispose(); o.material.dispose(); } });
}

// 내보내기: 몸통 + 튀어나온 부품만 (장식·면 표시 제외). STL 은 mm, Z 가 위
export async function exportModel(b, kind) {
  const group = new THREE.Group();
  const add = (geo, name, color, finish) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: finishOf(finish).roughness ?? 0.6, metalness: finishOf(finish).metalness ?? 0 })); m.name = name; group.add(m); };
  const label = { body: 'body', upper: 'upper', lower: 'lower' };
  for (const [k, { geo, lines }] of Object.entries(shellGeometries(b))) { lines.forEach((l) => l.dispose()); add(geo, label[k], b.color || 0xe3e7ec, b.finish); }
  for (const f of b.features) if (f.protrude > 0) add(partGeometry(b, f), f.id, f.color || partColor[f.type] || partColor.other, f.finish);
  let blob;
  if (kind === 'stl') {
    const { STLExporter } = await import('three/addons/exporters/STLExporter.js');
    group.rotation.x = Math.PI / 2; group.updateMatrixWorld(true);
    blob = new Blob([new STLExporter().parse(group, { binary: true })], { type: 'model/stl' });
  } else {
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
    group.scale.setScalar(0.001); group.updateMatrixWorld(true); // glTF 는 m 단위
    blob = new Blob([await new GLTFExporter().parseAsync(group, { binary: true })], { type: 'model/gltf-binary' });
  }
  disposeAll(group);
  return blob;
}
export { shellOf };
