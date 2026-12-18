import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Button } from '@/components/ui/button';
import { makeFold, defaultOrder, fractions } from '@/lib/sheetmetal/fold';
import { flatMesh, foldInto, toStl } from '@/lib/sheetmetal/mesh';

const MATERIALS = [
  { id: 'steel', name: '철 (SPCC·SECC)', rho: 7.85 },
  { id: 'sus', name: '스테인리스', rho: 7.93 },
  { id: 'al', name: '알루미늄', rho: 2.7 },
];
const f2 = v => (Math.round(v * 100) / 100).toLocaleString('ko-KR');
const num = (v, d) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
// 접기 좌표 (x, y, z: z 가 위) → three (y 가 위)
const toThree = (src, out) => { for (let i = 0; i < src.length; i += 3) { out[i] = src[i]; out[i + 1] = src[i + 2]; out[i + 2] = -src[i + 1]; } };

function Field({ label, children }) {
  return <label className="grid gap-1 text-caption text-muted-foreground">{label}{children}</label>;
}
const inputCls = 'h-8 w-full rounded-md border border-input bg-background px-2 text-body text-foreground';

/** 판금 전개도 접기 시뮬레이션. flat = flatFromDxf 결과 */
export default function SheetFold({ flat, name }) {
  const [t, setT] = useState(1.2), [R, setR] = useState(0.2), [K, setK] = useState(0.33), [mat, setMat] = useState('steel');
  const [bends, setBends] = useState(() => flat.bends.map(b => ({ deg: b.deg, dir: b.dir, r: b.r })));
  const [order, setOrder] = useState(null);
  const [base, setBase] = useState(null);
  const [prog, setProg] = useState(0);
  const [playing, setPlaying] = useState(false);
  const N = flat.bends.length;

  const fold = useMemo(() => {
    try {
      return makeFold({ bends: flat.bends.map((b, i) => ({ c: b.c, ...bends[i] })), length: flat.length, t, R, K, base });
    } catch (e) { return { error: e.message }; }
  }, [flat, bends, t, R, K, base]);
  const seq = useMemo(() => order || (fold.zones ? defaultOrder(fold.zones, fold.fixed) : flat.bends.map((_, i) => i)), [order, fold, flat]);
  const mesh = useMemo(() => (fold.zones ? flatMesh(flat, fold.zones, t) : null), [flat, fold, t]);

  // three 장면: 한 번만 만든다
  const hostRef = useRef(null), sceneRef = useRef(null);
  useEffect(() => {
    const host = hostRef.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(renderer.domElement);
    renderer.domElement.className = 'block w-full h-full';
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(150, 250, 200); scene.add(sun);
    const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 20000);
    const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
    const geo = new THREE.BufferGeometry(), edgeGeo = new THREE.BufferGeometry();
    const part = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb9c0c9, metalness: 0.35, roughness: 0.55, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    const edges = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x3a4252 }));
    const grid = new THREE.GridHelper(1, 20, 0x9aa2b0, 0xc9ced6); grid.material.transparent = true; grid.material.opacity = 0.35;
    scene.add(part, edges, grid);
    const resize = () => { const r = host.getBoundingClientRect(); if (!r.width) return; renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(host); resize();
    renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
    sceneRef.current = { geo, edgeGeo, grid, camera, controls };
    return () => { ro.disconnect(); renderer.setAnimationLoop(null); controls.dispose(); geo.dispose(); edgeGeo.dispose(); renderer.dispose(); host.removeChild(renderer.domElement); sceneRef.current = null; };
  }, []);

  // 모양이 바뀌면 버퍼를 새로 잡는다
  const bufRef = useRef(null);
  const [box, setBox] = useState(null);
  useEffect(() => {
    const s = sceneRef.current; if (!s || !mesh) return;
    const fold3 = new Float32Array(mesh.tris.length), edge3 = new Float32Array(mesh.edges.length);
    s.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mesh.tris.length), 3));
    s.edgeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mesh.edges.length), 3));
    bufRef.current = { fold3, edge3 };
    setBox(null);
  }, [mesh]);

  // 진행에 맞춰 접기
  const frac = useMemo(() => fractions(seq, prog, N), [seq, prog, N]);
  useEffect(() => {
    const s = sceneRef.current, b = bufRef.current; if (!s || !b || !mesh || !fold.map) return;
    const bb = foldInto(mesh.tris, b.fold3, fold.map, frac);
    foldInto(mesh.edges, b.edge3, fold.map, frac);
    toThree(b.fold3, s.geo.attributes.position.array); s.geo.attributes.position.needsUpdate = true;
    toThree(b.edge3, s.edgeGeo.attributes.position.array); s.edgeGeo.attributes.position.needsUpdate = true;
    s.geo.computeVertexNormals(); s.geo.computeBoundingSphere();
    setBox(prev => (prev && prev.min.every((v, i) => Math.abs(v - bb.min[i]) < 1e-3) && prev.max.every((v, i) => Math.abs(v - bb.max[i]) < 1e-3) ? prev : bb));
  }, [mesh, fold, frac]);

  const fit = () => {
    const s = sceneRef.current; if (!s?.geo.boundingSphere) return;
    const sp = s.geo.boundingSphere, v = s.camera.fov * Math.PI / 180, h = 2 * Math.atan(Math.tan(v / 2) * s.camera.aspect);
    const dist = sp.radius / Math.sin(Math.min(v, h) / 2) * 1.05; // 세로로 긴 화면(휴대폰)에서는 가로 시야로 맞춘다
    s.controls.target.copy(sp.center);
    s.camera.position.copy(sp.center).add(new THREE.Vector3(0.75, 0.55, 0.95).normalize().multiplyScalar(dist));
    s.grid.scale.setScalar(Math.max(flat.width, flat.length) * 1.6); s.grid.position.set(sp.center.x, -0.05, sp.center.z);
    s.controls.update();
  };
  const fitted = useRef(null);
  useEffect(() => { if (box && fitted.current !== mesh) { fitted.current = mesh; fit(); } });

  // 재생
  useEffect(() => {
    if (!playing) return undefined;
    let raf, last = performance.now();
    const step = now => {
      setProg(p => { const q = Math.min(N, p + (now - last) / 1800); if (q >= N) setPlaying(false); return q; });
      last = now; raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, N]);

  const rho = MATERIALS.find(m => m.id === mat).rho;
  const grams = flat.area * t * rho / 1000;
  const size = box && [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]];
  const setBend = (i, v) => setBends(bs => bs.map((b, k) => (k === i ? { ...b, ...v } : b)));
  const move = (k, d) => { const o = seq.slice(); [o[k], o[k + d]] = [o[k + d], o[k]]; setOrder(o); };
  const stl = async () => {
    const { downloadBlob } = await import('@/lib/devkit/conceptExport');
    const out = new Float32Array(mesh.tris.length);
    foldInto(mesh.tris, out, fold.map, fractions(seq, N, N));
    downloadBlob(new Blob([toStl(out)], { type: 'model/stl' }), `${(name || '판금').replace(/\.[^.]+$/, '')}_접은모양.stl`);
  };
  const stopAnd = fn => () => { setPlaying(false); fn(); };
  const zoneOf = i => fold.zones?.find(z => z.i === i);

  return <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_18rem] min-w-0">
    <div className="grid content-start gap-2 min-w-0">
      <div ref={hostRef} className="relative h-[52dvh] min-h-72 rounded-md border border-border bg-muted overflow-hidden" aria-label="판금 접기 3D 화면">
        <span className="absolute left-2 top-2 rounded bg-background/85 px-2 py-0.5 text-caption text-foreground">
          {prog <= 0.001 ? '전개도' : prog >= N - 0.001 ? '완성' : `${Math.min(N, Math.floor(prog) + 1)}번째 굽힘 접는 중`}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!mesh} onClick={() => { if (!playing && prog >= N) setProg(0); setPlaying(p => !p); }}>{playing ? '멈춤' : '접기 재생'}</Button>
        <input type="range" min={0} max={N} step={0.01} value={prog} disabled={!mesh} onChange={e => { setPlaying(false); setProg(+e.target.value); }} className="flex-1 min-w-40 accent-primary" aria-label="접기 진행" />
        <Button size="sm" variant="outline" onClick={stopAnd(() => setProg(0))}>전개도</Button>
        <Button size="sm" variant="outline" onClick={stopAnd(() => setProg(N))}>완성</Button>
        <Button size="sm" variant="outline" onClick={fit}>화면 맞춤</Button>
        <Button size="sm" variant="outline" disabled={!mesh} onClick={stl}>STL 내려받기</Button>
      </div>
      {fold.error && <p role="alert" className="text-body text-warning-text">{fold.error}</p>}
    </div>

    <aside className="grid content-start gap-3 text-body">
      <section className="grid gap-2">
        <h3 className="text-label font-medium">판재</h3>
        <div className="grid grid-cols-3 gap-2">
          <Field label="두께 t (mm)"><input className={inputCls} type="number" min="0.1" step="0.1" value={t} onChange={e => setT(Math.max(0.1, num(e.target.value, t)))} /></Field>
          <Field label="안쪽 R (mm)"><input className={inputCls} type="number" min="0" step="0.1" value={R} onChange={e => setR(Math.max(0, num(e.target.value, R)))} /></Field>
          <Field label="K 값"><input className={inputCls} type="number" min="0" max="0.5" step="0.01" value={K} onChange={e => setK(Math.min(0.5, Math.max(0, num(e.target.value, K))))} /></Field>
        </div>
        {fold.panels && <Field label="바닥에 둘 판"><select className={inputCls} value={fold.fixed} onChange={e => { setBase(+e.target.value); setOrder(null); }}>{fold.panels.map((len, k) => <option key={k} value={k}>{k + 1}번 판 · {f2(len)} mm{k === fold.fixed && base == null ? ' (가장 긴 판)' : ''}</option>)}</select></Field>}
        <Field label="재질"><select className={inputCls} value={mat} onChange={e => setMat(e.target.value)}>{MATERIALS.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
      </section>

      <section className="grid gap-2">
        <h3 className="text-label font-medium">굽힘 ({N}곳) · 접는 순서</h3>
        <ol className="grid gap-1.5">
          {seq.map((i, k) => {
            const b = bends[i], z = zoneOf(i);
            return <li key={i} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-2 rounded-md border border-border p-1.5">
              <span className="text-caption text-muted-foreground text-center">{k + 1}</span>
              <div className="grid grid-cols-2 gap-1.5">
                <input className={inputCls} type="number" min="1" max="179" step="1" value={b.deg} aria-label={`굽힘 ${i + 1} 각도`} onChange={e => setBend(i, { deg: Math.min(179, Math.max(1, num(e.target.value, b.deg))) })} />
                <select className={inputCls} value={b.dir} aria-label={`굽힘 ${i + 1} 방향`} onChange={e => setBend(i, { dir: +e.target.value })}><option value={1}>위로</option><option value={-1}>아래로</option></select>
                <span className="col-span-2 text-caption text-muted-foreground">굽힘선 {f2(flat.bends[i].c)} mm{z ? ` · BA ${f2(z.ba)}` : ''}{b.r != null ? ` · R${b.r}` : ''}</span>
              </div>
              <div className="grid">
                <button className="px-1 text-caption text-primary disabled:opacity-30" disabled={k === 0} onClick={() => move(k, -1)} aria-label="먼저 접기">▲</button>
                <button className="px-1 text-caption text-primary disabled:opacity-30" disabled={k === N - 1} onClick={() => move(k, 1)} aria-label="나중에 접기">▼</button>
              </div>
            </li>;
          })}
        </ol>
        {order && <button className="justify-self-start text-caption text-primary underline" onClick={() => setOrder(null)}>기본 순서로 (바닥에서 먼 곳부터)</button>}
      </section>

      <section className="grid gap-1">
        <h3 className="text-label font-medium">계산</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-caption">
          <dt className="text-muted-foreground">전개 크기</dt><dd className="tabular-nums">{f2(flat.width)} × {f2(flat.length)} mm</dd>
          <dt className="text-muted-foreground">판 면적</dt><dd className="tabular-nums">{f2(flat.area)} mm²</dd>
          <dt className="text-muted-foreground">무게</dt><dd className="tabular-nums">{f2(grams)} g</dd>
          {size && <><dt className="text-muted-foreground">{prog >= N - 0.001 ? '완성 외곽' : '지금 외곽'}</dt><dd className="tabular-nums">{f2(size[0])} × {f2(size[1])} × {f2(size[2])} mm</dd></>}
        </dl>
        <p className="text-caption text-muted-foreground">BA = 각도 × (R + K·t). 굽힘선은 굽힘 구간 가운데로 봅니다. 실제 금형·장비에 맞춰 K 값을 바꿔 보세요.</p>
      </section>
    </aside>
  </div>;
}
