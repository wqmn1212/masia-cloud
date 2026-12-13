import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { buildQuery, accountingKey } from '@/lib/accountingApi';

const E = () => base44.entities.AccountingMaster;
const SUMS = ['inflow_usd', 'outflow_usd', 'signed_usd'];

// 합계 · 묶음 집계는 서버에서, 거래표는 한 페이지씩 (더 보기)
export function useAccounting(filters) {
  const query = buildQuery(filters);
  const k = [...accountingKey, query];
  const totals = useQuery({
    queryKey: [...k, 'totals'],
    queryFn: async () => {
      const [{ rows }, confirmed] = await Promise.all([
        E().aggregate({ query, groupBy: 'transaction_type', sum: SUMS }),
        // 확정 기준 잔액 (초안·자동 계산 제외)
        E().aggregate({ query: { ...query, status: 'CONFIRMED' }, sum: ['signed_usd'] }),
      ]);
      const t = { inflow: 0, outflow: 0, adjust: 0, balance: 0, confirmedBalance: confirmed.rows?.[0]?.sum_signed_usd || 0, drafts: 0 };
      for (const r of rows || []) {
        t.inflow += r.sum_inflow_usd || 0;
        t.outflow += r.sum_outflow_usd || 0;
        if (r.transaction_type === 'ADJUSTMENT') t.adjust += r.sum_signed_usd || 0;
        t.balance += r.sum_signed_usd || 0;
        t.drafts += r.count || 0;
      }
      t.drafts = Math.max(0, t.drafts - (confirmed.rows?.[0]?.count || 0));
      return t;
    },
  });
  const rows = useInfiniteQuery({
    queryKey: [...k, 'rows'],
    queryFn: ({ pageParam }) => E().filter(query, { sort: '-txn_date', limit: 50, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: null,
    getNextPageParam: (p) => (p.has_more ? p.next_cursor : undefined),
  });
  const reviewQuery = { ...query, $or: [{ needs_review: true }, { is_verified: false }] };
  const review = useQuery({ queryKey: [...k, 'review'], queryFn: () => E().filter(reviewQuery, { sort: '-txn_date', limit: 50 }) });
  const reviewCount = useQuery({ queryKey: [...k, 'reviewCount'], queryFn: () => E().count(reviewQuery) });
  return { query, totals, rows, review, reviewCount };
}

export function useBreakdown(filters, groupBy) {
  const query = buildQuery(filters);
  return useQuery({
    queryKey: [...accountingKey, query, 'by', groupBy],
    queryFn: async () => ((await E().aggregate({ query, groupBy, sum: SUMS })).rows || []).sort((a, b) => (b.sum_signed_usd || 0) - (a.sum_signed_usd || 0)),
  });
}

export function useDistinct(field) {
  return useQuery({ queryKey: [...accountingKey, 'distinct', field], queryFn: async () => ((await E().list({ distinct: field })).items || []).filter(Boolean).sort() });
}