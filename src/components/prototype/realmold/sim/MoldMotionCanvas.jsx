import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { buildPartsScene, disposePartsScene, applyView } from '@/lib/measure3d';
import { renderSceneFrame } from '@/lib/meshRenderer';

const COLD = new THREE.Color(0xcfd4da), HOT = new THREE.Color(0xff7a2f);

// 금형 작동 무대: 장면은 한 번만 만들고, 프레임마다 부품 위치 · 제품 색만 바꿔 그린다 (렌더러 하나)
export default function MoldMotionCanvas({ parts, bounds, offsets, visible, heat, view, setView }) {
  const builtRef = useRef(null);
  const boxRef = useRef(null);
  const dragRef = useRef(null);
  const [frame, setFrame] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const built = buildPartsScene(parts, [], -1, bounds);
    built.meshes.forEach((m, i) => { m.material.color.set(parts[i].color); if (parts[i].ghost) { m.material.transparent = true; m.material.opacity = 0.35; } });
    builtRef.current = built;
    setTick((v) => v + 1);
    return () => { disposePartsScene(built); builtRef.current = null; };
  }, [parts, bounds]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const onWheel = (e) => { e.preventDefault(); setView((v) => ({ ...v, zoom: Math.min(12, Math.max(0.3, v.zoom * (e.deltaY < 0 ? 1.1 : 0.9))) })); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setView]);

  useEffect(() => {
    const built = builtRef.current;
    if (!built) return undefined;
    const id = requestAnimationFrame(() => {
      built.meshes.forEach((m, i) => {
        const o = offsets[i] || [0, 0, 0];
        m.position.set(o[0], o[1], o[2]);
        m.visible = visible[i] !== false;
        if (parts[i].heat) m.material.color.copy(COLD).lerp(HOT, heat);
      });
      setFrame(renderSceneFrame(built.scene, built.radius, { size: 900, camera: applyView(built.root, view) }));
    });
    return () => cancelAnimationFrame(id);
  }, [offsets, visible, heat, view, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e) => { dragRef.current = { x: e.clientX, y: e.clientY, rotX: view.rotX, rotY: view.rotY }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e) => {
    const d = dragRef.current;
    if (d) setView((v) => ({ ...v, rotX: d.rotX + (e.clientY - d.y) * 0.01, rotY: d.rotY + (e.clientX - d.x) * 0.01 }));
  };
  return (
    <div ref={boxRef} className="relative aspect-[4/3] w-full cursor-grab select-none touch-none overflow-hidden rounded-lg stage-bg active:cursor-grabbing"
      onPointerDown={down} onPointerMove={move} onPointerUp={() => { dragRef.current = null; }} onPointerCancel={() => { dragRef.current = null; }}>
      {frame ? <img src={frame} alt="금형 작동 시뮬레이션" className="pointer-events-none h-full w-full object-contain" draggable={false} /> : <div className="grid h-full place-items-center text-caption text-muted-foreground">그리는 중…</div>}
    </div>
  );
}