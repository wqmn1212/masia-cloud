// 통합 설계실 3D 장면 (React 밖에서 도는 three.js 부분). 좌표는 CAD 와 같다: mm, Z 위, 앞 = −Y.
// 부품 그리기 · 고르기 · 끌어다 붙이기 · 손잡이로 옮기고 돌리기 · 단면(자른 면 채우기) · 분해 · 재기 · 면 고르기와 그림 평면 · 작동(불빛, 회전, 온도 색)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { itemColor, moveItem, shapeKey, withChildren } from '@/lib/assembly/model';
import { boxCenter, boxOf, boxOk, boxSize, boxUnion, dot, mul, qMul, qRot, add, sub } from '@/lib/assembly/math';
import { explodeOffsets } from '@/lib/assembly/explode';
import { farHit, floorHit, measureBetween, measurePick, pickRay, placeOn, planeHit, steadyHit } from '@/lib/assembly/snap';
import { seatOf } from '@/lib/assembly/seat';
import { flatFace } from '@/lib/assembly/flat';
import { fromPlane, toPlane, yOf } from '@/lib/sketch/feature';

const BLUE = 0x0066ff, RED = 0xe5484d, ORANGE = 0xf08a24;
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const METAL = /^(screw|nut|insert|magnet|bearing|usb|coin|speaker|vib)/;

export function createScene(host, props, emit) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.localClippingEnabled = true;
  renderer.domElement.style.display = 'block';
  host.appendChild(renderer.domElement);
  const el = renderer.domElement;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 1, 20000);
  camera.up.set(0, 0, 1);
  camera.position.set(140, -250, 150);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(0.6, -1, 1.2); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.7); rim.position.set(-1, 1, 0.5); scene.add(rim);
  const orbit = new OrbitControls(camera, el);
  orbit.enableDamping = true; orbit.dampingFactor = 0.12;
  const root = new THREE.Group(), caps = new THREE.Group(), guides = new THREE.Group(), marks = new THREE.Group(), rulers = new THREE.Group();
  scene.add(root, caps, marks, rulers, guides);
  const spot = new THREE.Group(), ghost = new THREE.Group(), glow = new THREE.Group(); scene.add(spot, ghost, glow); // 고를 면 표시, 두께 미리 보기, 켜진 LED 의 빛
  const proxy = new THREE.Object3D(); scene.add(proxy);
  const tc = new TransformControls(camera, el);
  tc.setSize(0.8);
  const helper = tc.getHelper(); scene.add(helper);
  let grid = null, dirty = true, raf = 0, dead = false;
  const redraw = () => { dirty = true; };

  const geos = new Map(); // 형상 열쇠 → { rec, geo, edge }
  const nodes = new Map(); // 부품 id → { mesh, line, mat, key, stencil }
  let view = []; // 지금 그리는 부품 (미리 보기 포함)
  let first = null; // 처음 자동으로 맞춘 카메라 자리. 아직 손대지 않았으면 창 크기가 바뀔 때 다시 맞춘다
  let box = null, floorZ = 0, fitted = false, hover = null, alert = new Set(), temp = null, drag = null, turn = null, ruler = [], live = null, held = null; // live: 작동 중 보이는 자리와 색 { pose, glow, heat, near }, held: 누르고 있는 버튼
  const plane = new THREE.Plane();
  const lineMat = new THREE.LineBasicMaterial({ color: 0x1c2430, transparent: true, opacity: 0.38 });
  const back = new THREE.MeshBasicMaterial({ depthWrite: false, depthTest: false, colorWrite: false, side: THREE.BackSide, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: THREE.IncrementWrapStencilOp, stencilZFail: THREE.IncrementWrapStencilOp, stencilZPass: THREE.IncrementWrapStencilOp });
  // 자른 면 빗금
  const pen = document.createElement('canvas'); pen.width = pen.height = 32;
  const ink = pen.getContext('2d'); ink.fillStyle = '#fff'; ink.fillRect(0, 0, 32, 32); ink.strokeStyle = '#b9bdc6'; ink.lineWidth = 4;
  for (const d of [-32, 0, 32]) { ink.beginPath(); ink.moveTo(d - 4, 36); ink.lineTo(d + 36, -4); ink.stroke(); }
  const hatch = new THREE.CanvasTexture(pen); hatch.wrapS = hatch.wrapT = THREE.RepeatWrapping; hatch.colorSpace = THREE.SRGBColorSpace; hatch.anisotropy = 4;
  const front = new THREE.MeshBasicMaterial({ depthWrite: false, depthTest: false, colorWrite: false, side: THREE.FrontSide, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: THREE.DecrementWrapStencilOp, stencilZFail: THREE.DecrementWrapStencilOp, stencilZPass: THREE.DecrementWrapStencilOp });
  const capGeo = new THREE.PlaneGeometry(1, 1);

  const clear = (g) => { g.traverse((o) => { if (o !== g) { o.geometry?.dispose?.(); o.material?.dispose?.(); } }); g.clear(); };
  const recOf = (it) => props().store.of(it.src);
  const boxOfItem = (it) => { const r = recOf(it); return r ? boxOf(r.bbox, it.p, it.q) : null; };
  function groupBox(items, id) {
    const ids = withChildren(items, id), own = items.find((i) => i.id === id), r = own && boxOfItem(own);
    if (r) return r;
    const list = items.filter((i) => ids.has(i.id)).map(boxOfItem).filter(Boolean);
    return list.length ? boxUnion(list) : null;
  }

  function geometry(rec) {
    let g = geos.get(rec.key);
    if (g && g.rec === rec) return g;
    if (g) { g.geo.dispose(); g.edge?.dispose(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(rec.V, 3));
    geo.setIndex(new THREE.BufferAttribute(rec.F, 1));
    if (rec.N) geo.setAttribute('normal', new THREE.BufferAttribute(rec.N, 3)); else geo.computeVertexNormals();
    geo.computeBoundingSphere();
    g = { rec, geo, edge: rec.F.length / 3 <= 60000 ? new THREE.EdgesGeometry(geo, 28) : null };
    geos.set(rec.key, g);
    return g;
  }
  function removeNode(id) {
    const n = nodes.get(id);
    if (!n) return;
    root.remove(n.mesh); n.mat.dispose(); nodes.delete(id);
  }

  const clipOf = (s) => {
    if (!s || !box) return null;
    const k = { x: 0, y: 1, z: 2 }[s.axis], at = box[k] + (box[k + 3] - box[k]) * s.pos, sign = (s.axis === 'y' ? 1 : -1) * (s.flip ? -1 : 1), n = [0, 0, 0];
    n[k] = sign;
    return { n, c: sign * at };
  };
  const center0 = () => boxCenter(box);

  const poseOf = (it) => live?.pose?.get(it.id) || it;
  function pose(it, extra) {
    const n = nodes.get(it.id);
    if (!n) return;
    const { p, q } = poseOf(it);
    n.mesh.position.set(p[0], p[1], p[2]);
    n.mesh.quaternion.set(q[0], q[1], q[2], q[3]);
    if (extra) n.mesh.position.add(extra);
  }
  function paint(it) {
    const n = nodes.get(it.id), P = props();
    if (!n) return;
    const picked = P.selection?.has(it.id), ghost = P.ghosts.has(it.id) && it.id !== temp?.id;
    n.mesh.visible = !P.hidden.has(it.id) || it.id === temp?.id;
    n.mat.color.set(itemColor(it));
    const glass = !!P.sketch?.glass && P.sketch.item === it.id;
    n.mat.transparent = ghost || glass; n.mat.opacity = ghost ? 0.16 : glass ? 0.32 : 1; n.mat.depthWrite = !(ghost || glass);
    n.mat.emissive.setHex(alert.has(it.id) ? RED : picked || hover === it.id || it.id === temp?.id ? BLUE : 0);
    n.mat.emissiveIntensity = alert.has(it.id) ? 0.55 : picked ? 0.38 : it.id === temp?.id ? 0.25 : hover === it.id ? 0.12 : 0;
    n.mesh.renderOrder = ghost || glass ? 5 : 0;
    const lamp = live?.glow?.get(it.id), warm = live?.heat?.get(it.id);
    if (warm) n.mat.color.set(warm);
    if (lamp && !picked) { n.mat.emissive.setRGB(...lamp.rgb.map((v) => v / 255), THREE.SRGBColorSpace); n.mat.emissiveIntensity = 0.25 + 1.1 * Math.min(1, lamp.k); } else if (live?.near?.has(it.id) && !picked) { n.mat.emissive.setHex(BLUE); n.mat.emissiveIntensity = 0.45; }
  }

  // ── 작동: 켜진 LED 는 스스로 빛나고, 둘레에 번진 빛과 가까운 부품을 비추는 조명을 단다
  const halo = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const lamps = Array.from({ length: 3 }, () => new THREE.PointLight(0xffffff, 0, 0, 1));
  function lightUp() {
    for (const o of glow.children) if (o.isSprite) o.material.dispose();
    glow.clear();
    glowEye = '';
    if (!live) return;
    const list = [...(live.glow || [])].map(([id, l]) => ({ it: view.find((i) => i.id === id), l })).filter((x) => x.it && x.l.k > 0.01 && nodes.get(x.it.id)?.mesh.visible), size = box ? Math.hypot(...boxSize(box)) : 100;
    for (const { it, l } of list.slice(0, 200)) {
      const b = boxOf(recOf(it).bbox, poseOf(it).p, poseOf(it).q), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: new THREE.Color().setRGB(...l.rgb.map((v) => v / 255), THREE.SRGBColorSpace), transparent: true, opacity: 0.35 + 0.5 * Math.min(1, l.k), depthWrite: false, depthTest: false })), d = Math.hypot(...boxSize(b));
      s.scale.setScalar(Math.max(d * 3.2, size * 0.05) * (0.6 + 0.4 * Math.min(1.5, l.k))); s.renderOrder = 550; s.userData = { id: it.id, c: boxCenter(b), d: d / 2 }; s.position.set(...s.userData.c);
      glow.add(s);
    }
    lamps.forEach((p, k) => { // 많아도 조명은 셋만 단다: 가까운 것끼리 묶어 가운데에 놓는다
      const mine = list.filter((_, i) => i % lamps.length === k);
      p.intensity = 0; glow.add(p);
      if (!mine.length) return;
      const c = mine.map((x) => boxCenter(boxOf(recOf(x.it).bbox, poseOf(x.it).p, poseOf(x.it).q))).reduce((a, v) => add(a, v), [0, 0, 0]).map((v) => v / mine.length);
      p.position.set(c[0], c[1], c[2] + size * 0.04); p.color.setRGB(...mine[0].l.rgb.map((v) => v / 255), THREE.SRGBColorSpace); p.distance = size * 0.9; p.intensity = size * 0.35 * Math.min(1.2, mine.reduce((a, x) => a + x.l.k, 0) / Math.sqrt(mine.length));
    });
  }
  /** 번진 빛은 앞에 다른 부품이 없을 때만 보인다. 보는 방향이 바뀌면 한 번에 열여섯 개씩 다시 살핀다 */
  let glowEye = '', glowLeft = 0;
  function faceGlow(all = false) {
    const list = glow.children.filter((o) => o.isSprite), eye = camera.position.toArray(), key = eye.map((v) => v.toFixed(2)).join();
    if (key !== glowEye) { glowEye = key; glowLeft = list.length; }
    if (!glowLeft || !list.length) return;
    const near = solid(), clip = clipOf(props().section);
    for (let n = all ? glowLeft : Math.min(16, glowLeft); n > 0; n--) {
      const o = list[--glowLeft], to = o && sub(o.userData.c, eye), far = o && Math.hypot(...to);
      if (!o) continue;
      const hit = pickRay(near.filter((i) => i.id !== o.userData.id), { o: eye, d: mul(to, 1 / far) }, { clip });
      o.visible = !hit || hit.t > far - o.userData.d;
    }
    if (glowLeft) redraw();
  }
  /** 작동 중 보이는 자리·색을 바꾼다. null 이면 원래 조립으로 */
  function setLive(next) {
    const was = live, ids = new Set([...(was?.pose?.keys() || []), ...(was?.glow?.keys() || []), ...(was?.heat?.keys() || []), ...(was?.near || []), ...(next?.pose?.keys() || []), ...(next?.glow?.keys() || []), ...(next?.heat?.keys() || []), ...(next?.near || [])]);
    live = next;
    if (!next || !was) { lightUp(); place(); return; }
    for (const it of view) if (ids.has(it.id)) { if (!props().explode) pose(it); paint(it); }
    lightUp(); redraw();
  }

  /** 부품 목록 → 장면 */
  function sync() {
    if (dead) return;
    const P = props(), items = temp ? [...P.items, temp] : P.items, keep = new Set();
    for (const it of items) {
      const rec = recOf(it);
      if (!rec) continue;
      const g = geometry(rec), cur = nodes.get(it.id);
      keep.add(it.id);
      if (cur && cur.geo === g.geo) continue;
      removeNode(it.id);
      const metal = it.src.kind === 'std' && METAL.test(it.src.std);
      const mat = new THREE.MeshStandardMaterial({ roughness: metal ? 0.38 : 0.62, metalness: metal ? 0.55 : 0.04, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const mesh = new THREE.Mesh(g.geo, mat);
      mesh.userData.id = it.id;
      const line = g.edge ? new THREE.LineSegments(g.edge, lineMat) : null;
      if (line) mesh.add(line);
      const sb = new THREE.Mesh(g.geo, back), sf = new THREE.Mesh(g.geo, front);
      sb.visible = sf.visible = false;
      mesh.add(sb, sf);
      root.add(mesh);
      nodes.set(it.id, { mesh, mat, line, geo: g.geo, stencil: [sb, sf] });
    }
    for (const id of [...nodes.keys()]) if (!keep.has(id)) removeNode(id);
    view = items;
    const boxes = P.items.filter((i) => !P.hidden.has(i.id)).map(boxOfItem).filter(Boolean);
    const b = boxes.length ? boxUnion(boxes) : null;
    if (JSON.stringify(b) !== JSON.stringify(box)) { box = b; layoutFloor(); }
    if (box && !fitted && P.ready) { fitted = true; look('iso'); first = camera.position.clone(); }
    if (!box) fitted = false;
    place();
  }
  function layoutFloor() {
    if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
    const s = box ? Math.max(...boxSize(box)) : 100, size = Math.min(4000, Math.max(200, Math.ceil((s * 2.6) / 100) * 100)), cell = size > 1500 ? 50 : 10;
    grid = new THREE.GridHelper(size, size / cell, 0xc3c9d4, 0xe2e6ec);
    grid.rotation.x = Math.PI / 2;
    grid.material.transparent = true; grid.material.opacity = 0.8; grid.material.depthWrite = false;
    floorZ = box ? Math.round(box[2] * 1000) / 1000 : 0;
    const c = box ? center0() : [0, 0, 0];
    grid.position.set(Math.round(c[0] / cell) * cell, Math.round(c[1] / cell) * cell, floorZ - 0.05);
    scene.add(grid);
    const r = Math.max(120, s);
    camera.near = r / 200; camera.far = r * 60; camera.updateProjectionMatrix();
    orbit.minDistance = r / 60; orbit.maxDistance = r * 18;
  }
  /** 자리·색·단면·분해를 다시 맞춘다 (형상은 그대로) */
  function place(items = view) {
    const P = props(), clip = clipOf(P.section), planes = clip ? [plane.set(V3(clip.n), -clip.c)] : null;
    const far = box && P.explode > 0 ? explodeOffsets(items.filter((i) => !P.hidden.has(i.id)), boxOfItem) : null, size = box ? Math.hypot(...boxSize(box)) : 1;
    for (const it of items) {
      const n = nodes.get(it.id);
      if (!n) continue;
      const to = far?.get(it.id), extra = to ? V3(to).multiplyScalar(P.explode) : null;
      pose(it, extra); paint(it);
      if (n.mat.clippingPlanes !== planes) { n.mat.clippingPlanes = planes; n.mat.needsUpdate = true; }
    }
    if (grid) grid.visible = !far;
    lineMat.clippingPlanes = back.clippingPlanes = front.clippingPlanes = planes;
    lineMat.needsUpdate = back.needsUpdate = front.needsUpdate = true;
    // 자른 면 채우기: 부품마다 스텐실로 속을 찾아 그 색으로 칠한다
    for (const m of caps.children) m.material.dispose();
    caps.clear();
    let k = 0;
    for (const it of items) {
      const n = nodes.get(it.id);
      if (!n) continue;
      const b = clip && !P.explode && n.mesh.visible && !P.ghosts.has(it.id) ? boxOfItem(it) : null, a = clip ? { x: 0, y: 1, z: 2 }[P.section.axis] : 0;
      const at = clip ? clip.c * clip.n[a] : 0, cut = !!b && b[a] < at && b[a + 3] > at;
      n.stencil[0].visible = n.stencil[1].visible = cut;
      if (!cut) continue;
      const o = 20 + k * 2; k++;
      n.stencil[0].renderOrder = n.stencil[1].renderOrder = o;
      const col = alert.has(it.id) ? new THREE.Color(RED).lerp(new THREE.Color(0xffffff), 0.35) : P.selection?.has(it.id) ? new THREE.Color(BLUE).lerp(new THREE.Color(0xffffff), 0.45) : new THREE.Color(itemColor(it)).multiplyScalar(0.72);
      const cap = new THREE.Mesh(capGeo, new THREE.MeshBasicMaterial({ color: col, map: hatch, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ZeroStencilOp, stencilZFail: THREE.ZeroStencilOp, stencilZPass: THREE.ZeroStencilOp }));
      const s = size * 2.2, mid = center0();
      hatch.repeat.set(s / (size * 0.016), s / (size * 0.016));
      mid[a] = at;
      cap.position.set(...mid); cap.scale.set(s, s, 1);
      cap.lookAt(V3(mid).sub(V3(clip.n)));
      cap.renderOrder = o + 1;
      caps.add(cap);
    }
    attach();
    redraw();
  }

  // ── 카메라
  const DIRS = { iso: [0.75, -1.35, 0.8], front: [0, -1, 0], back: [0, 1, 0], top: [0, -0.001, 1], bottom: [0, -0.001, -1], right: [1, 0, 0], left: [-1, 0, 0] };
  function look(name, b = box) {
    resize(); // 도면 창을 여닫은 직후에도 지금 폭에 맞춘다
    const c = b ? V3(boxCenter(b)) : new THREE.Vector3(), r = b ? Math.max(20, Math.hypot(...boxSize(b))) * (name === 'far' ? 1.35 : 1) : 200;
    const d = DIRS[name] ? V3(DIRS[name]).normalize() : camera.position.clone().sub(orbit.target).normalize();
    orbit.target.copy(c);
    camera.position.copy(c).addScaledVector(d, (r * 1.75) / Math.min(1, camera.aspect));
    orbit.update(); redraw();
  }
  function rayAt(e) {
    const r = el.getBoundingClientRect(), v = new THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
    return { o: camera.position.toArray(), d: v.toArray() };
  }
  const perPx = (t) => (2 * Math.min(t, camera.far) * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, el.clientHeight);
  const at = (i) => { const { p, q } = poseOf(i); return { p, q }; };
  const solid = (skip) => {
    const P = props();
    return view.filter((i) => !P.hidden.has(i.id) && !P.ghosts.has(i.id) && !skip?.has(i.id)).map((i) => ({ id: i.id, ...at(i), shape: recOf(i)?.pick })).filter((i) => i.shape);
  };
  const hitAt = (ray, skip) => {
    const P = props(), clip = clipOf(P.section), a = pickRay(solid(skip), ray, { clip });
    if (a) return a;
    // 비친 부품은 뒤에 아무것도 없을 때만 고른다
    return pickRay(view.filter((i) => P.ghosts.has(i.id) && !P.hidden.has(i.id) && !skip?.has(i.id)).map((i) => ({ id: i.id, ...at(i), shape: recOf(i)?.pick })).filter((i) => i.shape), ray, { clip });
  };

  // ── 끌어다 붙이기
  function drawGuides(list) {
    clear(guides);
    for (const g of list || []) {
      let pts;
      if (g.kind === 'line') pts = [V3(g.a), V3(g.b)];
      else {
        const n = V3(g.n), u = new THREE.Vector3(...(Math.abs(g.n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])).cross(n).normalize(), v = n.clone().cross(u);
        pts = Array.from({ length: 49 }, (_, i) => V3(g.c).addScaledVector(u, Math.cos((i / 48) * Math.PI * 2) * g.r * 1.12).addScaledVector(v, Math.sin((i / 48) * Math.PI * 2) * g.r * 1.12));
      }
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: BLUE, depthTest: false, transparent: true }));
      l.renderOrder = 900; guides.add(l);
    }
  }
  function hud(extra = {}) {
    if (!drag) { emit.hud(null); return; }
    const r = el.getBoundingClientRect();
    emit.hud({ x: drag.x - r.left, y: drag.y - r.top, w: r.width, h: r.height, name: drag.name, label: drag.last?.label || [], margin: drag.last?.margin || null, on: drag.last?.parent || null, near: drag.near || null, moving: drag.moving, far: !drag.last, ...extra });
  }
  function near() {
    if (!drag?.last || drag.busy) { if (drag) drag.again = true; return; }
    const d = drag;
    d.busy = true; d.again = false;
    props().nearCheck(d.preview, d.moving).then((r) => {
      d.busy = false;
      if (drag !== d) return;
      d.near = r;
      alert = new Set((r?.overlaps || []).flatMap((o) => [o.a, o.b]).filter((i) => !d.moving.includes(i)));
      if (r?.overlaps?.length || r?.bolts?.length) d.moving.forEach((i) => alert.add(i));
      for (const it of view) paint(it);
      redraw(); hud();
      if (d.again) near();
    }).catch(() => { d.busy = false; });
  }
  function dragTo(e) {
    const d = drag, P = props(), rec = recOf(d.item);
    d.x = e.clientX; d.y = e.clientY;
    const r = el.getBoundingClientRect(), over = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom && (e.target === el || d.kind === 'move' || !e.target?.closest?.('[data-studio-panel]'));
    if (d.kind === 'new' && !over) { if (temp) { temp = null; sync(); drawGuides([]); } d.last = null; hud({ outside: true }); return; }
    if (!rec?.pick) { hud({ loading: true }); return; }
    const ray = rayAt(e), targets = solid(d.skip), clip = clipOf(P.section);
    let hit = null;
    if (d.plane && (e.shiftKey || !P.magnet)) hit = planeHit(ray, d.plane.n, d.plane.c, d.item.parent);
    else hit = pickRay(targets, ray, { clip }) || (camera.position.z > floorZ ? floorHit(ray, floorZ) : null) || farHit(ray);
    if (!hit) { hud(); return; }
    const part = { id: d.item.id, shape: rec.pick, seat: seatOf(d.item.src), ...(d.kind === 'move' ? { q: d.item.q, on: d.item.on } : {}) };
    hit = steadyHit(hit, part, { targets, ray, clip, rest: d.rest || (d.plane && { ...d.plane, id: d.item.parent, face: null, item: null }), floor: floorZ });
    if (!hit.far) d.rest = { n: hit.n, c: dot(hit.n, hit.point), id: hit.id, face: hit.face, item: hit.item };
    const flat = d.plane && dot(d.plane.n, hit.n) > 0.99;
    const got = placeOn(hit, part, { targets, ray, clip, tol: Math.max(0.3, perPx(hit.t) * 10), step: P.step, turns: d.turns, magnet: P.magnet, grab: flat && d.grab ? d.grab : null });
    if (!got) { hud(); return; }
    d.last = got;
    if (d.kind === 'new') { temp = { ...d.item, p: got.p, q: got.q, on: got.on }; d.preview = [...P.items, temp]; sync(); } else {
      d.preview = moveItem({ items: P.items }, d.item.id, got.p, got.q, { on: got.on }).items;
      view = d.preview; place(view);
    }
    drawGuides(got.guides);
    near(); hud(); redraw();
  }
  function endDrag(commit) {
    const d = drag;
    if (!d) return;
    drag = null; temp = null; alert = new Set(); orbit.enabled = true; el.style.cursor = '';
    drawGuides([]); emit.hud(null);
    if (commit && d.last) {
      if (d.kind === 'new') emit.place(d.item, d.last); else emit.move(d.item.id, d.last);
      if (d.kind === 'new' && d.sticky && seatOf(d.item.src).into) { begin(d.item, { x: d.x, y: d.y, sticky: true }); return; }
    }
    sync();
  }
  /** 부품함에서 새 부품 잡기. sticky: 누르고 있지 않아도 따라오다가 화면을 누르면 놓인다 */
  function begin(item, { x, y, sticky = false } = {}) {
    if (drag) endDrag(false);
    drag = { kind: 'new', item, name: item.name, moving: [item.id], skip: new Set([item.id]), turns: 0, sticky, x: x ?? 0, y: y ?? 0, from: [x, y] };
    orbit.enabled = false; el.style.cursor = 'copy';
    hud({ outside: true });
  }
  function startMove(id, e) {
    const P = props(), item = P.items.find((i) => i.id === id), rec = item && recOf(item);
    if (!rec?.pick) return false;
    const n = item.on || [0, 0, 1], b = boxOf(rec.bbox, item.p, item.q), c = boxCenter(b), ln = seatOf(item.src).into ? dot(item.p, n) : null;
    let low = Infinity;
    if (ln === null) { const V = rec.pick.V; for (let i = 0; i < V.length; i += 3) { const w = qRot(item.q, [V[i], V[i + 1], V[i + 2]]); const k = (w[0] + item.p[0]) * n[0] + (w[1] + item.p[1]) * n[1] + (w[2] + item.p[2]) * n[2]; if (k < low) low = k; } } else low = ln;
    const at = planeHit(rayAt(e), n, low), ref = seatOf(item.src).into ? item.p : c;
    const group = withChildren(P.items, id);
    drag = { kind: 'move', item, name: item.name, moving: [...group], skip: group, turns: 0, x: e.clientX, y: e.clientY, plane: { n, c: low }, grab: at ? sub(at.point, ref) : null };
    orbit.enabled = false; el.style.cursor = 'grabbing';
    return true;
  }

  // ── 끌지 않고 놓기 (휴대폰)
  /** 화면 가운데에 보이는 곳의 맨 위에 놓을 자리. 나사·인서트는 가까운 구멍이 있으면 그 구멍에 */
  function middle(item) {
    const P = props(), rec = recOf(item), r = el.getBoundingClientRect(), clip = clipOf(P.section), targets = solid(), seat = seatOf(item.src);
    if (!rec?.pick) return null;
    const seen = pickRay(targets, rayAt({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }), { clip }), c = seen?.point || orbit.target.toArray();
    const ray = { o: [c[0], c[1], (box ? Math.max(box[5], c[2]) : c[2]) + 200], d: [0, 0, -1] }, got = pickRay(targets, ray, { clip }) || floorHit(ray, floorZ);
    const hit = { ...got, n: [0, 0, 1], face: got.face && got.n[2] > 0.99 ? got.face : null }, part = { id: null, shape: rec.pick, seat };
    const hole = seat.into ? placeOn(hit, part, { targets, ray, clip, tol: 5, step: P.step }) : null;
    return hole?.hole ? hole : placeOn(hit, { ...part, seat: { ...seat, into: false } }, { targets, step: P.step, magnet: false });
  }
  /** 고른 나사·인서트를 바로 아래(붙은 면 쪽)에서 가장 가까운 구멍에 맞춘 자리. 가까이에 구멍이 없으면 null */
  function socket(id) {
    const P = props(), item = P.items.find((i) => i.id === id), rec = item && recOf(item), seat = item && seatOf(item.src);
    if (!rec?.pick || !seat.into) return null;
    const n = item.on || [0, 0, 1], ray = { o: add(item.p, mul(n, 200)), d: mul(n, -1) }, targets = solid(withChildren(P.items, id)), hit = pickRay(targets, ray) || farHit(ray);
    const got = placeOn(hit, { id, shape: rec.pick, seat, ...(item.on ? { q: item.q, on: item.on } : {}) }, { targets, ray, tol: 8, step: P.step });
    return got?.hole ? got : null;
  }

  // ── 손잡이(옮기기·돌리기)
  function attach() {
    const P = props(), id = P.selectedId, it = P.items.find((i) => i.id === id), on = P.editable && it && !P.sketch && !P.locks.has(id) && !drag && !P.explode && (P.tool === 'move' || P.tool === 'rotate');
    const b = on && !turn ? groupBox(P.items, id) : null;
    if (turn) return;
    if (!b) { if (tc.object) tc.detach(); return; }
    proxy.position.set(...boxCenter(b)); proxy.quaternion.identity(); proxy.updateMatrixWorld();
    tc.setMode(P.tool === 'move' ? 'translate' : 'rotate');
    tc.setTranslationSnap(P.step || null); tc.setRotationSnap((15 * Math.PI) / 180);
    if (tc.object !== proxy) tc.attach(proxy);
  }
  tc.addEventListener('dragging-changed', (e) => {
    orbit.enabled = !e.value;
    const P = props();
    if (e.value) turn = { id: P.selectedId, item: P.items.find((i) => i.id === P.selectedId), c: proxy.position.toArray(), moving: [...withChildren(P.items, P.selectedId)] };
    else if (turn) { const t = turn; turn = null; alert = new Set(); if (t.next) emit.transform(t.id, t.next.p, t.next.q); else place(props().items); emit.hud(null); }
  });
  tc.addEventListener('objectChange', () => {
    if (!turn?.item) return;
    const q = proxy.quaternion.toArray(), at = proxy.position.toArray(), { item, c } = turn;
    turn.next = { p: add(qRot(q, sub(item.p, c)), at), q: qMul(q, item.q) };
    view = moveItem({ items: props().items }, item.id, turn.next.p, turn.next.q).items;
    place(view);
  });
  tc.addEventListener('change', redraw);

  // ── 마우스
  let down = null;
  const onDown = (e) => {
    if (drag?.sticky) { if (e.button === 0) { dragTo(e); endDrag(!!drag?.last); } else endDrag(false); down = null; e.stopPropagation(); return; }
    if (props().sketch) { if (e.button === 0) emit.sketch('down', e); return; }
    if (e.button !== 0 || tc.axis) { down = null; return; }
    const hit = hitAt(rayAt(e), null), P = props();
    if (hit && P.live?.has(hit.id)) { held = hit.id; orbit.enabled = false; emit.press(held, true); return; } // 작동 중: 버튼은 누르는 동안 눌려 있다
    down = { x: e.clientX, y: e.clientY, hit, can: P.editable && !P.explode && ['select', 'move'].includes(P.tool) && hit && P.selection?.has(hit.id) && !P.locks.has(P.selectedId) && recOf(P.items.find((i) => i.id === P.selectedId) || hit.item) };
    if (down.can) orbit.enabled = false;
  };
  const onMove = (e) => {
    if (drag) { dragTo(e); return; }
    if (props().sketch) { emit.sketch('move', e, e.target === el); return; }
    if (down) {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < (e.pointerType === 'touch' ? 10 : 4)) return; // 손가락은 누르는 동안에도 조금 흔들린다
      const can = down.can; down.moved = true;
      if (can && startMove(props().selectedId, e)) { down = null; dragTo(e); }
      return;
    }
    if (e.target !== el && hover) { hover = null; for (const it of view) paint(it); redraw(); }
    if (e.target !== el || e.buttons || tc.dragging) return;
    if (props().tool === 'face') { showFace(faceAt(e)); return; }
    const h = hitAt(rayAt(e), null)?.id || null, P = props();
    if (h !== hover) { hover = h; for (const it of view) paint(it); redraw(); }
    el.style.cursor = P.tool === 'measure' ? 'crosshair' : P.live?.has(h) ? 'pointer' : P.editable && h && P.selection?.has(h) && !P.locks.has(P.selectedId) ? 'grab' : h ? 'pointer' : '';
  };
  const onUp = (e) => {
    if (held) { const id = held; held = null; orbit.enabled = true; emit.press(id, false); return; }
    if (drag) {
      if (drag.sticky) return;
      // 부품 카드를 끌지 않고 누르기만 했으면 따라다니게 바꾼다
      if (drag.kind === 'new' && Math.hypot(e.clientX - drag.from[0], e.clientY - drag.from[1]) < 6) { drag.sticky = true; hud({ outside: true }); return; }
      endDrag(!!drag.last);
      return;
    }
    if (props().sketch) { emit.sketch('up', e, e.target === el); return; }
    const d = down;
    down = null; orbit.enabled = true;
    if (!d || d.moved || e.target !== el) return;
    if (props().tool === 'measure') { rule(e); return; }
    if (props().tool === 'face') { const f = faceAt(e); showFace(null); if (f) emit.face(f); return; }
    emit.select(d.hit?.id || null);
  };
  const onDouble = (e) => { if (props().sketch || props().tool === 'face') return; const h = hitAt(rayAt(e), null); if (h && !drag) { const off = camera.position.clone().sub(orbit.target); orbit.target.copy(V3(h.point)); camera.position.copy(V3(h.point)).add(off.multiplyScalar(0.6)); orbit.update(); redraw(); } };
  const onMenu = (e) => { if (drag) { e.preventDefault(); endDrag(false); } };
  el.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  el.addEventListener('dblclick', onDouble);
  el.addEventListener('contextmenu', onMenu);

  // ── 그릴 면 고르기와 그림 평면
  let spotKey = '', kept = null; // kept: 그림 평면으로 들어오기 전의 카메라
  function faceAt(e) {
    const hit = hitAt(rayAt(e), null);
    if (!hit) return null;
    const shape = hit.item.shape, face = shape.faces.indexOf(hit.face);
    return { id: hit.id, face, shape, flat: flatFace(shape, face), point: hit.point };
  }
  function showFace(f) {
    const it = f && view.find((i) => i.id === f.id), k = f?.flat ? `${f.id}|${f.face}` : '';
    el.style.cursor = f?.flat ? 'crosshair' : f ? 'not-allowed' : '';
    if (k === spotKey) return;
    spotKey = k; clear(spot);
    if (k && it) {
      const { V, F, reg } = f.shape, idx = [];
      for (let t = 0; t < reg.length; t++) if (reg[t] === f.face) idx.push(F[t * 3], F[t * 3 + 1], F[t * 3 + 2]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(V), 3)); g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.position.set(...it.p); m.quaternion.set(...it.q); m.renderOrder = 700; spot.add(m);
    }
    redraw();
  }
  /** 화면의 위쪽 바꾸기 (OrbitControls 는 처음 만들 때의 위쪽을 기억하므로 같이 바꾼다) */
  const turnUp = (v) => { camera.up.set(...v); orbit._quat.setFromUnitVectors(camera.up, new THREE.Vector3(0, 1, 0)); orbit._quatInverse.copy(orbit._quat).invert(); };
  const lens = (fov) => { camera.fov = fov; camera.updateProjectionMatrix(); };
  /** 그리기 전의 화면을 한 번만 기억해 둔다. 그림으로 들어가든 두께로 바로 들어가든 나올 때 leavePlane 이 되돌린다 */
  const keepView = () => { if (!kept) kept = { pos: camera.position.clone(), target: orbit.target.clone(), fov: camera.fov, near: camera.near, far: camera.far, min: orbit.minDistance, max: orbit.maxDistance }; };
  /** 평면을 정면으로 본다. 화각을 아주 좁혀 거의 평행하게 보이게 한다 (뒤에 있는 부품의 자리가 어긋나 보이지 않게) */
  function facePlane(pl, c, r) {
    keepView();
    const d = (r * 1.25) / Math.tan((2 * Math.PI) / 180) / Math.min(1, camera.aspect);
    turnUp(yOf(pl)); orbit.target.set(...c); camera.position.copy(V3(c)).addScaledVector(V3(pl.n), d);
    orbit.minDistance = d / 60; orbit.maxDistance = d * 8; camera.near = d * 0.02; camera.far = d * 12; lens(4);
    // 왼쪽 단추는 그리기, 오른쪽은 화면 이동, 가운데는 돌려 보기
    orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
    orbit.update(); redraw();
  }
  /** 두께를 볼 때: 비스듬히 보고, 왼쪽 단추로 돌릴 수 있게 */
  function tiltPlane(pl, c, r) {
    keepView();
    const n = V3(pl.n), up = Math.abs(pl.n[2]) > 0.9 ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 0, 1), dir = n.clone().multiplyScalar(0.85).addScaledVector(up, 0.55).addScaledVector(up.clone().cross(n), 0.6).normalize();
    turnUp([0, 0, 1]); if (Math.abs(dir.z) > 0.999) dir.x += 0.01;
    orbit.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    lens(kept.fov); camera.near = kept.near; camera.far = kept.far; orbit.minDistance = kept.min; orbit.maxDistance = kept.max; camera.updateProjectionMatrix();
    orbit.target.set(...c); camera.position.copy(V3(c)).addScaledVector(dir, (r * 3.4) / Math.min(1, camera.aspect)); orbit.update(); redraw();
  }
  function leavePlane() {
    if (!kept) return;
    turnUp([0, 0, 1]); lens(kept.fov); camera.near = kept.near; camera.far = kept.far; camera.updateProjectionMatrix();
    orbit.minDistance = kept.min; orbit.maxDistance = kept.max; orbit.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    orbit.target.copy(kept.target); camera.position.copy(kept.pos); kept = null; el.style.cursor = ''; setGhost(null); orbit.update(); redraw();
  }
  /** 두께 미리 보기 { pl, list: [{ poly, hpoly }], span, reps, op } */
  function setGhost(g) {
    clear(ghost);
    if (g?.list.length && Math.abs(g.span[1] - g.span[0]) > 1e-4) {
      const [a, b] = [Math.min(...g.span), Math.max(...g.span)], y = yOf(g.pl), col = g.op === 'cut' ? RED : BLUE;
      const basis = new THREE.Matrix4().makeBasis(V3(g.pl.x), V3(y), V3(g.pl.n));
      const geoList = g.list.map((r) => { const s = new THREE.Shape(r.poly.map((p) => new THREE.Vector2(...p))); s.holes = r.hpoly.map((h) => new THREE.Path(h.map((p) => new THREE.Vector2(...p)))); return new THREE.ExtrudeGeometry(s, { depth: b - a, bevelEnabled: false }); });
      for (const [i, j] of g.reps.slice(0, 200)) for (const geo of geoList) {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false })), l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthTest: false }));
        for (const o of [m, l]) { o.setRotationFromMatrix(basis); o.position.set(...fromPlane(g.pl, [i, j], a)); o.renderOrder = o === m ? 600 : 610; ghost.add(o); }
      }
    }
    redraw();
  }

  // ── 재기
  function rule(e) {
    const ray = rayAt(e), hit = hitAt(ray, null);
    if (!hit) return;
    const m = measurePick(hit, ray, solid(), perPx(hit.t) * 10, clipOf(props().section));
    ruler = ruler.length === 1 ? [ruler[0], m] : [m];
    drawRuler();
    emit.measure({ picks: ruler, ...(ruler.length === 2 ? measureBetween(ruler[0], ruler[1]) : {}) });
  }
  function drawRuler() {
    clear(rulers);
    const r = box ? Math.hypot(...boxSize(box)) : 100;
    for (const m of ruler) { const s = new THREE.Mesh(new THREE.SphereGeometry(r / 220, 16, 12), new THREE.MeshBasicMaterial({ color: ORANGE, depthTest: false, transparent: true })); s.position.set(...m.p); s.renderOrder = 910; rulers.add(s); }
    if (ruler.length === 2) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ruler.map((m) => V3(m.p))), new THREE.LineBasicMaterial({ color: ORANGE, depthTest: false, transparent: true })); l.renderOrder = 909; rulers.add(l); }
    redraw();
  }

  function setMarks(list) {
    clear(marks);
    const r = box ? Math.hypot(...boxSize(box)) : 100;
    for (const m of list || []) {
      if (!m.at) continue;
      const s = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.5, r / (m.focus ? 90 : 160)), 16, 12), new THREE.MeshBasicMaterial({ color: m.kind === 'overlap' ? RED : ORANGE, depthTest: false, transparent: true, opacity: 0.9 }));
      s.position.set(...m.at); s.renderOrder = 800; marks.add(s);
    }
    redraw();
  }
  function focusAt(at, r) {
    const off = camera.position.clone().sub(orbit.target).setLength(Math.max(30, r));
    orbit.target.copy(V3(at)); camera.position.copy(V3(at)).add(off); orbit.update(); redraw();
  }

  function resize() {
    const w = host.clientWidth, h = Math.max(1, host.clientHeight);
    const turned = Math.abs(w / h - camera.aspect) > 1e-3;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); redraw();
    if (turned && first && box) { const same = camera.position.distanceTo(first) < 0.01; first = null; if (same) { look('iso'); first = camera.position.clone(); } }
  }
  const ro = new ResizeObserver(resize); ro.observe(host); resize(); layoutFloor();
  const loop = () => { if (orbit.update()) dirty = true; if (dirty) { dirty = false; if (live) faceGlow(); renderer.render(scene, camera); if (props().sketch) emit.view(); } raf = requestAnimationFrame(loop); };
  loop();

  return {
    sync, place: () => place(view), look, setMarks, redraw, setLive,
    begin, cancel: () => { if (!drag) return false; endDrag(false); return true; }, busy: () => !!drag,
    /** 끄는 중에 90° 돌리기 */
    spin: (k = 1) => { if (!drag) return false; drag.turns = (drag.turns + k + 4) % 4; dragTo({ clientX: drag.x, clientY: drag.y, target: el }); return true; },
    clearRuler: () => { ruler = []; drawRuler(); emit.measure(null); },
    focusItem: (id) => { const b = groupBox(props().items, id); if (b) look(null, b); },
    focusAt,
    boxOf: (id) => groupBox(props().items, id),
    bounds: () => box,
    /** 화살표 키로 조금 옮길 방향: 화면 오른쪽·위쪽에 가장 가까운 축 (붙은 면 안에서) */
    nudge: (dx, dy, n = [0, 0, 1]) => {
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].filter((a) => Math.abs(dot(a, n)) < 0.7), want = right.multiplyScalar(dx).add(up.multiplyScalar(dy)).toArray();
      const best = axes.map((a) => [a, dot(a, want)]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
      return best[0].map((v) => v * Math.sign(best[1]));
    },
    /** 카메라의 오른쪽·위쪽 (휴대폰 조이스틱이 옮길 축을 고를 때) */
    axes: () => ({ right: new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).toArray(), up: new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).toArray() }),
    /** 휴대폰: 겹친 부품을 빨갛게 칠한다 */
    warn: (ids) => { if (drag || turn || (ids.length === alert.size && ids.every((i) => alert.has(i)))) return; alert = new Set(ids); place(); },
    middle, socket,
    capture: () => { if (live) faceGlow(true); renderer.render(scene, camera); const c = document.createElement('canvas'); c.width = el.width; c.height = el.height; const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(el, 0, 0); return c.toDataURL('image/png'); },
    /** 세계 좌표 → 화면 좌표 (시험과 안내선용) */
    project: (p) => { const v = V3(p).project(camera), r = el.getBoundingClientRect(); return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height]; },
    boxCenter: () => (boxOk(box) ? center0() : null),
    floor: () => floorZ,
    clearFace: () => { showFace(null); el.style.cursor = ''; },
    facePlane, tiltPlane, leavePlane, setGhost,
    cursor: (c) => { el.style.cursor = c; },
    /** 세계 좌표 → 3D 화면 안의 자리(px) */
    toLocal: (p) => { const v = V3(p).project(camera); return [((v.x + 1) / 2) * el.clientWidth, ((1 - v.y) / 2) * el.clientHeight]; },
    /** 커서가 가리키는 그림 평면 위의 (u, v) */
    planeAt: (e, pl) => { const h = planeHit(rayAt(e), pl.n, dot(pl.n, pl.o), null); return h ? toPlane(pl, h.point) : null; },
    /** 한 화소가 몇 mm 인지 */
    mmPerPx: (p) => perPx(V3(p).sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()))),
    shapeKey,
    dispose: () => {
      dead = true; cancelAnimationFrame(raf); ro.disconnect();
      el.removeEventListener('pointerdown', onDown, true); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp);
      el.removeEventListener('dblclick', onDouble); el.removeEventListener('contextmenu', onMenu);
      tc.detach(); tc.dispose(); orbit.dispose();
      for (const id of [...nodes.keys()]) removeNode(id);
      for (const g of geos.values()) { g.geo.dispose(); g.edge?.dispose(); }
      live = null; lightUp(); halo.dispose(); clear(guides); clear(marks); clear(rulers); clear(spot); clear(ghost); capGeo.dispose(); hatch.dispose(); back.dispose(); front.dispose(); lineMat.dispose();
      renderer.dispose(); el.remove();
    },
  };
}
