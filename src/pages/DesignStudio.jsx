import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Boxes, FileBox, Loader2, Plus, Search } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import NewPrototypeDialog from '@/components/prototype/NewPrototypeDialog';
import { useMedia } from '@/components/assembly/PadPanel';
import StudioRoom from '@/components/assembly/StudioRoom';
import { useAuth } from '@/lib/AuthContext';
import { latestAssembly, useAssemblies } from '@/lib/assembly/api';
import { errorText, protoKeys, useProtoProject } from '@/lib/prototypeApi';
import { isModelFile } from '@/lib/protoModel';

/** 컴퓨터 화면이면 끌어다 조립, 휴대폰이면 조작판으로 조립 (큰 휴대폰을 눕혀도 휴대폰으로 본다) */
function useWide() {
  const wide = useMedia('(min-width: 900px)'), lying = useMedia('(pointer: coarse) and (max-height: 500px)');
  return wide && !lying;
}
const Frame = ({ children }) => <div className="fixed inset-0 z-[45] bg-background text-foreground">{children}</div>;
const Wait = ({ text }) => <Frame><p role="status" className="flex h-full items-center justify-center gap-2 text-body text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />{text}</p></Frame>;

/** 제품을 고르지 않고 들어왔을 때 */
function Pick() {
  const { user } = useAuth(), go = useNavigate(), qc = useQueryClient();
  const [q, setQ] = useState(''), [open, setOpen] = useState(false);
  const { data: list = [], isLoading } = useQuery({ queryKey: ['proto-projects', 'picker'], queryFn: () => base44.entities.ProtoProject.list('-updated_date', 200), staleTime: 60_000 });
  const rows = list.filter((p) => !q.trim() || (p.title || '').toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Frame>
      <div className="flex h-full flex-col items-center overflow-y-auto stage-bg p-4 md:p-10">
        <div className="w-full max-w-2xl rounded-xl border bg-card p-5 md:p-7">
          <Link to="/prototypes" className="inline-flex items-center gap-1 text-caption text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />시제품 목록</Link>
          <h1 className="mt-2 flex items-center gap-2 text-2xl font-bold tracking-tight"><Boxes className="h-6 w-6 text-primary" />통합 설계실</h1>
          <p className="mt-1 text-body text-muted-foreground">케이스를 열고 기판·전지·나사를 끌어다 붙여, 들어가는지와 겹치는 곳을 한 화면에서 봅니다.</p>
          <div className="mt-5 flex gap-2">
            <label className="relative min-w-0 flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="어느 제품을 조립할까요?" aria-label="제품 찾기" className="h-9 w-full rounded-md border bg-background pl-8 pr-2 text-body" /></label>
            <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />새 제품</Button>
          </div>
          <ul className="mt-3 divide-y">
            {isLoading && <li className="py-6 text-center text-caption text-muted-foreground">불러오는 중</li>}
            {rows.slice(0, 40).map((p) => { const n = (p.files || []).filter((f) => isModelFile(f.name)).length; return (
              <li key={p.id}><Link to={`/prototypes/${p.id}/studio`} className="flex items-center gap-3 py-2.5 hover:text-primary"><span className="min-w-0 flex-1 truncate text-body font-medium">{p.title}</span>{n > 0 && <span className="flex shrink-0 items-center gap-1 text-caption text-muted-foreground"><FileBox className="h-4 w-4" />STEP {n}</span>}</Link></li>
            ); })}
            {!isLoading && !rows.length && <li className="py-6 text-center text-caption text-muted-foreground">맞는 제품이 없습니다. 새 제품으로 시작하세요.</li>}
          </ul>
        </div>
      </div>
      {user && <NewPrototypeDialog open={open} onOpenChange={setOpen} user={user} onCreated={(p) => { qc.invalidateQueries({ queryKey: protoKeys.list }); go(`/prototypes/${p.id}/studio`); }} />}
    </Frame>
  );
}

function Room({ projectId }) {
  const { user } = useAuth(), wide = useWide();
  const { data: project, error, isLoading } = useProtoProject(projectId);
  const { data: rows, error: rowError, isFetchedAfterMount: fresh } = useAssemblies(projectId);
  const [slot, setSlot] = useState(null); // { n, row } 지금 연 조립안. 저장으로 id 가 생겨도 화면을 다시 만들지 않는다
  const [opening, setOpening] = useState(false);
  const open = async (row) => { setOpening(true); const now = await latestAssembly(row); setSlot((s) => ({ n: s.n + 1, row: now })); setOpening(false); };
  useEffect(() => { if (rows && fresh && !slot) setSlot({ n: 0, row: rows[0] || null }); }, [rows, fresh, slot]);
  const bad = slot ? null : error || rowError; // 이미 연 설계실은 목록을 다시 받다 실패해도 닫지 않는다 (저장 전 작업이 사라진다)
  if (bad || (!isLoading && !project)) return <Frame><div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"><p className="text-body text-destructive">{bad ? errorText(bad) : '시제품을 찾을 수 없습니다.'}</p><Button asChild variant="outline"><Link to="/prototypes">시제품 목록으로</Link></Button></div></Frame>;
  if (!project || !slot || !user || opening) return <Wait text="설계실 여는 중" />;
  return <Frame><StudioRoom key={slot.n} project={project} user={user} row={slot.row} rows={rows || []} wide={wide} onOpen={open} /></Frame>;
}

// 통합 설계실: 처음부터 3D 화면이 보이고, 케이스에 부품을 끌어다 붙이며 겹침·틈·구멍을 확인한다
export default function DesignStudio() {
  const { projectId } = useParams();
  return projectId ? <Room key={projectId} projectId={projectId} /> : <Pick />;
}
