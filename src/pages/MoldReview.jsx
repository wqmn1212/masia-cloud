import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { toast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import DropZone from '@/components/ui/drop-zone';
import { FlaskConical, Layers, Loader2, Save, ScanSearch, Send, Upload, X } from 'lucide-react';
import { parseStepFileFromFile } from '@/lib/stepParser';
import { guessMaterial } from '@/lib/materialGuess';
import { parseStl, STL_UNITS } from '@/lib/moldReview/stl';
import { classifyPartForMolding } from '@/lib/moldReview/partFilter';
import { materialKeyFromGuess } from '@/lib/moldReview/materials';
import { DEFAULT_ANALYSIS_OPTIONS, MOLD_REVIEW_DEFLECTION_MM } from '@/lib/moldReview/options';
import { buildMoldReport, DEFAULT_REPORT_SETTINGS } from '@/lib/moldReview/report';
import { runMoldReview } from '@/lib/moldReview/runMoldReview';
import MoldViewer from '@/components/moldreview/MoldViewer';
import MoldSettingsPanel from '@/components/moldreview/MoldSettingsPanel';
import MoldSummary from '@/components/moldreview/MoldSummary';
import MoldIssueList from '@/components/moldreview/MoldIssueList';
import MoldSpecBox from '@/components/moldreview/MoldSpecBox';
import MoldPartPicker from '@/components/moldreview/MoldPartPicker';
import MoldReviewSaveDialog from '@/components/moldreview/MoldReviewSaveDialog';
import CardDrawingPicker from '@/components/moldreview/CardDrawingPicker';
import MoldReviewHistory from '@/components/moldreview/MoldReviewHistory';
import MoldReviewRequestDialog, { moldReviewSummary } from '@/components/moldreview/MoldReviewRequestDialog';
import MoldBatchPanel from '@/components/moldreview/MoldBatchPanel';
import useMoldBatch from '@/components/moldreview/useMoldBatch';
import { moldReviewRecord } from '@/lib/moldReview/reviewRecord';
import { addProtoFiles, actorName, errorText, newId, protoKeys, uploadProtoFile } from '@/lib/prototypeApi';
import { moldReviewFile } from '@/lib/protoSave';

const MODES = [
  ['all', '종합'],
  ['draft', '구배'],
  ['under', '언더컷 · 파팅'],
  ['thick', '살 두께'],
  ['flow', '게이트 · 웰드라인'],
];

const MAX_STL_MB = 100;
const pickAnalysis = (o) => ({ pull: o.pull, cosmetic: o.cosmetic, sinkRatio: o.sinkRatio });

function Section({ title, children, action }) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-body font-bold">{title}</h2>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export default function MoldReview() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const viewerRef = useRef(null);
  const jobRef = useRef(null);
  const parsingRef = useRef(false);
  const savingRef = useRef(false);
  const canSave = !!user?.tenant_id && user?.is_active !== false && ['master', 'service'].includes(user?.account_tier);
  // 고객 포털(/client/mold-review): 저장·이력 대신 이지스 담당자에게 검토를 요청한다
  const isClient = user?.account_tier === 'client';
  const batch = useMoldBatch();
  const batchRunningRef = useRef(false);
  batchRunningRef.current = batch.running;
  const inputBlocked = () => parsingRef.current || !!jobRef.current || savingRef.current || batchRunningRef.current;
  const [batchSaveOpen, setBatchSaveOpen] = useState(false);

  const [drawCardId, setDrawCardId] = useState(() => new URLSearchParams(window.location.search).get('card') || '');
  const [startProjectId] = useState(() => new URLSearchParams(window.location.search).get('project') || '');
  const [source, setSource] = useState(null); // { kind: 'step'|'stl'|'sample', fileName, parts }
  const [partIndex, setPartIndex] = useState(null);
  const [stlUnit, setStlUnit] = useState('mm');
  const [parsing, setParsing] = useState(null); // { label, percent }
  const [analysis, setAnalysis] = useState(pickAnalysis(DEFAULT_ANALYSIS_OPTIONS));
  const [ranAnalysis, setRanAnalysis] = useState(null);
  const [settings, setSettings] = useState({ ...DEFAULT_REPORT_SETTINGS });
  const [running, setRunning] = useState(null); // { label, percent }
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState('all');
  const [focus, setFocus] = useState(null);
  const [lang, setLang] = useState('ko');
  const [saveOpen, setSaveOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);

  const part = source && partIndex != null ? source.parts[partIndex] : null;
  const report = useMemo(
    () => (result ? buildMoldReport(result, { ...settings, partName: part?.part_name, fileName: source?.fileName }) : null),
    [result, settings, part, source],
  );
  const dirty = !!ranAnalysis && JSON.stringify(analysis) !== JSON.stringify(ranAnalysis);

  // 올린 도면 원본은 비공개 저장소에 한 번 올리고 설계 자료실에 남긴다 (고객·팀원 모두). 실패해도 검토는 계속한다.
  const archiveRef = useRef(new Map());
  const uploadSource = (file) => {
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (!archiveRef.current.has(key)) {
      archiveRef.current.set(key, base44.integrations.Core.UploadPrivateFile({ file }).then((r) => r?.file_uri || '').catch(() => ''));
    }
    return archiveRef.current.get(key);
  };
  useEffect(() => {
    const file = source?.file;
    if (!file || !result || !report || !user?.tenant_id) return;
    let off = false;
    uploadSource(file).then((uri) => {
      if (off || !uri) return;
      const s = result.summary, c = report.calc;
      base44.functions.invoke('designArchive', {
        action: 'store_upload', source: 'mold_review', file_uri: uri, file_name: file.name, size: file.size, part_name: part?.part_name || '',
        summary: { material: report.material.name, size_mm: s.size.map((v) => Math.round(v * 10) / 10), weight_g: Math.round(c.weight * 10) / 10, nominal_wall_mm: Math.round(s.nominal * 100) / 100, high_count: report.counts.hi, caution_count: report.counts.mid },
      }).catch(() => {});
    });
    return () => { off = true; };
  }, [result]);

  const analyze = (input, opts) => {
    if (jobRef.current || savingRef.current) return;
    setError('');
    setRunning({ label: '검토 시작', percent: 0 });
    const job = runMoldReview(input, { ...DEFAULT_ANALYSIS_OPTIONS, ...opts }, (p) => setRunning(p));
    jobRef.current = job;
    job.promise
      .then((r) => {
        if (jobRef.current !== job) return;
        setResult(r);
        setRanAnalysis(opts);
        setMode('all');
        setFocus(null);
      })
      .catch((e) => {
        if (!e.cancelled && jobRef.current === job) setError(e.message);
      })
      .finally(() => {
        if (jobRef.current === job) {
          jobRef.current = null;
          setRunning(null);
        }
      });
  };

  const inputOf = (p) => (p.sample ? { sample: true } : { positions: p.mesh.positions, indices: p.mesh.indices });

  const selectPart = (parts, index, opts = analysis) => {
    const p = parts[index];
    setPartIndex(index);
    setResult(null);
    if (!p.sample) {
      const guess = materialKeyFromGuess(guessMaterial(p.part_name).material);
      setSettings((s) => ({ ...s, materialKey: guess.key }));
    }
    analyze(inputOf(p), opts);
  };

  const handleFile = async (file) => {
    if (!file || inputBlocked()) return;
    batch.reset();
    parsingRef.current = true;
    setParsing({ label: '도면 읽는 중', percent: 0 });
    const name = (file?.name || '').toLowerCase();
    setError('');
    try {
      if (name.endsWith('.stl')) {
        if (file.size > MAX_STL_MB * 1024 * 1024) throw new Error(`STL 파일 크기 상한(${MAX_STL_MB}MB)을 넘었습니다`);
        const unit = STL_UNITS.find((u) => u.value === stlUnit) || STL_UNITS[0];
        const mesh = parseStl(await file.arrayBuffer(), unit.scale);
        const parts = [{ part_name: file.name.replace(/\.stl$/i, ''), triangle_count: mesh.indices.length / 3, mesh, molded: true }];
        setSource({ kind: 'stl', fileName: file.name, parts, file });
        selectPart(parts, 0);
        return;
      }
      setParsing({ label: 'STEP 형상 읽는 중 (처음 한 번은 변환기를 불러옵니다)', percent: 0 });
      const { parts: raw } = await parseStepFileFromFile(file, {
        deflection: MOLD_REVIEW_DEFLECTION_MM,
        onProgress: ({ percent }) => setParsing({ label: 'STEP 형상 읽는 중', percent }),
      });
      if (!raw.length) throw new Error('부품 형상이 없습니다');
      const parts = raw.map((p) => ({ ...p, ...classifyPartForMolding(p) }));
      // 사출 부품을 앞에, 실제 부피(cm³)가 큰 순서로 선택. 부피가 없으면 외곽 부피 사용.
      const volume = (p) => Number(p.volume_cm3) > 0 ? Number(p.volume_cm3) : (p.bbox_x_mm || 0) * (p.bbox_y_mm || 0) * (p.bbox_z_mm || 0) / 1000;
      parts.sort((a, b) => (Number(b.molded) - Number(a.molded)) || (volume(b) - volume(a)));
      setSource({ kind: 'step', fileName: file.name, parts, file });
      selectPart(parts, 0);
    } catch (e) {
      setError(e.message);
    } finally {
      parsingRef.current = false;
      setParsing(null);
    }
  };

  const loadSample = () => {
    if (inputBlocked()) return;
    batch.reset();
    const parts = [{ part_name: '샘플 하우징 (75 × 46 × 22mm)', sample: true, molded: true }];
    setSource({ kind: 'sample', fileName: null, parts });
    setSettings((s) => ({ ...s, materialKey: 'ABS' }));
    selectPart(parts, 0);
  };

  const rerun = () => !inputBlocked() && part && analyze(inputOf(part), analysis);
  const cancel = () => jobRef.current?.cancel();

  const showItem = (it) => {
    setMode(it.mode);
    if (it.focus?.position) setFocus({ position: it.focus.position, at: Date.now() });
    else if (it.view) setFocus({ view: it.view, at: Date.now() });
  };

  // 고른 시제품에 도면 원본·검토 지시서·캡처를 파일로 넣는다. 실패해도 앞에서 저장한 검토 기록은 그대로다 (안내 문장만 돌려준다)
  const saveToProject = async (projectId, records, sourceUri, snapshotUrl) => {
    if (!projectId) return '';
    try {
      const base = { uploaded_at: new Date().toISOString(), uploaded_by_name: actorName(user) };
      const files = [];
      if (sourceUri) files.push({ ...base, id: newId(), name: source.fileName, uri: sourceUri, size: source.file?.size, category: 'MODEL3D', note: '금형 사전 검토에 올린 도면' });
      if (snapshotUrl) files.push({ ...base, id: newId(), name: `${records[0].part_name}-금형검토.png`, uri: snapshotUrl, category: 'MOLD_DRAWING', note: '금형 사전 검토 화면' });
      files.push(await uploadProtoFile(moldReviewFile(records, source?.fileName || '금형검토'), user, { category: 'MOLD_DRAWING', note: `금형 사전 검토 결과·지시서(한·중) · 부품 ${records.length}개` }));
      await addProtoFiles(projectId, files);
      queryClient.invalidateQueries({ queryKey: protoKeys.project(projectId) });
      return '';
    } catch (e) { return `시제품 파일에는 넣지 못했습니다: ${errorText(e)}`; }
  };

  const handleSave = async ({ cardId, projectId, note, withSnapshot }) => {
    if (!canSave || inputBlocked() || !result || !report) return;
    savingRef.current = true;
    setSaving(true);
    try {
      let snapshotUrl;
      if (withSnapshot) {
        const blob = await viewerRef.current?.snapshot();
        if (blob) {
          const file = new File([blob], `mold-review-${Date.now()}.png`, { type: 'image/png' });
          const uploaded = await base44.integrations.Core.UploadPrivateFile({ file });
          if (!uploaded.file_uri) throw new Error('캡처를 비공개로 저장하지 못했습니다.');
          snapshotUrl = uploaded.file_uri;
        }
      }
      const sourceUri = source?.file ? await uploadSource(source.file) : '';
      const record = moldReviewRecord({
        result, report, settings, partName: part?.part_name, fileName: source?.fileName,
        extra: {
          tenant_id: user?.tenant_id,
          card_id: cardId || undefined,
          project_id: projectId || undefined,
          snapshot_url: snapshotUrl,
          source_file_uri: sourceUri || undefined,
          created_by_name: user?.full_name || user?.email || '',
          note,
        },
      });
      await base44.entities.MoldReview.create(record);
      const warn = await saveToProject(projectId, [record], sourceUri, snapshotUrl);
      queryClient.invalidateQueries({ queryKey: ['mold-reviews'] });
      setSaveOpen(false);
      toast({ title: '금형 검토를 저장했습니다', description: warn || part?.part_name, ...(warn ? { variant: 'destructive' } : {}) });
    } catch (e) {
      toast({ title: '저장하지 못했습니다', description: e.message, variant: 'destructive' });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // ── 전체 부품 검토: 모두 검토한 뒤 고른 부품만 한 번에 저장 ──
  const reportOf = (it) => buildMoldReport(it.result, { ...settings, materialKey: it.materialKey, partName: it.part_name, fileName: source?.fileName });
  const runBatch = () => {
    if (inputBlocked() || !source?.parts?.length) return;
    jobRef.current?.cancel();
    batch.run(source.parts, { ...DEFAULT_ANALYSIS_OPTIONS, ...analysis }, inputOf);
  };
  const viewBatch = (it) => {
    if (jobRef.current) return;
    setPartIndex(it.index);
    setSettings((s) => ({ ...s, materialKey: it.materialKey }));
    setResult(it.result);
    setRanAnalysis(analysis);
    setMode('all');
    setFocus(null);
  };
  const changeSettings = (value) => {
    if (inputBlocked()) return;
    setSettings(value);
    if (batch.items && partIndex != null && batch.items[partIndex]?.result === result) batch.setMaterial(partIndex, value.materialKey);
  };
  const handleBatchSave = async ({ cardId, projectId, note }) => {
    const chosen = (batch.items || []).filter((it) => it.selected && it.result);
    if (!canSave || inputBlocked() || !chosen.length) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const sourceUri = source?.file ? await uploadSource(source.file) : '';
      const batchId = `MR-${Date.now()}`;
      const records = chosen.map((it) => moldReviewRecord({
        result: it.result, report: reportOf(it), settings, partName: it.part_name, fileName: source?.fileName,
        extra: {
          tenant_id: user?.tenant_id,
          card_id: cardId || undefined,
          project_id: projectId || undefined,
          source_file_uri: sourceUri || undefined,
          created_by_name: user?.full_name || user?.email || '',
          note,
          batch_id: batchId,
          batch_size: chosen.length,
        },
      }));
      await base44.entities.MoldReview.bulkCreate(records);
      const warn = await saveToProject(projectId, records, sourceUri);
      queryClient.invalidateQueries({ queryKey: ['mold-reviews'] });
      setBatchSaveOpen(false);
      toast({ title: `${chosen.length}개 부품 검토를 저장했습니다`, description: warn || source?.fileName, ...(warn ? { variant: 'destructive' } : {}) });
    } catch (e) {
      toast({ title: '저장하지 못했습니다', description: e.message, variant: 'destructive' });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const busy = !!running || !!parsing || saving || batch.running;

  return (
    <div className="mx-auto max-w-[1500px] space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
          <ScanSearch className="h-5 w-5 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight">금형 사전 검토</h1>
          <p className="text-caption text-muted-foreground">
            STEP · STL 형상으로 구배 · 언더컷 · 살 두께 · 파팅라인 · 게이트 · 웰드라인을 미리 보고, 공장에 보낼 금형 설계 지시서(한 · 중)를 만듭니다
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={loadSample} disabled={busy}>
          <FlaskConical className="h-4 w-4" />
          샘플로 해 보기
        </Button>
      </div>

      <div className="rounded-xl border bg-card p-4">
        <DropZone onFile={handleFile} accept=".stp,.step,.stl" disabled={busy}>
          <div className="flex flex-wrap items-center gap-3">
            <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border-2 border-dashed px-4 py-3 text-body text-muted-foreground hover:border-primary/50 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
              <Upload className="h-4 w-4" />
              STEP(.stp/.step) · STL 을 끌어놓거나 클릭해 선택
              <input
                type="file"
                className="hidden"
                disabled={busy}
                accept=".stp,.step,.stl"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                  e.target.value = '';
                }}
              />
            </label>
            <div className="flex items-center gap-2 text-caption text-muted-foreground">
              STL 단위
              <Select value={stlUnit} onValueChange={setStlUnit} disabled={busy}>
                <SelectTrigger className="h-8 w-[88px] text-caption"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STL_UNITS.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {source?.parts?.length > 1 && (
              <div className="min-w-[260px] flex-1">
                <MoldPartPicker parts={source.parts} value={partIndex} onChange={(i) => !inputBlocked() && selectPart(source.parts, i)} disabled={busy} />
              </div>
            )}
            {canSave && source?.parts?.length > 1 && (
              <Button type="button" variant="outline" size="sm" onClick={runBatch} disabled={busy}>
                <Layers className="h-4 w-4" />
                모든 부품 한 번에 검토 ({source.parts.length}개)
              </Button>
            )}
          </div>
        </DropZone>
        {canSave && <MoldBatchPanel batch={batch} reportOf={reportOf} viewIndex={partIndex} onView={viewBatch} onSave={() => !inputBlocked() && setBatchSaveOpen(true)} busy={busy} />}
        {!isClient && <div className="mt-3"><CardDrawingPicker cardId={drawCardId} onCardChange={setDrawCardId} onFile={handleFile} disabled={busy} /></div>}
        <p className="mt-2 text-micro text-muted-foreground">올린 도면 원본은 검토 결과와 함께 이지스 서버에 비공개로 보관되어, 담당자가 이어서 확인할 수 있습니다.</p>
        {parsing && (
          <div className="mt-3 flex items-center gap-3 text-caption text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            {parsing.label}
            <Progress value={parsing.percent} className="max-w-xs" />
          </div>
        )}
        {part?.note && <p className="mt-2 text-caption text-warning-text">{part.note}</p>}
        {part && !part.molded && <p className="mt-2 text-caption text-warning-text">이 부품은 {part.reason}으로 보여 사출 검토 대상이 아닐 수 있습니다.</p>}
        {error && <p className="mt-2 text-caption text-destructive">{error}</p>}
        <p className="mt-2 text-micro text-muted-foreground">
          파일은 서버로 보내지 않고 이 브라우저 안에서 계산합니다. 형상만 보는 추정이므로 최종 판단은 금형 설계자와 모류분석(模流分析)으로 확정합니다.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="보기 방식">
            {MODES.map(([m, label]) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                disabled={!result}
                onClick={() => {
                  setMode(m);
                  if (m === 'flow' && mode !== 'flow') setFocus({ view: 'bottom', at: Date.now() });
                }}
                className={`rounded-full border px-3 py-1.5 text-caption font-semibold disabled:opacity-40 ${mode === m ? 'border-foreground bg-foreground text-background' : 'bg-card text-muted-foreground hover:text-foreground'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative">
            <MoldViewer ref={viewerRef} result={result} report={report} mode={mode} focus={focus} className="h-[58vh] min-h-[380px] lg:h-[calc(100vh-11rem)]" />
            {!result && !running && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center text-body text-muted-foreground">
                <div>
                  <p className="font-semibold text-foreground/80">부품을 불러오면 검토가 시작됩니다</p>
                  <p className="mt-1 text-caption">위에서 STEP · STL 을 올리거나 &lsquo;샘플로 해 보기&rsquo;를 눌러 주세요.</p>
                </div>
              </div>
            )}
            {running && (
              <div className="absolute inset-0 z-30 grid place-items-center rounded-xl bg-background/60 backdrop-blur-[1px]">
                <div className="w-[min(320px,85%)] space-y-3 rounded-xl border bg-card p-4 shadow-sm">
                  <div className="flex items-center gap-2 text-body font-semibold">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    {running.label}
                  </div>
                  <Progress value={running.percent} />
                  <Button type="button" variant="ghost" size="sm" className="w-full" onClick={cancel}>
                    <X className="h-3.5 w-3.5" />
                    취소
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <Section title="검토 조건">
            <MoldSettingsPanel
              analysis={analysis}
              onAnalysisChange={(value) => !inputBlocked() && setAnalysis(value)}
              settings={settings}
              onSettingsChange={changeSettings}
              disabled={busy}
              onRerun={rerun}
              canRerun={!!part && !busy}
              dirty={dirty}
              cavitiesAuto={report?.calc.cavitiesAuto}
            />
          </Section>

          {result && report && (
            <>
              <Section title={`부품 요약 · ${part?.part_name || ''}`}>
                <MoldSummary result={result} report={report} cavitiesManual={!!settings.cavities} />
              </Section>

              <Section
                title="검토 결과"
                action={(
                  <div className="inline-flex rounded-lg border p-0.5">
                    {[['ko', '한국어'], ['zh', '中文']].map(([v, label]) => (
                      <button key={v} type="button" aria-pressed={lang === v} onClick={() => setLang(v)} className={`rounded-md px-2 py-0.5 text-micro font-semibold ${lang === v ? 'bg-foreground text-background' : 'text-muted-foreground'}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              >
                <MoldIssueList items={report.items} lang={lang} onShow={showItem} />
              </Section>

              <Section title="금형 설계 지시서 초안">
                <MoldSpecBox spec={report.spec} />
              </Section>

              {canSave && (
                <Button type="button" className="w-full" onClick={() => !inputBlocked() && setSaveOpen(true)} disabled={busy}>
                  <Save className="h-4 w-4" />
                  검토 결과 저장
                </Button>
              )}
              {isClient && (
                <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-4">
                  <p className="text-body font-semibold">자동 검토 결과를 이지스 담당자에게 확인받으세요</p>
                  <p className="text-caption text-muted-foreground">담당자가 결과를 다시 검토하고, 공장 금형 설계자와 함께 보완점을 정리해 드립니다.</p>
                  <Button type="button" className="w-full" onClick={() => setRequestOpen(true)} disabled={busy}>
                    <Send className="h-4 w-4" />
                    이지스 검토 요청
                  </Button>
                </div>
              )}
            </>
          )}

          {!isClient && (
            <Section title="저장한 검토">
              <MoldReviewHistory />
            </Section>
          )}
        </div>
      </div>

      {canSave && <MoldReviewSaveDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        onConfirm={handleSave}
        isSaving={saving}
        partName={part?.part_name}
        defaultCardId={drawCardId}
        defaultProjectId={startProjectId}
      />}
      {canSave && <MoldReviewSaveDialog
        open={batchSaveOpen}
        onOpenChange={setBatchSaveOpen}
        onConfirm={handleBatchSave}
        isSaving={saving}
        count={(batch.items || []).filter((it) => it.selected && it.result).length}
        defaultCardId={drawCardId}
        defaultProjectId={startProjectId}
      />}
      {isClient && result && report && <MoldReviewRequestDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        partName={part?.part_name}
        sourceFile={source?.file || null}
        summary={moldReviewSummary({ partName: part?.part_name, fileName: source?.fileName, result, report })}
      />}
    </div>
  );
}