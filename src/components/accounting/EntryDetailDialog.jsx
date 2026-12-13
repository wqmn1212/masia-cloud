import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ExternalLink, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { TXN_TYPES, PAYMENT_METHODS, STATUS, SOURCES, money } from './accountingMeta';
import EvidencePanel from './EvidencePanel';
import EntryHistory from './EntryHistory';

// 거래 상세: 계산 근거 · 증빙 연결 · 확정 / 반려 / 수정 / 삭제
export default function EntryDetailDialog({ record: r, onClose, onAction, onEdit }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');
  if (!r) return null;
  const run = async (action, payload) => { setBusy(action); try { await onAction(action, { id: r.id, ...payload }); } finally { setBusy(''); } };
  const b = r.calc_basis || {};
  return (
    <Dialog open={!!r} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle className="flex flex-wrap items-center gap-2">
          {TXN_TYPES[r.transaction_type]?.label} <Badge className={`border-0 ${STATUS[r.status]?.className}`}>{STATUS[r.status]?.label}</Badge>
          <span className="text-caption font-normal text-muted-foreground">{SOURCES[r.source]}</span>
        </DialogTitle></DialogHeader>
        {r.needs_review && <p className="flex items-start gap-2 rounded-lg bg-warning/10 p-3 text-caption text-warning-text"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{r.review_reason}</p>}
        <div className="grid grid-cols-2 gap-3 rounded-xl border p-4 text-label sm:grid-cols-3">
          <Field k="프로젝트" v={r.card_id ? <Link to={`/task-board?card=${r.card_id}`} className="inline-flex items-center gap-1 text-primary hover:underline">{r.card_title || '카드'}<ExternalLink className="h-3 w-3" /></Link> : '미연결'} />
          <Field k="고객사" v={r.client_name || '—'} />
          <Field k="분류" v={r.category || '미분류'} />
          <Field k="거래일" v={r.txn_date} />
          <Field k="원 금액" v={money(r.amount, r.currency)} />
          <Field k="USD 환산 (잔액 기여)" v={<span className="font-mono font-semibold">{money(r.signed_usd)}</span>} />
          <Field k="CNY 환산" v={money(r.signed_cny, 'CNY')} />
          <Field k="환산 기준" v={`1 USD = ${r.rate_usd_cny || '—'} CNY / ${r.rate_usd_krw || '—'} KRW`} />
          <Field k="결제 방식" v={PAYMENT_METHODS[r.payment_method] || '—'} />
          {r.description && <div className="col-span-full"><Field k="내역" v={r.description} /></div>}
          {(b.client_total_usd != null || b.recalc) && (
            <div className="col-span-full rounded-lg bg-muted/40 p-3 text-caption">
              계산 근거 ({b.from === 'ledger' ? '기존 원장' : '견적'}): 고객 최종가 {money(b.client_total_usd)} − 공장 원가{(b.quotes || []).some((q) => q.logistics_included) ? '·포함 물류비' : ''} {money(b.factory_cost_usd)} = {money((b.client_total_usd || 0) - (b.factory_cost_usd || 0))}
              {(b.quotes || []).length > 0 && (
                <ul className="mt-1.5 space-y-0.5">
                  {b.quotes.map((q) => (
                    <li key={q.quotation_id} className="flex flex-wrap gap-x-2">
                      <span className="min-w-0 flex-1 truncate">{q.title || '견적'}</span>
                      <span className="font-mono">{money(q.client_usd)} − {q.cost_usd == null ? '원가 모름' : money(q.cost_usd)}{q.logistics_included ? ' (물류비 포함)' : ''} = {q.margin_usd == null ? '—' : money(q.margin_usd)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {b.recalc_margin != null && <span className="block text-warning-text">재계산값 {money(b.recalc_margin)} (확정값은 그대로)</span>}
            </div>
          )}
          {r.confirmed_by_name && <div className="col-span-full text-caption text-muted-foreground">확정: {r.confirmed_by_name} · {r.confirmed_at?.slice(0, 16).replace('T', ' ')}</div>}
        </div>
        <EvidencePanel record={r} onLink={(p) => onAction('link_evidence', { id: r.id, ...p })} />
        <EntryHistory history={r.history} />
        <div className="space-y-2 border-t pt-3">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="확정 메모 또는 반려 사유" />
          <div className="flex flex-wrap justify-end gap-2">
            {r.status === 'DELETED' ? <p className="mr-auto text-caption text-muted-foreground">삭제됨: {r.deleted_by_name} · {r.deleted_at?.slice(0, 16).replace('T', ' ')} (기록은 보관됩니다)</p> : <>
            {r.status !== 'CONFIRMED' && <Button variant="ghost" className="text-destructive" disabled={!!busy} onClick={() => run('remove', { reason })}>삭제</Button>}
            <Button variant="outline" onClick={() => onEdit(r)}>수정</Button>
            {r.status !== 'REJECTED' && <Button variant="outline" disabled={!!busy || !reason.trim()} onClick={() => run('reject', { reason })}>{busy === 'reject' && <Loader2 className="animate-spin" />}반려</Button>}
            <Button disabled={!!busy || (r.status === 'CONFIRMED' && !r.needs_review)} onClick={() => run('confirm', { reason })}>{busy === 'confirm' && <Loader2 className="animate-spin" />}{r.status === 'CONFIRMED' ? (r.needs_review ? '확정값 유지 확인' : '확정됨') : '정산 확정'}</Button>
            </>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Field({ k, v }) {
  return <div className="min-w-0"><p className="text-micro text-muted-foreground">{k}</p><div className="truncate">{v}</div></div>;
}