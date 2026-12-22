import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { REMITTANCE_FOR_STAGE } from '@/components/files/documentTypes';
import { paymentQueue, overdueQueue, claimQueue } from '@/lib/adminInbox';

// 관리자 할 일 자료. '관리자 할 일'과 '오늘 할 일' 두 화면이 같은 조회를 함께 쓴다 (팀원은 부르지 않는다)
export const isAdminTier = (user) => ['master', 'service'].includes(user?.account_tier);

export function useFactorySubmissions(enabled) {
  return useQuery({ queryKey: ['admin-inbox', 'factory-requests'], enabled, queryFn: async () => (await base44.entities.FactoryRequest.filter({ status: 'OPEN' }, '-last_submitted_at', 100)).filter((r) => (r.items || []).some((i) => i.status === 'SUBMITTED')) });
}

export function useReorderPlans(enabled) {
  return useQuery({
    queryKey: ['admin-inbox', 'reorder-plans'], enabled,
    queryFn: async () => {
      const until = new Date(Date.now() + (9 + 14 * 24) * 3600000).toISOString().slice(0, 10);
      const rows = (await base44.entities.ProductPlan.filter({}, 'order_by', 200)).filter((p) => p.order_by && p.order_by <= until);
      const names = {};
      for (const id of [...new Set(rows.map((p) => p.company_id))]) names[id] = (await base44.entities.Company.get(id).catch(() => null))?.company_name || '';
      return rows.map((p) => ({ ...p, company_name: names[p.company_id] }));
    },
  });
}

export function useAdminInbox(user) {
  const enabled = isAdminTier(user);
  const status = useQuery({ queryKey: ['admin-inbox', 'status'], enabled, queryFn: async () => (await base44.functions.invoke('assistantStatus', { topic: 'all' })).data });
  const accounts = useQuery({ queryKey: ['admin-inbox', 'accounts'], enabled, queryFn: () => base44.entities.FactoryAccount.filter({ status: 'PENDING' }, '-proposed_at', 50) });
  const payments = useQuery({
    queryKey: ['admin-inbox', 'payments'], enabled,
    queryFn: async () => {
      const stages = await base44.entities.PaymentStage.filter({ approval_status: 'PENDING' }, '-updated_date', 200);
      const receipts = (await Promise.all(Object.values(REMITTANCE_FOR_STAGE).map((t) => base44.entities.CardAttachment.filter({ document_type: t }, '-created_date', 300)))).flat();
      return { queue: paymentQueue(stages, receipts), overdue: overdueQueue(stages) };
    },
  });
  const claims = useQuery({ queryKey: ['admin-inbox', 'claims'], enabled, queryFn: async () => claimQueue(await base44.entities.QualityClaim.filter({}, '-submitted_at', 200)) });
  const quotes = useQuery({ queryKey: ['admin-inbox', 'quotes'], enabled, queryFn: async () => (await base44.functions.invoke('quoteApproval', { action: 'queue' })).data });
  const unassigned = useQuery({ queryKey: ['admin-inbox', 'unassigned'], enabled, queryFn: async () => (await base44.functions.invoke('inquiryIntake', { action: 'unassigned' })).data });
  const factory = useFactorySubmissions(enabled);
  const cardIds = useMemo(() => [...new Set([...(payments.data?.queue || []), ...(payments.data?.overdue || []), ...(claims.data || []), ...(factory.data || [])].map((r) => r.card_id).filter(Boolean))], [payments.data, claims.data, factory.data]);
  const cards = useQuery({
    queryKey: ['admin-inbox', 'cards', cardIds],
    enabled: enabled && cardIds.length > 0,
    queryFn: async () => Object.fromEntries((await Promise.all(cardIds.map((id) => base44.entities.TaskCard.get(id).catch(() => null)))).filter(Boolean).map((c) => [c.id, c])),
  });
  return { status, accounts, payments, claims, quotes, unassigned, factory, cards: cards.data || {} };
}
