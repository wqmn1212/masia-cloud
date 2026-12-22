import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Calculator, Plus, RefreshCw, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import AccountingSummary from '@/components/accounting/AccountingSummary';
import AccountingFilters from '@/components/accounting/AccountingFilters';
import ReviewList from '@/components/accounting/ReviewList';
import BreakdownTable from '@/components/accounting/BreakdownTable';
import CategoryMaster from '@/components/accounting/CategoryMaster';
import TransactionTable from '@/components/accounting/TransactionTable';
import EntryFormDialog from '@/components/accounting/EntryFormDialog';
import EntryDetailDialog from '@/components/accounting/EntryDetailDialog';
import LedgerMatch from '@/components/accounting/LedgerMatch';
import { useAccounting } from '@/components/accounting/useAccounting';
import { accountingAction, accountingKey } from '@/lib/accountingApi';

const EMPTY = { from: '', to: '', client: '', status: '', search: '', category: '' };

// 회계 정산: 카드 완료 자동 마진 · 기존 원장 · 직접 입력 거래를 모아 잔액과 증빙을 관리한다
export default function Accounting() {
  const qc = useQueryClient();
  const [filters, setFilters] = useState(EMPTY);
  const [tab, setTab] = useState('dashboard');
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState(null); // null 닫힘 · {} 새 거래 · record 보정
  const [importing, setImporting] = useState(false);
  const { totals, rows, review, reviewCount } = useAccounting(filters);
  const list = rows.data?.pages.flatMap((p) => p.items) || [];
  const refresh = () => qc.invalidateQueries({ queryKey: accountingKey });

  const act = async (action, payload) => {
    try {
      const res = await accountingAction(action, payload);
      refresh();
      if (action === 'remove') { setDetail(null); toast({ title: '삭제했습니다' }); return; }
      if (res.record) setDetail(res.record);
      if (action === 'confirm') toast({ title: '정산을 확정했습니다' });
      if (action === 'reject') toast({ title: '반려했습니다' });
    } catch (e) { toast({ title: '처리하지 못했습니다', description: e.message, variant: 'destructive' }); }
  };
  const save = async (data) => {
    const res = await accountingAction('save', { id: form?.id, data });
    refresh(); setForm(null); setDetail(res.record);
    toast({ title: '저장했습니다' });
  };
  const importLedger = async (tenants = ['']) => {
    setImporting(true);
    try {
      const sum = { created: 0, updated: 0, flagged: 0 };
      for (const t of tenants) { const res = await accountingAction('import_ledger', t ? { tenant_id: t } : {}); for (const k in sum) sum[k] += res[k] || 0; }
      refresh(); qc.invalidateQueries({ queryKey: ['ledgers'] });
      const parts = [sum.created && `새로 ${sum.created}건`, sum.updated && `금액 맞춤 ${sum.updated}건`, sum.flagged && `직접 확인할 기록 ${sum.flagged}건`].filter(Boolean);
      toast({ title: parts.length ? '정산 원장과 맞췄습니다' : '이미 정산 원장과 같습니다', description: parts.join(' · ') });
    } catch (e) { toast({ title: '맞추지 못했습니다', description: e.message, variant: 'destructive' }); } finally { setImporting(false); }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10"><Calculator className="h-5 w-5 text-primary" /></div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">회계 정산</h1>
            <p className="text-body text-muted-foreground">카드 완료 자동 마진 · 기존 정산 원장 · 직접 입력 거래를 묶어 잔액과 증빙을 관리합니다</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => importLedger()} disabled={importing}>{importing ? <Loader2 className="animate-spin" /> : <RefreshCw />}원장과 맞추기</Button>
          <Button onClick={() => setForm({})}><Plus />거래 입력</Button>
        </div>
      </div>
      <LedgerMatch busy={importing} onSync={importLedger} />
      <AccountingFilters value={filters} onChange={setFilters} />
      <AccountingSummary totals={totals.data || { inflow: 0, outflow: 0, adjust: 0, balance: 0 }} loading={totals.isLoading} />
      <p className="text-micro text-muted-foreground">잔액 = 유입 − 지출(샘플비 · 활동비 · 기타 비용) + 조정. 유입은 선금을 받은 거래의 실제 마진이며, 실제 마진을 입력하기 전에는 0원입니다. 아래 표는 USD 환산 기준. 초안은 관리자가 확정하기 전 계산값입니다.</p>

      <div className="flex w-fit rounded-lg bg-muted p-1">
        {[['dashboard', '요약'], ['master', '회계 마스터']].map(([k, label]) => (
          <button key={k} onClick={() => { setTab(k); if (k === 'dashboard') setFilters((f) => ({ ...f, category: '' })); }} className={`rounded-md px-4 py-1.5 text-label transition-colors ${tab === k ? 'bg-card font-semibold shadow-sm' : 'text-muted-foreground'}`}>{label}</button>
        ))}
      </div>

      {tab === 'dashboard' ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <ReviewList rows={review.data?.items || []} total={reviewCount.data} onOpen={setDetail} />
          <BreakdownTable filters={filters} onPick={(p) => setFilters((f) => ({ ...f, ...p }))} />
        </div>
      ) : (
        <CategoryMaster filters={filters} selected={filters.category} onSelect={(category) => setFilters((f) => ({ ...f, category }))} />
      )}

      <div className="rounded-2xl border bg-card">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <h2 className="text-title font-semibold">상세 거래{filters.category ? ` · ${filters.category}` : ''}</h2>
          {rows.isLoading && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
        </div>
        <TransactionTable rows={list} onOpen={setDetail} empty={rows.isLoading ? '불러오는 중…' : '조건에 맞는 거래가 없습니다. 원장과 맞추기를 누르거나 거래를 입력하세요'} />
        {rows.hasNextPage && (
          <div className="border-t p-3 text-center">
            <Button variant="ghost" onClick={() => rows.fetchNextPage()} disabled={rows.isFetchingNextPage}>{rows.isFetchingNextPage && <Loader2 className="animate-spin" />}더 보기</Button>
          </div>
        )}
      </div>

      <EntryDetailDialog record={detail} onClose={() => setDetail(null)} onAction={act} onEdit={(r) => { setDetail(null); setForm(r); }} />
      <EntryFormDialog open={!!form} record={form?.id ? form : null} onClose={() => setForm(null)} onSave={save} />
    </div>
  );
}