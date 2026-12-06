import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Loader2, Send, EyeOff, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { base44 } from '@/api/base44Client';
import { buildReviewReport } from '@/lib/reviewReport';
import { WORKBENCH_SHEET } from '@/lib/protoCard';

const when = (iso) => (iso ? String(iso).slice(0, 16).replace('T', ' ') : '');

// 설계·금형·제조 검토 보고서: 기록으로 초안을 만들고 고친 뒤, 담당자가 공개해야 고객이 본다
export default function ReviewReportShare({ project, report, draft, busy, run }) {
  const [text, setText] = useState(null);
  const { data, isFetching, refetch } = useQuery({
    queryKey: ['review-report-src', project.id, project.card_id],
    queryFn: async () => {
      const [designReviews, tests, moldReviews, units] = await Promise.all([
        base44.entities.ProtoDesignReview.filter({ project_id: project.id }, '-created_date', 20),
        base44.entities.ProtoTest.filter({ project_id: project.id }, '-created_date', 50),
        base44.entities.MoldReview.filter({ card_id: project.card_id }, '-created_date', 20).catch(() => []),
        base44.entities.ProductionUnit.filter({ card_id: project.card_id, sheet: WORKBENCH_SHEET }, '-created_date', 500).catch(() => []),
      ]);
      return buildReviewReport({ project, designReviews, tests, moldReviews, units });
    },
    staleTime: 60_000,
  });
  // 고객 문의로 자동 만든 "미팅 전 사전 검토" 초안이 있으면 아직 공개 전일 때 그것부터 보여 준다
  const useDraft = text === null && !report?.text && !!draft?.text;
  const value = text ?? report?.text ?? draft?.text ?? data ?? '';
  const publish = () => run('report', { action: 'share_report', text: value }, report?.on ? `검토 보고서 v${(report.version || 0) + 1} 을 고객에게 공개했습니다` : '검토 보고서를 고객에게 공개했습니다');

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="flex flex-wrap items-center gap-2 text-label font-semibold"><ClipboardList className="w-4 h-4 text-primary" />설계·금형·제조 검토 보고서
        <span className={`rounded-full px-2 py-0.5 text-micro ${report?.on ? 'bg-success/15 text-success-text' : 'bg-muted text-muted-foreground'}`}>{report?.on ? `v${report.version} 공개 중 · ${when(report.at)}` : '공개 안 함'}</span></p>
      <p className="text-caption text-muted-foreground">설계 검토·이 카드의 금형 검토·시험·출하 검사 기록으로 초안을 만듭니다. 고친 뒤 “고객에게 공개” 를 눌러야 고객 포털 카드의 “개발” 탭에 보입니다.</p>
      {useDraft && <p className="rounded-md bg-primary/10 px-2 py-1 text-caption text-primary">고객 문의의 사진·도면으로 AI 가 자동으로 만든 미팅 전 사전 검토 초안입니다 ({when(draft.at)}). 확인·수정 후 공개하세요.</p>}
      {isFetching && !data && !useDraft ? <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /> : (
        <Textarea aria-label="검토 보고서" value={value} onChange={(e) => setText(e.target.value)} rows={14} className="font-mono text-caption" />
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={publish} disabled={!!busy || !value.trim() || (report?.on && value === report.text)}>{busy === 'report' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}{report?.on ? '고친 내용으로 다시 공개' : '고객에게 공개'}</Button>
        <Button size="sm" variant="outline" onClick={async () => { const r = await refetch(); setText(r.data ?? null); }} disabled={!!busy || isFetching}><RefreshCw className="w-4 h-4" />최신 기록으로 다시 만들기</Button>
        {report?.on && <Button size="sm" variant="ghost" onClick={() => run('report-off', { action: 'share_report', on: false }, '검토 보고서 공개를 멈췄습니다')} disabled={!!busy}><EyeOff className="w-4 h-4" />공개 중단</Button>}
      </div>
    </div>
  );
}