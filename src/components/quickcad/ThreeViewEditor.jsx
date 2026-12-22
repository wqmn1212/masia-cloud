import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize, MousePointer2, Move } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { buildViews, place, movableAxes, moveFeature, moveGroup, viewDelta, groupOf, VIEW_LABEL } from '../../../base44/shared/threeView.ts';

// 3면도 화면 편집 — 선·원을 클릭하면 그 부위를 고르고(세 뷰에서 같이 강조), 부품은 끌어서 옮긴다.
// 좌표는 서버와 같은 코드(base44/shared/threeView.ts)로 만든다. 끄는 동안은 그림만 바꾸고, 놓을 때 치수표에 반영한다.
// 휠: 확대·축소 · 빈 곳 끌기: 화면 이동 · 0.5 mm 단위로 맞춤 · 면 밖으로는 못 나감
// Shift(또는 Ctrl) + 클릭 = 여러 개 고르기 · 묶음 부품을 끌면 묶음 전체가 함께 (같은 면일 때)

const STYLE = {
  OUTL: { stroke: '#e5e7eb', width: 1.6 },
  HIDN: { stroke: '#8b93a3', width: 1.1, dash: '5 4' },
  CENT: { stroke: '#f08c4a', width: 0.9, dash: '10 3 2 3' },
};
const CANVAS = '#16181d'; // 도면 바탕 (CAD 화면처럼 어둡게 — 선 색과 한 묶음)
const SEL = '#4dabf7';
const HOVER = '#ffd43b';
// 'tan'(둥근 모서리 접선)·'axis'(원통 중심선)·'split'(상·하판 나누는 선)은 몸통으로 본다, '버튼1#cl'(부품 중심선)은 그 부품
const baseTag = (t) => { const b = String(t || '').split('#')[0]; return b === 'tan' || b === 'axis' || b === 'split' || b === 'edge' ? 'body' : b; };
const tagsOf = (r) => [baseTag(r.tag), ...(r.share || [])];

function extents(rows) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const r of rows) {
    if (r.t === 'L') { add(r.p[0], r.p[1]); add(r.p[2], r.p[3]); } else { add(r.p[0] - r.p[2], r.p[1] - r.p[2]); add(r.p[0] + r.p[2], r.p[1] + r.p[2]); }
  }
  return { x0, y0, x1, y1 };
}
// 모델 좌표(Y 위) → SVG(Y 아래)
function shape(r, props) {
  if (r.t === 'L') return <line x1={r.p[0]} y1={-r.p[1]} x2={r.p[2]} y2={-r.p[3]} {...props} />;
  if (r.t === 'C') return <circle cx={r.p[0]} cy={-r.p[1]} r={r.p[2]} {...props} />;
  const [cx, cy, rad, a0, a1] = r.p;
  const pt = (a) => [cx + rad * Math.cos((a * Math.PI) / 180), -(cy + rad * Math.sin((a * Math.PI) / 180))];
  const [sx, sy] = pt(a0), [ex, ey] = pt(a1);
  const large = ((a1 - a0 + 360) % 360) > 180 ? 1 : 0;
  return <path d={`M ${sx} ${sy} A ${rad} ${rad} 0 ${large} 0 ${ex} ${ey}`} {...props} />;
}

export default function ThreeViewEditor({ brief, selected, highlight = [], onSelect, onDrag, onDrop }) {
  const svgRef = useRef(null);
  const drag = useRef(null);
  const [hover, setHover] = useState('');
  const [moving, setMoving] = useState(false);
  const rows = useMemo(() => place(brief, buildViews(brief)), [brief]);
  const fitKey = `${brief.width}|${brief.depth}|${brief.height}|${brief.projection}|${brief.shape}`;
  const fit = useMemo(() => {
    const e = extents(rows);
    const pad = Math.max(e.x1 - e.x0, e.y1 - e.y0) * 0.08 + 6;
    return { x: e.x0 - pad, y: -e.y1 - pad * 1.6, w: e.x1 - e.x0 + pad * 2, h: e.y1 - e.y0 + pad * 2.6 };
  }, [fitKey]);
  const [vb, setVb] = useState(fit);
  useEffect(() => { setVb(fit); }, [fit]);

  // 뷰 이름 (뷰마다 외곽 위쪽 왼편)
  const labels = useMemo(() => {
    const out = [];
    for (const v of ['FRONT', 'TOP', 'SIDE']) {
      const e = extents(rows.filter((r) => r.view === v && r.layer !== 'CENT'));
      if (Number.isFinite(e.x0)) out.push({ v, x: e.x0, y: -e.y1 });
    }
    return out;
  }, [rows]);
  const fs = Math.max(brief.width, brief.depth, brief.height) * 0.06 + 2;

  const toModel = (evt) => {
    const svg = svgRef.current;
    const pt = svg.createSVGPoint(); pt.x = evt.clientX; pt.y = evt.clientY;
    const m = pt.matrixTransform(svg.getScreenCTM().inverse());
    return [m.x, -m.y];
  };

  // 휠 확대·축소 (포인터 기준)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const [mx, my] = toModel(e);
      const k = e.deltaY > 0 ? 1.15 : 1 / 1.15;
      setVb((b) => ({ x: mx - (mx - b.x) * k, y: -my - (-my - b.y) * k, w: b.w * k, h: b.h * k }));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const startShape = (e, r) => {
    e.stopPropagation();
    const tag = tagsOf(r)[0];
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    onSelect(tag, additive);
    if (additive) return;
    const f = brief.features.find((x) => x.id === tag);
    if (!f || !movableAxes(brief, f, r.view).length) return;
    const g = groupOf(brief, f.id);
    const members = g ? brief.features.filter((x) => g.members.includes(x.id)) : null;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { kind: 'feature', start: toModel(e), feature: f, members: members && members.every((x) => x.face === f.face) ? members : null, view: r.view, screen: [e.clientX, e.clientY], moved: false, changes: [] };
  };
  const startPan = (e) => {
    if (e.button !== 0) return;
    if (!(e.shiftKey || e.ctrlKey || e.metaKey)) onSelect(''); // Shift 를 누른 채 빈 곳을 눌러도 고른 것은 그대로
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { kind: 'pan', screen: [e.clientX, e.clientY], vb };
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'pan') {
      const svg = svgRef.current; const scale = d.vb.w / svg.clientWidth;
      setVb({ ...d.vb, x: d.vb.x - (e.clientX - d.screen[0]) * scale, y: d.vb.y - (e.clientY - d.screen[1]) * scale });
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.screen[0], e.clientY - d.screen[1]) < 3) return;
    d.moved = true; setMoving(true);
    const [mx, my] = toModel(e);
    d.changes = d.members
      ? moveGroup(brief, d.members, Object.fromEntries(Object.entries(viewDelta(brief, d.view, mx - d.start[0], my - d.start[1])).filter(([ax]) => movableAxes(brief, d.feature, d.view).includes(ax))))
      : moveFeature(brief, d.feature, d.view, mx - d.start[0], my - d.start[1]);
    onDrag(d.feature.id, d.changes);
  };
  const end = () => {
    const d = drag.current;
    drag.current = null; setMoving(false);
    if (d?.kind === 'feature' && d.moved) {
      const before = Object.fromEntries((d.members || [d.feature]).flatMap((x) => ['x', 'y', 'z'].map((ax) => [`${x.id}.${ax}`, x[ax]])));
      onDrop(d.feature.id, d.changes.filter((c) => c.value !== before[c.key]));
    }
  };

  const hit = (r) => {
    const tag = tagsOf(r)[0];
    const f = brief.features.find((x) => x.id === tag);
    const canMove = f && movableAxes(brief, f, r.view).length > 0;
    return {
      stroke: 'transparent', strokeWidth: 12, vectorEffect: 'non-scaling-stroke', fill: r.t === 'C' ? 'transparent' : 'none',
      pointerEvents: r.t === 'C' ? 'all' : 'stroke', style: { cursor: canMove ? 'move' : 'pointer' },
      onPointerDown: (e) => startShape(e, r), onPointerEnter: () => setHover(tag), onPointerLeave: () => setHover(''),
    };
  };

  return (
    <div className="relative">
      <div className="absolute left-2 top-2 z-10 flex flex-wrap items-center gap-1.5">
        <Button type="button" size="sm" variant="secondary" onClick={() => setVb(fit)}><Maximize className="h-3.5 w-3.5" />전체 맞춤</Button>
        <span className="flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-micro text-white/85">
          {moving ? <><Move className="h-3.5 w-3.5" />놓으면 치수표에 반영</> : <><MousePointer2 className="h-3.5 w-3.5" />선·원 클릭 = 고르기 (Shift = 여러 개) · 부품 끌기 = 옮기기 (0.5 mm)</>}
        </span>
      </div>
      <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="block h-[460px] w-full touch-none select-none rounded-lg" style={{ background: CANVAS }}
        onPointerDown={startPan} onPointerMove={onMove} onPointerUp={end} onPointerCancel={end} role="img" aria-label="3면도 편집 화면">
        {labels.map((l) => <text key={l.v} x={l.x} y={l.y - fs * 0.6} fontSize={fs} fill="#8b93a3">{VIEW_LABEL[l.v]}</text>)}
        {rows.map((r, i) => {
          const tags = tagsOf(r);
          const on = (selected && tags.includes(selected)) || tags.some((t) => highlight.includes(t));
          const hv = !on && hover && tags.includes(hover);
          const s = STYLE[r.layer] || STYLE.OUTL;
          return (
            <g key={i}>
              {shape(r, { fill: 'none', stroke: on ? SEL : hv ? HOVER : s.stroke, strokeWidth: on ? s.width + 1.2 : s.width, strokeDasharray: s.dash, vectorEffect: 'non-scaling-stroke', pointerEvents: 'none' })}
              {shape(r, hit(r))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
