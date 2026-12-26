import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, EyeOff, Loader2, Plus, ScanText, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import PartPreview from '@/components/assembly/PartPreview';
import SheetView from '@/components/assembly/SheetView';
import { thumbOf } from '@/components/assembly/thumbs';
import { locate, pickPages } from '@/lib/assembly/datasheet';
import { formFromPart, formFromRead, partFromForm } from '@/lib/assembly/partData';
import { openSheet } from '@/lib/assembly/sheetFile';
import { hideTeamPart, readSheet, saveTeamPart } from '@/lib/assembly/teamParts';
import { cadCall } from '@/lib/cad/cadClient';
import { recipeColor, recipeProblems, recipeSize } from '@/lib/cad/partRecipe';
import { errorText, signProtoFile } from '@/lib/prototypeApi';
import { useLeaveGuard } from '@/lib/useLeaveGuard';
import { DIMS, DIM_GROUPS, ELEC, MAX_PAGES, PART_KINDS, SHAPES } from '../../../base44/shared/datasheet.ts';

const EMPTY = { name: '', maker: '', part_no: '', kind: 'other', shape: 'box', dome: false, grow: false, pin_turn: false, fl_at: 'bottom', color: '', dims: {}, elec: {} };
const box = 'h-8 w-full rounded-md border bg-background px-2 text-caption';
const filled = (c) => c && c.v !== '' && c.v !== null && c.v !== undefined && Number.isFinite(Number(c.v));
const n4 = (v) => String(Math.round(v * 1e4) / 1e4);
const BOUND = { max: '최대값으로 적힘', min: '최소값으로 적힘' };

/** 값 한 줄: 숫자 칸 · 어떻게 읽었는지 · 원본 자리 보기 · 확인 */
function ValueRow({ id, def, unit, cell, need, seen, active, onLook, onValue, onOk, onChoose, onClear }) {
  const has = filled(cell), differ = cell?.state === 'differ' && !has;
  const tol = cell?.tp || cell?.tm ? (cell.tp === cell.tm ? `±${n4(cell.tp)}` : `+${n4(cell.tp || 0)}/−${n4(cell.tm || 0)}`) : '';
  const how = differ ? ['두 번 읽은 값이 다릅니다. 원본을 보고 고르세요', 'text-destructive'] : !has ? (need ? ['꼭 필요한 값입니다. 원본에서 찾아 적어 주세요', 'text-destructive'] : [def.hint || '', 'text-muted-foreground'])
    : cell.from === 'hand' ? ['직접 넣음', 'text-muted-foreground'] : cell.state === 'same' ? ['두 번 읽어 같음', 'text-success-text'] : cell.state === 'one' ? ['한 번만 읽힘', 'text-warning-text'] : cell.state === 'differ' ? ['두 값 가운데 고름', 'text-muted-foreground'] : ['', ''];
  const extra = [tol, BOUND[cell?.bound], cell?.cond, has && seen ? '쪽 글자에도 있음' : '', has && cell.from === 'read' && !cell.page ? '적힌 쪽을 모름' : ''].filter(Boolean).join(' · ');
  return (
    <div data-row={id} className={`rounded-md px-2 py-1.5 ${active ? 'bg-primary/5 ring-1 ring-primary/40' : ''}`}>
      <div className="flex items-center gap-2">
        <label htmlFor={`v-${id}`} className="min-w-0 flex-1 text-caption">{def.label}</label>
        {cell?.page ? <button type="button" onClick={onLook} className="shrink-0 rounded px-1 text-micro text-primary hover:underline">{cell.page}쪽</button> : null}
        <span className="relative w-[104px] shrink-0">
          <input id={`v-${id}`} type="number" step="any" value={cell?.v ?? ''} data-open={has && !cell.ok ? '' : undefined} onFocus={onLook} onChange={(e) => onValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onOk(true, true); } }}
            className={`h-8 w-full rounded-md border bg-background pl-2 pr-9 text-right text-caption tabular-nums ${differ || (need && !has) ? 'border-destructive' : has && !cell.ok ? 'border-warning' : ''}`} />
          <span className="pointer-events-none absolute right-2 top-2 text-micro text-muted-foreground">{unit}</span>
        </span>
        <button type="button" disabled={!has} aria-pressed={!!(has && cell.ok)} aria-label={`${def.label} 확인`} title={has && cell.ok ? '확인함' : '원본과 같으면 누르세요 (Enter)'} onClick={() => onOk(!cell.ok)}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border disabled:opacity-30 ${has && cell.ok ? 'border-success bg-success text-success-foreground' : 'text-muted-foreground hover:border-success hover:text-success-text'}`}><Check className="h-4 w-4" /></button>
        <button type="button" aria-label={`${def.label} 비우기`} title="이 값 빼기" disabled={!cell} onClick={onClear} className="flex h-8 w-5 shrink-0 items-center justify-center text-muted-foreground hover:text-destructive disabled:opacity-0"><X className="h-3.5 w-3.5" /></button>
      </div>
      {(how[0] || extra) && <p className={`mt-0.5 text-micro ${how[1]}`}>{how[0]}{extra ? <span className="text-muted-foreground">{how[0] ? ' · ' : ''}{extra}</span> : null}</p>}
      {differ && <div className="mt-1 flex flex-wrap gap-1.5">{cell.options.map((o, i) => <Button key={i} size="sm" variant="outline" onMouseEnter={() => onLook(o)} onClick={() => onChoose(o)}>{n4(o.v)} {unit}{o.page ? ` (${o.page}쪽)` : ''}</Button>)}</div>}
    </div>
  );
}
const Tag = ({ on, children, ...p }) => <button type="button" aria-pressed={on} className={`flex-1 rounded-md border px-2 py-1.5 text-caption ${on ? 'border-primary bg-primary/10 font-semibold text-primary' : 'hover:bg-secondary'}`} {...p}>{children}</button>;
const Toggle = ({ checked, onChange, children }) => <label className="flex items-start gap-2 px-2 py-1 text-caption"><input type="checkbox" className="mt-0.5 accent-primary" checked={checked} onChange={(e) => onChange(e.target.checked)} />{children}</label>;

// 데이터시트 값 확인: 왼쪽 원본 쪽, 오른쪽 AI 가 읽은 값과 3D. 직원이 확인한 치수로만 부품을 만든다
export default function SheetRoom({ project, user, file, row, startPage, onClose, onSaved, onHidden }) {
  const [sheet, setSheet] = useState(null), [error, setError] = useState(''), [texts, setTexts] = useState(null);
  const [page, setPage] = useState(startPage || row?.source?.page || 1), [pages, setPages] = useState([]), [tags, setTags] = useState({}), [sure, setSure] = useState(true);
  const [query, setQuery] = useState(row?.part_no || ''), [reading, setReading] = useState(false), [read, setRead] = useState(null), [readError, setReadError] = useState('');
  const [form, setForm] = useState(() => (row ? formFromPart(row) : EMPTY)), [shown, setShown] = useState(() => new Set()), [look, setLook] = useState(null), [seen, setSeen] = useState({});
  const [mesh, setMesh] = useState(null), [shapeError, setShapeError] = useState(''), [saving, setSaving] = useState(false), [touched, setTouched] = useState(false);
  const list = useRef(null), alive = useRef(true), panel = useRef(null);
  useEffect(() => { alive.current = true; panel.current?.focus(); return () => { alive.current = false; }; }, []);
  useLeaveGuard(touched && !saving, { message: '확인하던 부품 값이 저장되지 않았습니다. 떠날까요?' });

  // ── 원본 열기: 쪽 글자를 훑어 치수·전기 쪽을 고른다
  useEffect(() => {
    if (!file) return undefined;
    let on = true, opened = null;
    setSheet(null); setError(''); setTexts(null);
    (async () => {
      const doc = await openSheet(await signProtoFile(file.project_id || project.id, file.id), file.name);
      if (!on) { doc.close(); return; }
      opened = doc; setSheet(doc);
      const all = [];
      for (let i = 1; i <= Math.min(doc.count, 400) && on; i++) all.push(await doc.textOf(i));
      if (on) setTexts(all);
    })().catch((e) => { console.error('SheetRoom', e); if (on) setError(errorText(e)); });
    return () => { on = false; opened?.close(); };
  }, [file?.id]);
  const suggest = useCallback((q) => {
    if (!texts || !sheet) return;
    const r = sheet.kind === 'image' ? { pages: [1], tags: {}, sure: true } : pickPages(texts, { query: q, max: MAX_PAGES });
    setPages(r.pages); setTags(r.tags); setSure(r.sure);
    return r;
  }, [texts, sheet]);
  useEffect(() => {
    const r = suggest(query);
    if (r && !startPage && !row?.source?.page) { const dim = Object.entries(r.tags).find(([, t]) => t.includes('치수')); if (dim) setPage(Number(dim[0])); }
  }, [suggest]);

  // ── AI 로 읽기
  const run = async (q = query) => {
    let use = pages;
    if (q !== query) { setQuery(q); use = suggest(q)?.pages || pages; }
    if (!use.length || reading) return;
    setReading(true); setReadError('');
    try {
      const shots = await Promise.all(use.map(async (n) => ({ n, image: await sheet.jpegOf(n), text: (texts?.[n - 1] || '').slice(0, 4000) })));
      const r = await readSheet({ projectId: project.id, pages: shots, query: q.trim() });
      if (!alive.current) return;
      setRead(r); setForm((f) => formFromRead(r, f)); setTouched(true); setShown(new Set());
      const at = r.dims.l || r.dims.d || r.dims.h || Object.values(r.dims)[0];
      if (at?.options[0].page) setPage(at.options[0].page);
      if (!Object.keys(r.dims).length) setReadError('이 쪽들에서 치수를 찾지 못했습니다. 치수 도면이 있는 쪽을 골라 다시 읽거나, 직접 적어 주세요.');
    } catch (e) { console.error('datasheetRead', e); if (alive.current) setReadError(errorText(e)); }
    if (alive.current) setReading(false);
  };

  // ── 값 고치기·확인
  const change = (part) => { setTouched(true); setForm((f) => ({ ...f, ...part })); };
  const setCell = (kind, key, make) => { setTouched(true); setForm((f) => { const all = { ...f[kind] }, next = make(all[key]); if (next) all[key] = next; else delete all[key]; return { ...f, [kind]: all }; }); };
  const typed = (kind, key, v) => setCell(kind, key, (c) => ({ ...c, v: v === '' ? '' : Number(v), ok: v !== '', from: 'hand', state: c?.state === 'differ' ? 'differ' : undefined, bound: undefined, tp: undefined, tm: undefined, page: c?.page || page }));
  const choose = (kind, key, o) => setCell(kind, key, (c) => ({ ...o, ok: true, from: 'read', state: c.state }));
  const okay = (kind, key, ok, next) => {
    const cur = form[kind][key];
    if (filled(cur)) setCell(kind, key, (c) => ({ ...c, ok }));
    if (next) { const all = [...list.current.querySelectorAll('input[data-open]')], at = all.findIndex((x) => x.id === `v-${kind}-${key}`); (all[at + 1] || all.find((x) => x.id !== `v-${kind}-${key}`))?.focus(); }
  };
  const lookAt = (kind, key, cell) => { setLook({ id: `${kind}-${key}`, v: filled(cell) ? Number(cell.v) : null, page: cell?.page || null, quote: cell?.quote || '' }); if (cell?.page) setPage(cell.page); };

  // 읽은 숫자가 그 쪽 글자에도 있는지, 있으면 어디인지
  useEffect(() => {
    if (!sheet) return undefined;
    let on = true;
    (async () => {
      const out = {};
      for (const kind of ['dims', 'elec']) for (const [k, c] of Object.entries(form[kind])) if (filled(c) && c.page && c.from === 'read') out[`${kind}-${k}`] = locate(await sheet.itemsOf(c.page), Number(c.v), c.quote).length > 0;
      if (on) setSeen(out);
    })();
    return () => { on = false; };
  }, [sheet, form.dims, form.elec]);
  const [marks, setMarks] = useState([]);
  useEffect(() => {
    let on = true;
    if (!sheet || !look || look.v === null || look.page !== page) { setMarks([]); return undefined; }
    sheet.itemsOf(page).then((items) => { if (on) setMarks(locate(items, look.v, look.quote)); });
    return () => { on = false; };
  }, [sheet, look, page]);

  // ── 3D 미리 보기: 확인 전 값으로도 모양을 먼저 보여 준다
  const { part, problems } = useMemo(() => partFromForm(form, { source: file ? { project_id: file.project_id || project.id, file_id: file.id, name: file.name, page: form.dims.l?.page || form.dims.d?.page || form.dims.h?.page || page } : row?.source || null }), [form, file, project.id, row]);
  const recipe = part.recipe, sig = JSON.stringify(recipe), shapeBad = useMemo(() => recipeProblems(recipe), [sig]);
  useEffect(() => {
    if (shapeBad.length) { setMesh(null); setShapeError(''); return undefined; }
    let on = true;
    const t = setTimeout(() => { cadCall('partMesh', { recipe }).then((m) => { if (on) { setMesh(m); setShapeError(''); } }).catch((e) => { if (on) { setMesh(null); setShapeError(errorText(e)); } }); }, 200);
    return () => { on = false; clearTimeout(t); };
  }, [sig]);

  const save = async () => {
    if (problems.length || !mesh || saving) return;
    setSaving(true);
    try { const saved = await saveTeamPart({ row, tenantId: project.tenant_id, part, thumb: thumbOf(mesh, recipeColor(recipe)), user }); onSaved(saved, { edited: !!row }); } catch (e) { toast({ title: '부품을 저장하지 못했습니다', description: errorText(e), variant: 'destructive' }); setSaving(false); }
  };
  const close = () => { if (!touched || window.confirm('확인하던 값이 저장되지 않았습니다. 닫을까요?')) onClose(); };
  const hide = async () => { if (!window.confirm(`‘${row.name}’을 부품함에서 숨길까요? 이미 조립에 넣은 것은 그대로 남습니다.`)) return; try { await hideTeamPart(row, user); onHidden(row); } catch (e) { toast({ title: '숨기지 못했습니다', description: errorText(e), variant: 'destructive' }); } };

  const need = new Set([...SHAPES[form.shape].need, ...shapeBad.filter((p) => !SHAPES[form.shape].need.some((k) => p.keys.includes(k))).flatMap((p) => p.keys)]);
  const groups = Object.keys(DIM_GROUPS).filter((g) => g !== 'comp' || form.shape === 'board' || filled(form.dims.comp_bot));
  const rowsOf = (g) => DIMS.filter((d) => d.group === g && (g !== 'body' || SHAPES[form.shape].need.includes(d.key)));
  const open = (g) => g === 'body' || shown.has(g) || rowsOf(g).some((d) => form.dims[d.key]);
  const same = Object.entries(form.dims).filter(([, c]) => filled(c) && !c.ok && c.state === 'same'), waiting = Object.values(form.dims).filter((c) => !c.ok && (filled(c) || c.state === 'differ')).length;
  const unsure = Object.values(form.elec).filter((c) => !c.ok).length, models = read?.models?.length > 1 ? read.models : [];
  const first = problems.find((p) => !p.open) || problems[0], size = shapeBad.length ? null : recipeSize(recipe);
  const drop = (g) => { setTouched(true); setShown((s) => { const n = new Set(s); n.delete(g); return n; }); setForm((f) => ({ ...f, dims: Object.fromEntries(Object.entries(f.dims).filter(([k]) => !DIMS.some((d) => d.key === k && d.group === g))) })); };
  const line = (kind, d, unit) => { const c = form[kind][d.key], id = `${kind}-${d.key}`; return <ValueRow key={d.key} id={id} def={d} unit={unit} cell={c} need={kind === 'dims' && need.has(d.key) && (touched || !!row)} seen={seen[id]} active={look?.id === id} onLook={(o) => lookAt(kind, d.key, o?.v !== undefined ? o : c)} onValue={(v) => typed(kind, d.key, v)} onOk={(ok, next) => okay(kind, d.key, ok, next)} onChoose={(o) => choose(kind, d.key, o)} onClear={() => setCell(kind, d.key, () => null)} />; };

  return (
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label="데이터시트로 부품 만들기" className="absolute inset-0 z-30 flex flex-col bg-background outline-none" onDragOver={(e) => e.stopPropagation()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); }}>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-card px-2">
        <Button size="icon" variant="ghost" aria-label="닫기" onClick={close}><X className="h-4 w-4" /></Button>
        <div className="min-w-0"><h2 className="truncate text-label font-semibold">{row ? `${row.name} 값 고치기` : '데이터시트로 부품 만들기'}</h2><p className="max-w-[320px] truncate text-micro text-muted-foreground">{file?.name || '데이터시트 없음'}</p></div>
        <div className="ml-auto flex items-center gap-2">
          {row && <Button size="sm" variant="ghost" onClick={hide}><EyeOff className="h-4 w-4" />부품함에서 숨기기</Button>}
          {sheet && <>
            <input value={query} onChange={(e) => setQuery(e.target.value)} onBlur={() => suggest(query)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} placeholder="품번 (여러 제품이 든 문서일 때)" aria-label="읽을 품번" className={`${box} w-60`} />
            <Button size="sm" variant={read || row ? 'outline' : 'default'} disabled={reading || !texts || !pages.length} onClick={() => run()}>{reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanText className="h-4 w-4" />}{reading ? '읽는 중' : `${read || row ? '다시 읽기' : 'AI로 값 읽기'} (${pages.length}쪽)`}</Button>
          </>}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <section aria-label="데이터시트 원본" className="flex min-w-0 flex-1 flex-col">
          {error || !file ? <p role={error ? 'alert' : undefined} className="m-auto max-w-sm p-6 text-center text-body text-muted-foreground">{error ? `데이터시트를 열지 못했습니다. ${error}` : '연결된 데이터시트가 없습니다.'}<span className="mt-1 block text-caption">오른쪽에 값을 직접 적어 부품을 만들 수 있습니다.</span></p>
            : !sheet ? <p role="status" className="m-auto flex items-center gap-2 text-caption text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />데이터시트 여는 중</p> : <>
              <div className="flex min-h-[38px] flex-wrap items-center gap-1.5 border-b bg-card px-3 py-1.5 text-micro">
                {!texts ? <span role="status" className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />{sheet.count}쪽에서 치수 도면을 찾는 중</span> : <>
                  <span className={sure ? 'text-muted-foreground' : 'text-warning-text'}>{sure ? 'AI에게 보일 쪽' : '치수 도면이 있는 쪽을 찾지 못했습니다. 넘겨 보며 더해 주세요'}</span>
                  {pages.map((n) => (
                    <span key={n} className={`flex items-center rounded-full border ${n === page ? 'border-primary bg-primary/10 text-primary' : ''}`}>
                      <button type="button" onClick={() => { setLook(null); setPage(n); }} className="py-0.5 pl-2">{n}쪽{tags[n] ? ` ${tags[n].join('·')}` : ''}</button>
                      <button type="button" aria-label={`${n}쪽 빼기`} onClick={() => setPages((l) => l.filter((x) => x !== n))} className="px-1.5 py-0.5 text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></button>
                    </span>
                  ))}
                  {!pages.includes(page) && <button type="button" disabled={pages.length >= MAX_PAGES} onClick={() => setPages((l) => [...l, page].sort((a, b) => a - b))} className="flex items-center gap-1 rounded-full border border-dashed px-2 py-0.5 text-primary disabled:text-muted-foreground"><Plus className="h-3 w-3" />{pages.length >= MAX_PAGES ? `${MAX_PAGES}쪽까지 고를 수 있습니다` : `지금 ${page}쪽 더하기`}</button>}
                </>}
              </div>
              <SheetView sheet={sheet} page={page} onPage={(n) => { setLook(null); setPage(n); }} marks={marks}>
                {look?.v !== null && look?.page === page && <p className="ml-auto text-micro text-muted-foreground">{marks.length ? `${n4(look.v)}: 노란 표시 ${marks.length}군데` : `${n4(look.v)}: 그림 속 숫자라 표시하지 못합니다. 도면에서 눈으로 찾아 주세요`}</p>}
              </SheetView>
            </>}
        </section>

        <aside className="flex w-[420px] shrink-0 flex-col border-l bg-card">
          <div className="relative h-52 shrink-0 border-b bg-gradient-to-b from-secondary to-card">
            <PartPreview mesh={mesh} color={recipeColor(recipe)} className="h-full w-full" />
            {!mesh && <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-caption text-muted-foreground">{shapeError || (Object.keys(form.dims).length ? shapeBad[0]?.text || '모양 만드는 중' : '치수를 넣으면 여기에 부품 모양이 나옵니다')}</p>}
            {size && mesh && <p className="absolute bottom-2 left-3 text-caption font-medium tabular-nums">{size.map(n4).join(' × ')} mm</p>}
            {reading && <p role="status" className="absolute inset-x-0 top-2 mx-auto flex w-fit items-center gap-2 rounded-full bg-foreground px-3 py-1.5 text-caption text-background"><Loader2 className="h-3.5 w-3.5 animate-spin" />두 번 따로 읽어 비교하는 중 (1분쯤)</p>}
          </div>
          <div ref={list} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {readError && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-caption text-destructive">{readError}</p>}
            {!!models.length && (
              <div className="rounded-md bg-warning/10 px-3 py-2">
                <p className="text-caption">이 문서에는 제품이 여러 개 있습니다. 지금 값은 <b>{form.part_no || '첫 번째 제품'}</b> 기준입니다. 다른 제품이면 고르세요. 다시 읽습니다.</p>
                <div className="mt-1.5 flex max-h-20 flex-wrap gap-1 overflow-y-auto">{models.map((m) => <button key={m} type="button" disabled={reading} onClick={() => run(m)} className={`rounded-full border bg-card px-2 py-0.5 text-micro hover:border-primary ${m === query ? 'border-primary text-primary' : ''}`}>{m}</button>)}</div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="col-span-2 text-micro text-muted-foreground">부품 이름<input value={form.name} maxLength={60} onChange={(e) => change({ name: e.target.value })} className={`${box} mt-0.5 text-foreground`} /></label>
              <label className="text-micro text-muted-foreground">제조사<input value={form.maker} maxLength={60} onChange={(e) => change({ maker: e.target.value })} className={`${box} mt-0.5 text-foreground`} /></label>
              <label className="text-micro text-muted-foreground">품번<input value={form.part_no} maxLength={60} onChange={(e) => change({ part_no: e.target.value })} className={`${box} mt-0.5 text-foreground`} /></label>
              <label className="col-span-2 text-micro text-muted-foreground">종류<select value={form.kind} onChange={(e) => change({ kind: e.target.value })} className={`${box} mt-0.5 text-foreground`}>{Object.entries(PART_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
            </div>
            <section aria-label="치수">
              <div className="flex items-center gap-2 pb-1"><h3 className="flex-1 text-label font-semibold">치수</h3>{same.length > 1 && <Button size="sm" variant="outline" onClick={() => { setTouched(true); setForm((f) => ({ ...f, dims: Object.fromEntries(Object.entries(f.dims).map(([k, c]) => [k, same.some(([x]) => x === k) ? { ...c, ok: true } : c])) })); }}><Check className="h-4 w-4" />두 번 같은 값 {same.length}개 확인</Button>}</div>
              <div className="flex gap-1.5 pb-1.5" role="group" aria-label="모양">{Object.entries(SHAPES).map(([k, s]) => <Tag key={k} on={form.shape === k} onClick={() => change({ shape: k })}>{s.label}</Tag>)}</div>
              {read && !read.shape_sure && <p className="px-2 pb-1 text-micro text-warning-text">두 번 읽은 모양이 달랐습니다. 상자, 원통, 기판 가운데 맞는 것을 골라 주세요.</p>}
              {groups.filter(open).map((g) => (
                <div key={g} className="border-t py-1 first:border-t-0">
                  <div className="flex items-center px-2 pt-1"><h4 className="flex-1 text-micro font-semibold text-muted-foreground">{DIM_GROUPS[g]}</h4>{g !== 'body' && <button type="button" onClick={() => drop(g)} className="text-micro text-muted-foreground hover:text-destructive">이 묶음 빼기</button>}</div>
                  {rowsOf(g).map((d) => line('dims', d, d.count ? '개' : 'mm'))}
                  {g === 'flange' && <div className="flex gap-1.5 px-2 py-1">{[['bottom', '아래쪽 턱'], ['top', '위쪽 턱']].map(([v, l]) => <Tag key={v} on={form.fl_at === v} onClick={() => change({ fl_at: v })}>{l}</Tag>)}</div>}
                  {g === 'pin' && <Toggle checked={form.pin_turn} onChange={(v) => change({ pin_turn: v })}>핀 줄을 90° 돌리기</Toggle>}
                </div>
              ))}
              <div className="flex flex-wrap gap-1.5 px-2 pt-1">{groups.filter((g) => !open(g)).map((g) => <button key={g} type="button" onClick={() => setShown((s) => new Set(s).add(g))} className="flex items-center gap-1 rounded-full border border-dashed px-2 py-1 text-micro text-primary hover:bg-primary/5"><Plus className="h-3 w-3" />{DIM_GROUPS[g].replace(/ \(.*\)/, '')}</button>)}</div>
              {(form.shape === 'cyl' || form.dims.top_d) && <Toggle checked={form.dome} onChange={(v) => change({ dome: v })}>위를 둥글게 (렌즈)</Toggle>}
              {Object.values(form.dims).some((c) => c.tp) && <Toggle checked={form.grow} onChange={(v) => change({ grow: v })}><span>공차를 더한 가장 큰 크기로 만들기<span className="block text-micro text-muted-foreground">빠듯한 자리에 들어가는지 볼 때 켭니다.</span></span></Toggle>}
            </section>
            <section aria-label="전기값" className="border-t pt-3">
              <h3 className="text-label font-semibold">전기값</h3>
              <p className="pb-1 text-micro text-muted-foreground">확인하지 않아도 부품은 만들 수 있고, 그 값에는 ‘확인 필요’가 붙습니다.</p>
              {ELEC.filter((d) => form.elec[d.key]).map((d) => line('elec', d, d.unit))}
              <select value="" aria-label="전기값 더하기" onChange={(e) => { const k = e.target.value; setCell('elec', k, () => ({ v: '', ok: false, from: 'hand', page })); setTimeout(() => document.getElementById(`v-elec-${k}`)?.focus(), 30); }} className={`${box} mt-1 text-primary`}>
                <option value="">+ 전기값 더하기</option>{ELEC.filter((d) => !form.elec[d.key]).map((d) => <option key={d.key} value={d.key}>{d.label} ({d.unit})</option>)}
              </select>
            </section>
            {read?.notes && <p className="rounded-md bg-secondary px-3 py-2 text-caption text-muted-foreground">AI 메모: {read.notes}</p>}
          </div>
          <footer className="shrink-0 space-y-1.5 border-t px-3 py-2.5">
            <p role="status" className={`text-caption ${first ? 'text-warning-text' : 'text-success-text'}`}>{first ? first.text : `치수를 모두 확인했습니다${unsure ? ` · 전기값 ${unsure}개는 확인 필요로 남습니다` : ''}`}{first && !first.open && waiting ? ` · 확인할 치수 ${waiting}개` : ''}</p>
            <Button className="w-full" disabled={!!problems.length || !mesh || saving} onClick={save}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}{row ? '고친 값으로 저장' : '부품함에 넣고 조립하기'}</Button>
          </footer>
        </aside>
      </div>
    </div>
  );
}
