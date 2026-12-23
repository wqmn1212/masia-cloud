import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Wand2, ImagePlus, PenLine, Sparkles, Loader2, X, AlertTriangle, Ruler, Info, Save, RotateCcw, ListChecks, CheckCircle2, FileText } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { errorText, uploadProtoFile, addProtoFiles, protoKeys } from '@/lib/prototypeApi';
import { TEMPLATES, PROGRAM_LABEL } from '@/lib/cad/catalog';
import { cadCall } from '@/lib/cad/cadClient';
import { designFrom, moldDesignOf, checkProgram, imageInput, BASIS_LABEL, QUICK_TEMPLATE_KEYS } from '@/lib/quickCad';
import { programFromThreeView } from '@/lib/cad/fromThreeView';
import ProjectSelect from '@/components/prototype/ProjectSelect';
import SketchPad from '@/components/quickcad/SketchPad';
import DimOverlay from '@/components/quickcad/DimOverlay';
import MoldDesignStep from '@/components/prototype/develop/MoldDesignStep';
import ShapePicker from '@/components/quickcad/ShapePicker';
import { shapeDesign } from '@/lib/cad/shapeLibrary';
import ThreeViewDrawing from '@/components/quickcad/ThreeViewDrawing';

const MAX_IMAGES = 4;
const EXAMPLES = ['길이 100, 폭 60, 두께 22 mm 충전식 손난로. 위·아래 케이스, 윗면 버튼 1개, 끝에 USB-C', '지름 90, 높이 160 원통형 가습기. 윗뚜껑에 분무구, 앞에 버튼 2개', '폭 120 깊이 80 높이 35 둥근 사각 블루투스 스피커, 윗면 버튼 3개'];
const stamp = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };

// 바로 설계 탭: 3D 설계(사진·손그림·문장 → STEP) / 3면도 도면(채팅 → DXF)
// 한 번 연 탭은 숨기기만 한다 — 3면도에서 3D 로 넘겼다가 돌아와 고치고 다시 넘겨도 작업이 그대로 남게
export default function QuickCad() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'three-view' ? 'three-view' : '3d';
  const tabs = [['3d', '3D 설계 (STEP)'], ['three-view', '3면도 도면 (DXF)']];
  const [seen, setSeen] = useState([tab]);
  useEffect(() => { setSeen((v) => (v.includes(tab) ? v : [...v, tab])); }, [tab]);
  const [handoff, setHandoff] = useState(null); // 3면도에서 넘어온 형상
  const [openId] = useState(() => (tab === 'three-view' ? params.get('drawing') || '' : ''));
  const [startProject] = useState(() => params.get('project') || '');
  const show = (k) => setParams(k === '3d' ? {} : { tab: k }, { replace: true });
  const send3D = (from) => { setHandoff({ ...from, at: Date.now() }); show('3d'); window.scrollTo({ top: 0 }); };
  return (
    <div className="mx-auto max-w-[1500px] space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="도면·3D 만들기 종류">
        {tabs.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => show(k)}
            className={`rounded-full border px-4 py-1.5 text-label ${tab === k ? 'border-foreground bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}>{l}</button>
        ))}
      </div>
      {seen.includes('3d') && <div className={tab === '3d' ? '' : 'hidden'}><QuickCad3D handoff={handoff} startProject={startProject} onThreeView={() => show('three-view')} /></div>}
      {seen.includes('three-view') && (
        <div className={tab === 'three-view' ? 'space-y-4' : 'hidden'}>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">3면도 도면</h1>
            <p className="text-caption text-muted-foreground">채팅으로 치수를 정리하면 정면도 · 평면도 · 측면도를 만들어 코드로 검사하고, AutoCAD 에서 여는 DXF 로 저장합니다. 정리한 치수는 그대로 3D 설계로 넘길 수 있습니다</p>
          </div>
          <ThreeViewDrawing onSend3D={send3D} openId={openId} />
        </div>
      )}
    </div>
  );
}

// 바로 설계 (미팅용): 사진·손그림·문장 → AI 가 형태·치수를 잡고 → 사진 위 치수선으로 잰 값 확인 → 3D·STEP·금형 점검 → 새 시제품으로 저장하거나 있는 시제품에 붙이기
// handoff: 3면도에서 넘어온 형상. 사진 분석 없이 바로 3단계(3D·STEP·금형 점검)로 간다
function QuickCad3D({ handoff, startProject = '', onThreeView }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [images, setImages] = useState([]);
  const [text, setText] = useState('');
  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [tpl, setTpl] = useState(null);
  const [measured, setMeasured] = useState({});
  const [applied, setApplied] = useState({ measured: {}, n: 0 });
  const [activeDim, setActiveDim] = useState(null);
  const [showImg, setShowImg] = useState(0);
  const [dev, setDev] = useState(null);
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState(startProject); // 비어 있으면 새 시제품
  const fileRef = useRef(null);
  const inputs = useRef({});

  const addFiles = async (files) => {
    const list = [...files].filter((f) => /^image\/(png|jpe?g|webp)$/.test(f.type)).slice(0, MAX_IMAGES - images.length);
    if (!list.length) { toast({ title: 'PNG · JPG · WebP 사진만 넣을 수 있습니다 (최대 4장)', variant: 'destructive' }); return; }
    try { const got = await Promise.all(list.map((f) => imageInput(f))); setImages((v) => [...v, ...got].slice(0, MAX_IMAGES)); }
    catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
  };

  const checked = useMemo(() => checkProgram(result), [result]);
  const design = useMemo(() => {
    if (!result || !tpl) return null;
    if (tpl === 'program' && !checked.program) return null;
    return designFrom(result, tpl, applied.measured, checked.program);
  }, [result, tpl, applied, checked]);

  const startDesign = (d, label) => setDev({ mold_design: moldDesignOf(d, label) });
  const analyze = async () => {
    setBusy('analyze'); setError('');
    try {
      const res = (await base44.functions.invoke('quickCad', { action: 'analyze', text, uploads: images.map(({ name, type, data }) => ({ name, type, data })) })).data;
      const r = res.result;
      const prog = checkProgram(r);
      const first = r.template === 'program' && !prog.program ? 'box' : r.template;
      setResult(r); setTpl(first); setMeasured({}); setApplied({ measured: {}, n: 0 }); setActiveDim(r.dims[0]?.key || null);
      setShowImg(Math.max(0, r.dims.find((d) => d.image_index >= 0)?.image_index ?? 0));
      setTitle(r.title);
      startDesign(designFrom(r, first, {}, prog.program), r.title);
      if (r.template === 'program' && !prog.program) toast({ title: '형상 프로그램을 쓸 수 없어 사각 하우징으로 시작합니다', description: prog.errors.slice(0, 2).join(' / '), variant: 'destructive' });
    } catch (e) {
      const status = e?.response?.status;
      setError(status === 504 || (!status && !e?.response) ? '분석 시간이 길어 응답이 끊겼습니다. 사진 수를 줄이거나 다시 눌러 주세요.' : errorText(e));
    }
    setBusy('');
  };

  // 잰 치수 적용 / 형태 바꾸기 → 3D 를 새로 만든다 (MoldDesignStep 은 key 가 바뀌면 처음부터 다시 그린다)
  const apply = (nextTpl = tpl, nextMeasured = measured) => {
    const d = designFrom(result, nextTpl, nextMeasured, checked.program);
    setTpl(nextTpl); setApplied({ measured: nextMeasured, n: applied.n + 1 });
    startDesign(d, title || result.title);
    if (d.clamped.length) toast({ title: `범위를 벗어난 치수 ${d.clamped.length}개를 범위 안으로 맞췄습니다`, description: d.clamped.join(', ') });
  };

  // 3면도에서 넘어온 치수로 시작
  useEffect(() => {
    if (!handoff) return;
    try {
      const c = programFromThreeView(handoff.brief);
      const name = handoff.drawing.title || c.title;
      const r = { title: name, template: 'program', program: c.program, dims: [], features: [], unknowns: [], summary: '', scale_basis: 'WRITTEN', scale_note: '3면도 치수표', confidence: 1, threeView: { ...handoff.drawing, notes: c.notes, carried: c.carried } };
      setImages([]); setError(''); setResult(r); setTpl('program'); setMeasured({}); setTitle(name); setProjectId(handoff.projectId || startProject);
      setApplied((v) => ({ measured: {}, n: v.n + 1 }));
      setDev({ mold_design: { ...moldDesignOf({ template: 'program', params: c.params, program: c.program }, name), three_view: { drawing_id: handoff.drawing.id, title: name, rev: handoff.drawing.rev, notes: c.notes } } });
    } catch (e) { setResult(null); setDev(null); setError(errorText(e)); }
  }, [handoff]); // eslint-disable-line react-hooks/exhaustive-deps

  // 모양 고르기: AI 분석 없이 정해진 모양으로 시작
  const pickShape = (key, material) => {
    const c = shapeDesign(key, material);
    setImages([]); setError(''); setTpl('program'); setMeasured({}); setTitle(c.title);
    setResult({ title: c.title, template: 'program', program: c.program, dims: [], features: [], unknowns: [], summary: '', scale_basis: 'WRITTEN', scale_note: '모양 고르기에서 넣은 치수', confidence: 1, picked: true });
    setApplied((v) => ({ measured: {}, n: v.n + 1 }));
    startDesign({ template: 'program', params: c.params, program: c.program }, c.title);
  };

  const change = (fn) => setDev((d) => { const patch = fn(d); return { ...d, ...patch }; });
  const reset = () => { setResult(null); setDev(null); setTpl(null); setMeasured({}); setApplied({ measured: {}, n: 0 }); setError(''); setProjectId(startProject); };

  const save = async () => {
    if (!projectId && !title.trim()) { toast({ title: '시제품 이름을 적어 주세요', variant: 'destructive' }); return; }
    setBusy('save');
    try {
      const md = dev.mold_design;
      // 지금 치수로 만들지 못한 형상은 저장하지 않는다 (엔진을 못 불러온 경우는 설계 값만이라도 저장한다)
      let step = null, stepError = null;
      try { step = await cadCall('step', {}, () => {}); } catch (e) { stepError = e; if (/먼저 형상을/.test(e?.message || '')) throw new Error('지금 치수로는 형상을 만들지 못해 저장하지 않았습니다. 위 3D 의 빨간 안내를 보고 치수를 고쳐 주세요'); }
      const res = (await base44.functions.invoke('quickCad', {
        action: 'save', title: title.trim(), project_id: projectId || null, mold_design: md,
        uploads: images.map(({ name, type, data }) => ({ name, type, data })),
        quick: { summary: result.summary, scale_basis: result.scale_basis, scale_note: result.scale_note, unknowns: result.unknowns, measured: result.dims.filter((d) => applied.measured[d.key] > 0).map((d) => ({ key: d.key, label: d.label, value: applied.measured[d.key], basis: 'MEASURED' })) },
      })).data;
      const project = res.project;
      // 지금 화면의 솔리드를 STEP 으로 같이 넣는다 (실패해도 시제품은 만들어졌다)
      try {
        if (stepError) throw stepError;
        const name = `${String(title || project.title).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40)}-${md.template}-${stamp()}.step`;
        const f = await uploadProtoFile(new File([step], name, { type: 'application/step' }), user, { category: 'MODEL3D', note: result.threeView ? `3면도 ‘${result.threeView.title}’${result.threeView.rev ? ` R${String(result.threeView.rev).padStart(2, '0')}` : ''} 에서 만든 STEP (설계 초안)` : '바로 설계에서 만든 STEP (설계 초안)' });
        await addProtoFiles(project.id, [f]);
      } catch (e) { toast({ title: 'STEP 은 저장하지 못했습니다', description: `${errorText(e)} — 워크벤치에서 다시 저장할 수 있습니다`, variant: 'destructive' }); }
      qc.invalidateQueries({ queryKey: protoKeys.list }); qc.removeQueries({ queryKey: protoKeys.project(project.id) }); // 워크벤치가 앞 설계를 잠깐이라도 열지 않게
      toast({ title: res.attached ? `'${project.title}' 시제품에 붙였습니다` : `'${project.title}' 시제품으로 저장했습니다`, description: res.replaced ? '앞 설계는 지우지 않았습니다. 3D 도면의 수정 기록에서 되돌릴 수 있습니다' : '개발 워크벤치의 3D 도면 단계에서 이어서 다듬을 수 있습니다' });
      nav(`/prototypes/${project.id}/develop?step=cad`);
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };

  const dims = (result?.dims || []).map((d, i) => ({ d, i }));
  const shownDims = dims.filter(({ d }) => d.image_index === showImg);
  const filled = Object.values(measured).filter((v) => Number(v) > 0).length;
  const pending = JSON.stringify(measured) !== JSON.stringify(applied.measured);
  const tplOptions = [...(checked.program ? [['program', `${result?.title || ''} (${PROGRAM_LABEL})`]] : []), ...QUICK_TEMPLATE_KEYS.map((k) => [k, TEMPLATES[k].label])];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10"><Wand2 className="h-5 w-5 text-primary" /></div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight">도면·3D 만들기</h1>
          <p className="text-caption text-muted-foreground">사진 · 손그림 · 문장으로 미팅 중에 3D 설계 초안을 만들고, 치수를 확인해 STEP · 금형 점검까지 바로 봅니다</p>
        </div>
        {result && <Button variant="outline" size="sm" onClick={reset} disabled={!!busy}><RotateCcw className="h-4 w-4" />처음부터</Button>}
      </div>

      {!result && <ShapePicker onPick={pickShape} disabled={!!busy} />}

      {!result && (
        <section className="space-y-4 rounded-xl border bg-card p-4">
          <p className="text-body font-bold">사진·문장으로 만들기</p>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <p className="text-label font-semibold">사진 · 손그림 <span className="font-normal text-muted-foreground">(최대 4장, 정면·옆면을 같이 넣으면 더 정확합니다)</span></p>
              <div className="flex flex-wrap gap-2">
                {images.map((im, i) => (
                  <div key={im.url.slice(-40) + i} className="relative h-28 w-28 overflow-hidden rounded-lg border bg-white">
                    <img src={im.url} alt={im.name} className="h-full w-full object-contain" />
                    <button type="button" onClick={() => setImages((v) => v.filter((_, k) => k !== i))} className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white" aria-label={`${im.name} 빼기`}><X className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
                {images.length < MAX_IMAGES && (
                  <>
                    <button type="button" onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}
                      className="flex h-28 w-28 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-caption text-muted-foreground hover:border-primary/50 hover:text-foreground">
                      <ImagePlus className="h-5 w-5" />사진 넣기
                    </button>
                    <button type="button" onClick={() => setDrawing(true)} className="flex h-28 w-28 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-caption text-muted-foreground hover:border-primary/50 hover:text-foreground">
                      <PenLine className="h-5 w-5" />손그림 그리기
                    </button>
                  </>
                )}
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" multiple capture="environment" className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
              </div>
              <p className="text-micro text-muted-foreground">크기를 맞추려면 자 · 신용카드 · 동전을 제품 옆에 두고 찍어 주세요. 없으면 아래에서 한 곳만 재서 넣으면 됩니다.</p>
            </div>
            <div className="space-y-2">
              <p className="text-label font-semibold">설명 · 아는 치수 · 요청</p>
              <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={1500} placeholder={`예: ${EXAMPLES[0]}`} aria-label="설명" />
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLES.map((ex) => <button key={ex} type="button" onClick={() => setText(ex)} className="rounded-full border px-2.5 py-1 text-micro text-muted-foreground hover:border-primary/50 hover:text-foreground">{ex.slice(0, 22)}…</button>)}
              </div>
            </div>
          </div>
          {drawing && <SketchPad onCancel={() => setDrawing(false)} onDone={(img) => { setImages((v) => [...v, img].slice(0, MAX_IMAGES)); setDrawing(false); }} />}
          {error && <p className="flex items-center gap-1.5 text-caption text-destructive"><AlertTriangle className="h-4 w-4" />{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={analyze} disabled={!!busy || (!images.length && !text.trim())}>{busy === 'analyze' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{busy === 'analyze' ? 'AI 가 형태와 치수를 잡는 중… (30초~1분)' : '3D 설계 만들기'}</Button>
            <span className="text-micro text-muted-foreground">사진은 이 분석에만 쓰고, ‘시제품으로 저장’ 할 때만 시제품 자료로 남깁니다.</span>
          </div>
        </section>
      )}

      {result?.threeView && (
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <FileText className="h-4 w-4 text-primary" />
            <p className="min-w-0 flex-1 text-body font-bold">3면도에서 넘어온 설계 <span className="ml-1 text-caption font-normal text-muted-foreground">{result.threeView.title}{result.threeView.rev ? ` R${String(result.threeView.rev).padStart(2, '0')}` : ' · 저장 전 도면'}</span></p>
            <Button variant="outline" size="sm" onClick={onThreeView}>3면도로 돌아가 고치기</Button>
          </div>
          <p className="flex items-start gap-1.5 text-caption"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success-text" /><span><b>그대로 넘어온 치수:</b> {result.threeView.carried.join(' · ')}</span></p>
          {result.threeView.notes.length > 0 && (
            <div className="rounded-lg bg-warning/10 px-3 py-2 text-caption">
              <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-3.5 w-3.5" />3면도와 달라진 점 · 확인할 것</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">{result.threeView.notes.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
        </section>
      )}

      {result && !result.threeView && !result.picked && (
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-body font-bold">2. 형태와 치수 확인 <span className="ml-1 text-caption font-normal text-muted-foreground">{result.summary}</span></p>
              <p className="text-caption text-muted-foreground">AI 판단: {result.template === 'program' ? PROGRAM_LABEL : TEMPLATES[result.template]?.label} · 확신 {Math.round(result.confidence * 100)}%{result.template_reason ? ` — ${result.template_reason}` : ''}</p>
              <p className="flex items-start gap-1.5 text-caption"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />크기 근거: <b>{BASIS_LABEL[result.scale_basis]}</b>{result.scale_note ? ` — ${result.scale_note}` : ''}</p>
            </div>
            <label className="space-y-1 text-caption">
              <span className="font-medium">형태</span>
              <select value={tpl} onChange={(e) => apply(e.target.value, measured)} disabled={!!busy} className="block h-9 min-w-[240px] rounded-md border bg-background px-2 text-label" aria-label="형태">
                {tplOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
          </div>
          {result.template === 'program' && checked.errors.length > 0 && <p className="flex items-start gap-1.5 rounded-lg bg-destructive/5 px-3 py-2 text-caption text-destructive"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />AI 가 적은 형상에 문제가 있어 템플릿으로 바꿨습니다: {checked.errors.slice(0, 3).join(' / ')}</p>}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
            <div className="space-y-2 min-w-0">
              {images.length > 1 && (
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="사진 고르기">
                  {images.map((im, i) => <button key={i} type="button" role="tab" aria-selected={showImg === i} onClick={() => setShowImg(i)} className={`rounded-full border px-3 py-1 text-caption ${showImg === i ? 'border-foreground bg-foreground text-background' : 'text-muted-foreground'}`}>{i + 1}번 {im.name.startsWith('손그림') ? '손그림' : '사진'} · 치수선 {dims.filter(({ d }) => d.image_index === i).length}</button>)}
                </div>
              )}
              {images[showImg] ? <DimOverlay image={images[showImg]} dims={shownDims} active={activeDim} values={measured} onPick={(k) => { setActiveDim(k); inputs.current[k]?.focus(); }} />
                : <div className="grid h-48 place-items-center rounded-xl border bg-secondary text-caption text-muted-foreground">사진 없이 문장으로 만들었습니다</div>}
            </div>
            <div className="space-y-3">
              <div className="rounded-xl border p-3 space-y-2">
                <p className="flex items-center gap-1.5 text-label font-semibold"><Ruler className="h-4 w-4" />치수 <span className="font-normal text-micro text-muted-foreground">한 곳만 재서 넣어도 나머지는 비율로 맞춥니다</span></p>
                {dims.length === 0 && <p className="text-caption text-muted-foreground">AI 가 잡은 치수선이 없습니다. 아래 3D 의 치수 칸에서 바로 바꾸세요.</p>}
                {dims.map(({ d, i }) => (
                  <div key={d.key} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${activeDim === d.key ? 'bg-primary/5' : ''}`} onFocus={() => { setActiveDim(d.key); if (d.image_index >= 0) setShowImg(d.image_index); }}>
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-micro font-bold text-white ${measured[d.key] > 0 ? 'bg-success' : 'bg-warning'}`}>{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-caption font-medium">{d.label}</p>
                      <p className="text-micro text-muted-foreground">AI {d.value_mm} mm · {BASIS_LABEL[d.basis]}{d.image_index < 0 ? ' · 사진 위 선 없음' : ''}</p>
                    </div>
                    <Input ref={(el) => { inputs.current[d.key] = el; }} type="number" min={0} step={0.1} inputMode="decimal" placeholder="잰 값" value={measured[d.key] ?? ''} onChange={(e) => setMeasured((m) => ({ ...m, [d.key]: e.target.value === '' ? undefined : Number(e.target.value) }))} className="h-8 w-24 tabular-nums" aria-label={`${d.label} 잰 값 (mm)`} />
                    <span className="text-micro text-muted-foreground">mm</span>
                  </div>
                ))}
                {dims.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button size="sm" onClick={() => apply()} disabled={!pending || !!busy}>잰 치수로 다시 만들기</Button>
                    <span className="text-micro text-muted-foreground">{filled ? `잰 값 ${filled}개${design && design.factor !== 1 ? ` · 나머지 치수 ×${design.factor.toFixed(2)}` : ''}` : '아직 잰 값이 없습니다 (AI 어림 치수)'}</span>
                  </div>
                )}
              </div>
              {(result.features.length > 0 || result.unknowns.length > 0) && (
                <div className="rounded-xl border p-3 space-y-2 text-caption">
                  {result.features.length > 0 && <p><b>보이는 것:</b> {result.features.join(' · ')}</p>}
                  {result.unknowns.length > 0 && (
                    <div>
                      <p className="flex items-center gap-1.5 font-semibold"><ListChecks className="h-3.5 w-3.5" />금형 전에 확인할 것</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">{result.unknowns.map((u) => <li key={u}>{u}</li>)}</ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {result && dev && (
        <section className="space-y-3">
          <p className="text-body font-bold">{result.threeView || result.picked ? '' : '3. '}3D · STEP · 금형 점검 <span className="ml-1 text-caption font-normal text-muted-foreground">치수 칸을 움직이면 바로 다시 만들어집니다</span></p>
          <MoldDesignStep key={`${tpl}-${applied.n}`} project={{ id: null, title: title || result.title }} concept={null} dev={dev} change={change} user={user} standalone />
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
            <span className="text-label font-semibold">시제품에 저장</span>
            <ProjectSelect value={projectId} onChange={setProjectId} empty="새 시제품으로" label="저장할 시제품" className="h-9 w-64 max-w-full" disabled={!!busy} />
            {!projectId && <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className="h-9 w-64" aria-label="시제품 이름" placeholder="시제품 이름" />}
            <Button onClick={save} disabled={!!busy}>{busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{projectId ? '이 시제품에 붙이고 워크벤치 열기' : '새 시제품으로 저장하고 워크벤치 열기'}</Button>
            <span className="text-micro text-muted-foreground">{projectId ? '설계 값 · STEP · 참고 사진을 고른 시제품에 더합니다. 시제품에 있던 설계는 지우지 않고 수정 기록에 남깁니다.' : '설계 값 · STEP · 참고 사진이 새 시제품에 들어가고, 개발 워크벤치(3D 도면)에서 이어서 다듬습니다.'}</span>
          </div>
        </section>
      )}
    </div>
  );
}
