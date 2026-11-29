import React, { useEffect, useRef, useState } from 'react';
import { Eraser, Pen, Undo2, Trash2, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

const W = 1200, H = 800;

// 손그림: 마우스·펜·손가락으로 그린다 (태블릿 미팅용). 다 그리면 PNG 로 넘긴다
export default function SketchPad({ onDone, onCancel }) {
  const ref = useRef(null);
  const strokes = useRef([]);
  const cur = useRef(null);
  const [tool, setTool] = useState('pen');
  const [count, setCount] = useState(0);

  const redraw = () => {
    const g = ref.current.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    // 옅은 모눈 (비율을 잡기 쉽게)
    g.strokeStyle = '#eef0f3'; g.lineWidth = 1;
    for (let x = 0; x <= W; x += 50) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y <= H; y += 50) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (const s of [...strokes.current, ...(cur.current ? [cur.current] : [])]) {
      g.strokeStyle = s.erase ? '#fff' : '#1b1d22'; g.lineWidth = s.erase ? 28 : 4; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath();
      s.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      if (s.pts.length === 1) g.lineTo(s.pts[0][0] + 0.1, s.pts[0][1]);
      g.stroke();
    }
  };
  useEffect(() => { redraw(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const at = (e) => { const r = ref.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
  const down = (e) => { e.preventDefault(); ref.current.setPointerCapture?.(e.pointerId); cur.current = { erase: tool === 'erase', pts: [at(e)] }; redraw(); };
  const move = (e) => { if (!cur.current) return; cur.current.pts.push(at(e)); redraw(); };
  const up = () => { if (!cur.current) return; strokes.current.push(cur.current); cur.current = null; setCount(strokes.current.length); redraw(); };
  const undo = () => { strokes.current.pop(); setCount(strokes.current.length); redraw(); };
  const clear = () => { strokes.current = []; setCount(0); redraw(); };
  const done = () => {
    const data = ref.current.toDataURL('image/png');
    onDone({ name: `손그림-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.png`, type: 'image/png', data: data.split(',')[1], url: data, w: W, h: H });
  };

  return (
    <div className="space-y-2 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant={tool === 'pen' ? 'default' : 'outline'} onClick={() => setTool('pen')} aria-pressed={tool === 'pen'}><Pen className="w-4 h-4" />펜</Button>
        <Button size="sm" variant={tool === 'erase' ? 'default' : 'outline'} onClick={() => setTool('erase')} aria-pressed={tool === 'erase'}><Eraser className="w-4 h-4" />지우개</Button>
        <Button size="sm" variant="ghost" onClick={undo} disabled={!count}><Undo2 className="w-4 h-4" />되돌리기</Button>
        <Button size="sm" variant="ghost" onClick={clear} disabled={!count}><Trash2 className="w-4 h-4" />모두 지우기</Button>
        <span className="ml-auto flex gap-1.5">
          <Button size="sm" variant="ghost" onClick={onCancel}><X className="w-4 h-4" />닫기</Button>
          <Button size="sm" onClick={done} disabled={!count}><Check className="w-4 h-4" />그림 넣기</Button>
        </span>
      </div>
      <canvas ref={ref} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
        className="block w-full touch-none rounded-lg border bg-white cursor-crosshair" style={{ aspectRatio: `${W} / ${H}` }} aria-label="손그림 그리는 곳" />
      <p className="text-micro text-muted-foreground">정면·옆면을 따로 그리면 더 정확합니다. 아는 치수는 그림에 숫자로 적거나 아래 문장에 적어 주세요 (예: 길이 100).</p>
    </div>
  );
}
