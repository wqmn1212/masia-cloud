import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Loader2, MousePointerClick } from 'lucide-react';
import { createScene } from '@/components/assembly/scene';

/** 끄는 중에 커서 옆에 뜨는 안내: 어디에 붙는지, 면 끝까지 남은 거리, 겹침 */
function Hud({ hud, nameOf }) {
  if (!hud) return null;
  const left = Math.min(Math.max(8, hud.x + 18), hud.w - 240), top = Math.min(Math.max(8, hud.y + 18), hud.h - 120);
  if (hud.outside || hud.loading) {
    return <div className="pointer-events-none absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-label text-background shadow-lg">{hud.loading ? <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />형상 준비 중</span> : <span className="flex items-center gap-2"><MousePointerClick className="h-4 w-4" />{hud.name}: 화면의 부품 위로 옮겨 누르세요. 취소는 Esc</span>}</div>;
  }
  const n = hud.near, bad = n?.overlaps?.[0], bolt = n?.bolts?.[0];
  return (
    <div className="pointer-events-none absolute z-10 w-56 rounded-lg border bg-card/95 p-2.5 shadow-lg" style={{ left, top }}>
      <p className="truncate text-label font-semibold">{hud.far ? '놓을 곳이 없습니다' : hud.on ? `${nameOf(hud.on)}에 붙음` : '바닥에 놓임'}</p>
      {!!hud.label.length && <p className="text-caption text-primary">{hud.label.join(' · ')}</p>}
      {hud.margin && <p className="text-caption text-muted-foreground tabular-nums">{Math.min(...hud.margin) < 0 ? `면 밖으로 ${-Math.min(...hud.margin)} mm 나감` : `면 끝까지 ${hud.margin.join(' · ')} mm`}</p>}
      {bad ? <p className="mt-1 flex items-start gap-1 text-caption text-destructive"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{nameOf(hud.moving.includes(bad.a) ? bad.b : bad.a)}와 {bad.depth.toFixed(1)} mm 겹침{n.overlaps.length > 1 ? ` 외 ${n.overlaps.length - 1}곳` : ''}</p>
        : bolt ? <p className="mt-1 flex items-start gap-1 text-caption text-destructive"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{bolt.tip ? `나사 끝 ${bolt.len.toFixed(1)} mm 막힘` : '나사가 들어갈 구멍이 없습니다'}</p>
          : n && !hud.far ? <p className="mt-1 flex items-center gap-1 text-caption text-success-text"><Check className="h-3 w-3" />겹침 없음</p> : null}
    </div>
  );
}

// 3D 화면. 장면은 scene.js 가 그리고, 여기서는 값만 넘긴다. apiRef 로 부품 잡기·시점·그림 저장을 부른다
export default function AssemblyCanvas({ apiRef, version, marks, onPlace, onMove, onTransform, onSelect, onMeasure, onFace, onSketch, onView, onReady, onPress, nameOf, className = '', children, ...props }) {
  const host = useRef(null), scene = useRef(null), P = useRef(props), on = useRef({});
  const [hud, setHud] = useState(null), [broken, setBroken] = useState('');
  P.current = props;
  on.current = { onPlace, onMove, onTransform, onSelect, onMeasure, onFace, onSketch, onView, onPress };

  useEffect(() => {
    let s;
    try {
      s = createScene(host.current, () => P.current, {
        place: (item, at) => on.current.onPlace?.(item, at), move: (id, at) => on.current.onMove?.(id, at), transform: (id, p, q) => on.current.onTransform?.(id, p, q),
        select: (id) => on.current.onSelect?.(id), measure: (m) => on.current.onMeasure?.(m), hud: setHud,
        face: (f) => on.current.onFace?.(f), sketch: (type, e, over) => on.current.onSketch?.(type, e, over), view: () => on.current.onView?.(), press: (id, down) => on.current.onPress?.(id, down),
      });
    } catch (e) { console.error('AssemblyCanvas', e); setBroken('이 브라우저에서 3D 화면을 열 수 없습니다. 하드웨어 가속을 켜거나 크롬에서 열어 주세요.'); return undefined; }
    scene.current = s;
    if (apiRef) apiRef.current = s;
    onReady?.();
    return () => { s.dispose(); scene.current = null; if (apiRef) apiRef.current = null; };
  }, []);

  useEffect(() => { scene.current?.sync(); }, [props.items, version, props.ready]);
  useEffect(() => { scene.current?.place(); }, [props.hidden, props.ghosts, props.locks, props.selection, props.section, props.explode, props.tool, props.step, props.editable, props.sketch]);
  useEffect(() => { scene.current?.setMarks(marks); }, [marks]);

  return (
    <div className={`relative min-h-0 min-w-0 overflow-hidden bg-gradient-to-b from-secondary to-card ${className}`}>
      <div ref={host} className="absolute inset-0" data-studio-canvas="" />
      {broken && <p className="absolute inset-0 flex items-center justify-center p-8 text-center text-body text-destructive">{broken}</p>}
      <Hud hud={hud} nameOf={nameOf} />
      {children}
    </div>
  );
}
