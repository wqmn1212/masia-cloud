import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ChevronDown, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { accountingAction, afterLedgerSaved, SYNC_FAILED } from '@/lib/accountingApi';
import { missingLedgers } from '@/lib/settlementRule';
import { quoteAmount } from '@/lib/quoteAmount';

const HIDE_KEY = 'settlement-missing-hidden';
const readHidden = () => { try { return JSON.parse(localStorage.getItem(HIDE_KEY)) || []; } catch { return []; } };
const usdOf = (q) => quoteAmount(q).usd;

/** 입금 확인은 됐는데 정산 원장이 없는 거래. 사람이 하나씩 확인하고 추가한다 (자동으로 만들지 않는다) */
export default function MissingLedgers({ ledgers, cards }) {
  const [open, setOpen] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [hidden, setHidden] = useState(readHidden);
  const [dates, setDates] = useState({});
  const [busy, setBusy] = useState('');
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: stages = [] } = useQuery({
    queryKey: ['approved-payment-stages'],
    queryFn: () => base44.entities.PaymentStage.filter({ approval_status: 'APPROVED' }, '-created_date', 1000),
  });
  const ids = missingLedgers({ stages, ledgers, cards, usdOf }).map((r) => r.card.id).sort();
  const { data: quotes = [], isLoading: quotesLoading } = useQuery({
    queryKey: ['missing-ledger-quotes', ids],
    enabled: open && ids.length > 0,
    queryFn: () => base44.entities.Quotation.filter({ card_id: { $in: ids } }, '-updated_date', 500),
  });
  const all = missingLedgers({ stages, ledgers, cards, quotes, usdOf });
  const waiting = all.filter((r) => !hidden.includes(r.card.id));
  const rows = showHidden ? all : waiting;
  if (!all.length) return null;

  const toggleHidden = (id) => {
    const next = hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id];
    setHidden(next);
    try { localStorage.setItem(HIDE_KEY, JSON.stringify(next)); } catch { /* 저장이 막힌 브라우저에서는 이번 화면에서만 숨긴다 */ }
  };
  const add = async (row) => {
    setBusy(row.card.id);
    try {
      const res = await accountingAction('create_ledger', { card_id: row.card.id, project_date: dates[row.card.id] ?? row.date });
      const ok = await afterLedgerSaved(queryClient, row.card.id, res.ledger?.tenant_id);
      toast({ title: '정산 원장을 추가했습니다', description: ok ? '아래 표에서 실제 마진을 입력하면 수익에 들어갑니다.' : SYNC_FAILED });
    } catch (e) {
      toast({ title: '원장을 추가하지 못했습니다', description: e.message, variant: 'destructive' });
    } finally { setBusy(''); }
  };

  return (
    <div className="rounded-xl border border-warning/40 bg-warning/5">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left">
        <AlertTriangle className="h-5 w-5 shrink-0 text-warning-text" />
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold">원장이 없는 거래 {waiting.length}건</span>
          <span className="block text-caption text-muted-foreground">입금은 확인됐지만 정산 원장이 없어 수익에 빠져 있습니다. 이미 따로 정산한 거래는 숨길 수 있습니다.</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-warning/30 p-4">
          {rows.length === 0 && <p className="text-body text-muted-foreground">남은 거래가 없습니다.</p>}
          {rows.map((r) => {
            const id = r.card.id, date = dates[id] ?? r.date;
            return (
              <div key={id} className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-3">
                <div className="min-w-[200px] flex-1">
                  <a href={`/task-board?card=${id}&tab=settlement`} className="block truncate text-body font-medium hover:text-primary hover:underline">{r.card.title}</a>
                  <p className="text-caption text-muted-foreground">
                    {r.card.client_name || '고객 미지정'} · {r.balance ? '잔금까지 입금' : '선금 입금'} · {quotesLoading ? '견적 확인 중…'
                      : r.quotes ? `수락한 견적 ${r.quotes}건 $${r.sales_usd.toLocaleString()} (예상 마진 $${r.expected_usd.toLocaleString()})` : '수락한 견적이 없어 추가한 뒤 금액을 확인해야 합니다'}
                  </p>
                </div>
                <label className="text-caption text-muted-foreground">거래일
                  <Input type="date" value={date} onChange={(e) => setDates((d) => ({ ...d, [id]: e.target.value }))} className="mt-1 h-9 w-40" />
                </label>
                <Button size="sm" className="h-9" disabled={!date || !!busy} onClick={() => add(r)}>{busy === id && <Loader2 className="h-4 w-4 animate-spin" />}원장 추가</Button>
                <Button size="sm" variant="ghost" className="h-9" onClick={() => toggleHidden(id)}>{hidden.includes(id) ? '다시 보이기' : '따로 정산함 · 숨기기'}</Button>
              </div>
            );
          })}
          {hidden.some((id) => all.some((r) => r.card.id === id)) && (
            <button type="button" onClick={() => setShowHidden(!showHidden)} className="text-caption text-primary hover:underline">{showHidden ? '숨긴 거래 접기' : `숨긴 거래 ${all.length - waiting.length}건 보기`}</button>
          )}
          <p className="text-caption text-muted-foreground">숨긴 표시는 이 브라우저에만 저장됩니다.</p>
        </div>
      )}
    </div>
  );
}
