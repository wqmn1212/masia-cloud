import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, SkipBack, Scissors, Trash2, Undo2, Redo2, Type, Copy, Plus, Loader2, Film, Music, ImageIcon, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { useLeaveGuard } from '@/lib/useLeaveGuard';
import { uploadPrivate } from '@/lib/storedFile';
import { MAX_UPLOAD, download, fetchStored, safeName, thumbOf } from '@/lib/studio/store';
import { TRACKS, allowed, clipEnd, drawFrame, durationOf, emptyProject, fadeAt, isOn, makeClip, maxDur, newId, patchClip, removeClip, setSpeed, snapTime, sourceTime, splitClip, timeText, trimClip } from '@/lib/studio/timeline';
import { exportVideo } from '@/lib/studio/videoExport';
import StudioFiles from '@/components/artcraft/StudioFiles';
import { FileMenu, Num, Panel, Range, inputClass } from '@/components/artcraft/StudioBits';

const ACCEPT = /\.(mp4|mov|webm|m4v|mkv|png|jpe?g|webp|gif|svg|mp3|wav|m4a|aac|ogg)$/i;
const RATIOS = [['1920x1080', '가로 16:9'], ['1080x1920', '세로 9:16 (릴스·쇼츠)'], ['1080x1080', '정사각 1:1'], ['1080x1350', '피드 4:5'], ['1280x720', '가로 720p (빠름)']];
const TONE = { video: 'bg-primary/80 text-primary-foreground', image: 'bg-chart-3/80 text-white', text: 'bg-warning/80 text-foreground', audio: 'bg-chart-4/80 text-white' };
const typeOf = (f) => (/^video\//.test(f.type) || /\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name) ? 'video' : /^audio\//.test(f.type) || /\.(mp3|wav|m4a|aac|ogg)$/i.test(f.name) ? 'audio' : 'image');

async function readAsset(file) {
  const type = typeOf(file); const url = URL.createObjectURL(file); const base = { id: newId(), name: file.name, type, url, blob: file };
  if (type === 'image') { const im = new Image(); im.src = url; try { await im.decode(); } catch { throw new Error(`'${file.name}' 그림을 열 수 없습니다`); } return { ...base, w: im.naturalWidth, h: im.naturalHeight, el: im }; }
  const el = document.createElement(type); el.preload = 'auto'; el.muted = true;
  await new Promise((ok, no) => { const t = setTimeout(() => no(new Error(`'${file.name}' 을 여는 데 너무 오래 걸립니다`)), 30_000); el.onloadedmetadata = () => { clearTimeout(t); ok(); }; el.onerror = () => { clearTimeout(t); no(new Error(`'${file.name}' 은 이 브라우저에서 재생할 수 없는 형식입니다`)); }; el.src = url; });
  let { duration } = el;
  if (!Number.isFinite(duration)) { await new Promise((ok) => { el.ondurationchange = () => { if (Number.isFinite(el.duration)) ok(); }; el.currentTime = 1e7; setTimeout(ok, 5000); }); duration = el.duration; } // 녹화한 webm 은 길이가 늦게 나온다
  if (!Number.isFinite(duration) || duration <= 0) throw new Error(`'${file.name}' 의 길이를 알 수 없습니다`);
  return { ...base, duration, w: el.videoWidth, h: el.videoHeight, hasAudio: true };
}

export default function VideoEditor({ user }) {
  const [hist, setHist] = useState({ list: [emptyProject()], at: 0 }); const [live, setLive] = useState(null); const p = live || hist.list[hist.at];
  const [sel, setSel] = useState(''); const [t, setT] = useState(0); const [playing, setPlaying] = useState(false); const [zoom, setZoom] = useState(40);
  const [title, setTitle] = useState('새 영상'); const [prev, setPrev] = useState(null); const [saved, setSaved] = useState(0); const [dialog, setDialog] = useState(''); const [busy, setBusy] = useState(''); const [progress, setProgress] = useState(null);
  const canvas = useRef(null); const fileRef = useRef(null); const media = useRef({}); const uris = useRef({}); const now = useRef(0); const pr = useRef(p); pr.current = p; const abort = useRef(null); const lane = useRef(null); const drag = useRef(null); const alive = useRef(true);
  const { toast } = useToast(); const say = useCallback((x, bad) => { if (x) toast({ title: x, variant: bad ? 'destructive' : undefined }); }, [toast]);
  const total = durationOf(p); const clip = p.clips.find((c) => c.id === sel);
  useLeaveGuard(hist.at !== saved || !!progress, { message: '저장하지 않은 영상 작업이 있습니다. 떠나면 사라집니다. 떠날까요?' });

  const commit = useCallback((next) => { setLive(null); setHist((h) => { const cur = h.list[h.at]; const v = typeof next === 'function' ? next(cur) : next; if (v === cur) return h; const list = [...h.list.slice(0, h.at + 1), v].slice(-80); return { list, at: list.length - 1 }; }); }, []);
  const go = (d) => { setLive(null); setHist((h) => ({ ...h, at: Math.min(h.list.length - 1, Math.max(0, h.at + d)) })); };

  // 조각마다 재생기 하나 (같은 원본을 두 번 써도 서로 방해하지 않게)
  const player = useCallback((c) => {
    const a = pr.current.assets[c.assetId]; if (!a) return null;
    let el = media.current[c.id]; if (!el) { el = document.createElement(c.type === 'video' ? 'video' : 'audio'); el.preload = 'auto'; el.playsInline = true; el.src = a.url; el.preservesPitch = false; el.onseeked = () => paint(); el.onloadeddata = () => paint(); media.current[c.id] = el; } return el;
  }, []);
  const paint = useCallback(() => {
    const x = canvas.current?.getContext('2d'); if (!x) return;
    drawFrame(x, pr.current, now.current, (c) => { if (c.type === 'image') { const a = pr.current.assets[c.assetId]; return a?.el && { el: a.el, w: a.w, h: a.h }; } const el = media.current[c.id]; return el?.readyState >= 2 && { el, w: el.videoWidth, h: el.videoHeight }; });
  }, []);
  const sync = useCallback((play) => {
    const q = pr.current; const ids = new Set(q.clips.map((c) => c.id));
    for (const [id, el] of Object.entries(media.current)) if (!ids.has(id)) { el.pause(); el.removeAttribute('src'); el.load(); delete media.current[id]; }
    for (const c of q.clips) {
      if (!['video', 'audio'].includes(c.type)) continue; const on = isOn(c, now.current); const el = player(c); if (!el) continue;
      if (!on) { if (!el.paused) el.pause(); continue; }
      const want = sourceTime(c, now.current); el.playbackRate = Math.min(16, Math.max(0.0625, c.speed)); el.volume = Math.min(1, Math.max(0, c.volume * fadeAt(c, now.current)));
      if (Math.abs(el.currentTime - want) > (play ? 0.25 : 0.02)) el.currentTime = want;
      if (play && el.paused) el.play().catch(() => {}); if (!play && !el.paused) el.pause();
    }
  }, [player]);
  const seek = useCallback((v) => { now.current = Math.max(0, Math.min(durationOf(pr.current), v)); setT(now.current); sync(false); paint(); }, [sync, paint]);
  useEffect(() => { if (!playing) { if (now.current > durationOf(p)) { now.current = durationOf(p); setT(now.current); } sync(false); paint(); } }, [p, playing, sync, paint]);
  useEffect(() => {
    if (!playing) return undefined; let raf; let last = performance.now();
    const loop = (n) => { now.current += Math.min(0.25, (n - last) / 1000); last = n; const end = durationOf(pr.current); if (now.current >= end) { now.current = end; setT(end); setPlaying(false); return; } setT(now.current); sync(true); paint(); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop); return () => { cancelAnimationFrame(raf); Object.values(media.current).forEach((el) => el.pause()); };
  }, [playing, sync, paint]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; abort.current?.abort(); Object.values(media.current).forEach((el) => { el.pause(); el.removeAttribute('src'); }); media.current = {}; }; }, []);

  const addFiles = async (files) => {
    setBusy('불러오는 중');
    for (const f of files) {
      try { if (!ACCEPT.test(f.name)) throw new Error(`'${f.name}' 은 지원하지 않는 파일입니다`); const a = await readAsset(f); if (!alive.current) return; const id = newId();
        commit((q) => { const n = { ...q, assets: { ...q.assets, [a.id]: a } }; return { ...n, clips: [...n.clips, { ...makeClip(n, a.type, a.id), id }] }; }); setSel(id);
      } catch (e) { say(e.message, true); }
    } setBusy('');
  };
  const put = (type, assetId) => { const id = newId(); const at = Math.round(now.current * 1000) / 1000; commit((q) => ({ ...q, clips: [...q.clips, { ...makeClip(q, type, assetId), id, ...(type === 'text' ? { start: at } : {}) }] })); setSel(id); };
  const split = () => { const at = now.current; commit((q) => { const c = q.clips.find((k) => k.id === sel && isOn(k, at)) || q.clips.find((k) => k.track === 'v1' && isOn(k, at)); return c ? splitClip(q, c.id, at) : q; }); };
  const del = (ripple) => { if (sel) { commit((q) => removeClip(q, sel, ripple)); setSel(''); } };
  const play = () => { if (!total) return; if (now.current >= total - 0.02) now.current = 0; setPlaying((v) => !v); };
  const keys = useRef({}); keys.current = { split, del, play, go, seek, dialog, progress, fps: p.fps };
  useEffect(() => {
    const on = (e) => { const k = keys.current; if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || k.dialog || k.progress) return; const c = e.ctrlKey || e.metaKey; const x = e.key.toLowerCase();
      if (c && x === 'z') { e.preventDefault(); k.go(e.shiftKey ? 1 : -1); } else if (c && x === 'y') { e.preventDefault(); k.go(1); } else if (c) return; else if (x === ' ') { e.preventDefault(); k.play(); } else if (x === 's') k.split(); else if (x === 'delete' || x === 'backspace') { e.preventDefault(); k.del(e.shiftKey); } else if (x === 'arrowleft' || x === 'arrowright') { e.preventDefault(); k.seek(now.current + ((x === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / k.fps))); } };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, []);

  /* 타임라인 끌기 */
  const timeAt = (e) => (e.clientX - lane.current.getBoundingClientRect().left) / zoom;
  const startDrag = (e, c, kind) => { e.stopPropagation(); e.preventDefault(); setSel(c.id); setPlaying(false); e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { id: c.id, kind, off: timeAt(e) - c.start, base: p, next: null }; };
  const onMove = (e) => {
    const d = drag.current; if (!d) return; if (d.kind === 'seek') { seek(timeAt(e)); return; }
    const c = d.base.clips.find((q) => q.id === d.id); const tol = 8 / zoom; let n;
    if (d.kind === 'move') {
      const raw = Math.max(0, timeAt(e) - d.off); const a = snapTime(d.base, raw, c.id, tol, [now.current]); const b = snapTime(d.base, raw + c.dur, c.id, tol, [now.current]) - c.dur; const start = Math.max(0, a !== raw ? a : b);
      const row = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.dataset?.track)?.dataset.track; n = patchClip(d.base, c.id, { start: Math.round(start * 1000) / 1000, track: allowed(c.type).includes(row) ? row : c.track });
    } else n = trimClip(d.base, c.id, d.kind, snapTime(d.base, timeAt(e), c.id, tol, [now.current]));
    d.next = n; setLive(n);
  };
  const endDrag = () => { const d = drag.current; drag.current = null; if (d?.next) commit(d.next); else setLive(null); };

  const set = (patch) => clip && setLive(patchClip(p, clip.id, patch)); const done = () => { if (live) commit(live); }; const setNow = (patch) => clip && commit((q) => patchClip(q, clip.id, patch));
  const render = async () => {
    setPlaying(false); abort.current = new AbortController(); setProgress(0);
    try { const images = Object.fromEntries(Object.values(p.assets).filter((a) => a.el).map((a) => [a.id, a.el])); const r = await exportVideo(p, { onProgress: (v) => alive.current && setProgress(v), signal: abort.current.signal, images }); r.warnings.forEach((w) => say(w)); return { blob: r.blob, name: `${safeName(title)}.mp4` }; } finally { if (alive.current) setProgress(null); }
  };
  const work = async () => {
    const used = new Set(p.clips.map((c) => c.assetId).filter(Boolean)); const assets = {};
    for (const id of used) { const a = p.assets[id]; if (!uris.current[id]) { if (a.blob.size > MAX_UPLOAD) throw new Error(`'${a.name}' 이 너무 큽니다 (${Math.round(a.blob.size / 1048576)}MB). 95MB 아래 파일만 저장할 수 있습니다`); uris.current[id] = await uploadPrivate(new File([a.blob], a.name, { type: a.blob.type })); } assets[id] = { id, name: a.name, type: a.type, mime: a.blob.type, file_uri: uris.current[id] }; }
    return { blob: new Blob([JSON.stringify({ app: 'aegis-artcraft', v: 1, kind: 'video', title, project: { ...p, assets } })], { type: 'application/json' }), thumb: thumbOf(canvas.current) };
  };
  const openWork = async (d, row) => {
    if (d?.app !== 'aegis-artcraft' || d.kind !== 'video') throw new Error('영상 작업 파일이 아닙니다'); const assets = {}; uris.current = {};
    for (const a of Object.values(d.project.assets)) { const b = await fetchStored(a.file_uri); assets[a.id] = { ...(await readAsset(new File([b], a.name, { type: a.mime || b.type }))), id: a.id }; uris.current[a.id] = a.file_uri; }
    setLive(null); setHist({ list: [{ ...d.project, assets }], at: 0 }); setSaved(0); setTitle(row.title); setPrev(row); setSel(''); now.current = 0; setT(0);
  };
  const width = Math.max(600, (total + 5) * zoom); const step = zoom >= 60 ? 1 : zoom >= 20 ? 5 : 15; const marks = useMemo(() => Array.from({ length: Math.ceil(width / zoom / step) + 1 }, (_, i) => i * step), [width, zoom, step]);
  const icon = (I, label, fn, off) => <button type="button" title={label} aria-label={label} disabled={off} onClick={fn} className="flex h-8 w-8 items-center justify-center rounded-md border hover:bg-muted disabled:opacity-40"><I className="h-4 w-4" /></button>;
  const range = (label, key, min, max, stepv) => <Range label={label} min={min} max={max} step={stepv} value={clip[key]} onChange={(v) => set({ [key]: v })} onEnd={done} />;

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-2">
        <Input aria-label="영상 이름" value={title} onChange={(e) => setTitle(e.target.value)} className="h-8 w-44 text-label" />
        <input ref={fileRef} type="file" multiple hidden accept="video/*,image/*,audio/*,.mkv" onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; addFiles(f); }} />
        <FileMenu label="파일" items={[['영상·사진·소리 넣기', () => fileRef.current.click()], ['업무 카드 파일 넣기', () => setDialog('import')], ['이지스에 저장한 작업 열기', () => setDialog('open')], null, ['이지스에 저장', () => setDialog('save')]]} />
        {icon(Undo2, '되돌리기 (Ctrl+Z)', () => go(-1), !hist.at)}{icon(Redo2, '다시 하기', () => go(1), hist.at >= hist.list.length - 1)}
        <select aria-label="화면 비율" className={inputClass} value={`${p.w}x${p.h}`} onChange={(e) => { const [w, h] = e.target.value.split('x').map(Number); commit((q) => ({ ...q, w, h })); }}>{RATIOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <div className="ml-auto flex items-center gap-2">{busy && <span role="status" className="flex items-center gap-1 text-caption text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{busy}</span>}
          {progress != null ? <><span role="status" className="text-caption tabular-nums">MP4 만드는 중 {Math.round(progress * 100)}%</span><Button size="sm" variant="outline" onClick={() => abort.current.abort()}>취소</Button></> : <>
            <Button size="sm" variant="outline" disabled={!total} onClick={() => { setPlaying(false); setDialog('card'); }}>카드에 붙이기</Button>
            <Button size="sm" disabled={!total} onClick={async () => { try { const r = await render(); download(r.blob, r.name); say('MP4 를 만들었습니다'); } catch (e) { if (e.name !== 'AbortError') say(e.message, true); } }}>MP4 내보내기</Button></>}
        </div>
      </div>
      <div className="flex flex-col lg:flex-row">
        <div className="space-y-2 border-b p-3 lg:w-56 lg:border-b-0 lg:border-r">
          <div className="flex gap-1"><Button size="sm" className="flex-1" onClick={() => fileRef.current.click()}><Plus className="h-4 w-4" />파일 넣기</Button><Button size="sm" variant="outline" onClick={() => put('text')}><Type className="h-4 w-4" />자막</Button></div>
          <ul className="max-h-72 space-y-1 overflow-y-auto">{Object.values(p.assets).map((a) => { const I = { video: Film, image: ImageIcon, audio: Music }[a.type]; return <li key={a.id}><button type="button" title="누르면 타임라인 끝에 넣습니다" onClick={() => put(a.type, a.id)} className="flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-caption hover:bg-muted"><I className="h-3.5 w-3.5 shrink-0" /><span className="min-w-0 flex-1 truncate">{a.name}</span>{a.duration && <span className="tabular-nums text-muted-foreground">{timeText(a.duration)}</span>}</button></li>; })}</ul>
          {!Object.keys(p.assets).length && <p className="text-caption text-muted-foreground">영상·사진·음악을 넣으면 타임라인에 차례로 놓입니다.</p>}
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-2 bg-muted/60 p-3" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); }}>
          <canvas ref={canvas} width={p.w} height={p.h} className="max-h-[42vh] max-w-full bg-black shadow-md" />
          <div className="flex items-center gap-2">{icon(SkipBack, '처음으로', () => seek(0))}{icon(playing ? Pause : Play, playing ? '멈춤 (스페이스)' : '재생 (스페이스)', play, !total)}<span className="text-label tabular-nums">{timeText(t)} / {timeText(total)}</span></div>
        </div>
        <div className="space-y-3 border-t p-3 lg:max-h-[52vh] lg:w-72 lg:overflow-y-auto lg:border-l lg:border-t-0">
          {!clip ? <p className="text-caption text-muted-foreground">타임라인에서 조각을 누르면 여기서 크기, 색, 소리, 속도를 바꿉니다.</p> : <Panel title={clip.type === 'text' ? '자막' : p.assets[clip.assetId]?.name}>
            {clip.type === 'text' && <><Textarea aria-label="자막 내용" rows={2} value={clip.text} onChange={(e) => set({ text: e.target.value })} onBlur={done} />{range('글자 크기', 'size', 16, 240, 1)}<div className="flex items-center gap-2 text-caption">색<input type="color" aria-label="자막 색" value={clip.color} onChange={(e) => set({ color: e.target.value })} onBlur={done} />{[['굵게', 'bold'], ['바탕', 'box']].map(([l, k]) => <Button key={k} size="sm" variant={clip[k] ? 'default' : 'outline'} className="h-7" onClick={() => setNow({ [k]: !clip[k] })}>{l}</Button>)}</div></>}
            <div className="grid grid-cols-2 gap-2"><Num label="시작" step={0.1} min={0} value={clip.start} onChange={(v) => setNow({ start: v })} /><Num label="길이" step={0.1} min={0.1} max={maxDur(p, clip)} value={clip.dur} onChange={(v) => setNow({ dur: v })} /></div>
            {clip.type !== 'audio' && <>{range('크기', 'scale', 0.1, 4, 0.01)}{range('가로 위치', 'x', -1, 1, 0.01)}{range('세로 위치', 'y', -1, 1, 0.01)}{range('회전', 'rotation', -180, 180, 1)}{range('불투명도', 'opacity', 0, 1, 0.01)}</>}
            {['video', 'image'].includes(clip.type) && <>{range('밝기', 'brightness', 0, 2, 0.01)}{range('대비', 'contrast', 0, 2, 0.01)}{range('채도', 'saturate', 0, 3, 0.01)}</>}
            {['video', 'audio'].includes(clip.type) && <>{range('소리', 'volume', 0, 1, 0.01)}<label className="flex items-center justify-between gap-2 text-caption">속도<select className={inputClass} value={clip.speed} onChange={(e) => commit((q) => setSpeed(q, clip.id, Number(e.target.value)))}>{[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4].map((v) => <option key={v} value={v}>{v}배</option>)}</select></label></>}
            {range('나타나기', 'fadeIn', 0, Math.min(5, clip.dur / 2), 0.1)}{range('사라지기', 'fadeOut', 0, Math.min(5, clip.dur / 2), 0.1)}
          </Panel>}
        </div>
      </div>
      <div className="border-t">
        <div className="flex flex-wrap items-center gap-1 p-2">{icon(Scissors, '자르기: 재생 위치에서 나누기 (S)', split, !total)}{icon(Copy, '조각 복제', () => commit((q) => { const c = q.clips.find((k) => k.id === sel); return { ...q, clips: [...q.clips, { ...c, id: newId(), start: clipEnd(c) }] }; }), !clip)}{icon(Trash2, '지우기 (Delete)', () => del(false), !clip)}<Button size="sm" variant="outline" className="h-8" disabled={!clip} onClick={() => del(true)}>지우고 당기기</Button><span className="ml-auto" />{icon(ZoomOut, '타임라인 축소', () => setZoom((z) => Math.max(5, z / 1.4)))}{icon(ZoomIn, '타임라인 확대', () => setZoom((z) => Math.min(240, z * 1.4)))}</div>
        <div className="flex overflow-x-auto border-t" onPointerMove={onMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
          <div className="sticky left-0 z-20 w-16 shrink-0 border-r bg-card pt-6">{TRACKS.map(([k, l]) => <div key={k} className="flex h-11 items-center border-t px-2 text-micro text-muted-foreground">{l}</div>)}</div>
          <div ref={lane} data-testid="lane" className="relative select-none" style={{ width, minWidth: width }}>
            <div className="h-6 cursor-ew-resize touch-none" onPointerDown={(e) => { setPlaying(false); drag.current = { kind: 'seek' }; seek(timeAt(e)); e.currentTarget.setPointerCapture(e.pointerId); }}>{marks.map((m) => <span key={m} className="absolute top-1 border-l pl-1 text-micro tabular-nums text-muted-foreground" style={{ left: m * zoom }}>{Math.floor(m / 60)}:{String(m % 60).padStart(2, '0')}</span>)}</div>
            {TRACKS.map(([k]) => <div key={k} data-track={k} className="relative h-11 border-t" onPointerDown={() => setSel('')}>{p.clips.filter((c) => c.track === k).map((c) => (
              <div key={c.id} data-clip={c.type} title={c.type === 'text' ? c.text : p.assets[c.assetId]?.name} onPointerDown={(e) => startDrag(e, c, 'move')} className={`absolute top-1 flex h-9 cursor-grab touch-none items-center overflow-hidden rounded-md px-2.5 text-micro ${TONE[c.type]} ${c.id === sel ? 'ring-2 ring-ring' : ''}`} style={{ left: c.start * zoom, width: Math.max(6, c.dur * zoom) }}>
                <span className="absolute inset-y-0 left-0 w-2 cursor-ew-resize touch-none bg-black/25" onPointerDown={(e) => startDrag(e, c, 'start')} /><span className="truncate">{c.type === 'text' ? c.text : p.assets[c.assetId]?.name}{c.speed !== 1 ? ` · ${c.speed}배` : ''}</span><span className="absolute inset-y-0 right-0 w-2 cursor-ew-resize touch-none bg-black/25" onPointerDown={(e) => startDrag(e, c, 'end')} />
              </div>))}</div>)}
            <div className="pointer-events-none absolute inset-y-0 z-10 w-px bg-destructive" style={{ left: t * zoom }} />
          </div>
        </div>
      </div>
      {dialog && <StudioFiles mode={dialog} onClose={() => setDialog('')} user={user} kinds={['video']} kind="video" title={title} prev={prev} accept={ACCEPT} makeWork={work} makeOutput={render} onImport={(f) => addFiles([f])} onOpenWork={openWork} onSaved={(row) => { setPrev(row); setSaved(hist.at); }} />}
    </div>
  );
}
