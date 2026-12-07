import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EyeOff, FileText, Loader2, RefreshCw, Save, Send } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import MfgReportSources from './MfgReportSources';
import MfgReportComments from './MfgReportComments';
import MfgReportHistory from './MfgReportHistory';
import MfgReportPdfButton from '@/components/mfgreport/MfgReportPdfButton';

const when = (iso) => String(iso || '').slice(0, 16).replace('T', ' ');
const errText = (e) => e?.response?.data?.error || e?.message || '처리하지 못했습니다';

// 카드의 BOM·금형·사출 검토 보고서: 저장 기록 취합 → 초안 → 수정 → 직접 공개 / 공개 중단
export default function MfgReportPanel({ card }) {
  const qc = useQueryClient();
  const key = ['mfg-report', card.id];
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: key,
    queryFn: async () => (await base44.functions.invoke('mfgReport', { action: 'get', card_id: card.id })).data,
  });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const report = data?.report;
  useEffect(() => { setText(report?.draft_text || ''); }, [report?.id, report?.draft_updated_at]);

  const run = async (kind, payload, done) => {
    setBusy(kind);
    try {
      await base44.functions.invoke('mfgReport', { card_id: card.id, ...payload });
      await qc.invalidateQueries({ queryKey: key });
      if (done) toast({ title: done });
    } catch (e) { toast({ title: errText(e), variant: 'destructive' }); }
    setBusy('');
  };

  if (isLoading) return <p className="flex items-center gap-2 py-4 text-caption text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />연결된 기록을 모으는 중…</p>;
  const canEdit = !!data?.can_edit;
  const dirty = text !== (report?.draft_text || '');
  const samePublished = report?.published && text === report.published_text;
  const open = (report?.comments || []).filter((c) => !c.resolved).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-micro font-semibold ${report?.published ? 'bg-success/15 text-success-text' : 'bg-muted text-muted-foreground'}`}>
          {report?.published ? `v${report.published_version} 고객 공개 중 · ${when(report.published_at)}` : report?.published_version ? `공개 중단 (마지막 v${report.published_version})` : '공개 안 함'}
        </span>
        {open > 0 && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-micro font-semibold text-primary">미처리 의견 {open}</span>}
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => refetch()} disabled={isFetching}><RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />기록 다시 보기</Button>
      </div>

      <div className="space-y-1.5">
        <p className="text-label font-semibold">1. 연결된 기록</p>
        <MfgReportSources sources={data?.sources} />
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-label font-semibold">2. 보고서 초안</p>
          {report?.draft_updated_at && <span className="text-micro text-muted-foreground">마지막 수정 {when(report.draft_updated_at)} · {report.draft_by_name}</span>}
          <div className="ml-auto" />
          <MfgReportPdfButton
            text={text}
            fileTitle={card.title}
            subtitle={[card.client_name, samePublished ? `고객 공개본 v${report.published_version}` : '내부 초안 (고객 미공개 내용 포함 가능)'].filter(Boolean).join(' · ')}
            footer={samePublished ? undefined : 'AEGIS 내부 검토용 초안입니다. 고객에게 공개된 내용과 다를 수 있습니다.'}
          />
          {canEdit && (
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => (!dirty || window.confirm('고친 내용이 최신 기록으로 만든 초안으로 바뀝니다. 계속할까요?')) && run('draft', { action: 'draft' }, '최신 기록으로 초안을 만들었습니다')}>
              {busy === 'draft' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}{report?.draft_text ? '최신 기록으로 다시 만들기' : '초안 만들기'}
            </Button>
          )}
        </div>
        {report?.draft_text || text ? (
          <Textarea aria-label="보고서 초안" value={text} onChange={(e) => setText(e.target.value)} readOnly={!canEdit} rows={16} className="font-mono text-caption" />
        ) : <p className="rounded-lg border border-dashed p-4 text-center text-caption text-muted-foreground">아직 초안이 없습니다. “초안 만들기”를 누르면 위 기록으로 정리합니다. 원가·마진 등 금액은 들어가지 않습니다.</p>}
      </div>

      {canEdit && (report?.draft_text || text) && (
        <div className="space-y-1.5">
          <p className="text-label font-semibold">3. 확인 후 공개</p>
          {!data?.client_visible && <p className="text-caption text-warning-text">이 카드는 아직 고객 포털에 공개되지 않았습니다. 보고서를 공개해도 카드 공개를 켜야 고객이 봅니다.</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={!!busy || !dirty || !text.trim()} onClick={() => run('save', { action: 'save', text }, '초안을 저장했습니다')}>{busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}초안 저장</Button>
            <Button size="sm" disabled={!!busy || !text.trim() || samePublished || !card.client_id} onClick={() => run('publish', { action: 'publish', text }, report?.published ? '고친 내용으로 다시 공개했습니다' : '고객에게 공개했습니다')}>{busy === 'publish' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{report?.published ? `v${(report.published_version || 0) + 1} 로 다시 공개` : '고객에게 공개'}</Button>
            {report?.published && <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => run('unpublish', { action: 'unpublish' }, '공개를 멈췄습니다')}><EyeOff className="h-4 w-4" />공개 중단</Button>}
          </div>
          {!card.client_id && <p className="text-caption text-muted-foreground">고객사가 연결된 카드만 공개할 수 있습니다.</p>}
        </div>
      )}

      <div className="space-y-1.5">
        <p className="text-label font-semibold">고객 협의 의견</p>
        <MfgReportComments comments={report?.comments} canEdit={canEdit} busy={busy} onResolve={(id, reply) => run('resolve', { action: 'resolve_comment', comment_id: id, reply }, '의견을 처리했습니다')} />
      </div>

      <MfgReportHistory history={report?.history} />
    </div>
  );
}