import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { Copy, Factory, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { toast } from '@/components/ui/use-toast';
import { stepFilesOf } from '@/components/prototype/develop/StepFileView';
import MoldPartPicker from '@/components/moldreview/MoldPartPicker';
import MoldIssueList from '@/components/moldreview/MoldIssueList';
import { guessMaterial } from '@/lib/materialGuess';
import { materialKeyFromGuess } from '@/lib/moldReview/materials';
import { DEFAULT_ANALYSIS_OPTIONS } from '@/lib/moldReview/options';
import { buildMoldReport } from '@/lib/moldReview/report';
import { runMoldReview } from '@/lib/moldReview/runMoldReview';
import { evaluateStages, defaultShrink, fixRequestText, cavitySize } from '@/lib/realMold';
import useRealMoldSource from './useRealMoldSource';
import RealMoldStages from './RealMoldStages';
import RealMoldUndercuts from './RealMoldUndercuts';
import RealMoldConditions from './RealMoldConditions';
import RealMoldSplit from './RealMoldSplit';

const MoldViewer = React.lazy(() => import('@/components/moldreview/MoldViewer'));
const MODES = [['all', '종합'], ['draft', '구배'], ['under', '언더컷 · 파팅'], ['thick', '살 두께']];

// 금형 설계 (실제 STEP) 1차: 연결된 실제 도면 → 빼기 방향·언더컷 해결 → 성형성 차단 → 수축 보정. 판정은 dev.mold_real 에 남는다
export default function RealMoldStep({ project, dev, change }) {
  const files = stepFilesOf(project);
  const cfg = { pull: 'auto', draft_min: 1, texture_depth: 0, uc_plan: {}, ...(dev.mold_real || {}) };
  const set = (patch) => change((d) => ({ mold_real: { ...cfg, ...(d.mold_real || {}), ...patch, updated_at: new Date().toISOString() } }));
  const file = files.find((f) => f.id === cfg.file_id) || files[0];
  const src = useRealMoldSource(project.id, file);
  const [partIndex, setPartIndex] = useState(null);
  const [run, setRun] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState('all');
  const [focus, setFocus] = useState(null);

  // 부품 목록이 오면 저장한 부품(없으면 첫 사출 부품)을 고른다
  useEffect(() => {
    if (!src.parts) { setPartIndex(null); return; }
    const saved = src.parts.findIndex((p) => p.part_name === cfg.part_name);
    setPartIndex(saved >= 0 ? saved : 0);
  }, [src.parts]); // eslint-disable-line react-hooks/exhaustive-deps
  const part = src.parts && partIndex != null ? src.parts[partIndex] : null;
  const materialKey = cfg.material_key || (part ? materialKeyFromGuess(guessMaterial(part.part_name).material).key : 'ABS');

  // 부품·빼기 방향이 바뀌면 형상을 다시 검토한다 (브라우저 안 계산)
  useEffect(() => {
    if (!part) return undefined;
    setResult(null); setError(''); setRun({ label: '형상 검토 시작', percent: 0 });
    const job = runMoldReview({ positions: part.mesh.positions, indices: part.mesh.indices }, { ...DEFAULT_ANALYSIS_OPTIONS, pull: cfg.pull }, (p) => setRun(p));
    job.promise.then(setResult).catch((e) => !e.cancelled && setError(e.message)).finally(() => setRun(null));
    return () => job.cancel();
  }, [part, cfg.pull]); // eslint-disable-line react-hooks/exhaustive-deps

  const report = useMemo(() => (result ? buildMoldReport(result, { materialKey, draftMin: cfg.draft_min, textureDepth: cfg.texture_depth, partName: part?.part_name, fileName: file?.name }) : null), [result, materialKey, cfg.draft_min, cfg.texture_depth]); // eslint-disable-line react-hooks/exhaustive-deps
  const pctDefault = defaultShrink(materialKey);
  const shrinkPct = cfg.shrink_pct ?? pctDefault;
  const ev = evaluateStages({ part, result, report, ucPlan: cfg.uc_plan, shrinkPct });

  // 판정 요약을 저장해 두면 다음 단계·보고서가 이어 쓴다 (바뀔 때만)
  useEffect(() => {
    if (!result || !report || !part) return;
    const summary = {
      file_id: file.id, file_name: file.name, part_name: part.part_name, material: report.material.name, pull_label: result.pull.label,
      size_mm: result.summary.size.map((v) => Math.round(v * 100) / 100), cavity_mm: cavitySize(result.summary.size, shrinkPct), shrink_pct: shrinkPct,
      undercuts: result.undercuts.map((u, i) => ({ depth: Math.round(u.depth * 10) / 10, fix: cfg.uc_plan[i] || '' })),
      high: report.counts.hi, caution: report.counts.mid, stages: Object.fromEntries(ev.stages.map((s) => [s.key, s.ok])), passed: ev.passed,
    };
    if (JSON.stringify(summary) !== JSON.stringify(dev.mold_real?.summary)) set({ file_id: file.id, part_name: part.part_name, summary });
  }, [result, report, shrinkPct, cfg.uc_plan]); // eslint-disable-line react-hooks/exhaustive-deps

  const show = (it) => {
    setMode(MODES.some(([m]) => m === it.mode) ? it.mode : 'all');
    if (it.focus?.position) setFocus({ position: it.focus.position, at: Date.now() });
    else if (it.view) setFocus({ view: it.view, at: Date.now() });
  };
  const copyFix = async () => {
    await navigator.clipboard.writeText(fixRequestText({ fileName: file.name, partName: part.part_name, blockers: ev.blockers, uc: result.undercuts, ucPlan: cfg.uc_plan }));
    toast({ title: '수정 요청 문안(한 · 중)을 복사했습니다', description: '업무 카드 채팅이나 메일에 붙여 넣으세요' });
  };
  const needFix = !!result && (ev.blockers.length > 0 || Object.values(cfg.uc_plan).includes('redesign'));

  if (!files.length) return <div className="rounded-xl border bg-card p-8 text-center text-body text-muted-foreground">업무 카드나 자료함에 STEP(STP)·STL 도면이 없습니다. 실제 도면을 올리면 여기서 금형 설계를 시작합니다.</div>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
        <Factory className="h-4 w-4 text-primary" />
        <span className="text-label font-semibold">금형 설계 (실제 STEP)</span>
        <select value={file?.id} onChange={(e) => set({ file_id: e.target.value, part_name: '', uc_plan: {} })} className="h-9 min-w-[200px] flex-1 rounded-md border bg-background px-2 text-label" aria-label="도면 파일">
          {files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        {src.parts?.length > 1 && <div className="min-w-[240px] flex-1"><MoldPartPicker parts={src.parts} value={partIndex} onChange={(i) => { setPartIndex(i); set({ part_name: src.parts[i].part_name, uc_plan: {}, material_key: undefined, shrink_pct: null }); }} disabled={!!run} /></div>}
      </div>
      {src.loading && <div className="flex items-center gap-3 text-caption text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin text-primary" />실제 STEP 도면을 금형 검토 정밀도로 읽는 중<Progress value={src.percent} className="max-w-xs" /></div>}
      {(src.error || error) && <p className="text-caption text-destructive">{src.error || error}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="보기 방식">
            {MODES.map(([m, l]) => <button key={m} type="button" aria-pressed={mode === m} disabled={!result} onClick={() => setMode(m)} className={`rounded-full border px-3 py-1 text-caption font-semibold disabled:opacity-40 ${mode === m ? 'border-foreground bg-foreground text-background' : 'bg-card text-muted-foreground hover:text-foreground'}`}>{l}</button>)}
          </div>
          <div className="relative">
            <Suspense fallback={<div className="h-[480px] rounded-xl border bg-secondary" />}>
              <MoldViewer result={result} report={report} mode={mode} focus={focus} className="h-[480px]" />
            </Suspense>
            {run && <div className="absolute inset-0 grid place-items-center rounded-xl bg-background/60"><div className="w-[min(300px,85%)] space-y-2 rounded-xl border bg-card p-4 text-caption"><p className="flex items-center gap-2 font-semibold"><Loader2 className="h-4 w-4 animate-spin text-primary" />{run.label}</p><Progress value={run.percent} /></div></div>}
          </div>
          {report && <MoldIssueList items={report.items} lang="ko" onShow={show} />}
        </div>
        <div className="space-y-3">
          <RealMoldStages stages={ev.stages} passed={ev.passed} />
          {needFix && <Button variant="outline" className="w-full" onClick={copyFix}><Copy className="h-4 w-4" />원본 STEP 수정 요청 문안 복사 (한 · 중)</Button>}
          <RealMoldConditions cfg={{ ...cfg, material_key: materialKey }} set={set} disabled={!!run} size={result?.summary.size} defaultPct={pctDefault} calc={report?.calc} />
          {result && <RealMoldUndercuts undercuts={result.undercuts} plan={cfg.uc_plan} onChange={(i, v) => set({ uc_plan: { ...cfg.uc_plan, [i]: v } })} onShow={(u) => show({ mode: 'under', focus: { position: u.center } })} />}
        </div>
      </div>
      {ev.passed && result && src.blob
        ? <RealMoldSplit key={`${file.id}|${part.part_name}|${cfg.pull}`} file={file} blob={src.blob} part={part} result={result} shrinkPct={shrinkPct} ucPlan={cfg.uc_plan} materialKey={materialKey} saved={cfg.split} onSaved={(split) => set({ split })} />
        : result && <p className="rounded-xl border bg-muted/30 p-3 text-caption text-muted-foreground">2차 코어 · 캐비티 분할은 1차 ①~④를 모두 통과하면 열립니다.</p>}
      <p className="text-micro text-muted-foreground">실제 도면 형상으로 계산한 금형 설계 초안 판정입니다. 구배 부족 · 두께 문제 같은 높음 항목과 해결 방법이 정해지지 않은 언더컷이 있으면 다음 단계로 넘어가지 않습니다. 최종 금형 설계는 금형 업체 설계자가 확정합니다.</p>
    </div>
  );
}