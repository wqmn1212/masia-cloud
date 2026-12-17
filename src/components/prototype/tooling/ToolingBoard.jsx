import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Factory } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import ToolingActions from '@/components/prototype/tooling/ToolingActions';
import ToolingForm from '@/components/prototype/tooling/ToolingForm';
import ToolingHistory from '@/components/prototype/tooling/ToolingHistory';
import ToolingSummaryReport from '@/components/prototype/tooling/ToolingSummaryReport';
import { tooling, stages, openFile } from '@/components/prototype/tooling/toolingApi';
import StepFileView from '@/components/prototype/develop/StepFileView';
import { errorText } from '@/lib/prototypeApi';

export default function ToolingBoard({ project, user, drawing }) {
  const cache=useQueryClient(), key=['tooling-run',user?.id,project.id];
  // 공장 제출을 기다리는 단계(가공·시사출)에서는 20초마다, 그리고 화면으로 돌아올 때 새로 읽는다
  const waitingFactory=(d)=>['BUILD','TRIAL'].includes(d?.run?.stage) && !d?.run?.submission;
  const query=useQuery({ queryKey:key, queryFn:()=>tooling(project.id,'get'), retry:false, refetchOnWindowFocus:true, refetchInterval:(q)=>waitingFactory(q.state.data)?20000:false });
  const run=query.data?.run;
  const [link,setLink]=useState(null), [preview,setPreview]=useState(false), [drawErr,setDrawErr]=useState('');
  // 발주 확인·재발급 응답에만 링크·PIN 원문이 온다 → 이 화면에서 한 번 보여 주고 공장에 보낸다
  const send=async(action,data)=>{try {const res=await tooling(project.id,action,{...data,revision:run?.revision}); if(res.factory_link) setLink(res.factory_link); cache.setQueryData(key,res);}catch(e){if(e?.response?.status===409) await query.refetch();throw e;} };
  const drawingUrl=async()=>(await tooling(project.id,'drawing_url')).url;
  const openDrawing=async()=>{setDrawErr(''); try { if(/\.(stp|step|stl)$/i.test(run.spec.drawing.name)) setPreview(true); else await openFile(drawingUrl); } catch(e){ setDrawErr(errorText(e)); } };
  const currentIndex=Object.keys(stages).indexOf(run?.stage);
  return <section className="rounded-xl border bg-card p-5 space-y-4">
    <ToolingSummaryReport project={project} run={run} pending={query.isPending} failed={query.isError} />
    <div><h3 className="flex items-center gap-2 text-title font-semibold"><Factory className="w-5 h-5 text-primary" />제작 진행</h3><p className="mt-1 text-caption text-muted-foreground">발주·가공·시사출은 실제 공장에서 진행합니다. 이 화면에는 확인한 사실과 승인 기록을 남깁니다.</p></div>
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">{Object.entries(stages).map(([s,label],i)=><li aria-current={run?.stage===s?'step':undefined} key={s} className={`rounded-lg border p-3 text-label ${run?.stage===s?'border-primary bg-primary/10 font-semibold':'bg-muted/30'}`}><span className="block text-caption text-muted-foreground">{i<currentIndex?'완료':run?.stage===s?'현재':String(i+1).padStart(2,'0')}</span>{label}{run?.schedule?.[s] && <span className="block text-caption">{run.schedule[s].person} · {run.schedule[s].due}</span>}</li>)}</ol>
    {query.isPending ? <p role="status">진행 기록 불러오는 중…</p> : query.isError ? <div className="space-y-2"><p role="alert" className="text-label text-destructive">{errorText(query.error)}</p><Button variant="outline" onClick={()=>query.refetch()}>다시 불러오기</Button></div> : !run ? <ToolingForm action="start" title="금형 제작 기록 시작" send={send} extra={{start_id:project.id}} /> : <>
      {run.spec && <div className="rounded-lg bg-muted/40 p-3 text-label break-words"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">확정 사양 · {run.spec.drawing.name}{run.spec.drawing.version_no ? ` v${run.spec.drawing.version_no}` : ''}</p><Button size="sm" variant="outline" onClick={openDrawing}>제작 도면 열기</Button></div>{drawErr && <p role="alert" className="text-caption text-destructive">{drawErr}</p>}<p>{run.spec.material} · {run.spec.cavities} 캐비티 · 목표 {run.spec.due}</p><p className="whitespace-pre-wrap">{run.spec.construction} · {run.spec.dfm}</p></div>}
      {preview && run.spec && <div className="space-y-2"><div className="flex justify-end"><Button size="sm" variant="ghost" onClick={()=>setPreview(false)}>미리보기 닫기</Button></div><StepFileView key={run.spec.drawing.id} project={{ id:project.id, files:[{ id:run.spec.drawing.id, name:run.spec.drawing.name, uri:true }] }} privateSigner={drawingUrl} /></div>}
      {link && ['BUILD','TRIAL'].includes(run.stage) && <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-label"><p className="font-semibold">공장 제출 링크와 PIN — 지금 한 번만 보입니다. 복사해 공장 담당자에게 보내세요 (위챗 등)</p><Input readOnly onFocus={e=>e.target.select()} value={`${window.location.origin}/tooling-factory/${link.token}`} aria-label="공장 제출 링크" /><p>PIN <b className="tabular-nums">{link.pin}</b> · 링크와 PIN 을 따로 보내면 더 안전합니다. 공장은 로그인 없이 이 링크로 가공·시사출 증빙을 올립니다.</p></div>}
      {!link && ['BUILD','TRIAL'].includes(run.stage) && <p className="text-caption text-muted-foreground">{run.factory_link_ready ? '공장 제출 링크가 발급돼 있습니다. 링크·PIN 을 잃어버렸으면 관리자가 다시 만들 수 있습니다 (예전 링크는 바로 막힘).' : '공장 제출 링크가 아직 없습니다.'}</p>}
      {query.data?.manager && ['BUILD','TRIAL'].includes(run.stage) && <details><summary className="cursor-pointer text-label">공장 제출 링크·PIN 다시 만들기</summary><div className="mt-2"><ToolingForm key={`relink-${run.revision}`} action="relink" title="새 링크·PIN 만들기" send={send} fields={[["note","재발급 사유","memo"]]} /></div></details>}
      {run.stage!=='DONE' && <details><summary className="cursor-pointer text-label">현재 단계 담당자·예정일 설정</summary><div className="mt-2"><ToolingForm key={run.stage} action="plan" title="담당·일정 저장" send={send} fields={[["person","담당자"],["due","예정일","date"]]} /></div></details>}
      <ToolingActions key={`${run.stage}-${!!run.submission}`} run={run} manager={query.data.manager} send={send} drawing={drawing}/><ToolingHistory run={run}/>
    </>}
  </section>;
}