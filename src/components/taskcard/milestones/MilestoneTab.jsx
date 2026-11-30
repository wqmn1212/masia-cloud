import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Lock, RotateCcw, Plus } from 'lucide-react';
import MilestoneEditDialog from './MilestoneEditDialog';
import { useToast } from '@/components/ui/use-toast';
import useCardMilestones from './useCardMilestones';
import MilestonePlanCreator from './MilestonePlanCreator';
import MilestoneDragList from './MilestoneDragList';
import MilestoneCompleteDialog from './MilestoneCompleteDialog';
import ScheduleNoticeDialog from './ScheduleNoticeDialog';
import { MILESTONE_TEMPLATES, delayDays, deliveryMilestone } from '@/lib/milestones';
import { useWorkT } from '@/lib/workI18n';
import GanttChart from '@/components/gantt/GanttChart';

export default function MilestoneTab({ card, user }) {
  // 납품일이 바뀌면 사유·고객 안내문을 확인받는다 (Promise 로 훅에 사유를 돌려준다)
  const [notice, setNotice] = useState(null);
  const askNotice = (ctx) => new Promise((resolve) => setNotice({ ...ctx, resolve }));
  const { list, isLoading, create, update, confirm, complete, reset, team, addStep, removeStep, reopen, reorder } = useCardMilestones(card, { askNotice });
  const [editing, setEditing] = useState(null);
  const { tr, label } = useWorkT();
  const [busy, setBusy] = useState(false);
  const [completing, setCompleting] = useState(null);
  const { toast } = useToast();
  const canManage = ['master', 'service'].includes(user?.account_tier);
  const run = async (fn) => { setBusy(true); await fn(); setBusy(false); };

  if (isLoading) return <div className="h-32 flex items-center justify-center"><div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;
  if (!list.length) return canManage
    ? <MilestonePlanCreator busy={busy} onCreate={(t, s, opt) => run(() => create(t, s, opt))} />
    : <p className="text-body text-muted-foreground text-center py-8">{tr('아직 마일스톤 계획이 없습니다.')}</p>;

  const confirmed = !!card.plan_confirmed_at;
  const delay = Math.max(0, delayDays(deliveryMilestone(list)));
  const doneCount = list.filter((m) => m.status === 'done').length;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <p className="text-body font-semibold">{tr(MILESTONE_TEMPLATES[list[0].template_key]?.name || '마일스톤')}</p>
        <span className="text-caption text-muted-foreground">{doneCount}/{list.length} {tr('완료')}</span>
        {delay > 0 && <span className="text-caption font-semibold text-destructive">{tr('납품')} +{delay}{tr('일')}</span>}
        <div className="flex-1" />
        {canManage && !confirmed && <Button size="sm" className="h-7 text-caption gap-1" disabled={busy} onClick={() => run(async () => { await confirm(); toast({ title: tr('계획을 확정했습니다') }); })}><Lock className="w-3 h-3" />{tr('계획 확정')}</Button>}
        {canManage && <Button size="sm" variant="ghost" className="h-7 text-caption gap-1" disabled={busy} onClick={() => window.confirm(tr(confirmed ? '확정된 계획은 고객에게 이미 보인 일정입니다. 지우면 고객 화면에서도 사라지고, 예정 납품일은 계획 전 값으로 되돌아가며 변경 이력이 남습니다. 계속할까요?' : '마일스톤을 모두 지우고 다시 만들까요?')) && run(reset)}><RotateCcw className="w-3 h-3" />{tr('다시 만들기')}</Button>}
      </div>
      {!confirmed && <p className="text-caption text-muted-foreground bg-muted/40 rounded p-2">{tr('계획 확정 전입니다. 날짜·담당자를 조정한 뒤 확정하면 기준일이 잠기고 지연이 계산됩니다.')}</p>}
      <div className="border rounded-lg p-3 overflow-x-auto"><div className="min-w-[480px]"><GanttChart milestones={list} start={card.created_date} labelOf={label} /></div></div>
      {canManage && <p className="text-micro text-muted-foreground">{tr('왼쪽 손잡이를 끌어 순서를 바꿀 수 있습니다. 시작일·종료일은 단계마다 따로 정하며 겹쳐도 됩니다.')}</p>}
      <MilestoneDragList list={list} planStart={card.created_date} canManage={canManage} onReorder={(ids) => run(() => reorder(ids))} onChange={update}
        confirmed={confirmed} onComplete={setCompleting} onEdit={(x) => setEditing({ m: x })} onRemove={removeStep} onReopen={reopen} userId={user?.id} team={team} />
      {canManage && <Button size="sm" variant="outline" className="w-full h-8 text-caption gap-1" onClick={() => setEditing({ m: null })}><Plus className="w-3 h-3" />{tr('단계 추가')}</Button>}
      <MilestoneEditDialog open={!!editing} milestone={editing?.m} onClose={() => setEditing(null)}
        onSave={async (f) => {
          if (!editing.m) return addStep(f);
          const m = editing.m;
          const patch = { label: f.label, label_cn: f.label_cn, client_visible: f.client_visible, needs_qc_report: f.needs_qc_report };
          if (f.planned_date && f.planned_date !== (m.planned_date || '')) patch.planned_date = f.planned_date;
          if (m.status === 'done' && f.actual_date && f.actual_date !== (m.actual_date || '')) patch.actual_date = f.actual_date;
          return update(m, patch);
        }} />
      <MilestoneCompleteDialog milestone={completing} cardId={card.id} onClose={() => setCompleting(null)}
        onConfirm={async (actual, shift, qcId) => { if (await complete(completing, actual, shift, qcId)) setCompleting(null); }} />
      <ScheduleNoticeDialog request={notice} card={card} onDone={(reason) => { notice?.resolve(reason); setNotice(null); }} />
    </div>
  );
}