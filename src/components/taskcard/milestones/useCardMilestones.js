import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { MILESTONE_TEMPLATES, buildPlan, cardSummary, deliveryMilestone } from '@/lib/milestones';
import { useWorkT } from '@/lib/workI18n';

// askNotice({ before, after, draft }) → Promise<사유>: 납품일 변경 안내 대화상자 (없으면 기본 입력창)
export default function useCardMilestones(card, { askNotice } = {}) {
  const { tr } = useWorkT();
  const askReason = async (ctx) => (askNotice ? await askNotice(ctx) : window.prompt(tr('예정 납품일이 바뀝니다. 변경 사유를 입력하세요 (고객 공개 카드는 고객에게 안내됩니다).'), ctx.draft || '')) || ctx.draft || '마일스톤 일정 조정';
  const qc = useQueryClient();
  const key = ['card-milestones', card.id];
  const { data: list = [], isLoading } = useQuery({ queryKey: key, queryFn: () => base44.entities.CardMilestone.filter({ card_id: card.id }, 'seq', 100) });
  const { data: holidays = [] } = useQuery({ queryKey: ['china-holidays'], queryFn: () => base44.entities.ChinaHoliday.list('-start_date', 200) });

  const refresh = () => ['task-cards', 'card-schedule', 'collaboration-history', 'client-card-detail'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  // 카드 요약값 동기화. 납품일은 확정 후에만, 서버 경로(이력·고객 알림)로 반영한다.
  // fixedReason: 계획 확정처럼 시스템이 정한 사유는 묻지 않는다. draft: 안내창에 미리 채울 설명.
  const syncCard = async (items, confirmed, { fixedReason, draft } = {}) => {
    await base44.entities.TaskCard.update(card.id, cardSummary(items, confirmed));
    if (confirmed) {
      const d = deliveryMilestone(items);
      const next = d ? d.actual_date || d.planned_date : '';
      if (next && next !== card.delivery_date) {
        const reason = fixedReason || await askReason({ before: card.delivery_date || '', after: next, draft: draft ?? d.delay_reason ?? '' });
        await base44.functions.invoke('manageCardCollaboration', { action: 'milestone_delivery', card_id: card.id, reason });
      }
    }
    qc.invalidateQueries({ queryKey: key });
    refresh();
  };

  const create = async (tplKey, start, includeOptional) => {
    const steps = MILESTONE_TEMPLATES[tplKey].steps.filter((st) => includeOptional || !st.optional);
    const plan = buildPlan(steps, start, holidays);
    const rows = await base44.entities.CardMilestone.bulkCreate(plan.map((p) => ({
      ...p, tenant_id: card.tenant_id, card_id: card.id, client_id: card.client_id, template_key: tplKey, status: 'pending',
    })));
    await base44.entities.TaskCard.update(card.id, {
      milestone_template_id: tplKey, plan_confirmed_at: null,
      pre_milestone_schedule: { delivery_date: card.delivery_date || '', delivery_date_mode: card.delivery_date_mode || 'AUTO' },
    });
    await syncCard(rows, false);
  };

  const confirmed = !!card.plan_confirmed_at;

  // 수정·완료는 서버 함수가 권한(담당자/관리자)과 QC 보고서를 검사한다
  const act = async (payload) => {
    const res = await base44.functions.invoke('cardMilestoneAction', { card_id: card.id, ...payload }).catch((e) => e.response || { data: { error: e.message } });
    if (res.data?.error) { window.alert(tr(res.data.error)); return null; }
    return res.data;
  };

  const update = async (m, patch) => {
    const r = await act({ action: 'update', milestone_id: m.id, patch });
    if (!r) return false;
    if ('planned_date' in patch || 'actual_date' in patch) await syncCard(r.list, confirmed);
    else qc.invalidateQueries({ queryKey: key });
    return true;
  };

  const confirm = async () => {
    await base44.entities.CardMilestone.bulkUpdate(list.map((m) => ({ id: m.id, baseline_date: m.planned_date })));
    await base44.entities.TaskCard.update(card.id, { plan_confirmed_at: new Date().toISOString(), delivery_date_mode: 'MANUAL' });
    await syncCard(list.map((m) => ({ ...m, baseline_date: m.planned_date })), true, { fixedReason: '마일스톤 계획 확정' });
  };

  // 완료: 계획보다 늦으면 뒤 단계를 같은 근무일 수만큼 민다
  const complete = async (m, actual, shift, qcId) => {
    const r = await act({ action: 'complete', milestone_id: m.id, actual_date: actual, shift, qc_report_id: qcId || null });
    if (!r) return false;
    await syncCard(r.list, confirmed, { draft: r.late ? m.delay_reason || '' : undefined });
    return true;
  };

  const { data: team = [] } = useQuery({ queryKey: ['milestone-team', card.id], queryFn: async () => (await act({ action: 'team' }))?.users || [] });

  const reset = async () => {
    await base44.entities.CardMilestone.deleteMany({ card_id: card.id });
    await base44.entities.TaskCard.update(card.id, { milestone_template_id: null, plan_confirmed_at: null, current_milestone_label: null, current_milestone_label_cn: null, delay_days: 0, overdue_steps: 0 });
    // 확정 후 다시 만들기: 원래 납품일·방식으로 되돌리고 이력을 남긴다
    if (confirmed) await base44.functions.invoke('manageCardCollaboration', { action: 'milestone_reset', card_id: card.id, reason: '마일스톤 계획 다시 만들기' });
    qc.invalidateQueries({ queryKey: key });
    refresh();
  };

  // 단계 추가·삭제·완료 취소 (서버에서 관리자 권한 검사)
  const structural = async (payload) => {
    const r = await act(payload);
    if (r) await syncCard(r.list, confirmed);
    return !!r;
  };
  const addStep = (data) => structural({ action: 'add', ...data });
  const removeStep = (m) => structural({ action: 'remove', milestone_id: m.id });
  const reopen = (m) => structural({ action: 'reopen', milestone_id: m.id });
  // 끌어서 순서 변경: 화면에 먼저 반영하고 서버에 저장한다 (실패하면 다시 불러온다)
  const reorder = async (ids) => {
    qc.setQueryData(key, ids.map((id, i) => ({ ...list.find((x) => x.id === id), seq: i })));
    const ok = await structural({ action: 'reorder', order: ids });
    if (!ok) qc.invalidateQueries({ queryKey: key });
    return ok;
  };

  return { list, isLoading, create, update, confirm, complete, reset, team, act, addStep, removeStep, reopen, reorder };
}