import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eraser, FileArchive, Hand, Loader2, Maximize, Ruler, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { STD_PARTS } from '@/lib/cad/stdParts';
import { cadCall } from '@/lib/cad/cadClient';
import { boxSize } from '@/lib/assembly/math';
import { hiddenIds, partKey, shapeKey, uid } from '@/lib/assembly/model';
import { VIEWS } from '@/lib/assembly/project';
import { anchorsOf, boundsOfGeo, cleanSheet, handMark, liveDims, makeSheet, markPrims, marksOf, PAPER, SCALES, SHOWS, VIEW_KEYS } from '@/lib/assembly/sheet';
import { sheetDxf, sheetSvg, sheetsPdf } from '@/lib/assembly/sheetOut';
import { dist2, nearestOn } from '@/lib/sketch/model';
import { errorText } from '@/lib/prototypeApi';

const ALL = ['front', 'top', 'right', 'left', 'back', 'bottom', 'iso'], MAX_SHEETS = 40;
const save2 = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const safe = (s) => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || '도면';
const box = 'mt-0.5 h-8 w-full rounded-md border bg-background px-2 text-caption text-foreground';
const today = () => new Date().toLocaleDateString('sv-SE');
const round1 = (v) => Math.round(v * 10) / 10;

function Field({ label, value, onChange, hint, max = 60, area }) {
  const T = area ? 'textarea' : 'input';
  return <label className="block text-micro text-muted-foreground">{label}<T value={value} maxLength={max} rows={area ? 3 : undefined} placeholder={hint} onChange={(e) => onChange(e.target.value)} className={area ? `${box} h-auto py-1.5` : box} /></label>;
}
const Check = ({ label, on, onChange, disabled }) => <label className={`flex items-center gap-1.5 text-caption ${disabled ? 'opacity-50' : ''}`}><input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5 accent-primary" />{label}</label>;
const Part = ({ title, children }) => <section className="space-y-2 border-b px-3 py-3"><h3 className="text-caption font-semibold">{title}</h3>{children}</section>;

/** 같은 모양끼리 묶은 부품 줄 (부품표·한 장씩 뽑기) */
function groupsOf(asm, store) {
  const hidden = hiddenIds(asm.items), by = new Map();
  for (const it of asm.items) { const k = shapeKey(it.src); if (!k || hidden.has(it.id)) continue; if (!by.has(k)) by.set(k, []); by.get(k).push(it); }
  return [...by.values()].map((items, i) => {
    const it = items[0], { src } = it, team = asm.parts[partKey(src)], std = src.kind === 'std' ? STD_PARTS[src.std] : null, rec = store.of(src);
    const mat = std?.material || (src.kind === 'design' ? store.designs.get(src.design)?.parts?.find((p) => p.id === src.part)?.material : '') || team?.part_no || (src.shape === 'board' ? '기판' : '');
    return { no: i + 1, items, first: it, std: !!std, name: items.length > 1 ? it.name.replace(/ \d+$/, '') : it.name, mat: mat === '부품' ? '' : mat || '', qty: items.length, size: rec ? boxSize(rec.bbox).map(round1).join('×') : '' };
  });
}

// 도면 만들기: 고른 부품이나 조립 전체를 A3 3각법 도면으로 짜고 PDF·DXF 로 내려받는다. 설정과 손으로 넣은 치수는 조립안에 담는다
export default function DrawingRoom({ asm, store, title, first = 'all', data, onSheet, onKeep, onClose }) {
  const [key, setKey] = useState(first), [tool, setTool] = useState('hand'), [busy, setBusy] = useState(''), [error, setError] = useState(''), [geo, setGeo] = useState({}), [view, setView] = useState(null), [make, setMake] = useState(null), [hot, setHot] = useState(null), [spot, setSpot] = useState(null);
  const panel = useRef(null), stage = useRef(null), alive = useRef(true), grab = useRef(null);
  useEffect(() => { alive.current = true; panel.current?.focus(); return () => { alive.current = false; }; }, []);
  const groups = useMemo(() => groupsOf(asm, store), [asm, store]), whole = key === 'all', item = asm.items.find((i) => i.id === key), group = groups.find((g) => g.items.some((i) => i.id === key));
  const cfg = useMemo(() => cleanSheet(asm.sheets?.[key], whole), [asm.sheets, key, whole]), set = (change) => onSheet(key, { ...cfg, ...change });
  const seenIds = useMemo(() => groups.flatMap((g) => g.items.map((i) => i.id)), [groups]);
  const want = (k) => (k === 'all' ? { key: 'all', name: title, ids: seenIds, views: ALL, pins: groups.map((g) => g.first.id) } : { key: k, name: asm.items.find((i) => i.id === k)?.name || '부품', ids: [k], views: ALL });
  const defaults = (k, c) => { const g = groups.find((x) => x.items.some((i) => i.id === k)); return { name: c.name || (k === 'all' ? title : asm.items.find((i) => i.id === k)?.name || g?.name || ''), mat: c.mat || (k === 'all' ? '' : g?.mat || '') }; };

  // ── 투영 선: 대상마다 한 번 뽑아 두고 보기·치수는 다시 안 뽑고 바꾼다
  const load = async (list) => {
    const miss = list.filter((w) => !geo[w.key]); if (!miss.length) return geo;
    const r = await cadCall('drawViews', { ...data([...new Set(miss.flatMap((w) => w.ids))]), want: miss }, (l) => alive.current && setBusy(l)), next = { ...geo };
    for (const w of miss) next[w.key] = r.views[w.key] ? { ...r.views[w.key], missing: r.missing } : { none: true, missing: r.missing };
    if (alive.current) setGeo(next);
    return next;
  };
  useEffect(() => {
    if (!item && !whole) { setKey('all'); return; }
    setError(''); setMake(null); setHot(null);
    if (geo[key] || busy) return;
    setBusy('3D 엔진 불러오는 중');
    load([want(key)]).catch((e) => alive.current && setError(errorText(e))).finally(() => alive.current && setBusy(''));
  }, [key]);

  // ── 도면 짜기
  const compose = (k, c, g, no) => {
    const w = k === 'all', it = asm.items.find((i) => i.id === k), bounds = Object.fromEntries(Object.entries(g.views).map(([v, x]) => [v, boundsOfGeo([...x.vis, ...x.hid])]));
    const marks = !w && c.show.sketch && it ? marksOf(it, c.views, c.show, bounds, g.views) : {}; for (const d of liveDims(c.dims, g.views)) (marks[d.v] ||= []).push(handMark(d));
    const pv = c.views.includes('iso') ? 'iso' : 'front', list = w ? groups.map((x) => ({ no: x.no, name: cleanSheet(asm.sheets?.[x.first.id]).name || x.name, mat: cleanSheet(asm.sheets?.[x.first.id]).mat || x.mat, qty: x.qty, size: x.size })) : null, d = defaults(k, c);
    return makeSheet({ views: Object.fromEntries(c.views.filter((v) => g.views[v]).map((v) => [v, g.views[v]])), scale: c.scale, hidden: c.hidden, soft: c.soft, show: c.show, marks, hide: c.hide, list, pins: w && groups.length > 1 && c.views.includes(pv) ? { view: pv, list: groups.map((x) => ({ no: x.no, at: g.pins?.[pv]?.[x.first.id] })).filter((x) => x.at) } : null, info: { ...c, ...d, date: today(), sheet: no || '1 / 1' }, notes: [] });
  };
  const now = geo[key]?.views ? geo[key] : null, sheet = useMemo(() => (now ? compose(key, cfg, now) : null), [now, cfg, key, groups, title]);
  const svg = useMemo(() => (sheet ? sheetSvg(sheet.prims, { pick: tool === 'erase' ? hot : null }) : ''), [sheet, hot, tool]);
  const stale = now ? cfg.dims.length - liveDims(cfg.dims, now.views).length : 0;

  // ── 화면 이동·확대 (view: 종이 1 mm 의 화소 수와 왼쪽 위 자리)
  const fit = () => { const r = stage.current?.getBoundingClientRect(); if (r) { const s = Math.min((r.width - 24) / PAPER.w, (r.height - 72) / PAPER.h); setView({ s, x: (r.width - PAPER.w * s) / 2, y: 60 + (r.height - 72 - PAPER.h * s) / 2 }); } };
  useEffect(() => { fit(); const o = new ResizeObserver(fit); if (stage.current) o.observe(stage.current); return () => o.disconnect(); }, []);
  useEffect(() => {
    const el = stage.current; if (!el) return undefined;
    const wheel = (e) => { e.preventDefault(); const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, f = Math.exp(-e.deltaY * 0.0015); setView((v) => { if (!v) return v; const s = Math.min(40, Math.max(0.8, v.s * f)), k = s / v.s; return { s, x: x - (x - v.x) * k, y: y - (y - v.y) * k }; }); };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel);
  }, []);
  const paperAt = (e) => { const r = stage.current.getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.s, PAPER.h - (e.clientY - r.top - view.y) / view.s]; };

  // ── 치수 넣기: 점 두 개(또는 선 하나·원 하나)를 누르고, 치수를 놓을 자리를 누른다
  const anchors = useMemo(() => (now ? Object.fromEntries(Object.entries(now.views).filter(([v]) => v !== 'iso').map(([v, g]) => [v, anchorsOf(g)])) : {}), [now]);
  const hit = (q, only) => {
    let best = null; const reach = 9 / view.s;
    for (const [v, a] of Object.entries(sheet.at)) {
      if (v === 'iso' || (only && v !== only)) continue;
      const p = [(q[0] - a.o[0]) / a.k + a.bb[0], (q[1] - a.o[1]) / a.k + a.bb[1]], g = now.views[v], tol = reach / a.k;
      for (const x of anchors[v]) { const d = dist2(x, p); if (d < tol && (!best || best.t !== 'pt' || d * a.k < best.d)) best = { v, t: 'pt', p: x, d: d * a.k }; }
      if (best?.t === 'pt' || only) continue;
      for (const e of [...g.vis, ...(cfg.hidden ? g.hid : [])]) { if (e.k === 'poly') continue; const d = dist2(nearestOn(e, p), p); if (d < tol && (!best || d * a.k < best.d)) best = { v, t: e.k === 'line' ? 'line' : 'round', e, d: d * a.k }; }
    }
    return best;
  };
  const toModel = (v, q) => { const a = sheet.at[v]; return [(q[0] - a.o[0]) / a.k + a.bb[0], (q[1] - a.o[1]) / a.k + a.bb[1]]; };
  const shaped = (m, at) => { // 글자를 놓는 자리에 따라 가로·세로·똑바로
    if (m.r) return { ...m, at };
    const dx = Math.abs(m.a[0] - m.b[0]), dy = Math.abs(m.a[1] - m.b[1]), inX = at[0] > Math.min(m.a[0], m.b[0]) && at[0] < Math.max(m.a[0], m.b[0]), inY = at[1] > Math.min(m.a[1], m.b[1]) && at[1] < Math.max(m.a[1], m.b[1]);
    return { ...m, k: dx < 1e-4 || dy < 1e-4 ? 'd' : inX && !inY ? 'dx' : inY && !inX ? 'dy' : 'd', at };
  };
  const erasable = (q) => { let id = null, best = 2.2; for (const p of sheet.prims) { if (!p.id) continue; const d = p.t === 'text' ? Math.max(0, dist2(p.at, q) - 3.5) : p.t === 'line' ? dist2(nearestOn({ k: 'line', a: p.a, b: p.b }, q), q) : Infinity; if (d < best) { best = d; id = p.id; } } return id; };
  const down = (e) => { if (!view || e.button > 1) return; grab.current = { x: e.clientX, y: e.clientY, v: view, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); };
  const moveTo = (e) => {
    const g = grab.current;
    if (g && (g.moved || Math.hypot(e.clientX - g.x, e.clientY - g.y) > 4)) { g.moved = true; setView({ ...g.v, x: g.v.x + e.clientX - g.x, y: g.v.y + e.clientY - g.y }); return; }
    if (!sheet || !view) return;
    const q = paperAt(e);
    if (tool === 'erase') { const id = erasable(q); if (id !== hot) setHot(id); }
    if (tool === 'dim') { if (make?.place) { setMake(shaped(make, toModel(make.v, q))); setSpot(null); } else setSpot(hit(q, make?.v)); }
  };
  const up = (e) => {
    const g = grab.current; grab.current = null;
    if (!g || g.moved || !sheet || e.button) return;
    const q = paperAt(e);
    if (tool === 'erase') { const id = erasable(q); if (!id) return; set(cfg.dims.some((d) => d.id === id) ? { dims: cfg.dims.filter((d) => d.id !== id) } : { hide: [...cfg.hide, id] }); setHot(null); return; }
    if (tool !== 'dim') return;
    if (make?.place) { const { place: _, ...d } = shaped(make, toModel(make.v, q)); set({ dims: [...cfg.dims, { ...d, id: uid('m') }] }); setMake(null); return; }
    const h = hit(q, make?.v); if (!h) return;
    const at = toModel(h.v, q); setSpot(null);
    if (make) { if (h.t === 'pt' && dist2(h.p, make.a) > 0.01) setMake(shaped({ ...make, b: h.p, place: true }, at)); return; }
    if (h.t === 'pt') setMake({ v: h.v, a: h.p });
    else if (h.t === 'line') setMake(shaped({ v: h.v, a: h.e.a, b: h.e.b, place: true }, at));
    else setMake({ v: h.v, a: h.e.c, r: h.e.r, k: h.e.k === 'arc' ? 'r' : 'dia', place: true, at });
  };
  const draft = useMemo(() => { if (!make?.place || !make.at || !sheet?.at[make.v]) return ''; const a = sheet.at[make.v], T = (p) => [a.o[0] + (p[0] - a.bb[0]) * a.k, a.o[1] + (p[1] - a.bb[1]) * a.k]; return sheetSvg(markPrims(handMark({ ...make, id: 'x' }), a.k, T), { pick: 'x' }).replace(/<rect[^>]*fill="#fff"\/>/, ''); }, [make, sheet]);
  const dot = make && !make.place ? { v: make.v, p: make.a } : null, onPaper = (v, p) => { const a = sheet.at[v]; return [a.o[0] + (p[0] - a.bb[0]) * a.k, PAPER.h - (a.o[1] + (p[1] - a.bb[1]) * a.k)]; };
  const keys = (e) => { if (e.key !== 'Escape') return; e.stopPropagation(); if (make) setMake(null); else if (tool !== 'hand') setTool('hand'); };

  // ── 내려받기
  const run = async (label, fn) => { setBusy(label); try { await fn(); } catch (e) { toast({ title: '도면을 만들지 못했습니다', description: errorText(e), variant: 'destructive' }); } if (alive.current) setBusy(''); };
  const fileName = (ext, more = '') => `${safe(defaults(key, cfg).name)}_도면${more}${cfg.rev ? `_${safe(cfg.rev)}` : ''}.${ext}`;
  const onPdf = () => run('PDF 만드는 중', async () => save2(await sheetsPdf([sheet.prims], setBusy), fileName('pdf')));
  const onDxf = () => run('DXF 만드는 중', async () => save2(new Blob([sheetDxf(sheet.prims, sheet.k)], { type: 'application/dxf' }), fileName('dxf')));
  const onStore = () => run('자료함에 저장하는 중', async () => { await onKeep(new File([await sheetsPdf([sheet.prims], setBusy)], fileName('pdf'), { type: 'application/pdf' })); toast({ title: '시제품 자료함에 저장했습니다', description: fileName('pdf') }); });
  const own = groups.filter((g) => !g.std), each = own.slice(0, MAX_SHEETS - 1);
  const onEach = () => run('부품마다 도면 만드는 중', async () => {
    const all = await load([want('all'), ...each.map((g) => want(g.first.id))]), usable = each.filter((g) => all[g.first.id]?.views), n = usable.length + 1;
    const pages = [compose('all', cfg, all.all, `1 / ${n}`), ...usable.map((g, i) => { const k = g.first.id, c = cleanSheet(asm.sheets?.[k]); return compose(k, { ...c, by: c.by || cfg.by, rev: asm.sheets?.[k] ? c.rev : cfg.rev, no: c.no || (cfg.no ? `${cfg.no}-${i + 1}` : '') }, all[k], `${i + 2} / ${n}`); })];
    save2(await sheetsPdf(pages.map((s) => s.prims), setBusy), fileName('pdf', `_${n}장`));
    if (usable.length < each.length) toast({ title: `도면 ${n}장을 만들었습니다`, description: `3D 솔리드가 없는 부품 ${each.length - usable.length}개는 뺐습니다.` });
  });

  const tip = tool === 'erase' ? '지울 치수를 누르세요. 자동으로 붙은 치수도 지울 수 있습니다' : tool === 'dim' ? (make?.place ? '치수를 놓을 자리를 누르세요. 옆으로 놓으면 세로, 위아래로 놓으면 가로 치수가 됩니다' : make ? '두 번째 점을 누르세요. Esc 로 취소합니다' : '점 두 개를 차례로 누르거나, 선이나 원을 하나 누르세요') : '';
  return (
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label="도면 만들기" onKeyDown={keys} className="absolute inset-0 z-30 flex flex-col bg-background outline-none" onDragOver={(e) => e.stopPropagation()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); }}>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-card px-2">
        <Button size="icon" variant="ghost" aria-label="닫기" onClick={onClose}><X className="h-4 w-4" /></Button>
        <h2 className="shrink-0 text-label font-semibold">도면 만들기</h2>
        <select value={key} onChange={(e) => setKey(e.target.value)} disabled={!!busy} aria-label="도면으로 만들 것" className="h-8 w-64 min-w-0 rounded-md border bg-background px-2 text-caption text-foreground">
          <option value="all">조립 전체 ({seenIds.length}개)</option>
          {groups.map((g) => <option key={g.first.id} value={g.items.some((i) => i.id === key) ? key : g.first.id}>{g.no}. {g.name}{g.qty > 1 ? ` (${g.qty}개)` : ''}</option>)}
        </select>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {busy && <span role="status" className="flex items-center gap-1.5 text-micro text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{busy}</span>}
          {whole && each.length > 0 && <Button size="sm" variant="outline" disabled={!sheet || !!busy} onClick={onEach}>부품마다 한 장씩 PDF</Button>}
          <Button size="sm" variant="outline" disabled={!sheet || !!busy} onClick={onStore}><FileArchive className="h-4 w-4" />자료함에 저장</Button>
          <Button size="sm" variant="outline" disabled={!sheet || !!busy} onClick={onDxf}><Download className="h-4 w-4" />DXF</Button>
          <Button size="sm" disabled={!sheet || !!busy} onClick={onPdf}><Download className="h-4 w-4" />PDF</Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <section aria-label="도면 미리보기" className="relative min-w-0 flex-1 bg-secondary/60">
          <div className="absolute left-2 top-2 z-10 flex items-center gap-0.5 rounded-lg border bg-card/95 p-1 shadow-sm" role="toolbar" aria-label="도면 도구">
            {[['hand', '보기', Hand], ['dim', '치수 넣기', Ruler], ['erase', '치수 지우기', Eraser]].map(([k, l, Icon]) => <button key={k} type="button" aria-pressed={tool === k} onClick={() => { setTool(k); setMake(null); setSpot(null); setHot(null); }} className={`flex h-9 items-center gap-1.5 rounded-md px-2 text-caption ${tool === k ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'}`}><Icon className="h-4 w-4" />{l}</button>)}
            <button type="button" onClick={fit} aria-label="도면 전체 보기" title="도면 전체 보기" className="flex h-9 items-center rounded-md px-2 hover:bg-secondary"><Maximize className="h-4 w-4" /></button>
          </div>
          <div ref={stage} data-sheet="" onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onPointerLeave={() => { setSpot(null); }} className={`absolute inset-0 touch-none select-none overflow-hidden ${tool === 'dim' ? 'cursor-crosshair' : tool === 'erase' ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}>
            {view && sheet && (
              <div className="absolute left-0 top-0 origin-top-left shadow-lg" style={{ width: PAPER.w * view.s, height: PAPER.h * view.s, transform: `translate(${view.x}px, ${view.y}px)` }}>
                <div className="absolute inset-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
                {draft && <div className="absolute inset-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: draft }} />}
                <svg viewBox={`0 0 ${PAPER.w} ${PAPER.h}`} className="absolute inset-0 h-full w-full text-primary" aria-hidden="true">
                  {dot && (() => { const [x, y] = onPaper(dot.v, dot.p); return <circle cx={x} cy={y} r={5 / view.s} fill="currentColor" />; })()}
                  {spot && (spot.t === 'pt' ? (() => { const [x, y] = onPaper(spot.v, spot.p); return <circle cx={x} cy={y} r={6 / view.s} fill="none" stroke="currentColor" strokeWidth={2 / view.s} />; })() : spot.t === 'line' ? (() => { const a = onPaper(spot.v, spot.e.a), b = onPaper(spot.v, spot.e.b); return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="currentColor" strokeWidth={4 / view.s} opacity="0.6" />; })() : (() => { const [x, y] = onPaper(spot.v, spot.e.c); return <circle cx={x} cy={y} r={spot.e.r * sheet.at[spot.v].k} fill="none" stroke="currentColor" strokeWidth={4 / view.s} opacity="0.6" />; })())}
                </svg>
              </div>
            )}
          </div>
          {!sheet && <p role={error || geo[key]?.none ? 'alert' : 'status'} className="absolute inset-x-6 top-1/3 mx-auto max-w-md text-center text-body text-muted-foreground">{error ? `도면 선을 뽑지 못했습니다. ${error}` : geo[key]?.none ? '이 부품은 3D 솔리드가 없어 도면을 만들 수 없습니다. STL 이면 STEP 으로 받아 주세요.' : '3D 에서 도면 선을 뽑고 있습니다'}</p>}
          {tip && sheet && <p className="pointer-events-none absolute right-3 top-3 z-10 rounded-full bg-foreground px-3 py-1.5 text-caption text-background">{tip}</p>}
        </section>
        <aside className="w-[272px] shrink-0 overflow-y-auto border-l bg-card">
          {(sheet?.small || stale > 0 || geo[key]?.missing?.length > 0) && <div role="status" className="space-y-1 border-b bg-warning/10 px-3 py-2 text-caption">
            {sheet?.small && <p>이 척도로는 종이를 넘습니다. 척도를 줄이거나 보기를 빼세요.</p>}
            {stale > 0 && <p>모양이 바뀌어 맞지 않는 치수 {stale}개를 뺐습니다. 다시 넣어 주세요.</p>}
            {geo[key]?.missing?.length > 0 && <p>3D 솔리드가 없어 뺀 부품: {geo[key].missing.slice(0, 3).join(', ')}{geo[key].missing.length > 3 ? ` 외 ${geo[key].missing.length - 3}개` : ''}</p>}
          </div>}
          <Part title="표제란">
            <Field label="품명" value={cfg.name} hint={defaults(key, cfg).name} onChange={(v) => set({ name: v })} />
            <div className="grid grid-cols-[1fr_72px] gap-2"><Field label="도번" value={cfg.no} hint="예: A-001" max={40} onChange={(v) => set({ no: v })} /><Field label="판" value={cfg.rev} max={12} onChange={(v) => set({ rev: v })} /></div>
            <div className="grid grid-cols-2 gap-2"><Field label="재질" value={cfg.mat} hint={defaults(key, cfg).mat || '예: ABS'} max={40} onChange={(v) => set({ mat: v })} /><Field label="작성" value={cfg.by} max={40} onChange={(v) => set({ by: v })} /></div>
            <Field label="주기 (한 줄에 하나)" value={cfg.note} hint="예: 외관면 부식 처리" max={400} area onChange={(v) => set({ note: v })} />
            <p className="text-micro text-muted-foreground">공장에 보낼 도면이면 품명과 주기에 고객 이름이 없는지 확인하세요.</p>
          </Part>
          <Part title="보기">
            <div className="grid grid-cols-2 gap-1.5">{[...VIEW_KEYS, 'iso'].map((v) => <Check key={v} label={VIEWS[v].label} on={cfg.views.includes(v)} disabled={cfg.views.length === 1 && cfg.views[0] === v} onChange={(on) => set({ views: on ? [...cfg.views, v] : cfg.views.filter((x) => x !== v) })} />)}</div>
            <label className="block text-micro text-muted-foreground">척도<select value={cfg.scale} onChange={(e) => set({ scale: Number(e.target.value) })} className={box}><option value={0}>종이에 맞춤{sheet && !cfg.scale ? ` (${sheet.label})` : ''}</option>{SCALES.map(([k, l]) => <option key={l} value={k}>{l}</option>)}</select></label>
            <Check label="숨은 선" on={cfg.hidden} onChange={(v) => set({ hidden: v })} />
            <Check label="둥근 면의 경계선" on={cfg.soft} onChange={(v) => set({ soft: v })} />
          </Part>
          <Part title="치수">
            {SHOWS.filter(([k]) => !whole || k !== 'sketch').map(([k, l]) => <Check key={k} label={l} on={cfg.show[k]} onChange={(v) => set({ show: { ...cfg.show, [k]: v } })} />)}
            {cfg.dims.length > 0 && <p className="text-micro text-muted-foreground">손으로 넣은 치수 {cfg.dims.length}개</p>}
            {cfg.hide.length > 0 && <button type="button" onClick={() => set({ hide: [] })} className="text-caption text-primary">지운 자동 치수 {cfg.hide.length}개 되살리기</button>}
          </Part>
          <p className="px-3 py-3 text-micro text-muted-foreground">DXF 는 실제 치수(1:1)로 저장되어 캐드에서 재면 부품 치수가 그대로 나옵니다. 입체도는 참고 그림이라 재지 마세요.</p>
          {group && group.qty > 1 && <p className="px-3 pb-3 text-micro text-muted-foreground">모양이 같은 부품이 {group.qty}개 있습니다. 도면은 한 장이면 됩니다.</p>}
        </aside>
      </div>
    </div>
  );
}
