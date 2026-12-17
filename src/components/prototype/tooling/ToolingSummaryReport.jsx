import React from 'react';
import { ClipboardList } from 'lucide-react';
import ToolingDfmSummary from '@/components/prototype/tooling/ToolingDfmSummary';
import { stages } from '@/components/prototype/tooling/toolingApi';
import { fmtDate } from '@/lib/prototype';

const nextStep = { DFM:'제작 기준 도면과 DFM 사양 확정', QUOTES:'공장 견적 수집·선정', APPROVAL:'내부 승인', ORDER:'실제 발주 및 공장 수락 확인', BUILD:'가공 증빙 제출', TRIAL:'시사출 샘플·검사 결과 제출', HANDOFF:'양산 인계 증빙 확인', DONE:'양산 인계 기록 완료' };
const kstToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });

export default function ToolingSummaryReport({ project, run, pending, failed }) {
  const stage = run?.stage;
  const schedule = run?.schedule?.[stage];
  const overdue = stage !== 'DONE' && schedule?.due && schedule.due < kstToday();
  const lastReview = (run?.history || []).findLast(e => ['review', 'approve'].includes(e.action));
  const rework = lastReview?.decision === 'revise' && (lastReview.stage === stage || (lastReview.stage === 'APPROVAL' && stage === 'QUOTES')) ? lastReview : null;
  const submission = run?.submission;
  const action = submission ? '담당자가 공장 제출물 검토' : nextStep[stage] || '제작 기록 시작';
  return <div className="space-y-4 rounded-xl border bg-background p-4 sm:p-5">
    <header><h3 className="flex items-center gap-2 text-title font-bold"><ClipboardList className="h-5 w-5 text-primary" />금형 제작 요약 리포트</h3><p className="mt-1 text-caption text-muted-foreground">저장된 제작·설계 기록을 자동으로 정리합니다. 기록이 없거나 미검증인 항목은 통과로 보지 않습니다.</p></header>
    <div className="grid gap-2 sm:grid-cols-3">
      <div className="rounded-lg border bg-card p-3"><p className="text-caption text-muted-foreground">현재 제작 단계</p><p className="text-body font-semibold">{pending ? '불러오는 중…' : failed ? '조회 실패' : stages[stage] || '시작 전'}</p></div>
      <div className="rounded-lg border bg-card p-3"><p className="text-caption text-muted-foreground">담당자 · 예정일</p><p className="text-body font-semibold">{schedule ? `${schedule.person} · ${schedule.due}` : '—'}</p>{overdue && <p className="text-caption text-destructive">예정일 지남</p>}</div>
      <div className="rounded-lg border bg-card p-3"><p className="text-caption text-muted-foreground">{stage === 'DONE' ? '인계 결과' : '다음 확인'}</p><p className="text-body font-semibold">{pending || failed ? '—' : action}</p></div>
    </div>
    <section className="space-y-2"><h4 className="text-label font-bold">제작 이슈</h4>
      {rework && <div className="rounded-md bg-warning/10 px-3 py-2 text-label"><p className="font-semibold text-warning-text">{submission ? '수정 후 재제출 · 검토 대기' : `수정 요청 · ${stages[rework.stage]}`} <span className="font-normal">{fmtDate(rework.at)}</span></p><p className="whitespace-pre-wrap break-words">{rework.note}</p></div>}
      {submission && <div className="rounded-md bg-primary/5 px-3 py-2 text-label"><p className="font-semibold">공장 제출 · 검토 대기{ submission.sample ? ` · 샘플 ${submission.sample}` : ''}</p><p className="whitespace-pre-wrap break-words">{submission.note}</p></div>}
      {!rework && !submission && <p className="text-caption text-muted-foreground">{pending ? '제작 기록 불러오는 중…' : failed ? '제작 기록을 확인하지 못했습니다.' : !run ? '아직 제작 기록이 없습니다.' : '현재 단계에 기록된 수정 요청이나 검토 대기 제출물이 없습니다.'}</p>}
    </section>
    <ToolingDfmSummary project={project} spec={run?.spec} />
  </div>;
}