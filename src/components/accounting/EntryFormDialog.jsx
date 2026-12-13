import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TXN_TYPES, PAYMENT_METHODS, CURRENCIES } from './accountingMeta';

const sel = 'h-9 w-full rounded-md border bg-background px-2 text-label';
const blank = () => ({ transaction_type: 'OUTFLOW_SAMPLE', txn_date: new Date().toISOString().slice(0, 10), currency: 'CNY', amount: '', payment_method: 'BANK', card_id: '', category: '', description: '', rate_usd_cny: '', rate_usd_krw: '', note: '' });

// 거래 입력 · 보정 (환율을 비우면 오늘 환율을 쓴다)
export default function EntryFormDialog({ open, record, onClose, onSave }) {
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const cards = useQuery({ queryKey: ['accounting-cards'], queryFn: () => base44.entities.TaskCard.list('-updated_date', 200), enabled: open });
  useEffect(() => { if (open) { setF(record ? { ...blank(), ...record, amount: record.amount ?? '' } : blank()); setErr(''); } }, [open, record]);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const data = { ...f, amount: Number(f.amount), rate_usd_cny: f.rate_usd_cny ? Number(f.rate_usd_cny) : undefined, rate_usd_krw: f.rate_usd_krw ? Number(f.rate_usd_krw) : undefined };
      await onSave(data);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{record ? '거래 보정' : '거래 입력'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid grid-cols-2 gap-3">
          <div className="col-span-2"><Label>업무 카드</Label>
            <select value={f.card_id || ''} onChange={set('card_id')} className={sel}>
              <option value="">카드 미연결</option>
              {(cards.data || []).map((c) => <option key={c.id} value={c.id}>{c.title}{c.client_name ? ` · ${c.client_name}` : ''}</option>)}
            </select>
          </div>
          <div><Label>거래 유형</Label><select value={f.transaction_type} onChange={set('transaction_type')} className={sel}>{Object.entries(TXN_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
          <div><Label>거래일</Label><Input type="date" value={f.txn_date || ''} onChange={set('txn_date')} required /></div>
          <div><Label>통화</Label><select value={f.currency} onChange={set('currency')} className={sel}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div><Label>금액{f.transaction_type === 'ADJUSTMENT' ? ' (± 부호)' : ''}</Label><Input type="number" step="any" value={f.amount} onChange={set('amount')} required /></div>
          <div><Label>결제 방식</Label><select value={f.payment_method || ''} onChange={set('payment_method')} className={sel}>{Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><Label>분류</Label><Input value={f.category || ''} onChange={set('category')} placeholder="예: 헤어롤" /></div>
          <div><Label>1 USD = ? CNY</Label><Input type="number" step="any" value={f.rate_usd_cny || ''} onChange={set('rate_usd_cny')} placeholder="비우면 오늘 환율" /></div>
          <div><Label>1 USD = ? KRW</Label><Input type="number" step="any" value={f.rate_usd_krw || ''} onChange={set('rate_usd_krw')} placeholder="비우면 오늘 환율" /></div>
          <div className="col-span-2"><Label>내역</Label><Input value={f.description || ''} onChange={set('description')} placeholder="예: 활동비 12월분" /></div>
          {record?.status === 'CONFIRMED' && <p className="col-span-2 text-caption text-warning-text">확정된 기록을 수정하면 초안으로 돌아가 다시 확정해야 합니다.</p>}
          {err && <p className="col-span-2 text-caption text-destructive">{err}</p>}
          <div className="col-span-2 flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose}>취소</Button>
            <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />}저장</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}