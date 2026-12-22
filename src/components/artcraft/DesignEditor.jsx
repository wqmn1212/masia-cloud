import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MousePointer2, Square, Circle, Minus, Hexagon, Star, PenTool, Type, Pipette, Brush, Eraser, Stamp, Crop, BoxSelect, Lasso, Wand2, Undo2, Redo2, ZoomIn, ZoomOut, Maximize,
  Eye, EyeOff, Lock, Unlock, ChevronUp, ChevronDown, Trash2, Copy, Group, Ungroup, FlipHorizontal2, FlipVertical2, Spline,
  AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal, AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { useLeaveGuard } from '@/lib/useLeaveGuard';
import { ADJUST, BLENDS, DesignEngine, adjustOf } from '@/lib/studio/designEngine';
import { download, safeName, thumbOf } from '@/lib/studio/store';
import StudioFiles from '@/components/artcraft/StudioFiles';
import { FileMenu, Num, Panel, Range, Tool, inputClass } from '@/components/artcraft/StudioBits';

const SELECT = ['select', MousePointer2, '선택 (V)'];
const TOOLS = {
  vector: [SELECT, ['pen', PenTool, '펜 (P)'], ['brush', Brush, '연필·붓 (B)'], ['line', Minus, '선 (L)'], ['rect', Square, '사각형 (M)'], ['ellipse', Circle, '원 (O)'], ['polygon', Hexagon, '다각형'], ['star', Star, '별'], ['text', Type, '글자 (T)'], ['pick', Pipette, '색 뽑기 (I)']],
  photo: [SELECT, ['crop', Crop, '자르기 (C)'], ['marquee', BoxSelect, '사각 선택 (M)'], ['lasso', Lasso, '올가미 (L)'], ['wand', Wand2, '자동 선택 (W)'], ['brush', Brush, '붓 (B)'], ['eraser', Eraser, '지우개 (E)'], ['clone', Stamp, '복제 도장 (S)'], ['text', Type, '글자 (T)'], ['rect', Square, '사각형'], ['ellipse', Circle, '원'], ['pick', Pipette, '색 뽑기 (I)']],
};
const KEYS = { vector: { v: 'select', p: 'pen', b: 'brush', l: 'line', m: 'rect', o: 'ellipse', t: 'text', i: 'pick' }, photo: { v: 'select', c: 'crop', m: 'marquee', l: 'lasso', w: 'wand', b: 'brush', e: 'eraser', s: 'clone', t: 'text', i: 'pick' } };
const HINT = {
  pen: '누르면 꼭짓점, 누른 채 끌면 곡선. 첫 점을 다시 누르면 닫히고 Enter 로 끝냅니다', wand: '비슷한 색을 한 번에 고릅니다. Shift 로 더합니다', marquee: 'Shift 를 누르면 선택을 더합니다', lasso: 'Shift 를 누르면 선택을 더합니다',
  clone: '먼저 깨끗한 곳을 누르고, 고칠 곳을 문지르세요. Alt+누르기로 원본 위치를 바꿉니다', eraser: '고른 사진 레이어를 지웁니다', crop: '남길 곳을 끌어서 정하고 적용하세요', text: '글자를 넣을 곳을 누르세요',
};
const FONTS = [['Pretendard, "Noto Sans KR", sans-serif', '기본 고딕'], ['"Nanum Myeongjo", "Noto Serif KR", serif', '명조'], ['Arial, sans-serif', 'Arial'], ['Georgia, serif', 'Georgia'], ['"Courier New", monospace', '고정폭']];
const SIZES = [['1080x1080', '정사각 1080'], ['1080x1350', '피드 4:5'], ['1080x1920', '세로 9:16'], ['1920x1080', '가로 16:9'], ['2480x3508', 'A4 300dpi']];
const ACCEPT = /\.(png|jpe?g|webp|gif|bmp|avif|svg|psd|pdf|ai)$/i;
const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : '#000000');

export default function DesignEditor({ mode, user }) {
  const photo = mode === 'photo';
  const el = useRef(null); const box = useRef(null); const eng = useRef(null); const openRef = useRef(null); const addRef = useRef(null);
  const [, tick] = useState(0); const [title, setTitle] = useState(photo ? '새 사진 작업' : '새 일러스트'); const [prev, setPrev] = useState(null);
  const [dialog, setDialog] = useState(''); const [busy, setBusy] = useState(''); const [grad, setGrad] = useState(['#3b82f6', '#a855f7']); const [out, setOut] = useState({ type: 'png', scale: 1 });
  const { toast } = useToast();
  const say = useCallback((t, bad) => { if (t) toast({ title: t, variant: bad ? 'destructive' : undefined }); }, [toast]);

  useEffect(() => {
    const node = document.createElement('canvas'); el.current.appendChild(node); let live = true;
    const e = new DesignEngine(node, { width: 1080, height: 1080, bg: '#ffffff', onChange: () => { if (live) tick((n) => n + 1); } });
    e.say = say; eng.current = e; e.fit(box.current.clientWidth, box.current.clientHeight);
    return () => { live = false; eng.current = null; const wrap = node.parentElement; e.dispose().finally(() => { wrap?.remove(); node.remove(); }); };
  }, []);
  const e = eng.current;
  useLeaveGuard(!!e?.dirty, { message: '저장하지 않은 작업이 있습니다. 떠나면 사라집니다. 떠날까요?' });

  const run = async (label, fn) => { setBusy(label); try { say(await fn()); } catch (x) { say(x.message || '처리하지 못했습니다', true); } setBusy(''); };
  const fit = () => eng.current.fit(box.current.clientWidth, box.current.clientHeight);
  const openFile = (file) => run('여는 중', async () => {
    const x = eng.current; if (x.dirty && !window.confirm('지금 작업을 닫고 새 파일을 열까요? 저장하지 않은 내용은 사라집니다.')) return '';
    if (/\.json$/i.test(file.name)) { const p = JSON.parse(await file.text()); await x.openProject(p); setTitle(p.title || file.name); setPrev(null); fit(); return ''; }
    if (!ACCEPT.test(file.name)) throw new Error('지원하지 않는 파일입니다');
    x.lock = true; x.c.remove(...x.c.getObjects()); x.lock = false; x.mask = null;
    const msg = await x.importFile(file, { asDoc: true }); setTitle(file.name.replace(/\.[^.]+$/, '')); setPrev(null); fit(); return msg;
  });
  const place = async (file) => eng.current.importFile(file);
  const output = async () => {
    const x = eng.current; const { type, scale } = out; const name = `${safeName(title)}.${type}`;
    if (type === 'svg') return { blob: await x.svg(), name }; if (type === 'psd') return { blob: await x.psd(), name };
    return { blob: await x.exportBlob(type, scale), name };
  };
  const work = async () => ({ blob: await eng.current.project({ title, mode }), thumb: thumbOf(eng.current.render(Math.min(1, 320 / Math.max(eng.current.w, eng.current.h)))) });

  useEffect(() => {
    const onKey = (ev) => {
      const x = eng.current; if (!x || /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName) || x.active?.isEditing || document.querySelector('[role=dialog]')) return;
      const k = ev.key.toLowerCase(); const cmd = ev.ctrlKey || ev.metaKey;
      const done = () => ev.preventDefault();
      if (cmd) {
        if (k === 'z') { done(); if (ev.shiftKey) x.redo(); else x.undo(); } else if (k === 'y') { done(); x.redo(); } else if (k === 'd' || k === 'j') { done(); if (x.mask) x.setMask(null); else x.duplicate(); } else if (k === 'g') { done(); if (ev.shiftKey) x.ungroup(); else x.group(); }
        return;
      }
      if (k === 'escape') { if (x.pen) x.cancelPen(); else { x.setMask(null); x.setTool('select'); } } else if (k === 'enter') { if (x.pen) x.finishPen(false); else x.applyCrop(); } else if (k === 'delete' || k === 'backspace') { done(); if (x.mask) x.maskOp('delete').then((m) => say(m, true)); else x.remove(); } else if (k.startsWith('arrow') && x.active) {
        done(); const d = ev.shiftKey ? 10 : 1; const o = x.active; o.set({ left: o.left + (k === 'arrowright' ? d : k === 'arrowleft' ? -d : 0), top: o.top + (k === 'arrowdown' ? d : k === 'arrowup' ? -d : 0) }); o.setCoords(); x.c.requestRenderAll(); x.commit();
      } else if (KEYS[mode][k]) { done(); x.setTool(KEYS[mode][k]); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [mode, say]);

  const o = e?.active; const list = e ? [...e.c.getObjects()].reverse() : []; const isText = o?.type === 'i-text' || o?.type === 'textbox'; const isImg = o?.type === 'image'; const many = o?.type === 'activeselection';
  const shape = o && !isImg && !many; const adj = isImg ? adjustOf(o) : {}; const painting = ['brush', 'eraser', 'clone'].includes(e?.tool);
  const fillOf = (x) => { const q = x?.type === 'group' ? x.getObjects()[0] : x; return typeof q?.fill === 'string' ? q.fill : ''; };
  const setFill = (v) => { e.style.fill = v; if (o && !isImg) e.set({ fill: v || null }); else tick((n) => n + 1); };
  const setStroke = (p) => { Object.assign(e.style, p); if (o && !isImg) e.set({ stroke: e.style.strokeWidth ? e.style.stroke : null, strokeWidth: e.style.strokeWidth }); else tick((n) => n + 1); };
  const pf = (op) => run('도형 계산 중', async () => { const m = await e.pathfinder(op); if (m) throw new Error(m); });
  const icon = (I, label, fn, off) => <button key={label} type="button" title={label} aria-label={label} disabled={off} onClick={fn} className="flex h-8 w-8 items-center justify-center rounded-md border hover:bg-muted disabled:opacity-40"><I className="h-4 w-4" /></button>;

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-2">
        <Input aria-label="작업 이름" value={title} onChange={(x) => setTitle(x.target.value)} className="h-8 w-44 text-label" />
        <input ref={openRef} type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.svg,.psd,.pdf,.ai,.json" hidden onChange={(x) => { const f = x.target.files[0]; x.target.value = ''; if (f) openFile(f); }} />
        <input ref={addRef} type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.svg,.psd,.pdf,.ai" hidden multiple onChange={(x) => { const fs = [...x.target.files]; x.target.value = ''; if (fs.length) run('넣는 중', async () => { let m; for (const f of fs) m = await place(f); return m; }); }} />
        <FileMenu label="파일" items={[['파일 열기', () => openRef.current.click()], ['이지스에 저장한 작업 열기', () => setDialog('open')], ['그림 넣기 (새 레이어)', () => addRef.current.click()], ['업무 카드 파일 넣기', () => setDialog('import')], null, ['이지스에 저장', () => setDialog('save')], ['작업 파일 내려받기', () => run('저장 중', async () => { download((await work()).blob, `${safeName(title)}.artcraft.json`); })]]} />
        {icon(Undo2, '되돌리기 (Ctrl+Z)', () => e.undo(), !e || e.past.length < 2)}{icon(Redo2, '다시 하기', () => e.redo(), !e?.future.length)}
        <span className="mx-1 h-5 w-px bg-border" />
        {icon(ZoomOut, '축소', () => e.zoom(e.z / 1.25))}<span className="w-10 text-center text-caption tabular-nums">{Math.round((e?.z || 1) * 100)}%</span>{icon(ZoomIn, '확대', () => e.zoom(e.z * 1.25))}{icon(Maximize, '화면에 맞추기', fit)}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {busy && <span role="status" className="flex items-center gap-1 text-caption text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{busy}</span>}
          <select aria-label="내보낼 형식" className={inputClass} value={out.type} onChange={(x) => setOut({ ...out, type: x.target.value })}>{[['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP'], ['svg', 'SVG'], ['psd', 'PSD'], ['pdf', 'PDF']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {!['svg', 'psd', 'pdf'].includes(out.type) && <select aria-label="내보낼 크기" className={inputClass} value={out.scale} onChange={(x) => setOut({ ...out, scale: Number(x.target.value) })}>{[0.5, 1, 2, 3].filter((s) => s <= 1 || Math.max(e?.w || 0, e?.h || 0) * s <= 8000).map((s) => <option key={s} value={s}>{s}배</option>)}</select>}
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setDialog('card')}>카드에 붙이기</Button>
          <Button size="sm" disabled={!!busy} onClick={() => run('내보내는 중', async () => { const r = await output(); download(r.blob, r.name); })}>내보내기</Button>
        </div>
      </div>
      <div className="flex flex-col lg:h-[calc(100vh-15rem)] lg:min-h-[520px] lg:flex-row">
        <div className="flex flex-wrap gap-1 border-b p-2 lg:w-[52px] lg:flex-col lg:flex-nowrap lg:border-b-0 lg:border-r" role="toolbar" aria-label="도구">
          {TOOLS[mode].map(([k, I, l]) => <Tool key={k} icon={I} label={l} on={e?.tool === k} onClick={() => e.setTool(k)} />)}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          {e && (HINT[e.tool] || painting || e.mask || e.crop || e.tool === 'polygon') && (
            <div className="flex flex-wrap items-center gap-3 border-b bg-muted/40 px-3 py-1.5 text-caption">
              {HINT[e.tool] && <span className="text-muted-foreground">{HINT[e.tool]}</span>}
              {painting && <Range label="크기" min={1} max={300} step={1} value={e.brush.size} onChange={(v) => e.setBrush({ size: v })} />}
              {['eraser', 'clone'].includes(e.tool) && <Range label="부드러움" min={0} max={1} step={0.05} value={e.brush.soft} onChange={(v) => e.setBrush({ soft: v })} />}
              {(e.tool === 'brush' || e.mask) && <label className="flex items-center gap-1.5">색<input type="color" value={hex(e.brush.color)} onChange={(x) => e.setBrush({ color: x.target.value })} /></label>}
              {e.tool === 'wand' && <Range label="허용 범위" min={0} max={128} step={1} value={e.tolerance} onChange={(v) => { e.tolerance = v; tick((n) => n + 1); }} />}
              {e.tool === 'polygon' && <Num label="변의 수" min={3} max={24} value={e.sides} onChange={(v) => { e.sides = v; tick((n) => n + 1); }} />}
              {e.crop && <Button size="sm" className="h-7" onClick={() => { e.applyCrop(); fit(); }}>자르기 적용</Button>}
              {e.mask && <>{[['지우기', 'delete'], ['새 레이어로', 'copy'], ['색 채우기', 'fill']].map(([l, k]) => <Button key={k} size="sm" variant="outline" className="h-7" onClick={() => run('선택 영역 처리 중', async () => { const m = await e.maskOp(k); if (m) throw new Error(m); })}>{l}</Button>)}<Button size="sm" variant="outline" className="h-7" onClick={() => e.invertMask()}>선택 반전</Button><Button size="sm" variant="ghost" className="h-7" onClick={() => e.setMask(null)}>선택 해제</Button></>}
            </div>)}
          <div ref={box} data-testid="stage" className="h-[60vh] overflow-auto bg-muted/60 lg:h-auto lg:flex-1" onDragOver={(x) => x.preventDefault()} onDrop={(x) => { x.preventDefault(); const f = x.dataTransfer.files[0]; if (f) run('넣는 중', () => place(f)); }}
            onWheel={(x) => { if (x.ctrlKey || x.metaKey) e.zoom(e.z * (x.deltaY < 0 ? 1.1 : 1 / 1.1)); }}>
            <div className="flex min-h-full w-max min-w-full items-center justify-center p-4"><div ref={el} className="shadow-md" style={{ background: 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0/16px 16px' }} /></div>
          </div>
        </div>
        {e && (
          <div className="space-y-4 overflow-y-auto border-t p-3 lg:w-72 lg:border-l lg:border-t-0">
            {o ? (
              <Panel title={many ? `${e.picked.length}개 선택` : o.name || '선택한 레이어'}>
                <div className="flex flex-wrap gap-1">
                  {[[AlignStartVertical, '왼쪽 맞춤', 'left'], [AlignCenterVertical, '가로 가운데', 'center'], [AlignEndVertical, '오른쪽 맞춤', 'right'], [AlignStartHorizontal, '위 맞춤', 'top'], [AlignCenterHorizontal, '세로 가운데', 'middle'], [AlignEndHorizontal, '아래 맞춤', 'bottom']].map(([I, l, k]) => icon(I, l, () => e.align(k)))}
                  {many && e.picked.length > 2 && <>{icon(AlignHorizontalDistributeCenter, '가로 간격 같게', () => e.align('hspace'))}{icon(AlignVerticalDistributeCenter, '세로 간격 같게', () => e.align('vspace'))}</>}
                  {icon(FlipHorizontal2, '좌우 뒤집기', () => e.flip('x'))}{icon(FlipVertical2, '상하 뒤집기', () => e.flip('y'))}
                  {many && icon(Group, '묶기 (Ctrl+G)', () => e.group())}{o.type === 'group' && icon(Ungroup, '묶음 풀기', () => e.ungroup())}
                  {icon(Copy, '복제 (Ctrl+D)', () => e.duplicate())}{icon(Trash2, '삭제', () => e.remove())}
                </div>
                {!many && <div className="grid grid-cols-2 gap-2">
                  <Num label="가로" min={1} value={Math.round(o.getScaledWidth())} onChange={(v) => { o.scaleToWidth(v); o.setCoords(); e.c.requestRenderAll(); e.commit(); }} /><Num label="세로" min={1} value={Math.round(o.getScaledHeight())} onChange={(v) => { o.scaleToHeight(v); o.setCoords(); e.c.requestRenderAll(); e.commit(); }} />
                  <Num label="회전" value={Math.round(o.angle)} onChange={(v) => { o.rotate(v); o.setCoords(); e.c.requestRenderAll(); e.commit(); }} />{o.type === 'rect' && <Num label="모서리" min={0} value={Math.round(o.rx || 0)} onChange={(v) => e.set({ rx: v, ry: v })} />}
                </div>}
                <Range label="불투명도" min={0} max={1} step={0.01} value={o.opacity} onChange={(v) => e.set({ opacity: v }, false)} onEnd={() => e.commit()} />
                {!many && <label className="flex items-center justify-between gap-2 text-caption">섞기<select className={inputClass} value={o.globalCompositeOperation} onChange={(x) => e.set({ globalCompositeOperation: x.target.value })}>{BLENDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
              </Panel>) : <p className="text-caption text-muted-foreground">{photo ? '파일을 열거나 사진을 끌어다 놓으세요. PSD·PNG·JPG·PDF·AI 를 엽니다.' : '왼쪽 도구로 그리거나 SVG·AI·사진을 끌어다 놓으세요.'}</p>}
            {isText && <Panel title="글자">
              <select aria-label="글꼴" className={`${inputClass} w-full`} value={o.fontFamily} onChange={(x) => e.set({ fontFamily: x.target.value })}>{FONTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <div className="grid grid-cols-2 gap-2"><Num label="크기" min={4} value={Math.round(o.fontSize)} onChange={(v) => e.set({ fontSize: v })} /><Num label="자간" value={o.charSpacing} onChange={(v) => e.set({ charSpacing: v })} /></div>
              <div className="flex gap-1">{[['굵게', 'fontWeight', 'bold', 'normal'], ['기울임', 'fontStyle', 'italic', 'normal'], ['밑줄', 'underline', true, false]].map(([l, k, a, b]) => <Button key={k} size="sm" variant={o[k] === a ? 'default' : 'outline'} className="h-7 flex-1" onClick={() => e.set({ [k]: o[k] === a ? b : a })}>{l}</Button>)}</div>
              <select aria-label="정렬" className={`${inputClass} w-full`} value={o.textAlign} onChange={(x) => e.set({ textAlign: x.target.value })}>{[['left', '왼쪽 정렬'], ['center', '가운데 정렬'], ['right', '오른쪽 정렬']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </Panel>}
            {(!photo || shape) && !isImg && <Panel title="칠과 선">
              <div className="flex items-center gap-2 text-caption"><span className="w-8">칠</span><input type="color" aria-label="칠 색" value={hex(o && !many ? fillOf(o) : e.style.fill)} onChange={(x) => setFill(x.target.value)} /><Button size="sm" variant="ghost" className="h-7" onClick={() => setFill('')}>없음</Button></div>
              <div className="flex items-center gap-2 text-caption"><span className="w-8">선</span><input type="color" aria-label="선 색" value={hex(shape && typeof o.stroke === 'string' ? o.stroke : e.style.stroke)} onChange={(x) => setStroke({ stroke: x.target.value, strokeWidth: e.style.strokeWidth || 2 })} /><Num label="두께" min={0} value={shape ? o.strokeWidth : e.style.strokeWidth} onChange={(v) => setStroke({ strokeWidth: v })} /></div>
              {shape && <div className="flex flex-wrap items-center gap-1 text-caption">점선 {[['없음', null], ['짧게', [4, 4]], ['길게', [14, 8]]].map(([l, d]) => <Button key={l} size="sm" variant="outline" className="h-7" onClick={() => e.set({ strokeDashArray: d })}>{l}</Button>)}</div>}
              {shape && <div className="flex flex-wrap items-center gap-1 text-caption">그라데이션<input type="color" aria-label="시작 색" value={grad[0]} onChange={(x) => setGrad([x.target.value, grad[1]])} /><input type="color" aria-label="끝 색" value={grad[1]} onChange={(x) => setGrad([grad[0], x.target.value])} />{[['가로', 'linear'], ['세로', 'vertical'], ['원형', 'radial']].map(([l, k]) => <Button key={k} size="sm" variant="outline" className="h-7" onClick={() => e.gradient(k, ...grad)}>{l}</Button>)}</div>}
            </Panel>}
            {!photo && o && !isImg && !isText && <Panel title="도형 편집">
              {!many && <Button size="sm" variant={o.nodeEdit ? 'default' : 'outline'} className="w-full" onClick={() => say(e.toggleNodes(), true)}><Spline className="h-4 w-4" />{o.nodeEdit ? '점 편집 끝내기' : '점 편집'}</Button>}
              {many && <div className="grid grid-cols-2 gap-1">{[['합치기', 'unite'], ['앞쪽 빼기', 'subtract'], ['겹친 곳만', 'intersect'], ['겹친 곳 빼기', 'exclude']].map(([l, k]) => <Button key={k} size="sm" variant="outline" onClick={() => pf(k)}>{l}</Button>)}</div>}
            </Panel>}
            {isImg && <Panel title="사진 보정">
              {ADJUST.map(([k, l, min, max, def = 0]) => <Range key={k} label={l} min={min} max={max} step={0.01} value={adj[k] ?? def} onChange={(v) => e.adjust({ [k]: v }, false)} onEnd={() => e.commit()} />)}
              <div className="flex gap-1">{[['흑백', 'gray'], ['세피아', 'sepia'], ['반전', 'invert']].map(([l, k]) => <Button key={k} size="sm" variant={adj[k] ? 'default' : 'outline'} className="h-7 flex-1" onClick={() => e.adjust({ [k]: !adj[k] })}>{l}</Button>)}</div>
              <Button size="sm" variant="ghost" className="w-full" onClick={() => { o.filters = []; o.applyFilters(); e.c.requestRenderAll(); e.commit(); }}>보정 초기화</Button>
            </Panel>}
            <Panel title={`레이어 ${list.length}`}>
              {!list.length && <p className="text-caption text-muted-foreground">아직 레이어가 없습니다</p>}
              <ul className="max-h-64 space-y-1 overflow-y-auto">{list.map((l, i) => {
                const on = e.picked.includes(l); const locked = l.selectable === false;
                return <li key={l.uid || i} className={`flex items-center gap-1 rounded-md border px-1.5 py-1 ${on ? 'border-primary bg-primary/5' : ''}`}>
                  <button type="button" aria-label={l.visible ? '숨기기' : '보이기'} onClick={() => { l.visible = !l.visible; e.c.requestRenderAll(); e.commit(); }}>{l.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />}</button>
                  <button type="button" aria-label={locked ? '잠금 풀기' : '잠그기'} onClick={() => { l.set({ selectable: locked, evented: locked }); if (!locked) e.c.discardActiveObject(); e.c.requestRenderAll(); e.commit(); }}>{locked ? <Lock className="h-3.5 w-3.5 text-primary" /> : <Unlock className="h-3.5 w-3.5 text-muted-foreground" />}</button>
                  <button type="button" className="min-w-0 flex-1 truncate text-left text-caption" title="누르면 선택, 두 번 누르면 이름 바꾸기" onClick={() => { if (!locked && l.visible) { e.setTool('select'); e.c.setActiveObject(l); e.c.requestRenderAll(); tick((n) => n + 1); } }} onDoubleClick={() => { const n = window.prompt('레이어 이름', l.name); if (n?.trim()) { l.name = n.trim().slice(0, 60); e.commit(); } }}>{l.name || l.type}</button>
                  <button type="button" aria-label="위로" onClick={() => e.order('up', l)}><ChevronUp className="h-3.5 w-3.5" /></button><button type="button" aria-label="아래로" onClick={() => e.order('down', l)}><ChevronDown className="h-3.5 w-3.5" /></button>
                </li>;
              })}</ul>
            </Panel>
            <Panel title="문서">
              <select aria-label="문서 크기 고르기" className={`${inputClass} w-full`} value="" onChange={(x) => { const [w, h] = x.target.value.split('x').map(Number); e.resizeDoc(w, h); fit(); }}><option value="">크기 고르기</option>{SIZES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <div className="grid grid-cols-2 gap-2"><Num label="가로" min={8} max={8000} value={e.w} onChange={(v) => e.resizeDoc(v, e.h)} /><Num label="세로" min={8} max={8000} value={e.h} onChange={(v) => e.resizeDoc(e.w, v)} /></div>
              <div className="flex items-center gap-2 text-caption">배경<input type="color" aria-label="배경 색" value={hex(e.c.backgroundColor || '#ffffff')} onChange={(x) => e.setBg(x.target.value)} /><Button size="sm" variant="ghost" className="h-7" onClick={() => e.setBg('')}>투명</Button></div>
            </Panel>
          </div>)}
      </div>
      {dialog && <StudioFiles mode={dialog} onClose={() => setDialog('')} user={user} kinds={['vector', 'photo']} kind={mode} title={title} prev={prev} accept={ACCEPT} makeWork={work} makeOutput={output} onImport={async (f) => { say(await place(f)); }}
        onOpenWork={async (p, row) => { await eng.current.openProject(p); setTitle(row.title); setPrev(row); fit(); }} onSaved={(row) => { setPrev(row); eng.current.dirty = false; tick((n) => n + 1); }} />}
    </div>
  );
}
