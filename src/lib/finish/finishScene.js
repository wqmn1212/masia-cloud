// 후처리 3D 무대 (브라우저 전용): 부품별 실제 재질 · 부식/헤어라인 무늬 · 인쇄/각인 데칼 · 분해 · 고르기 · 이미지 저장
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { materialParams, MARKS } from './finishes.js';
import { faceDirs } from './finishSpec.js';

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const BG = { light: 0xeceef1, dark: 0x0e1016 };

// ── 표면 무늬 (상자 투영 UV, mm 단위 반복) ─────────────────────────
function grainTexture(kind) {
  const N = 256; const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'); const img = g.createImageData(N, N);
  let s = 1234567; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const val = new Float32Array(N * N);
  if (kind === 'hairline') {
    for (let y = 0; y < N; y++) { let v = rnd(); for (let x = 0; x < N; x++) { v = v * 0.97 + rnd() * 0.03; val[y * N + x] = v; } }
  } else if (kind === 'leather') {
    const pts = Array.from({ length: 60 }, () => [rnd() * N, rnd() * N]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let d1 = 1e9; let d2 = 1e9;
      for (const [px, py] of pts) for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { const d = Math.hypot(x - px - ox, y - py - oy); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
      val[y * N + x] = Math.min(1, (d2 - d1) / 10) * 0.85 + rnd() * 0.15;
    }
  } else {
    const blur = kind === 'coarse' ? 3 : kind === 'flake' ? 0 : 1;
    const raw = Float32Array.from({ length: N * N }, rnd);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let a = 0; let n = 0;
      for (let dy = -blur; dy <= blur; dy++) for (let dx = -blur; dx <= blur; dx++) { a += raw[((y + dy + N) % N) * N + ((x + dx + N) % N)]; n++; }
      val[y * N + x] = a / n;
    }
  }
  let lo = 1; let hi = 0; for (const v of val) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let i = 0; i < N * N; i++) { const v = Math.round(((val[i] - lo) / (hi - lo || 1)) * 255); img.data.set([v, v, v, 255], i * 4); }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const tile = { fine: 3, coarse: 8, leather: 14, hairline: 30, flake: 2 }[kind] || 4;
  t.repeat.set(1 / tile, kind === 'hairline' ? 1 / 0.6 : 1 / tile);
  return t;
}
const BUMP = { fine: 0.6, coarse: 1.6, leather: 2.2, hairline: 0.5, flake: 0.15 };

// 꼭짓점 법선의 큰 축으로 평면 투영한 UV (mm)
function boxUv(geo) {
  const p = geo.attributes.position; const n = geo.attributes.normal; const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)); const ay = Math.abs(n.getY(i)); const az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) { uv[i * 2] = p.getZ(i); uv[i * 2 + 1] = p.getY(i); } else if (ay >= az) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i); } else { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getY(i); }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function textTexture(text, color) {
  const H = 160; const c = document.createElement('canvas'); const g = c.getContext('2d');
  const font = `700 ${H * 0.72}px "Pretendard", "Noto Sans KR", system-ui, sans-serif`;
  g.font = font; const w = Math.max(H, Math.ceil(g.measureText(text).width + H * 0.3));
  c.width = w; c.height = H; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, w / 2, H * 0.54);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { tex: t, aspect: w / H };
}

// 데칼에서 투영 방향을 등진 삼각형(껍데기 안쪽 벽)을 뺀다 — 분해해서 안을 볼 때 글자가 비치지 않게
function keepFacing(geo, dir) {
  const p = geo.attributes.position; const n = geo.attributes.normal; const uv = geo.attributes.uv;
  const keep = [];
  for (let t = 0; t < p.count; t += 3) {
    const nx = n.getX(t) + n.getX(t + 1) + n.getX(t + 2); const ny = n.getY(t) + n.getY(t + 1) + n.getY(t + 2); const nz = n.getZ(t) + n.getZ(t + 1) + n.getZ(t + 2);
    if (nx * dir.x + ny * dir.y + nz * dir.z > 0) keep.push(t, t + 1, t + 2);
  }
  const pick = (a, k) => { const out = new Float32Array(keep.length * k); keep.forEach((v, j) => { for (let c = 0; c < k; c++) out[j * k + c] = a.array[v * k + c]; }); return new THREE.BufferAttribute(out, k); };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', pick(p, 3)); g.setAttribute('normal', pick(n, 3)); if (uv) g.setAttribute('uv', pick(uv, 2));
  geo.dispose();
  return g;
}

export function createFinishScene(host, parts, boxes, asm) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
  host.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  const scene = new THREE.Scene(); scene.background = new THREE.Color(BG.light);
  const pmrem = new THREE.PMREMGenerator(renderer); const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = env;
  const radius = Math.max(1, Math.hypot(...asm.size) / 2);
  const cam = new THREE.PerspectiveCamera(30, 1, radius / 50, radius * 80);
  const ctl = new OrbitControls(cam, renderer.domElement); ctl.enableDamping = true; ctl.dampingFactor = 0.1;
  ctl.minDistance = radius * 0.6; ctl.maxDistance = radius * 14;

  const prod = new THREE.Group(); scene.add(prod);
  const grains = {}; const grainOf = (k) => (grains[k] ||= grainTexture(k));
  const meshes = parts.map((p, i) => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(p.mesh.positions.length);
    for (let j = 0; j < pos.length; j++) pos[j] = p.mesh.positions[j] - asm.center[j % 3];
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(p.mesh.indices instanceof Uint32Array ? p.mesh.indices : Uint32Array.from(p.mesh.indices), 1));
    geo.computeVertexNormals(); boxUv(geo); geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide }));
    m.castShadow = true; m.receiveShadow = true; m.userData = { i, marksKey: '', dir: V(boxes[i].center).sub(V(asm.center)) };
    const deco = new THREE.Group(); m.add(deco); m.userData.deco = deco;
    prod.add(m);
    return m;
  });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(radius * 40, radius * 40), new THREE.ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-radius * 2, radius * 4, radius * 3); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; Object.assign(key.shadow.camera, { left: -radius * 3, right: radius * 3, top: radius * 3, bottom: -radius * 3, near: radius * 0.1, far: radius * 12 });
  const fill = new THREE.DirectionalLight(0xfff4ea, 0.7); fill.position.set(radius * 4, radius, radius);
  const rim = new THREE.DirectionalLight(0xe8f0ff, 0.9); rim.position.set(0, radius * 2, -radius * 4);
  scene.add(key, fill, rim, new THREE.HemisphereLight(0xffffff, 0xd6d8de, 0.45));

  let state = null; let selected = []; let ex = 0; let exCur = 0; let dirty = true; let camTo = null; let axesKey = '';
  const listeners = { pick: null };

  function orient(axes) {
    const d = faceDirs(axes); const k = JSON.stringify(d); if (k === axesKey) return; axesKey = k;
    // 모델의 (오른쪽, 위, 앞) → 화면의 (X, Y, Z)
    const basis = new THREE.Matrix4().makeBasis(V(d.right), V(d.top), V(d.front)).transpose();
    prod.quaternion.setFromRotationMatrix(basis); prod.position.set(0, 0, 0); prod.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(prod);
    ground.position.y = bb.min.y - 0.2; ctl.target.set(0, 0, 0);
    setView('hero', true);
  }

  // 시점: 방향만 정하고 거리는 매 프레임 분해 정도에 맞춘다 (구면으로 돌아가 모델을 뚫고 지나가지 않는다)
  const baseDist = () => radius * 3.6 * (1 + 0.9 * exCur);
  function setView(name, now = false) {
    const A = { hero: [32, 18], front: [0, 4], back: [180, 6], left: [-90, 4], right: [90, 4], top: [0, 86] }[name] || [32, 18];
    const [az, el] = A.map(THREE.MathUtils.degToRad);
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    if (now) cam.position.copy(dir.multiplyScalar(baseDist()).add(ctl.target)); else camTo = dir;
    dirty = true;
  }

  function applyMaterial(m, spec) {
    const p = materialParams(spec); const mat = m.material;
    Object.assign(mat, { metalness: 0, clearcoat: 0, clearcoatRoughness: 0, sheen: 0, sheenRoughness: 1, iridescence: 0, iridescenceIOR: 1.3, transmission: 0, thickness: 0, ior: 1.5, bumpMap: null, roughnessMap: null, transparent: false, opacity: 1 });
    for (const [k, v] of Object.entries(p)) if (!['color', 'grain'].includes(k) && k in mat) mat[k] = v;
    mat.color.set(p.color);
    if (p.transmission) { mat.attenuationColor = new THREE.Color(p.color); mat.attenuationDistance = spec.finish === 'smoke' ? 6 : 40; mat.color.set(spec.finish === 'smoke' ? '#9aa0a8' : '#ffffff'); }
    if (spec.finish === 'silicone' || spec.finish === 'soft_touch') mat.sheenColor = new THREE.Color(p.color).lerp(new THREE.Color('#ffffff'), 0.3);
    if (p.grain) { mat.bumpMap = grainOf(p.grain); mat.bumpScale = BUMP[p.grain]; if (p.grain === 'flake' || p.grain === 'hairline') mat.roughnessMap = grainOf(p.grain); }
    const on = selected.includes(m.userData.i);
    mat.emissive = new THREE.Color(on ? 0x2f6bff : 0x000000); mat.emissiveIntensity = on ? 0.14 : 0;
    mat.needsUpdate = true;
  }

  // 인쇄·각인: 부품 원래 좌표에서 면 방향으로 쏴 맞은 곳에 데칼
  function buildMarks(m, spec, axes) {
    const key = JSON.stringify([spec.marks, axes]); if (key === m.userData.marksKey) return []; m.userData.marksKey = key;
    const deco = m.userData.deco; for (const c of [...deco.children]) { c.geometry.dispose(); c.material.map?.dispose(); c.material.dispose(); deco.remove(c); }
    const d = faceDirs(axes); const missed = [];
    const tmp = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); tmp.updateMatrixWorld(true);
    const bb = boxes[m.userData.i]; const c0 = V(bb.center).sub(V(asm.center)); const reach = Math.hypot(...bb.size) + 10;
    const ray = new THREE.Raycaster();
    for (const mk of spec.marks || []) {
      const n = V(d[mk.face] || d.front);
      const fUp = V(mk.face === 'top' ? d.back : mk.face === 'bottom' ? d.front : d.top);
      const fRight = new THREE.Vector3().crossVectors(fUp, n).normalize();
      let hit = null;
      for (const off of [mk.offset_mm || [0, 0], [0, 0]]) {
        const o = c0.clone().addScaledVector(fRight, off[0]).addScaledVector(fUp, off[1]).addScaledVector(n, reach);
        ray.set(o, n.clone().negate()); hit = ray.intersectObject(tmp, false)[0]; if (hit) break;
      }
      if (!hit) { missed.push(mk.text); continue; }
      const normal = hit.face.normal.clone(); if (normal.dot(n) < 0) normal.negate();
      const helper = new THREE.Object3D(); helper.position.copy(hit.point);
      helper.up.copy(Math.abs(normal.dot(fUp)) > 0.95 ? fRight.clone().cross(normal) : fUp); helper.lookAt(hit.point.clone().add(normal));
      const { tex, aspect } = textTexture(mk.text, mk.color);
      const h = mk.size_mm * 1.4; const depth = Math.min(40, Math.max(4, h * aspect * 0.8)); // 곡면 끝까지 닿게 (안쪽 벽은 뒷면이라 안 보인다)
      const geo = keepFacing(new DecalGeometry(tmp, hit.point, helper.rotation, new THREE.Vector3(h * aspect, h, depth)), normal);
      const look = { silk: { roughness: 0.45 }, pad: { roughness: 0.5 }, laser: { roughness: 0.85 }, hotstamp: { roughness: 0.22, metalness: 1 } }[mk.kind] || {};
      const mat = new THREE.MeshPhysicalMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, ...look });
      const dm = new THREE.Mesh(geo, mat); dm.renderOrder = 2; dm.userData.mark = mk.id; deco.add(dm);
    }
    tmp.material.dispose();
    return missed;
  }

  function setState(next) {
    state = next; orient(state.axes);
    const missed = [];
    meshes.forEach((m, i) => { const spec = state.parts[i]; if (!spec) return; applyMaterial(m, spec); missed.push(...buildMarks(m, spec, state.axes)); });
    dirty = true;
    return missed;
  }
  function setSelected(list) { selected = list; if (state) meshes.forEach((m, i) => applyMaterial(m, state.parts[i])); dirty = true; }
  function setVisible(list) { meshes.forEach((m, i) => { m.visible = list[i] !== false; }); dirty = true; }

  // 고르기 (끌지 않고 눌렀다 뗄 때만)
  const ndc = new THREE.Vector2(); const picker = new THREE.Raycaster(); let down = null;
  const onDown = (e) => { down = [e.clientX, e.clientY]; };
  const onUp = (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); picker.setFromCamera(ndc, cam);
    const hit = picker.intersectObjects(meshes.filter((m) => m.visible), false)[0];
    listeners.pick?.(hit ? hit.object.userData.i : -1, e.shiftKey || e.ctrlKey || e.metaKey);
  };
  renderer.domElement.addEventListener('pointerdown', onDown); renderer.domElement.addEventListener('pointerup', onUp);
  ctl.addEventListener('change', () => { dirty = true; });

  const resize = () => { const w = host.clientWidth || 1; const h = host.clientHeight || 1; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); dirty = true; };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  const clock = new THREE.Clock(); let exScale = 1;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.05, clock.getDelta()); const k = 1 - Math.exp(-dt * 7);
    const moving = Math.abs(ex - exCur) > 1e-3 || camTo;
    if (Math.abs(ex - exCur) > 1e-4) {
      exCur += (ex - exCur) * k;
      for (const m of meshes) { const dir = m.userData.dir.lengthSq() > 1e-6 ? m.userData.dir.clone().normalize() : new THREE.Vector3(0, 1, 0); m.position.copy(dir.multiplyScalar(radius * 0.55 * exCur)); }
      const sc = 1 + 0.9 * exCur; cam.position.sub(ctl.target).multiplyScalar(sc / exScale).add(ctl.target); exScale = sc;
      const bb = new THREE.Box3().setFromObject(prod); ground.position.y = bb.min.y - 0.2;
      const c = bb.getCenter(new THREE.Vector3()); cam.position.add(c.clone().sub(ctl.target)); ctl.target.copy(c); // 화면 가운데 유지
    }
    if (camTo) {
      const off = cam.position.clone().sub(ctl.target); const d0 = off.length();
      const dir = off.normalize().lerp(camTo, k * 1.2); if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0.01);
      dir.normalize(); const d = d0 + (baseDist() - d0) * k;
      cam.position.copy(dir.multiplyScalar(d).add(ctl.target));
      if (cam.position.clone().sub(ctl.target).normalize().distanceTo(camTo) < 0.004 && Math.abs(d - baseDist()) < radius * 0.01) camTo = null;
    }
    ctl.update();
    if (!dirty && !moving) return;
    dirty = false; renderer.render(scene, cam);
  });

  return {
    setState, setSelected, setVisible, setView,
    setExplode: (t) => { ex = Math.max(0, Math.min(1, t)); dirty = true; },
    setBackground: (b) => { scene.background = new THREE.Color(BG[b] || BG.light); ground.material.opacity = b === 'dark' ? 0.35 : 0.16; dirty = true; },
    onPick: (fn) => { listeners.pick = fn; },
    capture: () => { renderer.render(scene, cam); return renderer.domElement.toDataURL('image/png'); },
    dispose: () => {
      renderer.setAnimationLoop(null); ro.disconnect(); ctl.dispose();
      renderer.domElement.removeEventListener('pointerdown', onDown); renderer.domElement.removeEventListener('pointerup', onUp);
      for (const m of meshes) { m.geometry.dispose(); m.material.dispose(); for (const c of m.userData.deco.children) { c.geometry.dispose(); c.material.map?.dispose(); c.material.dispose(); } }
      Object.values(grains).forEach((t) => t.dispose()); env.dispose(); pmrem.dispose(); renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

export { MARKS };
