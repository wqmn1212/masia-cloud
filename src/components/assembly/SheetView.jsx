import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';

const ZOOMS = [1, 1.5, 2, 3];

// 데이터시트 한 쪽을 크게 보여 준다. marks: 값이 적힌 자리(쪽 크기를 1 로 본 상자)를 노랗게 칠한다
export default function SheetView({ sheet, page, onPage, marks, children }) {
  const box = useRef(null), canvas = useRef(null), first = useRef(null);
  const [width, setWidth] = useState(0), [zoom, setZoom] = useState(1), [ratio, setRatio] = useState(1.4), [drawn, setDrawn] = useState(0), [typed, setTyped] = useState(String(page));
  useEffect(() => { setTyped(String(page)); }, [page]);
  useEffect(() => { const el = box.current, ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width - 24))); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => {
    if (!width) return undefined;
    let alive = true;
    const t = setTimeout(() => {
      sheet.render(page, width * zoom * Math.min(2, window.devicePixelRatio || 1)).then((c) => {
        const to = canvas.current;
        if (!alive || !to) return;
        to.width = c.width; to.height = c.height; to.getContext('2d').drawImage(c, 0, 0);
        setRatio(c.height / c.width); setDrawn(page);
      }).catch((e) => { console.error('SheetView', e); if (alive) setDrawn(-page); });
    }, 60);
    return () => { alive = false; clearTimeout(t); };
  }, [sheet, page, width, zoom]);
  useEffect(() => { if (drawn === page) first.current?.scrollIntoView({ block: 'center', inline: 'center' }); }, [marks, drawn, zoom]);
  const go = (n) => { const v = Math.round(Number(n)); if (v >= 1 && v <= sheet.count) onPage(v); else setTyped(String(page)); };
  const w = width * zoom;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-1.5">
        <Button size="icon" variant="ghost" aria-label="앞 쪽" disabled={page <= 1} onClick={() => go(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
        <label className="flex items-center gap-1 text-caption tabular-nums"><input value={typed} inputMode="numeric" aria-label="쪽 번호" onChange={(e) => setTyped(e.target.value)} onBlur={() => go(typed)} onKeyDown={(e) => { if (e.key === 'Enter') go(typed); }} className="h-8 w-12 rounded-md border bg-background text-center text-caption" />/ {sheet.count}쪽</label>
        <Button size="icon" variant="ghost" aria-label="다음 쪽" disabled={page >= sheet.count} onClick={() => go(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
        <span className="mx-1 h-5 w-px bg-border" />
        <Button size="icon" variant="ghost" aria-label="작게" disabled={zoom === ZOOMS[0]} onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom) - 1])}><Minus className="h-4 w-4" /></Button>
        <span className="w-10 text-center text-caption tabular-nums text-muted-foreground">{zoom * 100}%</span>
        <Button size="icon" variant="ghost" aria-label="크게" disabled={zoom === ZOOMS.at(-1)} onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom) + 1])}><Plus className="h-4 w-4" /></Button>
        {children}
      </div>
      <div ref={box} className="min-h-0 flex-1 overflow-auto bg-muted/60 p-3">
        <div className="relative mx-auto bg-white shadow-sm ring-1 ring-black/5" style={{ width: w || '100%', height: w * ratio || undefined }}>
          <canvas ref={canvas} aria-label={`데이터시트 ${page}쪽`} className="h-full w-full" />
          {drawn !== page && <p role="status" className="absolute inset-0 flex items-center justify-center gap-2 bg-background/60 text-caption text-muted-foreground">{drawn === -page ? '이 쪽을 그리지 못했습니다' : <><Loader2 className="h-4 w-4 animate-spin" />{page}쪽 여는 중</>}</p>}
          {drawn === page && marks.map((m, i) => <span key={i} ref={i ? undefined : first} data-sheet-mark="" className="pointer-events-none absolute rounded-sm bg-warning/30 ring-2 ring-warning" style={{ left: `calc(${m.x * 100}% - 4px)`, top: `calc(${m.y * 100}% - 3px)`, width: `calc(${m.w * 100}% + 8px)`, height: `calc(${m.h * 100}% + 6px)` }} />)}
        </div>
      </div>
    </div>
  );
}
