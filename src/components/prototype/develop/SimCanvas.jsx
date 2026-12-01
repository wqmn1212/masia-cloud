import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildConceptGroup, disposeGroup } from '@/lib/conceptScene';
import { lightSpec } from '@/lib/devkit/features';
import { clockText } from '@/lib/devkit/deviceSim';
import { normalizeJoint, jointFrames, partOwners, driveValue, makeChecker, homeValue } from '@/lib/devkit/mechanism';

const rad = (d) => (d * Math.PI) / 180;
/** 색온도(K) → RGB (근사) */
export function cctColor(k) {
  const t = Math.max(1000, Math.min(12000, k)) / 100;
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  const c = (v) => Math.max(0, Math.min(255, v)) / 255;
  return new THREE.Color(c(r), c(g), c(b));
}
// 7세그먼트 느낌의 시계 글자 (호박색)
function drawClock(ctx, text, on, base) {
  const { width: w, height: h } = ctx.canvas;
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  if (!on) return;
  ctx.fillStyle = '#ffb347'; ctx.shadowColor = '#ff9a1f'; ctx.shadowBlur = 18;
  ctx.font = `bold ${Math.round(h * 0.78)}px "DSEG7 Classic", "Courier New", monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 2);
}

/**
 * 동작 시뮬레이션 3D: 시뮬레이터 상태(simRef.current)를 매 프레임 읽어 부품을 움직인다.
 * - 버튼 부품을 누르고 있으면 버튼이 눌린다 (떼면 놓임) · 뚜껑 부품을 누르면 열리고 닫힌다
 * - 기울기는 바닥 중심을 축으로 제품 전체를 기울인다
 * - LED 는 밝기만큼 빛나고, 모터 부품은 돌고, 히터 부품은 온도만큼 붉어지고, 서보 부품은 각도만큼 돈다
 * links: { [part_id]: { feature_id, kind } }, lidPartId: 뚜껑 부품
 */
// pins: [{point, color?, resolved?, active?}] 위치 점, onHover({part_id, point}|null): 실시간 리뷰 커서
// night: 방을 어둡게 해 빛이 잘 보이게 (고객 시연), camera: 처음 보는 방향 [x, y, z] (앞 = +z)
// joints: 기구 관절 (mechanism.js) — 뚜껑·서보·모터·릴레이·버튼·직접 조작 값으로 부품을 실제 축대로 움직이고, 닿는 부품을 빨갛게 표시한다
// pose: {joint_id: 값} 이 있으면 그 자세로 고정 (시험 결과 '3D 로 보기'), marks: 강조할 부품 id, onCollide(hits), onJoint(joint_id): 직접 조작 관절 부품을 눌렀을 때
// checkHits: 닿는 부품 검사·빨간 표시 (고객 시연 화면은 끈다)
export default function SimCanvas({ parts, links, lidPartId, simRef, onPress, onLid, onSwitch, pivot, pinMode = false, onPickPart, pins, onHover, night = false, camera: camDir = null, joints = null, pose = null, marks = null, onCollide = null, onJoint = null, checkHits = true }) {
  const hostRef = useRef(null);
  const cb = useRef({});
  cb.current = { links, lidPartId, onPress, onLid, onSwitch, pinMode, onPickPart, onHover, night, joints, pose, marks, onCollide, onJoint, checkHits };
  const drawPinsRef = useRef(null);
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  useEffect(() => { drawPinsRef.current?.(pins || []); }, [pins]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !parts?.length) return undefined;
    const built = buildConceptGroup(parts);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const hemi = new THREE.HemisphereLight(0xffffff, 0x8a93a6, 1.2);
    const key = new THREE.DirectionalLight(0xffffff, 1.8); key.position.set(1, 1.6, 1.2);
    const fill = new THREE.DirectionalLight(0xffffff, 0.6); fill.position.set(-1.2, 0.4, -1);
    scene.add(hemi, key, fill);
    let dark = 0; // 0 = 낮, 1 = 밤 (부드럽게 바뀐다)

    // 바닥 중심을 기울기 축으로
    const box = new THREE.Box3().setFromObject(built.group);
    const size = box.getSize(new THREE.Vector3());
    const pivot = new THREE.Group();
    built.group.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    pivot.add(built.group);
    scene.add(pivot);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(Math.max(size.x, size.z) * 1.4, 64), new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 1, transparent: true, opacity: 0.6 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.2;
    scene.add(floor);

    const radius = Math.max(size.length() / 2, 1);
    const camera = new THREE.PerspectiveCamera(32, 1, radius / 100, radius * 60);
    const target = new THREE.Vector3(0, size.y * 0.45, 0);
    const viewDir = new THREE.Vector3(...(camDir || [1, 0.65, 1.3])).normalize();
    camera.position.copy(target).addScaledVector(viewDir, radius * 4.2);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(target);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.minDistance = radius * 0.8; controls.maxDistance = radius * 12;

    const items = new Map(built.items.map((it) => [it.id, it]));
    // 회전부(본체 기울기): 지정한 부품을 회전축 둘레 그룹으로 옮긴다
    const tilt = new THREE.Group();
    if (pivot?.part_ids?.length) {
      const o = new THREE.Vector3(0, Number(pivot.origin?.y) || 0, Number(pivot.origin?.z) || 0);
      tilt.position.copy(o);
      built.group.add(tilt);
      pivot.part_ids.forEach((id) => { const it = items.get(id); if (!it) return; built.group.remove(it.mesh); it.mesh.position.sub(o); it.home = it.mesh.position.clone(); tilt.add(it.mesh); });
    }
    // 조명: 발광면 부품 앞(또는 뒤)에 색온도 빛을 둔다. 시간 표시: 글자 텍스처
    const glows = new Map();
    const clocks = new Map();
    Object.entries(links || {}).forEach(([pid, l]) => {
      const it = items.get(pid);
      if (!it) return;
      if (l.kind === 'light') {
        // 한 부품에 빛이 여럿이면 빛마다 점광원을 두고, 부품 색은 켜진 밝기만큼 섞는다
        const list = (l.lights || [l.feature]).map((f) => {
          const ls = lightSpec(f);
          const pl = new THREE.PointLight(cctColor(ls.cct), 0, 0, 0);
          const dir = ls.face === 'rear' ? -1 : 1;
          pl.position.copy(it.mesh.position).add(new THREE.Vector3(0, 0, dir * 40));
          it.mesh.parent.add(pl);
          return { id: f.id, pl, color: cctColor(ls.cct) };
        });
        glows.set(pid, list);
      }
      if (l.kind === 'display') {
        const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 84;
        const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
        it.mesh.material.map = tex; it.mesh.material.emissiveMap = tex; it.mesh.material.needsUpdate = true;
        clocks.set(pid, { ctx: canvas.getContext('2d'), tex, last: '', base: `#${it.mesh.material.color.getHexString()}` });
      }
    });
    const center = built.center.clone();
    const meshToId = new Map(built.items.map((it) => [it.mesh, it.id]));
    built.items.forEach((it) => { it.baseColor = it.mesh.material.color.clone(); it.mesh.material.depthWrite = true; it.homeQ = it.mesh.quaternion.clone(); });
    // 기구 관절: 관절 목록이 바뀌면 다시 준비한다 (장면은 그대로)
    const mech = { key: '', joints: [], owners: new Map(), st: {}, checker: null, lastCheck: 0, hits: [], hitKey: '', moved: new Set(), painted: new Set(), shown: {}, xray: false };
    const syncMech = () => {
      const raw = cb.current.joints || [];
      const key = JSON.stringify(raw);
      if (key === mech.key) return;
      mech.key = key;
      mech.joints = raw.map(normalizeJoint).filter((j) => j.part_ids.some((id) => items.has(id) && !pivot?.part_ids?.includes(id)));
      mech.owners = partOwners(mech.joints);
      mech.checker = null; mech.hitKey = '';
      if (mech.hits.length) { mech.hits = []; cb.current.onCollide?.([]); }
    };
    const tq = new THREE.Quaternion(), tm = new THREE.Matrix4();
    // 고객 위치 의견 표시: 부품 위 점 (부품 좌표계 = built.group 기준)
    const markers = new THREE.Group();
    built.group.add(markers);
    const pinGeo = new THREE.SphereGeometry(Math.max(radius * 0.03, 1.5), 16, 12);
    const drawPins = (list) => {
      markers.children.slice().forEach((m) => { markers.remove(m); m.material.dispose(); });
      list.filter((p) => Array.isArray(p.point)).forEach((p) => {
        const m = new THREE.Mesh(pinGeo, new THREE.MeshBasicMaterial({ color: p.color ? new THREE.Color(p.color) : p.resolved ? 0x94a3b8 : p.active ? 0x2563eb : 0xf97316 }));
        m.position.set(p.point[0], p.point[1], p.point[2]);
        if (p.scale) m.scale.setScalar(p.scale);
        markers.add(m);
      });
    };
    drawPinsRef.current = drawPins;
    drawPins(pinsRef.current || []);

    // 좁은(세로) 화면에서는 처음 거리를 늘려 제품이 잘리지 않게 한다. 사용자가 돌리거나 확대한 뒤에는 그대로 둔다
    let touched = false;
    controls.addEventListener('start', () => { touched = true; });
    const resize = () => {
      const w = host.clientWidth, h = Math.max(host.clientHeight, 1);
      renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
      if (!touched) camera.position.copy(controls.target).addScaledVector(viewDir, radius * 4.2 * Math.max(1, 1.15 / camera.aspect));
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(host);

    // 부품 고르기
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const pick = (e) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(built.items.map((it) => it.mesh), false)[0];
      const id = hit ? meshToId.get(hit.object) : null;
      if (!id) return null;
      const link = cb.current.links?.[id];
      if (link?.kind === 'button' || link?.kind === 'encoder') return { type: 'button', id: link.feature_id };
      if (link?.kind === 'switch') return { type: 'switch', id: link.feature_id };
      // 관절로 움직이는 부품: 뚜껑 조작 관절이면 뚜껑, 직접 조작 관절이면 열고 닫기
      const j = jointOf(id);
      if (j?.drive === 'lid') return { type: 'lid' };
      if (j && (j.drive || 'manual') === 'manual' && cb.current.onJoint) return { type: 'joint', id: j.id };
      if (id === cb.current.lidPartId) return { type: 'lid' };
      return null;
    };
    const jointOf = (pid) => { const js = mech.joints; const owner = mech.owners.get(pid); return owner ? js.find((j) => j.id === owner) : null; };
    let holding = null;
    const down = (e) => {
      if (cb.current.pinMode) {
        const r = renderer.domElement.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const hit = ray.intersectObjects(built.items.map((it) => it.mesh), false)[0];
        if (!hit) return;
        const local = built.group.worldToLocal(hit.point.clone());
        cb.current.onPickPart?.({ part_id: meshToId.get(hit.object) || null, point: [local.x, local.y, local.z] });
        return;
      }
      const p = pick(e);
      if (!p) return;
      controls.enabled = false;
      if (p.type === 'button') { holding = p.id; cb.current.onPress?.(p.id, true); }
      if (p.type === 'lid') cb.current.onLid?.();
      if (p.type === 'switch') cb.current.onSwitch?.(p.id);
      if (p.type === 'joint') cb.current.onJoint?.(p.id);
    };
    const up = () => { if (holding) cb.current.onPress?.(holding, false); holding = null; controls.enabled = true; };
    let lastHover = 0;
    const move = (e) => {
      if (!holding) renderer.domElement.style.cursor = cb.current.pinMode ? 'crosshair' : pick(e) ? 'pointer' : 'grab';
      if (cb.current.onHover && performance.now() - lastHover > 120) {
        lastHover = performance.now();
        const r = renderer.domElement.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const hit = ray.intersectObjects(built.items.map((it) => it.mesh), false)[0];
        cb.current.onHover(hit ? { part_id: meshToId.get(hit.object) || null, point: built.group.worldToLocal(hit.point.clone()).toArray() } : null);
      }
    };
    renderer.domElement.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    renderer.domElement.addEventListener('pointermove', move);

    let raf; let last = performance.now();
    const tmp = new THREE.Vector3();
    const mix = new THREE.Color(), tmpC = new THREE.Color();
    const loop = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      dark += ((cb.current.night ? 1 : 0) - dark) * 0.08;
      hemi.intensity = 1.2 * (1 - dark * 0.85); key.intensity = 1.8 * (1 - dark * 0.9); fill.intensity = 0.6 * (1 - dark * 0.8);
      floor.material.color.setHex(0xdfe3ea).multiplyScalar(1 - dark * 0.88);
      const s = simRef.current;
      if (s) {
        pivot.rotation.x += (rad(s.input.tilt.pitch) - pivot.rotation.x) * 0.2;
        pivot.rotation.z += (rad(-s.input.tilt.roll) - pivot.rotation.z) * 0.2;
        tilt.rotation.x += (rad(s.input.pivot || 0) - tilt.rotation.x) * 0.2;
        syncMech();
        const lid = items.get(cb.current.lidPartId);
        if (lid && !mech.owners.has(lid.id)) {
          const h = lid.mesh.geometry.boundingBox || (lid.mesh.geometry.computeBoundingBox(), lid.mesh.geometry.boundingBox);
          const lift = (h.max.y - h.min.y) * 0.45 + size.y * 0.08;
          lid.mesh.position.y += (lid.home.y + s.input.lid * lift - lid.mesh.position.y) * 0.25;
          lid.mesh.position.z += (lid.home.z - s.input.lid * size.z * 0.12 - lid.mesh.position.z) * 0.25;
          lid.mesh.rotation.x += (-s.input.lid * 0.35 - lid.mesh.rotation.x) * 0.25;
        }
        Object.entries(cb.current.links || {}).forEach(([pid, l]) => {
          const it = items.get(pid);
          if (!it || pid === cb.current.lidPartId) return;
          const m = it.mesh.material;
          const v = s.out[l.feature_id] || 0;
          m.emissive.setHex(0x000000);
          if (l.kind === 'light') {
            let sum = 0;
            mix.setRGB(0, 0, 0);
            (glows.get(pid) || []).forEach((g) => {
              const k = Math.pow((s.phys.light[g.id] || 0) / 100, 1 / 1.6); // 눈에 보이는 밝기 (감마보다 완만하게)
              mix.add(tmpC.copy(g.color).multiplyScalar(k)); sum += k;
              g.pl.intensity = Math.min(3, ((s.phys.lm[g.id] || 0) / 150) * 1.2) * (1 - dark * 0.5);
            });
            if (sum > 0) { m.emissive.copy(mix.multiplyScalar(1 / sum)); m.emissiveIntensity = Math.min(1, sum) * (0.75 - dark * 0.2); }
          }
          if (l.kind === 'display') {
            const c = clocks.get(pid);
            const on = v > 0;
            const text = on ? clockText(s) : '';
            if (c && c.last !== `${on}${text}`) { drawClock(c.ctx, text, on, c.base); c.tex.needsUpdate = true; c.last = `${on}${text}`; }
            m.emissive.setHex(on ? 0xffffff : 0x000000); m.emissiveIntensity = on ? 0.9 : 0;
          }
          if (l.kind === 'switch') {
            const on = !!s.input.switches[l.feature_id];
            tmp.copy(it.home).add(new THREE.Vector3(on ? 2.5 : -2.5, 0, 0));
            it.mesh.position.lerp(tmp, 0.4);
            if (on) m.emissive.setHex(0x0a3d91);
          }
          if ((l.kind === 'button' || l.kind === 'encoder') && !mech.owners.has(pid)) {
            const pressed = !!s.input.pressed[l.feature_id];
            tmp.copy(it.home).sub(center).normalize().multiplyScalar(pressed ? -Math.min(2, radius * 0.02) : 0).add(it.home);
            it.mesh.position.lerp(tmp, 0.5);
            if (pressed) m.emissive.setHex(0x0a3d91);
          }
          if (l.kind === 'led' && v > 0) { m.emissive.copy(it.baseColor.clone().lerp(new THREE.Color(0x7cff9a), 0.5)); m.emissiveIntensity = 0.4 + (v / 100) * 2.2; }
          if (l.kind === 'motor' && !mech.owners.has(pid)) it.mesh.rotation.y += (s.phys.motor[l.feature_id] || 0) * dt * 25;
          if (l.kind === 'heater') { const k = Math.max(0, Math.min(1, (s.phys.heaterT - 30) / 70)); m.emissive.setRGB(k * 0.9, k * 0.2, 0); m.emissiveIntensity = 1; }
          if (l.kind === 'servo' && !mech.owners.has(pid)) it.mesh.rotation.y = rad(s.phys.servo[l.feature_id] || 0);
          if (l.kind === 'buzzer') { const k = v > 0 ? 1 + Math.sin(now / 30) * 0.04 : 1; it.mesh.scale.setScalar(k); }
          if (l.kind === 'relay' && v > 0) m.emissive.setHex(0x3b2a00);
        });
        // 기구 관절: 관절 값 → 부품 위치·방향 (닫힌 자세 기준으로 관절 변환을 곱한다)
        if (mech.joints.length || mech.moved.size) {
          const fixed = cb.current.pose;
          // 회전 관절은 그대로, 나머지는 목표 값으로 부드럽게 (클릭으로 여닫을 때 툭 튀지 않게)
          const values = Object.fromEntries(mech.joints.map((j) => {
            // 시험 결과 보기: 그 관절만 결과 값, 나머지는 시험할 때처럼 닫힌 자세
            const target = fixed ? (fixed[j.id] ?? homeValue(j)) : driveValue(j, s, mech.st, dt);
            if (j.type === 'spin') return [j.id, target];
            const prev = mech.shown[j.id] ?? target;
            const v = Math.abs(target - prev) < 0.01 ? target : prev + (target - prev) * Math.min(1, dt * 9);
            mech.shown[j.id] = v;
            return [j.id, v];
          }));
          const frames = jointFrames(mech.joints, values);
          const active = new Set();
          mech.owners.forEach((jid, pid) => {
            const it = items.get(pid); const T = frames.get(jid);
            if (!it || !T) return;
            const R = T.R;
            tm.set(R[0], R[1], R[2], T.t[0], R[3], R[4], R[5], T.t[1], R[6], R[7], R[8], T.t[2], 0, 0, 0, 1);
            it.mesh.position.copy(it.home).applyMatrix4(tm);
            it.mesh.quaternion.copy(it.homeQ).premultiply(tq.setFromRotationMatrix(tm));
            active.add(pid);
          });
          // 관절에서 빠진 부품은 제자리로
          mech.moved.forEach((pid) => { if (!active.has(pid)) { const it = items.get(pid); if (it) { it.mesh.position.copy(it.home); it.mesh.quaternion.copy(it.homeQ); } } });
          mech.moved = active;
          // 닿는 부품 검사 (0.25초마다)
          if (mech.joints.length && cb.current.checkHits && now - mech.lastCheck > 250) {
            mech.lastCheck = now;
            try {
              mech.checker ||= makeChecker(parts, mech.joints);
              mech.hits = mech.checker.check(values).hits;
            } catch { mech.hits = []; }
            const key = mech.hits.map((h) => `${h.a}-${h.b}-${h.depth}`).join('|');
            if (key !== mech.hitKey) { mech.hitKey = key; cb.current.onCollide?.(mech.hits); }
          }
        }
        // 닿는 부품은 빨갛게 깜빡이고, 시험 결과에서 고른 부품은 주황으로. 표시가 끝난 부품은 원래대로
        const red = new Set(mech.joints.length ? mech.hits.flatMap((h) => [h.a, h.b]) : []);
        const marked = new Set(cb.current.marks || []);
        mech.painted.forEach((id) => {
          if (red.has(id) || marked.has(id) || cb.current.links?.[id]) return;
          const m = items.get(id)?.mesh.material;
          if (m) { m.emissive.setHex(0x000000); m.emissiveIntensity = 1; }
        });
        mech.painted = new Set([...red, ...marked]);
        // 안쪽 부품이 닿거나 강조되면 외장을 비쳐 보이게 (외장에 가려 안 보이므로)
        const xray = [...mech.painted].some((id) => items.get(id) && items.get(id).layer !== 'SHELL');
        if (xray || mech.xray) built.items.forEach((it) => {
          if (it.layer !== 'SHELL' || mech.painted.has(it.id)) return;
          const m = it.mesh.material;
          const goal = xray ? Math.min(it.baseOpacity, 0.2) : it.baseOpacity;
          m.opacity += (goal - m.opacity) * 0.2;
          m.depthWrite = m.opacity > 0.9;
        });
        mech.xray = xray || built.items.some((it) => it.layer === 'SHELL' && Math.abs(it.mesh.material.opacity - it.baseOpacity) > 0.01);
        mech.painted.forEach((id) => {
          const m = items.get(id)?.mesh.material;
          if (!m) return;
          if (red.has(id)) { m.emissive.setHex(0xdc2626); m.emissiveIntensity = 0.55 + Math.sin(now / 120) * 0.2; }
          else { m.emissive.setHex(0xf59e0b); m.emissiveIntensity = 0.45; }
        });
      }
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      renderer.domElement.removeEventListener('pointermove', move);
      clocks.forEach((c) => c.tex.dispose());
      drawPinsRef.current = null; markers.children.forEach((m) => m.material.dispose()); pinGeo.dispose();
      disposeGroup(built.group); floor.geometry.dispose(); floor.material.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    };
  }, [parts, simRef, pivot]);

  return <div ref={hostRef} className="absolute inset-0 touch-none cursor-grab" />;
}

/** 컨셉이 없을 때 기능 목록으로 만든 간단한 상자 모형 (부품 id = 기능 id, 뚜껑 = 'lid-plate') */
export function fallbackParts(features) {
  const W = 96, D = 66, H = 44;
  const parts = [
    { id: 'body', name: '몸체', layer: 'SHELL', shape: 'rounded_box', size: { x: W, y: H, z: D }, position: { x: 0, y: H / 2, z: 0 }, color: '#e5e7eb', finish: 'matte' },
    { id: 'lid-plate', name: '뚜껑', layer: 'SHELL', shape: 'rounded_box', size: { x: W * 0.42, y: 5, z: D * 0.42 }, position: { x: -W * 0.24, y: H + 2.5, z: -D * 0.2 }, color: '#94a3b8', finish: 'gloss' },
  ];
  const front = features.filter((f) => ['button', 'led', 'analog'].includes(f.kind));
  const step = front.length > 1 ? Math.min(18, (W - 28) / (front.length - 1)) : 0;
  front.forEach((f, i) => {
    const x = -W / 2 + 14 + i * step, z = D / 2 - 11;
    if (f.kind === 'button') parts.push({ id: f.id, name: f.name, layer: 'UI', shape: 'cylinder', size: { x: 11, y: 4, z: 11 }, position: { x, y: H + 1.5, z }, color: '#2563eb', finish: 'gloss' });
    if (f.kind === 'led') parts.push({ id: f.id, name: f.name, layer: 'UI', shape: 'cylinder', size: { x: 5, y: 2, z: 5 }, position: { x, y: H + 0.8, z }, color: '#94a3b8', finish: 'glass' });
    if (f.kind === 'analog') parts.push({ id: f.id, name: f.name, layer: 'UI', shape: 'cylinder', size: { x: 14, y: 8, z: 14 }, position: { x, y: H + 3.5, z }, color: '#475569', finish: 'matte' });
  });
  // 움직이는 부품은 윗면 오른쪽 뒤에 보이게 둔다 (팬 날개·서보 팔·히터 판)
  features.filter((f) => ['motor', 'servo'].includes(f.kind)).forEach((f, i) => parts.push({ id: f.id, name: f.name, layer: 'INTERNAL', shape: 'box', size: { x: 28, y: 2.5, z: 5 }, position: { x: W * 0.22, y: H + 3 + i * 5, z: -D * 0.2 }, color: '#475569', finish: 'metal' }));
  features.filter((f) => f.kind === 'heater').forEach((f) => parts.push({ id: f.id, name: f.name, layer: 'INTERNAL', shape: 'box', size: { x: 30, y: 1.5, z: 14 }, position: { x: W * 0.22, y: H + 0.8, z: D * 0.05 }, color: '#78716c', finish: 'metal' }));
  return parts;
}
