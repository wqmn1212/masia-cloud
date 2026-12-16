import React, { useRef, useState } from 'react';
import { KIND_COLOR, PKG, mmToPhoto, photoToMm } from '@/lib/pcbPhoto';

// 기판 한 면: 사진(또는 도면) 위에 부품을 그린다. 좌표계는 사진 픽셀, 부품 위치는 기판 mm.
// mode: view(선택·끌기) | outline(모서리 두 점 클릭) | place(선택한 참조를 클릭한 곳에 놓기)
export default function PhotoBoardCanvas({ board, geom, photoUrl, items, ghosts = [], selected, highlight, mode, showPhoto, showLabels, horizontal, zoom, onSelect, onMove, onOutline, onPlace }) {
  const gRef = useRef(null);
  const [drag, setDrag] = useState(null);
  const [corner, setCorner] = useState(null);
  const { W, H, box } = geom;
  const b = { ...board, box };
  const sx = (box[2] - box[0]) / board.size_mm[0];
  const sy = (box[3] - box[1]) / board.size_mm[1];
  const s = Math.min(sx, sy);
  // 외곽을 정한 뒤에는 기판 둘레만 보이게 자른다 (외곽 지정 중에는 사진 전체)
  const pad = 0.06 * Math.max(box[2] - box[0], box[3] - box[1]);
  const crop = mode === 'outline' || (photoUrl && showPhoto && !board.box) ? [0, 0, W, H] : [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
  const cw = crop[2] - crop[0], ch = crop[3] - crop[1];
  const vb = horizontal ? [H - crop[3], crop[0], ch, cw] : [crop[0], crop[1], cw, ch];

  const toPhoto = (e) => {
    const g = gRef.current;
    const svg = g?.ownerSVGElement;
    if (!g || !svg) return null;
    const p = svg.createSVGPoint();
    p.x = e.clientX; p.y = e.clientY;
    return p.matrixTransform(g.getScreenCTM().inverse());
  };

  const down = (e, it) => {
    e.stopPropagation();
    onSelect(it.ref);
    if (mode === 'outline') return;
    const p = toPhoto(e);
    if (!p) return;
    try { e.currentTarget.ownerSVGElement.setPointerCapture?.(e.pointerId); } catch { /* 터치 등 포인터가 이미 끝난 경우 */ }
    setDrag({ ref: it.ref, px: p.x, py: p.y, x: it.x, y: it.y, moved: false });
  };
  const move = (e) => {
    if (!drag) return;
    const p = toPhoto(e);
    if (!p) return;
    const dx = (p.x - drag.px) / sx, dy = (p.y - drag.py) / sy;
    if (!drag.moved && Math.hypot(p.x - drag.px, p.y - drag.py) < 3) return;
    setDrag({ ...drag, moved: true });
    onMove(drag.ref, Math.round((drag.x + dx) * 100) / 100, Math.round((drag.y + dy) * 100) / 100, true);
  };
  const up = () => {
    if (drag?.moved) onMove(drag.ref, null, null, false);
    setDrag(null);
  };
  const click = (e) => {
    if (drag?.moved) return;
    const p = toPhoto(e);
    if (!p) return;
    if (mode === 'outline') {
      if (!corner) setCorner([p.x, p.y]);
      else {
        onOutline([Math.min(corner[0], p.x), Math.min(corner[1], p.y), Math.max(corner[0], p.x), Math.max(corner[1], p.y)].map((v) => Math.round(v)));
        setCorner(null);
      }
      return;
    }
    if (mode === 'place') {
      const [mx, my] = photoToMm(b, p.x, p.y);
      onPlace(mx, my);
      return;
    }
    onSelect(null);
  };

  const label = Math.max(0.75 * s, Math.max(cw, ch) / 110);
  const onPhoto = !!(photoUrl && showPhoto);
  const DARK = new Set(['IC', '기구', '모터']);
  return (
    <svg
      viewBox={vb.join(' ')}
      style={{ ...(zoom === 1 ? { width: '100%', maxHeight: '72vh' } : { width: `${zoom * 100}%`, maxWidth: 'none' }), touchAction: drag ? 'none' : 'auto', cursor: mode === 'view' ? 'default' : 'crosshair' }}
      className="block select-none"
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={click}
      role="img"
      aria-label={`${board.name} 부품 배치도`}
    >
      <rect x={vb[0]} y={vb[1]} width={vb[2]} height={vb[3]} fill="#0b1220" />
      <g ref={gRef} transform={horizontal ? `translate(${H} 0) rotate(90)` : undefined}>
        {photoUrl && showPhoto ? <image href={photoUrl} x="0" y="0" width={W} height={H} preserveAspectRatio="none" /> : null}
        <rect x={box[0]} y={box[1]} width={box[2] - box[0]} height={box[3] - box[1]} fill={photoUrl && showPhoto ? 'none' : '#14532d'} stroke="#facc15" strokeWidth={Math.max(1, 0.25 * s)} strokeDasharray={photoUrl && showPhoto ? `${2 * s} ${s}` : undefined} rx={0.5 * s} />
        {items.map((it) => {
          const pk = PKG[it.pkg] || PKG.ETC;
          const [cx, cy] = mmToPhoto(b, it.x, it.y);
          const w = pk[0] * sx, h = pk[1] * sy;
          const sel = selected === it.ref;
          const hl = highlight?.has(it.ref);
          const col = onPhoto && DARK.has(it.kind) ? '#f8fafc' : KIND_COLOR[it.kind] || KIND_COLOR.기타;
          const pins = pk[2];
          const padW = Math.min(w * 0.28, 0.9 * s);
          return (
            <g key={it.ref} transform={`translate(${cx} ${cy}) rotate(${it.rot || 0})`} onPointerDown={(e) => down(e, it)} onClick={(e) => e.stopPropagation()} style={{ cursor: mode === 'view' ? 'grab' : 'pointer' }}>
              <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={showPhoto && photoUrl ? 'rgba(0,0,0,0.01)' : col} fillOpacity={showPhoto && photoUrl ? 1 : it.dnp ? 0.15 : 0.85}
                stroke={sel ? '#f43f5e' : hl ? '#22d3ee' : showPhoto && photoUrl ? col : '#0f172a'} strokeWidth={sel || hl ? Math.max(2, 0.35 * s) : Math.max(1, 0.18 * s)}
                strokeDasharray={it.est || it.dnp ? `${0.6 * s} ${0.4 * s}` : undefined} />
              {!(showPhoto && photoUrl) && pins === 2 && pk[0] < 8 ? (
                <>
                  <rect x={-w / 2} y={-h / 2} width={padW} height={h} fill="#d4d4d8" opacity={it.dnp ? 0.3 : 0.9} />
                  <rect x={w / 2 - padW} y={-h / 2} width={padW} height={h} fill="#d4d4d8" opacity={it.dnp ? 0.3 : 0.9} />
                </>
              ) : null}
              {!(showPhoto && photoUrl) && pins > 2 ? <circle cx={-w / 2 + Math.min(w, h) * 0.18} cy={-h / 2 + Math.min(w, h) * 0.18} r={Math.min(w, h) * 0.08} fill="#f8fafc" /> : null}
              {it.dnp ? <path d={`M${-w / 2} ${-h / 2}L${w / 2} ${h / 2}M${w / 2} ${-h / 2}L${-w / 2} ${h / 2}`} stroke="#f43f5e" strokeWidth={Math.max(1, 0.15 * s)} /> : null}
              {showLabels || sel || hl ? (
                <text y={-h / 2 - label * 0.3} textAnchor="middle" fontSize={label} fontWeight="700" fill={sel ? '#fda4af' : '#f8fafc'} stroke="#0b1220" strokeWidth={label * 0.22} paintOrder="stroke"
                  transform={horizontal ? `rotate(${-90 - (it.rot || 0)} 0 ${-h / 2 - label * 0.6})` : it.rot ? `rotate(${-(it.rot || 0)} 0 ${-h / 2 - label * 0.6})` : undefined}>{it.ref}</text>
              ) : null}
            </g>
          );
        })}
        {ghosts.map((gh) => {
          const [gx, gy] = mmToPhoto(b, gh.x, gh.y);
          const r = Math.max(1.2 * s, 5);
          const from = gh.from ? mmToPhoto(b, gh.from[0], gh.from[1]) : null;
          const sel = selected === gh.ref;
          return (
            <g key={gh.id} pointerEvents="none">
              {from ? <line x1={from[0]} y1={from[1]} x2={gx} y2={gy} stroke="#22d3ee" strokeWidth={Math.max(1, 0.2 * s)} strokeDasharray={`${0.5 * s} ${0.4 * s}`} /> : null}
              <circle cx={gx} cy={gy} r={sel ? r * 1.6 : r} fill="rgba(34,211,238,0.18)" stroke={gh.kind === 'extra' ? '#fbbf24' : '#22d3ee'} strokeWidth={Math.max(1, 0.25 * s)} strokeDasharray={`${0.5 * s} ${0.35 * s}`} />
              <text x={gx} y={gy + r + label} textAnchor="middle" fontSize={label} fontWeight="700" fill={gh.kind === 'extra' ? '#fde68a' : '#a5f3fc'} stroke="#0b1220" strokeWidth={label * 0.22} paintOrder="stroke"
                transform={horizontal ? `rotate(-90 ${gx} ${gy + r + label * 0.6})` : undefined}>{gh.ref}</text>
            </g>
          );
        })}
        {corner ? <circle cx={corner[0]} cy={corner[1]} r={Math.max(4, s)} fill="#facc15" /> : null}
      </g>
    </svg>
  );
}
