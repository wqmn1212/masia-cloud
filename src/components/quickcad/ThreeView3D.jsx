import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Box, Camera, Download, Focus, Loader2, MousePointer2, Move3d, Ruler, Scissors, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { faceInfo, moveOnFace, moveGroup, featureRange, groupOf, shellOf, snapMove, resizeFeature, presetPart, copiesOf, PART_PRESETS, FACE_LABEL } from '../../../base44/shared/threeView.ts';
import { AXIS3, toThree, toModel, partColor, finishOf, prism, partSolid, partGeometry, partDecor, markMesh, shellGeometries, shellKeyOf, shellParts, disposeAll, exportModel, MatStore } from './threeViewMesh';

// 3면도 3D 편집 — 같은 치수표(brief)로 몸통과 부품을 그리고, 화면에서 바로 고친다.
// 클릭 = 고르기(Shift = 여러 개) · 끌기 = 붙은 면 위에서 이동(가운데·다른 부품 줄에 자석처럼 붙음, Alt = 자석 끄기) · 흰 손잡이 = 크기 · 초록 손잡이 = 높이/깊이
// 부품 추가: 위쪽 목록에서 고른 뒤 면을 클릭 · 두 점 재기 · 분해 · 단면(잘린 면은 붉은색)

const COLOR = { body: 0xdde1e7, bodySel: 0xcfe5fb, cap: 0xff8787, sel: 0x4dabf7, edge: 0x3b4250, selEdge: 0x1c7ed6, dim: '#1864ab', guide: 0xf03e3e };
const BG = { light: 0xd9dfe7, dark: 0x16181d };
const SECTIONS = [['', '단면 없음'], ['x', '좌우로 자르기 (X)'], ['y', '앞뒤로 자르기 (Y)'], ['z', '위아래로 자르기 (Z)']];
const VIEWS = [['iso', '등각'], ['front', '정면'], ['top', '윗면'], ['right', '오른쪽'], ['back', '뒷면'], ['bottom', '바닥']];
const MODES = [['shaded', '음영 + 선'], ['smooth', '제품처럼'], ['xray', '투명 (속 보기)']];
const r1 = (v) => Math.round(v * 10) / 10;

// 화면에서 늘 같은 크기로 보이는 글자
function label(mats, text, bg = COLOR.dim) {
  const mat = mats.get('Sprite', { text: [text, bg], depthTest: false, sizeAttenuation: false, toneMapped: false }, null, () => {
    const c = document.createElement('canvas'); let g = c.getContext('2d'); g.font = '600 40px sans-serif';
    c.width = Math.ceil(g.measureText(text).width) + 36; c.height = 60; g = c.getContext('2d');
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, c.width, c.height, 14); g.fill();
    g.font = '600 40px sans-serif'; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, c.width / 2, 32);
    return c;
  });
  const s = new THREE.Sprite(mat); const c = mat.map.image;
  s.scale.set((0.02 * c.width) / c.height, 0.02, 1); s.renderOrder = 20;
  return s;
}
const lineOf = (mats, pts, color, dashed = false) => {
  const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), dashed ? mats.get('LineDashed', { color, dashSize: 2, gapSize: 1.4, depthTest: false }) : mats.get('LineBasic', { color, depthTest: false }));
  if (dashed) l.computeLineDistances();
  l.renderOrder = 19; return l;
};

export default function ThreeView3D({ brief, selected, highlight = [], hidden = [], step = 0.5, placing = '', heightClass = 'h-[560px]', onSelect, onDrag, onDrop, onPlace, onPlaceEnd, onStep = null, stepBusy = '' }) {
  const hostRef = useRef(null);
  const ctx = useRef(null);
  const cb = useRef({});
  const [explode, setExplode] = useState(0);
  const [section, setSection] = useState('');
  const [cut, setCut] = useState(50);
  const [mode, setMode] = useState('shaded');
  const [dims, setDims] = useState(true);
  const [dark, setDark] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const [points, setPoints] = useState([]); // 두 점 재기 (모델 좌표)
  const [info, setInfo] = useState(''); // 끄는 동안의 좌표
  cb.current = { brief, onSelect, onDrag, onDrop, onPlace, onPlaceEnd, explode, step, placing, measuring, setPoints, setInfo };

  // 렌더러·카메라·조작은 한 번만
  useEffect(() => {
    const host = hostRef.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.localClippingEnabled = true;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = 'none';
    const scene = new THREE.Scene();
    const mats = new MatStore();
    const pmrem = new THREE.PMREMGenerator(renderer); const room = new RoomEnvironment(); const env = pmrem.fromScene(room, 0.04);
    scene.environment = env.texture; scene.environmentIntensity = 0.42; room.dispose(); pmrem.dispose();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7484, 0.45));
    const key = new THREE.DirectionalLight(0xffffff, 1.9); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.05;
    scene.add(key, key.target);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.3 })); floor.receiveShadow = true;
    scene.add(floor);
    const overlay = new THREE.Group(); scene.add(overlay); // 놓을 자리·안내선·재기
    const camera = new THREE.PerspectiveCamera(30, 1, 1, 50000);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true; orbit.dampingFactor = 0.1; orbit.zoomToCursor = true;
    const resize = () => { const w = Math.max(host.clientWidth, 1), h = Math.max(host.clientHeight, 1); renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); ctx.current?.redraw(); };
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
    const hitAt = (e, list = ctx.current?.pickables) => {
      cast(e);
      const plane = ctx.current?.plane;
      return ray.intersectObjects(list || [], false).find((h) => !plane || plane.distanceToPoint(h.point) >= -1e-6);
    };
    const handleAt = (e) => { cast(e); return ray.intersectObjects((ctx.current?.handles || []).filter((h) => h.visible), false)[0]?.object.userData.handle; };
    const clearOverlay = () => { disposeAll(overlay); overlay.clear(); ctx.current?.redraw(); };
    // 몸통 면 위의 점 → 어느 면인지 (둥근 모서리 부분이면 null)
    const faceAt = (e) => {
      const hit = hitAt(e, (ctx.current?.pickables || []).filter((o) => o.userData.tag === 'body'));
      if (!hit) return null;
      const b = cb.current.brief; const p = toModel(b, hit.point); const n = hit.face.normal;
      const cands = [['top', n.y], ['bottom', -n.y], ['right', n.x], ['left', -n.x], ['front', n.z], ['back', -n.z]].sort((a, c) => c[1] - a[1]);
      const face = cands[0][0];
      if (b.shape !== 'cylinder' && cands[0][1] < 0.97) return null;
      const fi = faceInfo(b, face);
      if (b.shape !== 'cylinder' && Math.abs(p[fi.n] - fi.at) > 0.05) return null; // 속벽
      return { face, at: { [fi.u]: p[fi.u], [fi.v]: p[fi.v] } };
    };
    const ghost = (e) => {
      const { brief: b, placing: k, step: st } = cb.current; clearOverlay();
      const at = faceAt(e); const f = at && presetPart(b, k, at.face, at.at, st);
      if (!f) { cb.current.setInfo('놓을 수 있는 평평한 면 위로 가져가세요'); return null; }
      const geo = f.protrude < 0 ? partSolid(b, f, 0, 0.3) : partGeometry(b, f);
      overlay.add(new THREE.Mesh(geo, mats.get('Basic', { color: COLOR.sel, transparent: true, opacity: 0.65, depthTest: false })));
      const fi = faceInfo(b, f.face);
      cb.current.setInfo(`${FACE_LABEL[f.face]} · ${fi.u.toUpperCase()} ${r1(f[fi.u])} · ${fi.v.toUpperCase()} ${r1(f[fi.v])} mm — 클릭하면 놓습니다`);
      return at;
    };
    const guideLines = (b, f, guides) => {
      clearOverlay(); const fi = faceInfo(b, f.face); const size = { x: b.width, y: b.depth, z: b.height };
      for (const g of guides) { const o = g.axis === fi.u ? fi.v : fi.u; const p = (v) => toThree(b, { [g.axis]: g.at, [o]: v, [fi.n]: fi.at + fi.out * 0.1 }); overlay.add(lineOf(mats, [p(0), p(size[o])], COLOR.guide)); }
    };
    const say = (b, f, changes) => {
      const v = { ...f, ...Object.fromEntries(changes.filter((c) => c.key.startsWith(`${f.id}.`)).map((c) => [c.key.split('.')[1], c.value])) }; const fi = faceInfo(b, f.face); const size = { x: b.width, y: b.depth, z: b.height };
      const one = (ax) => `${ax.toUpperCase()} ${r1(v[ax])} (끝까지 ${r1(v[ax])} / ${r1(size[ax] - v[ax])})`;
      cb.current.setInfo(`${f.name} · ${one(fi.u)} · ${one(fi.v)} mm`);
    };
    let downAt = null;
    let drag = null;
    const capture = (e) => { try { renderer.domElement.setPointerCapture?.(e.pointerId); } catch { /* 합성 이벤트 */ } };
    // 부모에서 먼저(capture) 받아야 부품을 잡았을 때 돌려 보기가 시작되지 않는다
    const down = (e) => {
      if (e.button !== 0 || !ctx.current?.group) return;
      downAt = { x: e.clientX, y: e.clientY };
      if (cb.current.placing || cb.current.measuring) return; // 클릭은 놓을 때 처리, 끌면 돌려 보기
      const b = cb.current.brief;
      const handle = handleAt(e);
      if (handle) {
        orbit.enabled = false; capture(e); host.style.cursor = 'grabbing';
        drag = { resize: handle, f: handle.f, changes: [], moved: false };
        return;
      }
      const hit = hitAt(e);
      const f = hit?.object.userData.feature;
      if (!f) return;
      orbit.enabled = false;
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      cb.current.onSelect(f.id, additive);
      if (additive || cb.current.explode > 0) return; // 분해 중에는 고르기만
      const fi = faceInfo(b, f.face);
      const g = groupOf(b, f.id);
      const members = g ? b.features.filter((x) => g.members.includes(x.id)) : null;
      const together = members && members.every((x) => x.face === f.face);
      const movable = [fi.u, fi.v].some((ax) => { const [lo, hi] = featureRange(b, f, ax); return lo < hi; });
      if (!movable) return;
      const p0 = hit.point.clone();
      drag = { f, members: together ? members : null, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(AXIS3[fi.n].clone(), p0), start: toModel(b, p0), changes: [], moved: false };
      capture(e);
      host.style.cursor = 'grabbing';
    };
    const move = (e) => {
      const { brief: b, step: st } = cb.current;
      if (!drag) {
        if (!ctx.current?.group || e.target !== renderer.domElement) return;
        if (cb.current.placing) { host.style.cursor = 'copy'; if (!downAt) ghost(e); return; }
        if (downAt) return;
        host.style.cursor = cb.current.measuring ? 'crosshair' : handleAt(e) ? 'nwse-resize' : hitAt(e)?.object.userData.feature ? 'move' : 'grab';
        return;
      }
      if (!drag.moved && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 3) return;
      drag.moved = true;
      cast(e);
      if (drag.resize) {
        // 손잡이 축 위에서 포인터와 가장 가까운 점까지의 거리 = 새 반지름·반폭·돌출
        const { origin, dir, field, f } = drag.resize;
        const w0 = ray.ray.origin.clone().sub(origin), d1 = ray.ray.direction, k = d1.dot(dir), den = 1 - k * k;
        if (den < 1e-3) return; // 축을 정면으로 볼 때는 잴 수 없다
        const t = (w0.dot(dir) - k * w0.dot(d1)) / den;
        drag.changes = resizeFeature(b, f, field, field === 'protrude' ? t - drag.resize.gap : (t - drag.resize.gap) * 2, st);
        const now = drag.changes.find((c) => c.key.endsWith(`.${field}`))?.value ?? f[field];
        cb.current.setInfo(`${f.name} · ${field === 'protrude' ? (now < 0 ? `깊이 ${-now}` : `높이 ${now}`) : `${{ d: '지름', w: '가로', h: '세로' }[field]} ${now}`} mm`);
        cb.current.onDrag(f.id, drag.changes);
        return;
      }
      const p = ray.ray.intersectPlane(drag.plane, new THREE.Vector3());
      if (!p) return;
      const m = toModel(b, p);
      const delta = { x: m.x - drag.start.x, y: m.y - drag.start.y, z: m.z - drag.start.z };
      if (drag.members) drag.changes = moveGroup(b, drag.members, delta, st);
      else {
        const raw = moveOnFace(b, drag.f, delta, st);
        const snap = e.altKey ? { changes: raw, guides: [] } : snapMove(b, drag.f, raw, Math.max(b.width, b.depth, b.height) * 0.012);
        drag.changes = snap.changes; guideLines(b, drag.f, snap.guides);
      }
      say(b, drag.f, drag.changes);
      cb.current.onDrag(drag.f.id, drag.changes);
    };
    const up = (e) => {
      const d = drag;
      const clicked = downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 5;
      drag = null; downAt = null; orbit.enabled = true; host.style.cursor = '';
      if (d) {
        clearOverlay(); cb.current.setInfo('');
        if (d.moved) {
          const src = Object.fromEntries((d.members || [d.f]).map((x) => [x.id, x]));
          cb.current.onDrop(d.f.id, d.changes.filter((c) => { const [id, k] = c.key.split('.'); return c.value !== src[id]?.[k]; }));
        }
        return;
      }
      if (!clicked || !ctx.current?.group) return;
      if (cb.current.placing) { const at = ghost(e); clearOverlay(); if (at) { cb.current.setInfo(''); cb.current.onPlace?.(cb.current.placing, at.face, at.at); } return; }
      const hit = hitAt(e);
      if (cb.current.measuring) { if (hit) { const p = toModel(cb.current.brief, hit.point); cb.current.setPoints((l) => (l.length >= 2 ? [p] : [...l, p])); } return; }
      if (hit?.object.userData.feature) return; // 부품은 누를 때 이미 골랐다
      cb.current.onSelect(hit ? hit.object.userData.tag : '', e.shiftKey || e.ctrlKey || e.metaKey);
    };
    const cancel = () => { if (drag?.moved) cb.current.onDrop(drag.f.id, []); drag = null; downAt = null; orbit.enabled = true; clearOverlay(); };
    host.addEventListener('pointerdown', down, true);
    host.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);

    let raf;
    const tmp = new THREE.Vector3();
    let dirty = true; const redraw = () => { dirty = true; }; // 바뀐 때만 그린다 (가만히 있으면 쉬게)
    orbit.addEventListener('change', redraw);
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!(orbit.update() || dirty)) return;
      dirty = false;
      // 손잡이는 화면에서 늘 같은 크기
      for (const h of ctx.current?.handles || []) {
        const far = tmp.subVectors(h.getWorldPosition(tmp), camera.position).length();
        h.scale.setScalar(far * 0.0068);
        h.visible = Math.abs(tmp.dot(h.userData.handle.dir) / far) < 0.94; // 축을 정면으로 보면 손잡이가 부품을 가리므로 숨긴다
      }
      renderer.render(scene, camera);
    };
    ctx.current = { renderer, scene, mats, camera, orbit, redraw, key, floor, overlay, clearOverlay, group: null, extra: null, pickables: [], handles: [], plane: null, fitKey: '', shellKey: '', shells: null };
    loop();
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      host.removeEventListener('pointerdown', down, true);
      host.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      orbit.dispose(); clearOverlay();
      const c = ctx.current;
      if (c?.group) disposeAll(c.group);
      if (c?.extra) disposeAll(c.extra);
      if (c?.shells) Object.values(c.shells).flatMap(shellParts).forEach((g) => g.dispose());
      mats.dispose(); floor.geometry.dispose(); floor.material.dispose(); env.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
      ctx.current = null;
    };
  }, []);

  useEffect(() => { ctx.current?.renderer.setClearColor(dark ? BG.dark : BG.light); ctx.current?.redraw(); }, [dark]);
  useEffect(() => { ctx.current?.clearOverlay(); setInfo(''); if (placing) { setMeasuring(false); setExplode(0); setSection(''); } }, [placing]);
  useEffect(() => { if (!measuring) setPoints([]); }, [measuring]);

  const look = (view) => {
    const c = ctx.current;
    if (!c) return;
    const b = cb.current.brief;
    const f = view === 'part' ? b.features.find((x) => x.id === selected) : null;
    const target = f ? toThree(b, { ...f, [faceInfo(b, f.face).n]: faceInfo(b, f.face).at }) : new THREE.Vector3(0, b.height / 2, 0);
    const size = Math.max(b.width, b.depth, b.height);
    // 화면 비율에 맞춰 꽉 차게
    const rad = f ? Math.max(f.d, f.w, f.h, 4) * 1.6 + (Math.max(f.nu * f.pu, f.nv * f.pv) || 0) / 2 : Math.hypot(b.width, b.depth, b.height) / 2;
    const dist = (rad / Math.sin((c.camera.fov * Math.PI) / 360)) / Math.min(1, c.camera.aspect) * (f ? 1 : 1.12);
    const fi = f && faceInfo(b, f.face);
    const dir = f ? AXIS3[fi.n].clone().multiplyScalar(fi.out).add(new THREE.Vector3(0.25, fi.n === 'z' ? 0 : 0.3, fi.n === 'z' ? 0.5 : 0)) : new THREE.Vector3(...{ iso: [1, 0.8, 1.25], front: [0, 0, 1], top: [0, 1, 0.0001], right: [1, 0, 0], back: [-0.35, 0.3, -1], bottom: [0.3, -1, 0.5] }[view]);
    c.camera.position.copy(target).add(dir.normalize().multiplyScalar(dist));
    c.orbit.target.copy(target);
    c.camera.near = size / 200; c.camera.far = size * 60; c.camera.updateProjectionMatrix();
    c.orbit.update(); c.redraw();
  };

  // 치수표·고른 것·분해·단면이 바뀌면 장면을 다시 만든다 (몸통 모양 계산은 바뀐 때만)
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    const b = brief;
    const keep = new Set();
    const shellKey = shellKeyOf(b);
    if (c.shellKey !== shellKey) {
      let shells = null;
      try { shells = shellGeometries(b); } catch { const geo = prism(b, 0, b.height); shells = { body: { geo, lines: [new THREE.EdgesGeometry(geo, 25)] } }; }
      if (c.shells) Object.values(c.shells).flatMap(shellParts).forEach((g) => g.dispose());
      c.shells = shells; c.shellKey = shellKey;
    }
    Object.values(c.shells).flatMap(shellParts).forEach((g) => keep.add(g));
    if (c.group) { c.scene.remove(c.group); disposeAll(c.group, keep); }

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

    const mats = c.mats; mats.begin();
    const hl = new Set([selected, ...highlight].filter(Boolean));
    const off = new Set(hidden);
    const g = new THREE.Group();
    const pickables = [], handles = [];
    const maxDim = Math.max(b.width, b.depth, b.height);
    const shellLift = { upper: explode * (b.height * 0.8 + 12), lower: 0, body: 0 };
    const featOut = explode * (maxDim * 0.1 + 6); // 부품은 자기 면에서 조금만 떨어지게 (화면 밖으로 나가지 않게)
    const bodyOn = hl.has('body');
    const shiftY = -(shellLift.upper + featOut) / 2;
    if (plane && section === 'z') plane.constant += shiftY; // 위아래 자르기는 내려 그린 만큼 같이
    const xray = mode === 'xray', lined = mode !== 'smooth';
    const line = (geo, on) => new THREE.LineSegments(geo, mats.get('LineBasic', { color: on ? COLOR.selEdge : dark && xray ? 0xadb5bd : COLOR.edge, transparent: true, opacity: on ? 1 : 0.55 }, clip));

    if (!off.has('body')) for (const [name, { geo, lines }] of Object.entries(c.shells)) {
      const fin = { roughness: 0.62, metalness: 0, ...finishOf(b.finish), ...(xray ? { transparent: true, opacity: 0.22, depthWrite: false } : {}) };
      const m = new THREE.Mesh(geo, mats.get('Physical', { color: bodyOn ? COLOR.bodySel : b.color || COLOR.body, ...fin, side: xray ? THREE.DoubleSide : THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }, clip));
      m.castShadow = !xray; m.receiveShadow = !xray;
      // 잘린 면: 몸통 안쪽(뒷면)을 붉게 칠해 단면처럼 보이게
      if (plane) m.add(new THREE.Mesh(geo, mats.get('Basic', { color: COLOR.cap, side: THREE.BackSide }, clip)));
      if (lined || bodyOn) for (const ln of lines) m.add(line(ln, bodyOn));
      m.position.y = shellLift[name] || 0;
      m.userData = { tag: 'body', shell: name };
      g.add(m); pickables.push(m);
    }

    for (const f of b.features || []) {
      if (off.has(f.id)) continue;
      const fi = faceInfo(b, f.face);
      const on = hl.has(f.id);
      const outward = AXIS3[fi.n].clone().multiplyScalar(fi.out);
      const move = new THREE.Vector3(0, shellLift[shellOf(b, f)] || 0, 0).add(f.protrude < 0 ? new THREE.Vector3() : outward.clone().multiplyScalar(featOut));
      const color = f.color || partColor[f.type] || partColor.other;
      let mesh;
      if (f.protrude < 0) {
        // 파인 곳은 몸통에서 이미 파냈다 — 고르기용 투명 덩어리 (고르면 파랗게)
        mesh = new THREE.Mesh(partSolid(b, f, f.protrude, 0.02), mats.get('Basic', { color: COLOR.sel, transparent: true, opacity: on ? 0.45 : 0, depthWrite: false }, clip));
      } else if (f.type === 'mark') {
        mesh = new THREE.Mesh(partSolid(b, f, 0, Math.max(0.02, f.protrude)), mats.get('Standard', { color: on ? COLOR.sel : f.protrude > 0 ? b.color || COLOR.body : color, transparent: true, opacity: on ? 0.4 : f.protrude > 0 ? 1 : 0, depthWrite: f.protrude > 0 }, clip));
        mesh.add(markMesh(b, f, mats, clip));
      } else {
        const geo = partGeometry(b, f);
        const fin = f.finish ? finishOf(f.finish) : { led: { roughness: 0.15, transparent: true, opacity: 0.88 }, window: finishOf('gloss'), foot: finishOf('rubber'), touch: finishOf('gloss') }[f.type] || { roughness: 0.5 };
        mesh = new THREE.Mesh(geo, mats.get('Physical', { color: on ? COLOR.sel : color, ...fin, emissive: f.type === 'led' && !on ? color : 0x000000, emissiveIntensity: 0.7 }, clip));
        mesh.castShadow = true;
        if (lined || on) mesh.add(line(new THREE.EdgesGeometry(geo, 30), on));
      }
      if (!on || f.protrude < 0) for (const d of partDecor(b, f)) mesh.add(new THREE.Mesh(d.geo, mats.get('Standard', { color: d.color === 'part' ? color : d.color, emissive: d.emissive || 0, emissiveIntensity: 0.5, roughness: d.metal ? 0.35 : 0.6, metalness: d.metal ? 0.8 : 0, transparent: d.opacity != null, opacity: d.opacity ?? 1, polygonOffset: true, polygonOffsetFactor: -1 }, clip)));
      mesh.position.copy(move);
      mesh.userData = { tag: f.id, feature: f };
      g.add(mesh); pickables.push(mesh);

      // 고른 부품 하나: 크기·높이 손잡이
      if (f.id === selected && hl.size === 1 && copiesOf(f) === 1 && explode === 0 && !section && !placing && !measuring) {
        const origin = toThree(b, { x: f.x, y: f.y, z: f.z, [fi.n]: fi.at });
        const gap = maxDim * 0.012;
        const add = (field, dir, reach, off2, tint) => {
          const h = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mats.get('Basic', { color: tint, depthTest: false, transparent: true, toneMapped: false })); h.renderOrder = 30;
          const start = origin.clone().add(off2);
          h.position.copy(start).addScaledVector(dir, reach + gap);
          h.userData = { handle: { field, dir, f, gap, origin: start.clone().add(new THREE.Vector3(0, shiftY, 0)) } };
          h.add(new THREE.Mesh(new THREE.SphereGeometry(1.35, 16, 12), mats.get('Basic', { color: 0x1864ab, side: THREE.BackSide, depthTest: false, transparent: true, toneMapped: false }))); h.children[0].renderOrder = 29;
          g.add(h); handles.push(h);
        };
        const lift = outward.clone().multiplyScalar(Math.max(0, f.protrude));
        if (f.kind === 'round') add('d', AXIS3[fi.u], f.d / 2, lift, 0xffffff);
        else { add('w', AXIS3[fi.u], f.w / 2, lift, 0xffffff); add('h', AXIS3[fi.v], f.h / 2, lift, 0xffffff); }
        add('protrude', outward, f.protrude, new THREE.Vector3(), 0x51cf66);
      }
    }
    g.position.y = shiftY; // 분해해도 화면 가운데에 머물게
    c.scene.add(g); c.redraw();
    c.group = g; c.pickables = pickables; c.handles = handles;
    // 그림자 바닥·빛
    const foot = Math.max(0, ...(b.features || []).filter((f) => f.face === 'bottom').map((f) => f.protrude));
    c.floor.position.y = shiftY - foot - 0.05 - (explode > 0 ? featOut : 0); c.floor.scale.setScalar(maxDim * 6); c.floor.visible = !section;
    c.key.position.set(-maxDim * 1.1, maxDim * 2.4, maxDim * 1.3); c.key.target.position.set(0, b.height / 2, 0);
    const sc = c.key.shadow.camera; const reach = maxDim * 1.6 + shellLift.upper; Object.assign(sc, { left: -reach, right: reach, top: reach, bottom: -reach, near: maxDim * 0.1, far: maxDim * 7 + shellLift.upper }); sc.updateProjectionMatrix();
    const fitKey = `${b.width}|${b.depth}|${b.height}|${b.shape}`;
    if (c.fitKey !== fitKey) { c.fitKey = fitKey; look('iso'); }
  }, [brief, selected, highlight, hidden, explode, section, cut, mode, dark, placing, measuring]);

  // 치수 글자 · 두 점 재기
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    if (c.extra) { c.scene.remove(c.extra); disposeAll(c.extra); }
    const mats = c.mats, b = brief, g = new THREE.Group(), gap = Math.max(b.width, b.depth, b.height) * 0.07 + 2;
    const P = (x, y, z) => toThree(b, { x, y, z });
    const dim = (a, z, side, text) => { const p = a.clone().add(side), q = z.clone().add(side); g.add(lineOf(mats, [p, q, a, p.clone().add(side.clone().multiplyScalar(0.15)), z, q.clone().add(side.clone().multiplyScalar(0.15))], COLOR.dim)); const s = label(mats, text); s.position.copy(p).add(q).multiplyScalar(0.5); g.add(s); };
    if (dims && explode === 0 && !measuring) {
      dim(P(0, 0, 0), P(b.width, 0, 0), new THREE.Vector3(0, 0, gap), `${b.shape === 'cylinder' ? 'Ø' : ''}${b.width}`);
      if (b.shape !== 'cylinder') dim(P(b.width, 0, 0), P(b.width, b.depth, 0), new THREE.Vector3(gap, 0, 0), `${b.depth}`);
      dim(P(0, 0, 0), P(0, 0, b.height), new THREE.Vector3(-gap * 0.8, 0, gap * 0.3), `${b.height}`);
      const f = highlight.length <= 1 && b.features.find((x) => x.id === selected);
      if (f) {
        // 고른 부품: 왼쪽·아래(앞) 끝에서 중심까지
        const fi = faceInfo(b, f.face); const h = fi.at + fi.out * (Math.max(0, f.protrude) + 0.2);
        const at = (o) => toThree(b, { x: f.x, y: f.y, z: f.z, [fi.n]: h, ...o });
        for (const ax of [fi.u, fi.v]) { const a = at({ [ax]: 0 }), z = at({}); g.add(lineOf(mats, [a, z], COLOR.guide, true)); const s = label(mats, `${ax.toUpperCase()} ${r1(f[ax])}`, '#c92a2a'); s.position.copy(a).add(z).multiplyScalar(0.5); g.add(s); }
      }
    }
    points.forEach((p) => { const s = label(mats, '+', '#c92a2a'); s.position.copy(toThree(b, p)); s.scale.set(0.014, 0.014, 1); g.add(s); });
    if (points.length === 2) { const [p, q] = points.map((x) => toThree(b, x)); g.add(lineOf(mats, [p, q], COLOR.guide)); const s = label(mats, `${r1(p.distanceTo(q))} mm`, '#c92a2a'); s.position.copy(p).add(q).multiplyScalar(0.5); g.add(s); }
    c.scene.add(g); c.extra = g; mats.trim(); c.redraw();
  }, [brief, selected, highlight, dims, explode, measuring, points]);

  const fileName = (ext) => `${(brief.title || '3D').replace(/[\\/:*?"<>|]/g, '_')}.${ext}`;
  const saveBlob = (blob, ext) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName(ext); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const doExport = async (kind) => {
    try {
      if (kind === 'png') { const c = ctx.current; const vis = c.handles.map((h) => h.visible); c.handles.forEach((h) => { h.visible = false; }); c.renderer.render(c.scene, c.camera); c.renderer.domElement.toBlob((blob) => { if (blob) saveBlob(blob, 'png'); }); c.handles.forEach((h, i) => { h.visible = vis[i]; }); c.redraw(); return; }
      saveBlob(await exportModel(brief, kind), kind);
    } catch (e) { toast({ title: '파일을 만들지 못했습니다', description: String(e?.message || e), variant: 'destructive' }); }
  };

  const split = brief.split_z > 0;
  const hint = placing ? `${PART_PRESETS[placing]?.label}: 놓을 면을 클릭하세요 (Esc = 그만)` : measuring ? (points.length === 1 ? '둘째 점을 클릭하세요' : '잴 두 점을 차례로 클릭하세요') : explode > 0 ? '분해 중에는 고르기만 됩니다 (옮기려면 분해 0)' : selected && selected !== 'body' ? '끌기 = 옮기기 · 흰 점 = 크기 · 초록 점 = 높이/깊이 · Alt = 자석 끄기' : '부품 클릭 = 고르기 (Shift = 여러 개) · 빈 곳 끌기 = 돌려 보기';
  const on = 'ring-2 ring-primary';
  return (
    <div className="relative">
      <div className="pointer-events-none absolute left-2 right-2 top-2 z-10 flex flex-wrap items-center gap-1.5 [&>*]:pointer-events-auto">
        {VIEWS.map(([k, l]) => <Button key={k} type="button" size="sm" variant="secondary" className="h-7 px-2" onClick={() => look(k)}>{k === 'iso' && <Box className="h-3.5 w-3.5" />}{l}</Button>)}
        <Button type="button" size="sm" variant="secondary" className="h-7 px-2" disabled={!selected || selected === 'body'} onClick={() => look('part')}><Focus className="h-3.5 w-3.5" />고른 것 크게</Button>
        <Button type="button" size="sm" variant="secondary" className={`h-7 px-2 ${dims ? on : ''}`} aria-pressed={dims} onClick={() => setDims(!dims)}>치수</Button>
        <Button type="button" size="sm" variant="secondary" className={`h-7 px-2 ${measuring ? on : ''}`} aria-pressed={measuring} onClick={() => { if (placing) onPlaceEnd?.(); setMeasuring(!measuring); }}><Ruler className="h-3.5 w-3.5" />두 점 재기</Button>
        <select value={mode} onChange={(e) => setMode(e.target.value)} className="h-7 rounded-md border bg-secondary px-1.5 text-caption text-secondary-foreground" aria-label="3D 보기 방식">{MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <Button type="button" size="icon" variant="secondary" className="h-7 w-7" onClick={() => setDark(!dark)} aria-label="배경 밝기 바꾸기" title="배경 밝기 바꾸기"><Sun className="h-3.5 w-3.5" /></Button>
        <Button type="button" size="icon" variant="secondary" className="h-7 w-7" onClick={() => doExport('png')} aria-label="그림으로 저장" title="그림(PNG)으로 저장"><Camera className="h-3.5 w-3.5" /></Button>
        <Button type="button" size="sm" variant="secondary" className="h-7 px-2" onClick={() => doExport('stl')} title="3D 프린트·확인용 (mm)"><Download className="h-3.5 w-3.5" />STL</Button>
        <Button type="button" size="sm" variant="secondary" className="h-7 px-2" onClick={() => doExport('glb')} title="색이 들어간 3D 파일"><Download className="h-3.5 w-3.5" />GLB</Button>
        {onStep && <Button type="button" size="sm" variant="secondary" className="h-7 px-2" onClick={onStep} disabled={!!stepBusy} title="공장 전달용 CAD 파일 (화면 모양 그대로, mm)">{stepBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}{stepBusy || 'STEP'}</Button>}
        <span className="flex basis-full items-center gap-1"><span className="flex items-center gap-1 rounded-md bg-black/65 px-2 py-1 text-micro text-white" aria-live="polite"><MousePointer2 className="h-3.5 w-3.5" />{info || hint}</span></span>
      </div>
      <div ref={hostRef} className={`${heightClass} w-full overflow-hidden rounded-lg border`} role="img" aria-label="3D 편집 화면" data-testid="three-view-3d" />
      <div className="absolute bottom-2 left-2 right-2 z-10 flex flex-wrap items-center gap-3 rounded-md bg-black/65 px-3 py-2 text-micro text-white">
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
        <span className="text-white/70">{split ? `상판·하판: 높이 ${brief.split_z}` : '통짜 몸통'}{brief.wall > 0 ? ` · 벽 ${brief.wall} mm` : ' · 속이 꽉 찬 몸통'}{section ? ' · 붉은 면 = 잘린 면' : ''}</span>
      </div>
    </div>
  );
}
