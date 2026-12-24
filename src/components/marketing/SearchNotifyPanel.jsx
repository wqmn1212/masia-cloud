import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';

const ENGINES = [['naver', '네이버'], ['bing', '빙(Bing)']];
const KEY = ['search-notify'];
const call = async (body) => {
  try {
    const { data } = await base44.functions.invoke('submitIndexNow', body);
    if (data?.error) throw new Error(data.error);
    return data;
  } catch (e) {
    throw new Error(e?.response?.data?.error || e.message);
  }
};
const when = (at) => new Date(at).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

/** 새로 올리거나 고친 공개 페이지를 네이버·빙에 알린다. 서버 함수가 대표(마스터) 계정만 받는다 */
export default function SearchNotifyPanel({ user }) {
  const qc = useQueryClient();
  const allowed = user?.role === 'admin';
  const { data, error, isLoading, refetch } = useQuery({ queryKey: KEY, queryFn: () => call({}), enabled: allowed, retry: false });
  const send = useMutation({ mutationFn: (all) => call({ send: true, all }), onSuccess: (d) => qc.setQueryData(KEY, d) });

  if (!allowed) return <p className="rounded-2xl border bg-card p-6 text-body text-muted-foreground">검색 알림은 대표(마스터) 계정으로 로그인했을 때 보낼 수 있습니다.</p>;
  if (isLoading) return <p className="flex items-center gap-2 text-body text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />공개된 페이지를 확인하는 중</p>;
  if (!data) return (
    <div className="rounded-2xl border bg-card p-6 space-y-3">
      <p className="text-body text-destructive">{error?.message || '불러오지 못했습니다'}</p>
      <Button size="sm" variant="outline" onClick={() => refetch()}>다시 확인</Button>
    </div>
  );

  const due = [...new Set(ENGINES.flatMap(([k]) => data.engines[k].due))];
  const busy = send.isPending;
  return (
    <div className="rounded-2xl border bg-card p-4 sm:p-6 space-y-5">
      <div>
        <h2 className="font-semibold">네이버·빙에 새 페이지 알리기</h2>
        <p className="mt-1 text-body text-muted-foreground">새로 올리거나 고친 페이지를 검색엔진에 알려 더 빨리 찾아오게 합니다. 검색 순위를 올리는 기능은 아닙니다. 구글은 이 방식을 받지 않습니다.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {ENGINES.map(([k, label]) => {
          const { due: left, last } = data.engines[k];
          return (
            <div key={k} className="rounded-xl border p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{label}</span>
                <span className={`rounded px-2 py-1 text-caption ${left.length ? 'bg-warning/10 text-warning-text' : 'bg-success/10 text-success-text'}`}>{left.length ? `알릴 주소 ${left.length}개` : '모두 알림'}</span>
              </div>
              <p className={`mt-2 text-caption ${last && !last.ok ? 'text-destructive' : 'text-muted-foreground'}`}>
                {last ? <>{when(last.at)} · {last.count}개<br />{last.text}</> : '아직 알린 적이 없습니다'}
              </p>
            </div>
          );
        })}
      </div>

      {data.waiting.length > 0 && (
        <div className="rounded-xl bg-warning/10 p-4 text-caption text-warning-text">
          <p className="font-medium">공개했지만 아직 배포하지 않은 글 {data.waiting.length}편은 보내지 않습니다. 배포한 뒤 다시 눌러 주세요.</p>
          <ul className="mt-1 list-disc pl-5">{data.waiting.slice(0, 5).map((g) => <li key={g.slug}>{g.title}</li>)}</ul>
          {data.waiting.length > 5 && <p className="mt-1">외 {data.waiting.length - 5}편</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => send.mutate(false)} disabled={busy || !due.length} className="gap-2">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
          {due.length ? `새 주소 ${due.length}개 알리기` : '새로 알릴 주소가 없습니다'}
        </Button>
        {due.length < data.total && <Button variant="outline" onClick={() => send.mutate(true)} disabled={busy}>전체 {data.total}개 다시 알리기</Button>}
      </div>
      {send.error && <p role="alert" className="text-caption text-destructive">{send.error.message}</p>}

      {due.length > 0 && (
        <details className="text-caption text-muted-foreground">
          <summary className="cursor-pointer">보낼 주소 보기</summary>
          <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto break-all">{due.map((p) => <li key={p}>{p}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
