import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { Activity, Download, DatabaseBackup } from 'lucide-react';

// 시스템 상태 (master): 서버 오류(함수별 24시간·7일)와 주간 데이터 백업.
// 오류는 서버 함수가 일반 문구로 바꿔 돌려준 내부 오류만 남는다. 급한 오류는 master 에게 바로 메일이 간다.
const call = async (action, extra = {}) => (await base44.functions.invoke('systemHealth', { action, ...extra })).data;
const when = (iso) => (iso ? new Date(iso).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const mb = (n) => (n ? `${(n / 1048576).toFixed(1)}MB` : '');

export default function SystemHealthPanel() {
  const qc = useQueryClient();
  const [range, setRange] = useState('24h');
  const { data, isLoading } = useQuery({ queryKey: ['system-health'], queryFn: () => call('summary') });
  const backup = useMutation({
    mutationFn: () => call('backup'),
    onSuccess: (r) => { toast({ title: `백업 완료 · ${r.records}건 · ${mb(r.bytes)}` }); qc.invalidateQueries({ queryKey: ['system-health'] }); },
    onError: () => toast({ title: '백업 실패', description: '잠시 뒤 다시 시도해 주세요', variant: 'destructive' }),
  });
  const download = async (id) => {
    const w = window.open('', '_blank');
    try { const { url } = await call('download', { id }); if (w) { w.opener = null; w.location.href = url; } } catch { w?.close(); toast({ title: '파일을 열지 못했습니다', variant: 'destructive' }); }
  };
  const groups = (range === '24h' ? data?.groups_24h : data?.groups_7d) || [];
  const total = groups.reduce((s, g) => s + g.count, 0);
  const lastOk = (data?.backups || []).find((b) => b.status === 'READY');

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-body"><Activity className="h-4 w-4" />시스템 상태</CardTitle>
        <Button size="sm" variant="outline" disabled={backup.isPending} onClick={() => backup.mutate()}>
          <DatabaseBackup className="mr-1 h-4 w-4" />{backup.isPending ? '백업 중...' : '지금 백업'}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? <p className="text-caption text-muted-foreground">불러오는 중...</p> : (
          <>
            <section>
              <div className="mb-1 flex items-center gap-2 text-caption">
                <span className="font-medium">서버 오류 {total}건</span>
                {['24h', '7d'].map((k) => (
                  <button key={k} type="button" onClick={() => setRange(k)} className={`rounded px-1.5 ${range === k ? 'bg-muted font-medium' : 'text-muted-foreground'}`}>{k === '24h' ? '24시간' : '7일'}</button>
                ))}
              </div>
              {!groups.length ? <p className="text-caption text-muted-foreground">기록된 오류가 없습니다.</p> : (
                <div className="max-h-64 divide-y overflow-y-auto">
                  {groups.map((g) => (
                    <div key={g.fn} className="grid grid-cols-[minmax(0,160px)_48px_1fr] gap-2 py-1.5 text-caption">
                      <span className="truncate font-mono">{g.fn}</span>
                      <span className="tabular-nums">{g.count}건</span>
                      <span className="min-w-0 break-words text-muted-foreground">{when(g.last)} · {g.sample}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section>
              <p className="mb-1 text-caption font-medium">데이터 백업 <span className="font-normal text-muted-foreground">· 매주 일요일 새벽 자동{lastOk ? ` · 마지막 ${when(lastOk.at)}` : ' · 아직 없음'}</span></p>
              {!(data?.backups || []).length ? <p className="text-caption text-muted-foreground">백업 기록이 없습니다. '지금 백업'으로 첫 백업을 만들 수 있습니다.</p> : (
                <div className="divide-y">
                  {data.backups.map((b) => (
                    <div key={b.id} className="flex items-center gap-2 py-1.5 text-caption">
                      <span className="w-28 tabular-nums text-muted-foreground">{when(b.at)}</span>
                      <span className={b.status === 'READY' ? '' : 'text-destructive'}>{b.status === 'READY' ? `${b.records}건 · ${mb(b.bytes)}` : `실패 · ${b.error || ''}`}</span>
                      <span className="text-muted-foreground">{b.trigger === 'manual' ? '수동' : '자동'}</span>
                      {b.status === 'READY' && <Button size="sm" variant="ghost" className="ml-auto h-7" onClick={() => download(b.id)}><Download className="mr-1 h-3.5 w-3.5" />받기</Button>}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
