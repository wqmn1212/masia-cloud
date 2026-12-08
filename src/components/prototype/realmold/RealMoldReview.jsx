import React, { Suspense } from 'react';
import { Copy, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import MoldIssueList from '@/components/moldreview/MoldIssueList';
import RealMoldStages from './RealMoldStages';
import RealMoldUndercuts from './RealMoldUndercuts';
import RealMoldConditions from './RealMoldConditions';

const MoldViewer = React.lazy(() => import('@/components/moldreview/MoldViewer'));
export const MODES = [['all', '종합'], ['draft', '구배'], ['under', '언더컷 · 파팅'], ['thick', '살 두께']];

// 1차 형상 검토 화면: 3D 판정 보기 · 검토 항목 · ①~④ 단계 · 조건 · 언더컷 해결
export default function RealMoldReview({ result, report, run, mode, setMode, focus, show, ev, needFix, copyFix, cfg, set, materialKey, pctDefault }) {
  return (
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
  );
}