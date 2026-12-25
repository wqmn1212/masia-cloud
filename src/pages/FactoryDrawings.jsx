import React, { useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Lock } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { errorText } from '@/lib/prototypeApi';
import { openFile } from '@/components/prototype/tooling/toolingApi';
import CadPreview, { isCad2d } from '@/components/cad2d/CadPreview';
import { callDrawings } from '@/components/factorydrawings/factoryDrawingsApi';
import FactoryDrawingUpload from '@/components/factorydrawings/FactoryDrawingUpload';
import FactoryDrawingRow from '@/components/factorydrawings/FactoryDrawingRow';

// 공장 마스터별 2D 도면 개인 보관소 (권한은 서버 함수가 확인한다)
export default function FactoryDrawings() {
  const qc = useQueryClient();
  const [companyId, setCompanyId] = useState(() => new URLSearchParams(window.location.search).get('factory') || '');
  const [source, setSource] = useState(null);

  const { data: factories = [], isLoading: loadingFactories } = useQuery({
    queryKey: ['factory-drawings-factories'],
    queryFn: () => base44.entities.Company.filter({ company_type: 'FACTORY' }, 'company_name', 300),
  });

  const key = ['factory-drawings', companyId];
  const list = useInfiniteQuery({
    queryKey: key, enabled: !!companyId, initialPageParam: null,
    queryFn: ({ pageParam }) => callDrawings('list', { company_id: companyId, cursor: pageParam }),
    getNextPageParam: (p) => p.next_cursor || undefined,
  });
  const rows = list.data?.pages.flatMap((p) => p.items) || [];
  const canDelete = !!list.data?.pages[0]?.can_delete;

  const remove = useMutation({
    mutationFn: (row) => callDrawings('delete', { id: row.id }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); toast({ title: '삭제했습니다' }); },
    onError: (e) => toast({ title: '삭제하지 못했습니다', description: errorText(e), variant: 'destructive' }),
  });

  const open = (row) => {
    const getUrl = async () => (await callDrawings('open', { id: row.id })).url;
    if (!isCad2d(row.name)) { openFile(getUrl).catch((e) => toast({ title: '열지 못했습니다', description: errorText(e), variant: 'destructive' })); return; }
    setSource({ name: row.name, sign: getUrl });
  };

  return (
    <main className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">공장 도면 보관소</h1>
        <p className="mt-1 flex items-center gap-1.5 text-body text-muted-foreground"><Lock className="size-4" />공장마다 연결된 2D 도면을 비공개로 보관합니다. 권한이 있는 사람만 열람·다운로드할 수 있습니다.</p>
      </div>

      <section className="rounded-xl border bg-card p-5">
        <label className="block space-y-1.5">
          <span className="text-label font-medium">공장</span>
          <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} aria-label="공장 선택"
            className="h-10 w-full max-w-md rounded-md border bg-background px-3 text-body">
            <option value="">{loadingFactories ? '불러오는 중…' : '공장을 선택하세요'}</option>
            {factories.map((f) => <option key={f.id} value={f.id}>{f.company_name}</option>)}
          </select>
        </label>
        {!loadingFactories && !factories.length && <p className="mt-2 text-caption text-muted-foreground">등록된 공장이 없습니다. 공장 관리에서 먼저 공장을 등록하세요.</p>}
      </section>

      {companyId && list.isError ? (
        <p role="alert" className="rounded-xl border bg-card p-5 text-body text-destructive">{errorText(list.error)}</p>
      ) : companyId && (
        <>
          <FactoryDrawingUpload companyId={companyId} onUploaded={() => qc.invalidateQueries({ queryKey: key })} />
          <section className="rounded-xl border bg-card p-5">
            <h2 className="mb-2 text-title font-semibold">보관된 도면</h2>
            {list.isPending ? <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
              : !rows.length ? <p className="py-6 text-body text-muted-foreground">이 공장에 보관된 도면이 없습니다.</p>
              : <ul className="divide-y">{rows.map((r) => <FactoryDrawingRow key={r.id} row={r} canDelete={canDelete} onOpen={open} onDelete={(row) => { if (window.confirm(`'${row.name}' 도면을 삭제할까요?`)) remove.mutate(row); }} deleting={remove.isPending} />)}</ul>}
            {list.hasNextPage && <Button variant="outline" className="mt-3" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>더 보기</Button>}
          </section>
        </>
      )}
      <CadPreview source={source} close={() => setSource(null)} />
    </main>
  );
}