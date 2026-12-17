import React from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Factory } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import ToolingForm from '@/components/prototype/tooling/ToolingForm';
import { stages, tooling } from '@/components/prototype/tooling/toolingApi';
import { errorText } from '@/lib/prototypeApi';

export default function ToolingFactory() {
  const { projectId }=useParams(), { user }=useAuth(), cache=useQueryClient();
  const key=['tooling-factory',user?.id,projectId];
  const query=useQuery({queryKey:key,queryFn:()=>tooling(projectId,'get',{portal:true}),retry:false});
  const run=query.data?.run, trial=run?.stage==='TRIAL';
  const send=async(action,data)=>{try{cache.setQueryData(key,await tooling(projectId,action,{...data,portal:true,revision:run.revision}));}catch(e){if(e?.response?.status===409) await query.refetch(); throw e;} };
  return <main className="mx-auto max-w-3xl space-y-5 p-5 sm:p-10"><header className="space-y-2"><Factory className="text-primary"/><h1 className="text-2xl font-bold">공장 제작 증빙 제출</h1><p className="text-body text-muted-foreground">발주 시 지정된 계정만 제출할 수 있습니다.</p></header>
    {query.isPending ? <p role="status">제작 기록 불러오는 중…</p> : query.isError ? <p role="alert" className="text-destructive">{errorText(query.error)}</p> : <section className="rounded-xl border bg-card space-y-4 p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-title font-bold">{run.project_title} · {stages[run.stage]}</h2><Button variant="outline" disabled={query.isFetching} onClick={()=>query.refetch()}>상태 새로고침</Button></div>
      {run.schedule?.[run.stage] && <p className="text-label">예정일 {run.schedule[run.stage].due}</p>}
      {run.feedback.map((e,i)=><p key={i} className="rounded-lg bg-muted p-3 text-label whitespace-pre-wrap">{e.decision==='revise'?'수정 요청':'승인'} · {e.note}</p>)}
      {run.pending ? <p role="status">증빙 제출 완료 · 담당자가 검토 중입니다.</p> : ['BUILD','TRIAL'].includes(run.stage) ? <ToolingForm key={run.stage} action="submit" title={trial?'시사출·검사 결과 제출':'가공 진행 증빙 제출'} send={send} fields={[["note",trial?'시사출 회차·진행 내용':'가공 결과·완료 일자',"memo"],...(trial?[["sample","실물 샘플 번호"],["test","측정값·시험 조건·판정","memo"]]:[])]} file={trial?'샘플 사진 및 검사 성적서 (필요 시 한 PDF로 첨부)':'가공 사진 또는 제작 보고서'} /> : <p className="text-label text-muted-foreground">현재 단계에는 제출할 항목이 없습니다.</p>}
    </section>}
  </main>;
}