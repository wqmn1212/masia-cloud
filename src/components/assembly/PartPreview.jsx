import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// 값 확인 화면의 작은 3D: 치수를 바꾸면 바로 다시 그린다. 끌면 돌고 휠로 확대한다
export default function PartPreview({ mesh, color, className = '' }) {
  const host = useRef(null), api = useRef(null);
  useEffect(() => {
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { console.error('PartPreview', e); return undefined; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const el = renderer.domElement; el.style.display = 'block';
    host.current.appendChild(el);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.01, 10000);
    cam.up.set(0, 0, 1);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(0.6, -1, 1.2); scene.add(sun);
    const orbit = new OrbitControls(cam, el); orbit.enablePan = false;
    let node = null, raf = 0, size = 0;
    const draw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => renderer.render(scene, cam)); };
    orbit.addEventListener('change', draw);
    const ro = new ResizeObserver(([e]) => { const { width: w, height: h } = e.contentRect; if (!w || !h) return; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); draw(); });
    ro.observe(host.current);
    const clear = () => { if (!node) return; scene.remove(node.mesh); node.geo.dispose(); node.mat.dispose(); node.edge.dispose(); node.line.dispose(); node = null; };
    api.current = {
      show: (m, c) => {
        clear();
        if (!m) { draw(); return; }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(m.V, 3)); geo.setIndex(new THREE.BufferAttribute(m.F, 1)); geo.setAttribute('normal', new THREE.BufferAttribute(m.N, 3));
        const mat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.08, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), edge = new THREE.EdgesGeometry(geo, 28), line = new THREE.LineBasicMaterial({ color: 0x1c2430, transparent: true, opacity: 0.45 });
        const part = new THREE.Mesh(geo, mat); part.add(new THREE.LineSegments(edge, line)); scene.add(part);
        node = { mesh: part, geo, mat, edge, line };
        geo.computeBoundingSphere();
        const { center, radius } = geo.boundingSphere;
        // 크기가 크게 바뀌었을 때만 다시 맞춘다 (보던 방향은 그대로)
        const dir = size ? cam.position.clone().sub(orbit.target).normalize() : new THREE.Vector3(0.75, -1.2, 0.85).normalize(), dist = size && Math.abs(radius / size - 1) < 0.02 ? cam.position.distanceTo(orbit.target) : radius * 4.4;
        size = radius; cam.near = radius / 50; cam.far = radius * 60; cam.updateProjectionMatrix();
        orbit.target.copy(center); cam.position.copy(center).add(dir.multiplyScalar(dist)); orbit.update(); draw();
      },
      close: () => { cancelAnimationFrame(raf); clear(); ro.disconnect(); orbit.dispose(); renderer.dispose(); renderer.forceContextLoss(); el.remove(); },
    };
    return () => { api.current?.close(); api.current = null; };
  }, []);
  useEffect(() => { api.current?.show(mesh, color); }, [mesh, color]);
  return <div ref={host} data-part-preview="" className={`min-h-0 overflow-hidden ${className}`} />;
}
