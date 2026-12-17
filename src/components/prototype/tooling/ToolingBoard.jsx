import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Factory } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import ToolingActions from '@/components/prototype/tooling/ToolingActions';
import ToolingForm from '@/components/prototype/tooling/ToolingForm';
import ToolingHistory from '@/components/prototype/tooling/ToolingHistory';
import ToolingSummaryReport from '@/components/prototype/tooling/ToolingSummaryReport';
import { tooling, stages } from '@/components/prototype/tooling/toolingApi';
import { errorText } from '@/lib/prototypeApi';

export default function ToolingBoard({ project, user, drawing }) {
  const cache=useQueryClient(), key=['tooling-run',user?.id,project.id];
  const query=useQuery({ queryKey:key, queryFn:()=>tooling(project.id,'get'), retry:false });
  const run=query.data?.run;
  const send=async(action,data)=>{try {cache.setQueryData(key,await tooling(project.id,action,{...data,revision:run?.revision}));}catch(e){if(e?.response?.status===409) await query.refetch();throw e;} };
  const currentIndex=Object.keys(stages).indexOf(run?.stage);
  return <section className="rounded-xl border bg-card p-5 space-y-4">
    <ToolingSummaryReport project={project} run={run} pending={query.isPending} failed={query.isError} />
    <div><h3 className="flex items-center gap-2 text-title font-semibold"><Factory className="w-5 h-5 text-primary" />제작 진행</h3><p className="mt-1 text-caption text-muted-foreground">발주·가공·시사출은 실제 공장에서 진행합니다. 이 화면에는 확인한 사실과 승인 기록을 남깁니다.</p></div>
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">{Object.entries(stages).map(([s,label],i)=><li aria-current={run?.stage===s?'step':undefined} key={s} className={`rounded-lg border p-3 text-label ${run?.stage===s?'border-primary bg-primary/10 font-semibold':'bg-muted/30'}`}><span className="block text-caption text-muted-foreground">{i<currentIndex?'완료':run?.stage===s?'현재':String(i+1).padStart(2,'0')}</span>{label}{run?.schedule?.[s] && <span className="block text-caption">{run.schedule[s].person} · {run.schedule[s].due}</span>}</li>)}</ol>
    {query.isPending ? <p role="status">진행 기록 불러오는 중…</p> : query.isError ? <div className="space-y-2"><p role="alert" className="text-label text-destructive">{errorText(query.error)}</p><Button variant="outline" onClick={()=>query.refetch()}>다시 불러오기</Button></div> : !run ? <ToolingForm action="start" title="금형 제작 기록 시작" send={send} extra={{start_id:project.id}} /> : <>
      {run.spec && <div className="rounded-lg bg-muted/40 p-3 text-label break-words"><p className="font-semibold">확정 사양 · {run.spec.drawing.name}{run.spec.drawing.version_no ? ` v${run.spec.drawing.version_no}` : ''}</p><p>{run.spec.material} · {run.spec.cavities} 캐비티 · 목표 {run.spec.due}</p><p className="whitespace-pre-wrap">{run.spec.construction} · {run.spec.dfm}</p></div>}
      {run.factory_email && run.stage!=='DONE' && <label className="block text-label">공장 제출 링크 · {run.factory_email} 계정만 사용<Input readOnly onFocus={e=>e.target.select()} value={`${window.location.origin}/tooling-factory/${project.id}`} /></label>}
      {run.stage!=='DONE' && <details><summary className="cursor-pointer text-label">현재 단계 담당자·예정일 설정</summary><div className="mt-2"><ToolingForm key={run.stage} action="plan" title="담당·일정 저장" send={send} fields={[["person","담당자"],["due","예정일","date"]]} /></div></details>}
      <ToolingActions key={`${run.stage}-${!!run.submission}`} run={run} manager={query.data.manager} send={send} drawing={drawing}/><ToolingHistory run={run}/>
    </>}
  </section>;
}