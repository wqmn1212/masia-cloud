import React, { useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { FileLock2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorText } from '@/lib/prototypeApi';
import { drawings, upload, sign, openFile } from '@/components/prototype/tooling/toolingApi';
import StepFileView from '@/components/prototype/develop/StepFileView';
import CadPreview, { isCad2d } from '@/components/cad2d/CadPreview';

const kinds = { '3D':'STEP·STL / 3D', '2D':'2D 도면', PCB:'PCB', REFERENCE:'참고 자료' };
export default function PrivateDrawingPanel({ project, versions, user, onPick, picked }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState('3D'), [version, setVersion] = useState(''), [term, setTerm] = useState(''), [q, setQ] = useState('');
  const [linked, setLinked] = useState(true), [busy, setBusy] = useState(''), [error, setError] = useState(''), [view, setView] = useState(null);
  const queryKey = ['private-drawings', user?.id, project.id];
  const data = useInfiniteQuery({ queryKey: [...queryKey, q, linked], initialPageParam: null, getNextPageParam: page => page.next_cursor || undefined, queryFn: ({ pageParam }) => drawings(project.id, 'list', { q, linked, cursor: pageParam }) });
  const rows = data.data?.pages.flatMap(p => p.items) || [];
  const perform = async (label, fn) => { setError(''); setBusy(label); try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(''); } };
  const save = async (action, fields) => {
    const { row } = await drawings(project.id, action, { ...fields, version_no: version });
    onPick(row); setLinked(true); setTerm(''); setQ(''); await qc.invalidateQueries({ queryKey });
  };
  const fileUrl = async id => sign((await drawings(project.id,'file',{ id })).file_uri);
  const [cad,setCad] = useState(null);
  const openDrawing = row => {
    const original=()=>perform('파일 여는 중…',()=>openFile(()=>fileUrl(row.id)));
    if(isCad2d(row.name)) return setCad({name:row.name, sign:()=>fileUrl(row.id),original});
    if(/\.(stp|step|stl)$/i.test(row.name)) return setView(row);
    return original();
  };
  return <section className="rounded-xl border bg-card p-5 space-y-3">
    <h3 className="flex items-center gap-2 text-title font-semibold"><FileLock2 className="w-5 h-5 text-primary" />내 비공개 도면</h3>
    <p className="text-caption text-muted-foreground">같은 계정으로 로그인하면 다시 열 수 있습니다. 이 도면함은 기존 팀 자료함과 분리됩니다.</p>
    <div className="flex flex-wrap gap-2"><select aria-label="파일 유형" value={kind} onChange={e=>setKind(e.target.value)} className="rounded-md border bg-background px-2 text-label">{Object.entries(kinds).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>
      <select aria-label="연결할 설계 버전" value={version} onChange={e=>setVersion(e.target.value)} className="rounded-md border bg-background px-2 text-label"><option value="">버전 미지정</option>{versions.map(v=><option key={v.id} value={v.version_no}>v{v.version_no}</option>)}</select>
      <label className="inline-flex cursor-pointer items-center rounded-md border px-3 py-2 text-label font-medium">{busy || '도면 업로드'}<input type="file" aria-label="도면 업로드" className="sr-only" disabled={!!busy} onChange={e=>{ const f=e.target.files?.[0]; e.target.value=''; if(f) perform('업로드 중…', async()=>save('add',{ upload: await upload(f), kind })); }} /></label></div>
    <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();setQ(term);}}><Input aria-label="도면 검색" className="max-w-xs" value={term} onChange={e=>setTerm(e.target.value)} placeholder="도면 이름 검색" /><Button type="submit" variant="outline">검색</Button><Button type="button" variant="ghost" onClick={()=>setLinked(!linked)}>{linked?'내 전체 도면 보기':'이 프로젝트만 보기'}</Button></form>
    <CadPreview source={cad} close={()=>setCad(null)} />
    {error && <p role="alert" className="text-label text-destructive">{error}</p>}
    {data.isPending ? <p role="status">도면 불러오는 중…</p> : data.isError ? <Button variant="outline" onClick={()=>data.refetch()}>불러오기 실패 · 다시 시도</Button> : !rows.length && <p className="text-caption text-muted-foreground">표시할 도면이 없습니다.</p>}
    <ul className="divide-y">{rows.map(row=><li key={row.id} className="flex flex-wrap items-center gap-2 py-2"><div className="min-w-0 flex-1"><p className="break-all text-label font-medium">{row.name}</p><p className="text-caption text-muted-foreground">{row.project_title} · {kinds[row.kind]} · {row.version_no ? `v${row.version_no}` : '버전 미지정'} · {row.created_date?.slice(0,10)}</p></div>
      <Button size="sm" variant="ghost" disabled={!!busy} onClick={()=>openDrawing(row)}>열기</Button>
      {row.project_id===project.id ? <Button size="sm" variant="outline" aria-pressed={picked?.id===row.id} onClick={()=>onPick(row)}>{picked?.id===row.id?'DFM 선택됨':'DFM 도면 선택'}</Button> : <Button size="sm" disabled={!!busy} variant="outline" onClick={()=>perform('연결 중…',()=>save('reuse',{id:row.id}))}>이 프로젝트에 연결</Button>}</li>)}</ul>
    {data.hasNextPage && <Button variant="outline" disabled={data.isFetchingNextPage} onClick={()=>data.fetchNextPage()}>더 불러오기</Button>}
    {view && <div className="space-y-2"><div className="flex justify-end"><Button size="sm" variant="ghost" onClick={()=>setView(null)}>미리보기 닫기</Button></div><StepFileView key={view.id} project={{ id:project.id, files:[{id:view.id,name:view.name,uri:true}] }} privateSigner={fileUrl} /></div>}
  </section>;
}