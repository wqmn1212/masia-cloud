import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import { Box, MousePointer2, Move3d, Scissors } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { faceInfo, moveOnFace, moveGroup, featureRange, groupOf, shellOf } from '../../../base44/shared/threeView.ts';

// 3면도 3D 편집 — 같은 치수표(brief)로 몸통(상판·하판, 벽 두께)과 부품을 3D 로 그린다.
// 부품 클릭 = 고르기(Shift = 여러 개) · 부품 끌기 = 붙은 면 위에서만 0.5 mm 단위 이동(묶음이면 함께) · 빈 곳 끌기 = 돌려 보기 · 휠 = 확대
// 분해: 상판이 위로, 부품이 붙은 면 바깥쪽으로 멀어진다 · 단면: X·Y·Z 방향으로 잘라 속(벽·구멍 깊이)을 본다 (잘린 면은 붉은색)
// 구멍·홈은 몸통에서 실제로 파낸다(three-bvh-csg). 좌표: 모델 X(폭)·Y(깊이, 앞→뒤)·Z(높이) → three (X − W/2, Z, D/2 − Y).

const COLOR = { body: 0xd9dde4, bodySel: 0xcfe5fb, cap: 0xff8787, sel: 0x4dabf7, edge: 0x3b4250, selEdge: 0x1c7ed6, feature: 0xf08c4a };
// 부품 종류별 색 (물리 버튼 주황 · 터치 버튼 청록 · LED 빛나는 반투명 · 창 짙은 유리 · 받침 짙은 회색 · 로고 연한 회색)
const TYPE_LOOK = {
  button: { color: 0xf08c4a }, touch: { color: 0x22b8cf, emissive: 0x0b4f5a }, led: { color: 0xfff3bf, emissive: 0xffd43b, opacity: 0.85 },
  port: { color: 0x2b2f36 }, hole: { color: 0x2b2f36 }, window: { color: 0x1f2a36, metalness: 0.3, roughness: 0.15 }, foot: { color: 0x495057 }, mark: { color: 0xadb5bd }, other: { color: COLOR.feature },
};
const AXIS3 = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 0, -1), z: new THREE.Vector3(0, 1, 0) };
const toThree = (b, p) => new THREE.Vector3(p.x - b.width / 2, p.z, b.depth / 2 - p.y);
const toModel = (b, v) => ({ x: v.x + b.width / 2, y: b.depth / 2 - v.z, z: v.y });
const SECTIONS = [['', '단면 없음'], ['x', '좌우로 자르기 (X)'], ['y', '앞뒤로 자르기 (Y)'], ['z', '위아래로 자르기 (Z)']];

// 몸통 기둥: 바닥 z0 ~ z1, 안쪽으로 inset 만큼 줄인 모양 (벽 안쪽 빈 곳에 씀)
function prism(b, z0, z1, inset = 0) {
  let g;
  if (b.shape === 'cylinder') g = new THREE.CylinderGeometry(b.width / 2 - inset, b.width / 2 - inset, z1 - z0, 72).translate(0, (z0 + z1) / 2, 0);
  else {
    const w = b.width / 2 - inset, d = b.depth / 2 - inset, r = Math.max(0, Math.min((b.corner_r || 0) - inset, w, d));
    const s = new THREE.Shape();
    if (r > 0) {
      s.moveTo(-w + r, -d); s.lineTo(w - r, -d); s.absarc(w - r, -d + r, r, -Math.PI / 2, 0);
      s.lineTo(w, d - r); s.absarc(w - r, d - r, r, 0, Math.PI / 2);
      s.lineTo(-w + r, d); s.absarc(-w + r, d - r, r, Math.PI / 2, Math.PI);
      s.lineTo(-w, -d + r); s.absarc(-w + r, -d + r, r, Math.PI, Math.PI * 1.5);
    } else { s.moveTo(-w, -d); s.lineTo(w, -d); s.lineTo(w, d); s.lineTo(-w, d); s.closePath(); }
    g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false, curveSegments: 14 }).rotateX(-Math.PI / 2).translate(0, z0, 0);
  }
  g.deleteAttribute('uv');
  return g;
}

// 부품 모양 (길이 t 를 면의 법선 방향으로) — 중심이 원점
function featureGeometry(f, fi, t) {
  let geo;
  if (f.kind === 'round') {
    geo = new THREE.CylinderGeometry(f.d / 2, f.d / 2, t, 40);
    if (fi.n === 'x') geo.rotateZ(Math.PI / 2);
    if (fi.n === 'y') geo.rotateX(Math.PI / 2);
  } else {
    const ext = { x: 0, y: 0, z: 0 };
    ext[fi.n] = t; ext[fi.u] = f.w; ext[fi.v] = f.h;
    geo = new THREE.BoxGeometry(ext.x, ext.z, ext.y);
  }
  geo.deleteAttribute('uv');
  return geo;
}
// 부품을 놓을 중심: 면에서 바깥(+) 또는 안쪽(−)으로 along 만큼
function featureCentre(b, f, fi, along) {
  const c = { x: f.x, y: f.y, z: f.z };
  c[fi.n] = fi.at + fi.out * along;
  return toThree(b, c);
}

// 상판·하판(또는 통짜 몸통) 모양: 벽 두께가 있으면 속을 비우고, 파인 부품(구멍·홈)은 실제로 파낸다
function edgesOf(geo) { const e = new THREE.EdgesGeometry(geo, 25); geo.dispose(); return e; }
const shellParts = (sh) => [sh.geo, ...sh.lines];

function shellGeometries(b) {
  const H = b.height, s = b.split_z > 0 && b.split_z < H ? b.split_z : 0, t = b.wall > 0 ? b.wall : 0;
  const ev = new Evaluator();
  ev.attributes = ['position', 'normal'];
  ev.useGroups = false;
  const parts = s ? [['lower', 0, s], ['upper', s, H]] : [['body', 0, H]];
  const cutters = (b.features || []).filter((f) => f.protrude < 0).map((f) => {
    const fi = faceInfo(b, f.face);
    const depth = -f.protrude + 0.6;
    const br = new Brush(featureGeometry(f, fi, depth));
    br.position.copy(featureCentre(b, f, fi, 0.6 - depth / 2));
    br.updateMatrixWorld();
    return { f, br };
  });
  const out = {};
  for (const [name, z0, z1] of parts) {
    let solid = new Brush(prism(b, z0, z1));
    solid.updateMatrixWorld();
    if (t) {
      // 안쪽 빈 곳: 바닥·윗면 벽은 남기고, 나눈 쪽은 열어 둔다
      const i0 = name === 'upper' ? z0 - 1 : t, i1 = name === 'lower' ? z1 + 1 : H - t;
      if (i1 > i0) { const hollow = new Brush(prism(b, i0, i1, t)); hollow.updateMatrixWorld(); solid = ev.evaluate(solid, hollow, SUBTRACTION); }
    }
    // 구멍이 이 판 높이 범위에 걸칠 때만 파낸다 (나누는 선에 걸친 포트는 두 판 모두에서)
    for (const { br } of cutters) {
      const box = new THREE.Box3().setFromObject(br);
      if (box.max.y < z0 - 0.01 || box.min.y > z1 + 0.01) continue;
      solid = ev.evaluate(solid, br, SUBTRACTION);
    }
    // 모서리 선은 잘라 낸 결과(삼각형이 잘게 쪼개짐)가 아니라 원래 덩어리에서 뽑는다 — 면 위에 사선이 생기지 않게
    const lines = [edgesOf(prism(b, z0, z1))];
    if (t) {
      const i0 = name === 'upper' ? z0 : t, i1 = name === 'lower' ? z1 : H - t;
      if (i1 > i0) lines.push(edgesOf(prism(b, i0, i1, t)));
    }
    for (const { f, br } of cutters) {
      const box = new THREE.Box3().setFromObject(br);
      if (box.max.y < z0 - 0.01 || box.min.y > z1 + 0.01) continue;
      const fi = faceInfo(b, f.face), depth = -f.protrude;
      const c = featureCentre(b, f, fi, -depth / 2);
      lines.push(edgesOf(featureGeometry(f, fi, depth)).translate(c.x, c.y, c.z));
    }
    out[name] = { geo: solid.geometry, lines };
  }
  for (const { br } of cutters) br.geometry.dispose();
  return out;
}

function dispose(obj, keep) {
  obj.traverse((o) => { if (o.geometry && !keep.has(o.geometry)) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
}

const VIEWS = [['iso', '등각'], ['front', '정면'], ['top', '윗면'], ['right', '오른쪽'], ['back', '뒷면']];

export default function ThreeView3D({ brief, selected, highlight = [], onSelect, onDrag, onDrop }) {
  const hostRef = useRef(null);
  const ctx = useRef(null);
  const cb = useRef({});
  const [explode, setExplode] = useState(0);
  const [section, setSection] = useState('');
  const [cut, setCut] = useState(50);
  cb.current = { brief, onSelect, onDrag, onDrop, explode };

  // 렌더러·카메라·조작은 한 번만
  useEffect(() => {
    const host = hostRef.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x16181d);
    renderer.localClippingEnabled = true;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = 'none';
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6270, 1.3));
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(1, 1.8, 1.4);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5); fill.position.set(-1.4, 0.6, -1);
    scene.add(key, fill);
    const camera = new THREE.PerspectiveCamera(30, 1, 1, 50000);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true; orbit.dampingFactor = 0.1;
    const resize = () => { const w = host.clientWidth, h = Math.max(host.clientHeight, 1); renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(host);

    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const cast = (e) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
    };
    // 단면으로 잘려 안 보이는 곳은 고르지 않는다
    const hitAt = (e) => {
      cast(e);
      const plane = ctx.current?.plane;
      return ray.intersectObjects(ctx.current?.pickables || [], false).find((h) => !plane || plane.distanceToPoint(h.point) >= -1e-6);
    };
    let downAt = null;
    let drag = null;
    // 부모에서 먼저(capture) 받아야 부품을 잡았을 때 돌려 보기가 시작되지 않는다
    const down = (e) => {
      if (e.button !== 0 || !ctx.current?.group) return;
      downAt = { x: e.clientX, y: e.clientY };
      const hit = hitAt(e);
      const f = hit?.object.userData.feature;
      if (!f) return;
      orbit.enabled = false;
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      cb.current.onSelect(f.id, additive);
      const b = cb.current.brief;
      if (additive || cb.current.explode > 0) return; // 분해 중에는 고르기만
      const fi = faceInfo(b, f.face);
      const g = groupOf(b, f.id);
      const members = g ? b.features.filter((x) => g.members.includes(x.id)) : null;
      const together = members && members.every((x) => x.face === f.face);
      const movable = [fi.u, fi.v].some((ax) => { const [lo, hi] = featureRange(b, f, ax); return lo < hi; });
      if (!movable) return;
      const p0 = hit.point.clone();
      drag = { f, members: together ? members : null, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(AXIS3[fi.n].clone(), p0), start: toModel(b, p0), changes: [], moved: false };
      renderer.domElement.setPointerCapture?.(e.pointerId);
      host.style.cursor = 'grabbing';
    };
    const move = (e) => {
      if (!drag) {
        if (downAt || !ctx.current?.group) return;
        host.style.cursor = hitAt(e)?.object.userData.feature ? 'move' : 'grab';
        return;
      }
      if (!drag.moved && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 3) return;
      drag.moved = true;
      cast(e);
      const p = ray.ray.intersectPlane(drag.plane, new THREE.Vector3());
      if (!p) return;
      const m = toModel(cb.current.brief, p);
      const delta = { x: m.x - drag.start.x, y: m.y - drag.start.y, z: m.z - drag.start.z };
      drag.changes = drag.members ? moveGroup(cb.current.brief, drag.members, delta) : moveOnFace(cb.current.brief, drag.f, delta);
      cb.current.onDrag(drag.f.id, drag.changes);
    };
    const up = (e) => {
      const d = drag;
      const clicked = downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 5;
      drag = null; downAt = null; orbit.enabled = true; host.style.cursor = '';
      if (d) {
        if (d.moved) {
          const before = Object.fromEntries((d.members || [d.f]).flatMap((x) => ['x', 'y', 'z'].map((ax) => [`${x.id}.${ax}`, x[ax]])));
          cb.current.onDrop(d.f.id, d.changes.filter((c) => c.value !== before[c.key]));
        }
        return;
      }
      if (!clicked || !ctx.current?.group) return;
      const hit = hitAt(e);
      if (hit?.object.userData.feature) return; // 부품은 누를 때 이미 골랐다
      cb.current.onSelect(hit ? hit.object.userData.tag : '', e.shiftKey || e.ctrlKey || e.metaKey);
    };
    host.addEventListener('pointerdown', down, true);
    host.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);

    let raf;
    const loop = () => { orbit.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
    loop();
    ctx.current = { renderer, scene, camera, orbit, group: null, pickables: [], plane: null, fitKey: '', shellKey: '', shells: null };
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      host.removeEventListener('pointerdown', down, true);
      host.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      orbit.dispose();
      const c = ctx.current;
      if (c?.group) dispose(c.group, new Set());
      if (c?.shells) Object.values(c.shells).flatMap(shellParts).forEach((g) => g.dispose());
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
      ctx.current = null;
    };
  }, []);

  const look = (view) => {
    const c = ctx.current;
    if (!c) return;
    const b = cb.current.brief;
    const size = Math.max(b.width, b.depth, b.height);
    const dist = size * 2.6;
    const target = new THREE.Vector3(0, b.height / 2, 0);
    const dir = { iso: [1, 0.8, 1.25], front: [0, 0, 1], top: [0, 1, 0.0001], right: [1, 0, 0], back: [-0.35, 0.3, -1] }[view];
    c.camera.position.copy(target).add(new THREE.Vector3(...dir).normalize().multiplyScalar(dist));
    c.orbit.target.copy(target);
    c.camera.near = size / 100; c.camera.far = size * 50; c.camera.updateProjectionMatrix();
    c.orbit.update();
  };

  // 치수표·고른 것·분해·단면이 바뀌면 장면을 다시 만든다 (몸통 모양 계산은 바뀐 때만)
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    const b = brief;
    const keep = new Set();
    // 몸통: 몸통 치수·나누기·벽·파인 부품이 바뀐 때만 다시 파낸다
    const shellKey = JSON.stringify([b.shape, b.width, b.depth, b.height, b.corner_r, b.split_z, b.wall, (b.features || []).filter((f) => f.protrude < 0).map((f) => [f.face, f.kind, f.x, f.y, f.z, f.d, f.w, f.h, f.protrude])]);
    if (c.shellKey !== shellKey) {
      let shells = null;
      try { shells = shellGeometries(b); } catch { const geo = prism(b, 0, b.height); shells = { body: { geo, lines: [new THREE.EdgesGeometry(geo, 25)] } }; }
      if (c.shells) Object.values(c.shells).flatMap(shellParts).forEach((g) => g.dispose());
      c.shells = shells; c.shellKey = shellKey;
    }
    Object.values(c.shells).flatMap(shellParts).forEach((g) => keep.add(g));
    if (c.group) { c.scene.remove(c.group); dispose(c.group, keep); }

    // 단면
    const size = { x: b.width, y: b.depth, z: b.height };
    let plane = null;
    if (section) {
      const pos = (size[section] * cut) / 100;
      plane = section === 'x' ? new THREE.Plane(new THREE.Vector3(-1, 0, 0), pos - b.width / 2)
        : section === 'y' ? new THREE.Plane(new THREE.Vector3(0, 0, -1), b.depth / 2 - pos)
          : new THREE.Plane(new THREE.Vector3(0, -1, 0), pos);
    }
    const clip = plane ? [plane] : [];
    c.plane = plane;

    const hl = new Set([selected, ...highlight].filter(Boolean));
    const g = new THREE.Group();
    const pickables = [];
    const maxDim = Math.max(b.width, b.depth, b.height);
    const shellLift = { upper: explode * (b.height * 0.8 + 12), lower: 0, body: 0 };
    const featOut = explode * (maxDim * 0.1 + 6); // 부품은 자기 면에서 조금만 떨어지게 (화면 밖으로 나가지 않게)
    const bodyOn = hl.has('body');
    const shiftY = -(shellLift.upper + featOut) / 2;
    if (plane && section === 'z') plane.constant += shiftY; // 위아래 자르기는 내려 그린 만큼 같이

    for (const [name, { geo, lines }] of Object.entries(c.shells)) {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: bodyOn ? COLOR.bodySel : COLOR.body, roughness: 0.7, metalness: 0.02, side: THREE.FrontSide, clippingPlanes: clip, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      // 잘린 면: 몸통 안쪽(뒷면)을 붉게 칠해 단면처럼 보이게
      m.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: COLOR.cap, side: THREE.BackSide, clippingPlanes: clip })));
      for (const ln of lines) m.add(new THREE.LineSegments(ln, new THREE.LineBasicMaterial({ color: bodyOn ? COLOR.selEdge : COLOR.edge, clippingPlanes: clip })));
      m.position.y = shellLift[name] || 0;
      m.userData = { tag: 'body', shell: name };
      g.add(m); pickables.push(m);
    }

    for (const f of b.features || []) {
      const fi = faceInfo(b, f.face);
      const on = hl.has(f.id);
      const lift = new THREE.Vector3(0, shellLift[shellOf(b, f)] || 0, 0);
      const outward = AXIS3[fi.n].clone().multiplyScalar(fi.out * featOut);
      let mesh;
      if (f.protrude < 0) {
        // 파인 곳은 몸통에서 이미 파냈다 — 고르기용 투명 덩어리 (고르면 파랗게)
        const depth = -f.protrude;
        mesh = new THREE.Mesh(featureGeometry(f, fi, depth), new THREE.MeshBasicMaterial({ color: COLOR.sel, transparent: true, opacity: on ? 0.45 : 0, depthWrite: false, clippingPlanes: clip }));
        mesh.position.copy(featureCentre(b, f, fi, -depth / 2)).add(lift);
      } else {
        const flush = f.protrude === 0;
        const t = flush ? 0.15 : f.protrude;
        let geo;
        if (f.type === 'led' && f.kind === 'round') {
          // LED: 면에서 볼록한 렌즈 (돌출이 없으면 낮은 렌즈)
          const hgt = Math.max(t, f.d * 0.15);
          geo = new THREE.SphereGeometry(f.d / 2, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, hgt / (f.d / 2), 1).translate(0, -t / 2, 0);
          geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), AXIS3[fi.n].clone().multiplyScalar(fi.out)));
        } else geo = featureGeometry(f, fi, t);
        const look2 = TYPE_LOOK[f.type] || TYPE_LOOK.other;
        mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
          color: on ? COLOR.sel : look2.color, emissive: on ? 0x000000 : look2.emissive || 0x000000, emissiveIntensity: 0.6,
          roughness: look2.roughness ?? 0.55, metalness: look2.metalness ?? 0.05, transparent: !!look2.opacity, opacity: look2.opacity ?? 1, clippingPlanes: clip, side: THREE.DoubleSide,
        }));
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: on ? COLOR.selEdge : COLOR.edge, clippingPlanes: clip })));
        mesh.position.copy(featureCentre(b, f, fi, t / 2)).add(lift).add(outward);
      }
      mesh.userData = { tag: f.id, feature: f };
      g.add(mesh); pickables.push(mesh);
    }
    g.position.y = shiftY; // 분해해도 화면 가운데에 머물게
    c.scene.add(g);
    c.group = g; c.pickables = pickables;
    const fitKey = `${b.width}|${b.depth}|${b.height}|${b.shape}`;
    if (c.fitKey !== fitKey) { c.fitKey = fitKey; look('iso'); }
  }, [brief, selected, highlight, explode, section, cut]);

  const split = brief.split_z > 0;
  return (
    <div className="relative">
      <div className="absolute left-2 top-2 z-10 flex flex-wrap items-center gap-1.5">
        {VIEWS.map(([k, label]) => <Button key={k} type="button" size="sm" variant="secondary" onClick={() => look(k)}>{k === 'iso' && <Box className="h-3.5 w-3.5" />}{label}</Button>)}
        <span className="flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-micro text-white/85"><MousePointer2 className="h-3.5 w-3.5" />{explode > 0 ? '분해 중에는 고르기만 됩니다 (옮기려면 분해 0)' : '부품 클릭 = 고르기 (Shift = 여러 개) · 끌기 = 면 위에서 옮기기 · 빈 곳 끌기 = 돌려 보기'}</span>
      </div>
      <div ref={hostRef} className="h-[460px] w-full overflow-hidden rounded-lg" role="img" aria-label="3D 편집 화면" data-testid="three-view-3d" />
      <div className="absolute bottom-2 left-2 right-2 z-10 flex flex-wrap items-center gap-3 rounded-md bg-black/60 px-3 py-2 text-micro text-white/90">
        <label className="flex items-center gap-1.5"><Move3d className="h-3.5 w-3.5" />분해
          <input type="range" min="0" max="100" value={Math.round(explode * 100)} onChange={(e) => setExplode(Number(e.target.value) / 100)} className="w-28 accent-primary" aria-label="분해 정도" />
          <span className="w-8 tabular-nums">{Math.round(explode * 100)}%</span></label>
        <label className="flex items-center gap-1.5"><Scissors className="h-3.5 w-3.5" />
          <select value={section} onChange={(e) => setSection(e.target.value)} className="h-6 rounded bg-black/40 px-1 text-micro text-white" aria-label="단면 방향">
            {SECTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></label>
        {section && <label className="flex items-center gap-1.5">자르는 위치
          <input type="range" min="1" max="99" value={cut} onChange={(e) => setCut(Number(e.target.value))} className="w-28 accent-primary" aria-label="자르는 위치" />
          <span className="tabular-nums">{Math.round(({ x: brief.width, y: brief.depth, z: brief.height }[section] * cut) / 10) / 10} mm</span></label>}
        <span className="text-white/60">{split ? `상판·하판: 높이 ${brief.split_z}` : '통짜 몸통'}{brief.wall > 0 ? ` · 벽 ${brief.wall} mm` : ' · 속이 꽉 찬 몸통'}{section ? ' · 붉은 면 = 잘린 면' : ''}</span>
      </div>
    </div>
  );
}
