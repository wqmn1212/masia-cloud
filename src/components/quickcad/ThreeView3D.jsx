import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Box, MousePointer2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { faceInfo, moveOnFace, featureRange } from '../../../base44/shared/threeView.ts';

// 3면도 3D 편집 — 같은 치수표(brief)로 몸통과 부품을 3D 로 그린다.
// 부품 클릭 = 고르기 · 부품 끌기 = 붙은 면 위에서만 0.5 mm 단위로 이동 · 몸통/빈 곳 끌기 = 돌려 보기 · 휠 = 확대
// 좌표: 모델 X(폭)·Y(깊이, 앞→뒤)·Z(높이) → three (X − W/2, Z, D/2 − Y). 앞면이 화면 쪽(+Z)을 본다.

const COLOR = { body: 0xd9dde4, feature: 0xf08c4a, pocket: 0x2b2f36, sel: 0x4dabf7, edge: 0x3b4250, selEdge: 0x1c7ed6 };
// 부품 종류별 색 (물리 버튼 주황 · 터치 버튼 청록 테 · LED 빛나는 반투명 · 창 짙은 유리 · 받침 짙은 회색 · 로고 연한 선)
const TYPE_LOOK = {
  button: { color: 0xf08c4a }, touch: { color: 0x22b8cf, emissive: 0x0b4f5a }, led: { color: 0xfff3bf, emissive: 0xffd43b, opacity: 0.85 },
  port: { color: 0x2b2f36 }, hole: { color: 0x2b2f36 }, window: { color: 0x1f2a36, metalness: 0.3, roughness: 0.15 }, foot: { color: 0x495057 }, mark: { color: 0xadb5bd }, other: { color: COLOR.feature },
};
const AXIS3 = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 0, -1), z: new THREE.Vector3(0, 1, 0) };
const toThree = (b, p) => new THREE.Vector3(p.x - b.width / 2, p.z, b.depth / 2 - p.y);
const toModel = (b, v) => ({ x: v.x + b.width / 2, y: b.depth / 2 - v.z, z: v.y });

function bodyGeometry(b) {
  if (b.shape === 'cylinder') return new THREE.CylinderGeometry(b.width / 2, b.width / 2, b.height, 72).translate(0, b.height / 2, 0);
  const w = b.width / 2, d = b.depth / 2, r = Math.min(b.corner_r || 0, w, d);
  const s = new THREE.Shape();
  if (r > 0) {
    s.moveTo(-w + r, -d); s.lineTo(w - r, -d); s.absarc(w - r, -d + r, r, -Math.PI / 2, 0);
    s.lineTo(w, d - r); s.absarc(w - r, d - r, r, 0, Math.PI / 2);
    s.lineTo(-w + r, d); s.absarc(-w + r, d - r, r, Math.PI / 2, Math.PI);
    s.lineTo(-w, -d + r); s.absarc(-w + r, -d + r, r, Math.PI, Math.PI * 1.5);
  } else { s.moveTo(-w, -d); s.lineTo(w, -d); s.lineTo(w, d); s.lineTo(-w, d); s.closePath(); }
  // 모양(x, y−D/2)을 위로 밀어 올린 뒤 눕힌다: (sx, sy, sz) → (sx, sz, −sy)
  return new THREE.ExtrudeGeometry(s, { depth: b.height, bevelEnabled: false, curveSegments: 16 }).rotateX(-Math.PI / 2);
}

// 부품: 돌출은 면 밖으로 솟은 덩어리, 파인 곳은 면에 붙인 어두운 판(구멍처럼 보이게)
function featureMesh(b, f, selected) {
  const fi = faceInfo(b, f.face);
  const pocket = f.protrude < 0;
  const flush = f.protrude === 0;
  const t = pocket || flush ? 0.15 : f.protrude;
  const led = f.type === 'led' && f.kind === 'round' && !pocket;
  const ext = { x: 0, y: 0, z: 0 };
  ext[fi.n] = t;
  let geo;
  if (led) {
    // LED: 면에서 볼록한 렌즈 (돌출이 없으면 낮은 렌즈)
    const hgt = Math.max(t, f.d * 0.15);
    geo = new THREE.SphereGeometry(f.d / 2, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, hgt / (f.d / 2), 1).translate(0, -t / 2, 0);
    // 렌즈 꼭대기(+Y)를 그 면의 바깥 방향으로 돌린다
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), AXIS3[fi.n].clone().multiplyScalar(fi.out)));
  } else if (f.kind === 'round') {
    geo = new THREE.CylinderGeometry(f.d / 2, f.d / 2, t, 40);
    if (fi.n === 'x') geo.rotateZ(Math.PI / 2);
    if (fi.n === 'y') geo.rotateX(Math.PI / 2);
  } else {
    ext[fi.u] = f.w; ext[fi.v] = f.h;
    geo = new THREE.BoxGeometry(ext.x, ext.z, ext.y);
  }
  const c = { x: f.x, y: f.y, z: f.z };
  c[fi.n] = fi.at + fi.out * (t / 2 + (pocket ? 0.02 : 0));
  const on = selected === f.id;
  const look = pocket ? { color: COLOR.pocket } : TYPE_LOOK[f.type] || TYPE_LOOK.other;
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: on ? COLOR.sel : look.color, emissive: on ? 0x000000 : look.emissive || 0x000000, emissiveIntensity: 0.6,
    roughness: look.roughness ?? 0.55, metalness: look.metalness ?? 0.05, transparent: !!look.opacity, opacity: look.opacity ?? 1,
  }));
  mesh.position.copy(toThree(b, c));
  mesh.userData = { tag: f.id, feature: f };
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: on ? COLOR.selEdge : COLOR.edge })));
  return mesh;
}

function dispose(obj) {
  obj.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
}

const VIEWS = [['iso', '등각'], ['front', '정면'], ['top', '윗면'], ['right', '오른쪽'], ['back', '뒷면']];

export default function ThreeView3D({ brief, selected, onSelect, onDrag, onDrop }) {
  const hostRef = useRef(null);
  const ctx = useRef(null);
  const cb = useRef({});
  cb.current = { brief, onSelect, onDrag, onDrop };

  // 렌더러·카메라·조작은 한 번만
  useEffect(() => {
    const host = hostRef.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x16181d);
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
    let downAt = null;
    let drag = null;
    // 부모에서 먼저(capture) 받아야 부품을 잡았을 때 돌려 보기가 시작되지 않는다
    const down = (e) => {
      if (e.button !== 0 || !ctx.current?.group) return;
      downAt = { x: e.clientX, y: e.clientY };
      cast(e);
      const hit = ray.intersectObjects(ctx.current.group.children, false)[0];
      const f = hit?.object.userData.feature;
      if (!f) return;
      orbit.enabled = false;
      cb.current.onSelect(f.id);
      const b = cb.current.brief;
      const fi = faceInfo(b, f.face);
      const movable = [fi.u, fi.v].some((ax) => { const [lo, hi] = featureRange(b, f, ax); return lo < hi; });
      if (!movable) return;
      const normal = AXIS3[fi.n].clone();
      const p0 = hit.point.clone();
      drag = { f, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, p0), start: toModel(b, p0), changes: [], moved: false };
      renderer.domElement.setPointerCapture?.(e.pointerId);
      host.style.cursor = 'grabbing';
    };
    const move = (e) => {
      if (!drag) {
        if (downAt || !ctx.current?.group) return;
        cast(e);
        const hit = ray.intersectObjects(ctx.current.group.children, false)[0];
        host.style.cursor = hit?.object.userData.feature ? 'move' : 'grab';
        return;
      }
      if (!drag.moved && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 3) return;
      drag.moved = true;
      cast(e);
      const p = ray.ray.intersectPlane(drag.plane, new THREE.Vector3());
      if (!p) return;
      const m = toModel(cb.current.brief, p);
      drag.changes = moveOnFace(cb.current.brief, drag.f, { x: m.x - drag.start.x, y: m.y - drag.start.y, z: m.z - drag.start.z });
      cb.current.onDrag(drag.f.id, drag.changes);
    };
    const up = (e) => {
      const d = drag;
      const clicked = downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 5;
      drag = null; downAt = null; orbit.enabled = true; host.style.cursor = '';
      if (d) {
        if (d.moved) cb.current.onDrop(d.f.id, d.changes.filter((c) => c.value !== d.f[c.key.split('.')[1]]));
        return;
      }
      if (!clicked || !ctx.current?.group) return;
      cast(e);
      const hit = ray.intersectObjects(ctx.current.group.children, false)[0];
      cb.current.onSelect(hit ? hit.object.userData.tag : '');
    };
    host.addEventListener('pointerdown', down, true);
    host.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);

    let raf;
    const loop = () => { orbit.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
    loop();
    ctx.current = { renderer, scene, camera, orbit, group: null, fitKey: '' };
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      host.removeEventListener('pointerdown', down, true);
      host.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      orbit.dispose();
      if (ctx.current?.group) dispose(ctx.current.group);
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

  // 치수표가 바뀌면 장면만 다시 만든다 (몸통 크기가 바뀔 때만 카메라를 다시 맞춘다)
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    if (c.group) { c.scene.remove(c.group); dispose(c.group); }
    const g = new THREE.Group();
    const bodyGeo = bodyGeometry(brief);
    const bodyOn = selected === 'body';
    const body = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ color: bodyOn ? 0xcfe5fb : COLOR.body, roughness: 0.7, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    body.userData = { tag: 'body' };
    body.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo, 25), new THREE.LineBasicMaterial({ color: bodyOn ? COLOR.selEdge : COLOR.edge })));
    g.add(body);
    for (const f of brief.features || []) g.add(featureMesh(brief, f, selected));
    c.scene.add(g);
    c.group = g;
    const key = `${brief.width}|${brief.depth}|${brief.height}|${brief.shape}`;
    if (c.fitKey !== key) { c.fitKey = key; look('iso'); }
  }, [brief, selected]);

  return (
    <div className="relative">
      <div className="absolute left-2 top-2 z-10 flex flex-wrap items-center gap-1.5">
        {VIEWS.map(([k, label]) => <Button key={k} type="button" size="sm" variant="secondary" onClick={() => look(k)}>{k === 'iso' && <Box className="h-3.5 w-3.5" />}{label}</Button>)}
        <span className="flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-micro text-white/85"><MousePointer2 className="h-3.5 w-3.5" />부품 클릭 = 고르기 · 부품 끌기 = 면 위에서 옮기기 · 빈 곳 끌기 = 돌려 보기</span>
      </div>
      <div ref={hostRef} className="h-[460px] w-full overflow-hidden rounded-lg" role="img" aria-label="3D 편집 화면" data-testid="three-view-3d" />
    </div>
  );
}
