import React, { useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileBox, Loader2, Send, Upload } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from '@/components/ui/use-toast';
import ProjectSelect from '@/components/prototype/ProjectSelect';
import { useAuth } from '@/lib/AuthContext';
import { errorText } from '@/lib/prototypeApi';
import { drawings, upload, sign, openFile } from '@/components/prototype/tooling/toolingApi';
import CadPreview, { isCad2d } from '@/components/cad2d/CadPreview';
import { Button } from '@/components/ui/button';

// 도면 한 장을 시제품 파일·업무 카드 첨부로 보낸다. 서버가 내 도면인지, 받을 곳이 우리 팀 것인지 확인한다
function SendForm({row,onDone}) {
  const [project,setProject]=useState(''), [card,setCard]=useState(''), [busy,setBusy]=useState(false), qc=useQueryClient();
  const {data:cards=[],isLoading}=useQuery({queryKey:['taskcards-for-cad-send'],queryFn:()=>base44.entities.TaskCard.list('-updated_date',100)});
  const send=async()=>{
    setBusy(true);
    try {
      const {sent,already}=await drawings('cad-library','send',{id:row.id,target_project:project||null,target_card:card||null});
      const names=l=>l.map(k=>k==='project'?'시제품 파일':'업무 카드').join('과 ');
      toast({title:sent.length?`${names(sent)}에 보냈습니다`:'이미 들어 있는 도면입니다',description:sent.length&&already.length?`${names(already)}에는 이미 들어 있습니다.`:row.name});
      if(project)qc.invalidateQueries({queryKey:['proto-project',project]});
      onDone();
    } catch(e) { toast({title:'보내지 못했습니다',description:errorText(e),variant:'destructive'}); }
    setBusy(false);
  };
  return <div className="w-full space-y-2 rounded-lg border bg-secondary/40 p-3">
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <label className="space-y-1 text-caption"><span className="font-medium">시제품</span><ProjectSelect value={project} onChange={setProject} empty="고르지 않음"/></label>
      <label className="space-y-1 text-caption"><span className="font-medium">업무 카드</span>
        <select value={card} onChange={e=>setCard(e.target.value)} aria-label="업무 카드" className="h-9 w-full rounded-md border bg-background px-2 text-caption"><option value="">{isLoading?'불러오는 중…':'고르지 않음'}</option>{cards.map(c=><option key={c.id} value={c.id}>{[c.client_name,c.title].filter(Boolean).join(' · ')}</option>)}</select></label>
    </div>
    <div className="flex flex-wrap items-center gap-2"><Button size="sm" onClick={send} disabled={busy||(!project&&!card)}>{busy?<Loader2 className="size-4 animate-spin"/>:<Send className="size-4"/>}보내기</Button><Button size="sm" variant="ghost" onClick={onDone} disabled={busy}>닫기</Button>
      <span className="text-micro text-muted-foreground">보낸 곳에서는 우리 팀 직원이 이 도면을 볼 수 있습니다. 고객에게는 보이지 않고, 도면함 원본은 그대로 남습니다.</span></div>
  </div>;
}

export default function CadLibrary() {
  const {user}=useAuth(), qc=useQueryClient();
  const [source,setSource]=useState(null), [error,setError]=useState(''), [sending,setSending]=useState('');
  const key=['private-drawings',user.id], library='cad-library';
  const list=useInfiniteQuery({queryKey:[...key,library,user.tenant_id],initialPageParam:null,
    queryFn:({pageParam})=>drawings(library,'list',{cursor:pageParam,linked:false}),getNextPageParam:p=>p.next_cursor||undefined});
  const show=(row,file)=>{
    const getUrl=async()=>sign((await drawings(library,'file',{id:row.id})).file_uri);
    setSource({name:row.name,file,sign:getUrl,original:()=>openFile(getUrl).catch(e=>{setError(errorText(e));setSource(null);})});
  };
  const save=useMutation({mutationFn:async file=>{
    if(!isCad2d(file.name)||file.name.length>240)throw Error('파일 이름이 240자 이하인 DWG·DXF를 선택하세요.');
    return drawings(library,'add',{kind:'2D',upload:await upload(file)});
  },onSuccess:({row},file)=>{show(row,file);qc.invalidateQueries({queryKey:key});},onError:e=>setError('저장 실패 · '+errorText(e))});
  return <main className="mx-auto max-w-5xl space-y-5">
    <h1 className="text-2xl font-bold tracking-tight">2D CAD 도면함</h1>
    <section className="rounded-xl border bg-card p-5 space-y-3">
      <p className="text-body">DWG·DXF 파일을 선택하면 원본을 내 계정에 비공개로 저장한 뒤 엽니다. 파일당 최대 25MB입니다.</p>
      <label className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-body text-primary-foreground cursor-pointer focus-within:ring-2 ring-ring"><Upload className="size-4"/>{save.isPending?'원본 저장 중…':'도면 저장하고 열기'}
        <input type="file" accept=".dwg,.dxf" className="sr-only" disabled={save.isPending} onChange={e=>{const f=e.target.files[0];e.target.value='';if(f){setError('');save.mutate(f);}}}/>
      </label>
      {error ? <p role="alert" className="text-destructive text-label">{error}</p> : save.isSuccess && <p role="status" className="text-label text-success-text break-all">{save.data.row.name} · 원본 저장 완료</p>}
    </section>
    <section className="rounded-xl border bg-card p-5"><h2 className="font-semibold text-title mb-3">내 비공개 도면</h2>
      {list.isPending ? <p role="status">불러오는 중…</p> : list.isError ? <Button variant="outline" onClick={()=>list.refetch()}>목록 다시 불러오기</Button> : !list.data.pages[0].items.length && <p className="text-muted-foreground text-body">저장한 2D 도면이 없습니다.</p>}
      <ul className="divide-y">{list.data?.pages.flatMap(p=>p.items).map(row=><li key={row.id} className="flex flex-wrap items-center gap-3 py-3">
        <FileBox className="size-5 shrink-0 text-primary"/><div className="flex-1 min-w-0"><p className="text-body break-all font-medium">{row.name}</p><p className="text-caption text-muted-foreground">{row.project_title} · {row.created_date?.slice(0,10)} · {Math.ceil(row.size/1024).toLocaleString()} KB</p></div>
        <Button variant="outline" disabled={save.isPending} onClick={()=>show(row)}>열기</Button>
        <Button variant="outline" aria-expanded={sending===row.id} onClick={()=>setSending(sending===row.id?'':row.id)}><Send className="size-4"/>보내기</Button>
        {sending===row.id && <SendForm row={row} onDone={()=>setSending('')}/>}</li>)}</ul>
      {list.hasNextPage && <Button variant="ghost" disabled={list.isFetchingNextPage} onClick={()=>list.fetchNextPage()}>더 불러오기</Button>}
    </section>
    <CadPreview source={source} close={()=>setSource(null)}/>
  </main>;
}