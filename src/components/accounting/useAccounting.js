import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { buildQuery, accountingKey } from '@/lib/accountingApi';
import { compareWithAccounting } from '@/lib/settlementRule';

const E = () => base44.entities.AccountingMaster;
const SUMS = ['inflow_usd', 'outflow_usd', 'signed_usd', 'signed_cny'];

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
        E().aggregate({ query: { ...query, status: 'CONFIRMED' }, sum: ['signed_usd', 'signed_cny'] }),
      ]);
      const t = { inflow: 0, outflow: 0, adjust: 0, balance: 0, confirmedBalance: confirmed.rows?.[0]?.sum_signed_usd || 0, drafts: 0,
        cny: { inflow: 0, outflow: 0, adjust: 0, balance: 0, confirmedBalance: confirmed.rows?.[0]?.sum_signed_cny || 0 } };
      for (const r of rows || []) {
        t.inflow += r.sum_inflow_usd || 0;
        t.outflow += r.sum_outflow_usd || 0;
        if (r.transaction_type === 'ADJUSTMENT') t.adjust += r.sum_signed_usd || 0;
        t.balance += r.sum_signed_usd || 0;
        const c = r.sum_signed_cny || 0;
        t.cny.balance += c;
        if (r.transaction_type === 'INFLOW_MARGIN') t.cny.inflow += c; else if (r.transaction_type === 'ADJUSTMENT') t.cny.adjust += c; else t.cny.outflow -= c;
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

// 정산 대시보드(정산 원장)와 회계의 마진 유입을 비교한다 (필터와 상관없이 전체)
export function useLedgerMatch() {
  const ledgers = useQuery({ queryKey: ['ledgers'], queryFn: () => base44.entities.FinancialLedger.list('-project_date', 500) });
  const records = useQuery({ queryKey: [...accountingKey, 'margins'], queryFn: () => E().filter({ transaction_type: 'INFLOW_MARGIN' }, '-txn_date', 2000) });
  if (!ledgers.isSuccess || !records.isSuccess) return null;
  const list = Array.isArray(records.data) ? records.data : records.data?.items || [];
  const tenantOf = Object.fromEntries(ledgers.data.map((l) => [l.id, l.tenant_id || '']));
  const match = compareWithAccounting(ledgers.data, list);
  return { ...match, tenants: [...new Set(match.diff.map((id) => tenantOf[id]))] };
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