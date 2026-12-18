import React, { useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FileBox, Upload } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { errorText } from '@/lib/prototypeApi';
import { drawings, upload, sign, openFile } from '@/components/prototype/tooling/toolingApi';
import CadPreview, { isCad2d } from '@/components/cad2d/CadPreview';
import { Button } from '@/components/ui/button';

export default function CadLibrary() {
  const {user}=useAuth(), qc=useQueryClient();
  const [source,setSource]=useState(null), [error,setError]=useState('');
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
      <ul className="divide-y">{list.data?.pages.flatMap(p=>p.items).map(row=><li key={row.id} className="flex items-center gap-3 py-3">
        <FileBox className="size-5 shrink-0 text-primary"/><div className="flex-1 min-w-0"><p className="text-body break-all font-medium">{row.name}</p><p className="text-caption text-muted-foreground">{row.project_title} · {row.created_date?.slice(0,10)} · {Math.ceil(row.size/1024).toLocaleString()} KB</p></div>
        <Button variant="outline" disabled={save.isPending} onClick={()=>show(row)}>열기</Button></li>)}</ul>
      {list.hasNextPage && <Button variant="ghost" disabled={list.isFetchingNextPage} onClick={()=>list.fetchNextPage()}>더 불러오기</Button>}
    </section>
    <CadPreview source={source} close={()=>setSource(null)}/>
  </main>;
}