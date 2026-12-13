import React from 'react';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, Paperclip } from 'lucide-react';
import { TXN_TYPES, PAYMENT_METHODS, STATUS, money, hasEvidence } from './accountingMeta';

// 상세 거래표: 유형 · 날짜 · 고객/프로젝트 · 원 금액 · USD 환산 · 결제 방식 · 증빙 · 확정 상태
export default function TransactionTable({ rows, onOpen, empty = '조건에 맞는 거래가 없습니다' }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-label">
        <thead>
          <tr className="border-b bg-muted/40 text-caption text-muted-foreground">
            <th className="p-3 text-left font-medium">유형</th>
            <th className="p-3 text-left font-medium">거래일</th>
            <th className="p-3 text-left font-medium">고객 · 프로젝트</th>
            <th className="p-3 text-right font-medium">원 금액</th>
            <th className="p-3 text-right font-medium">USD 환산</th>
            <th className="p-3 text-left font-medium">결제 방식</th>
            <th className="p-3 text-center font-medium">증빙</th>
            <th className="p-3 text-center font-medium">상태</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={8} className="py-12 text-center text-muted-foreground">{empty}</td></tr>}
          {rows.map((r) => {
            const t = TXN_TYPES[r.transaction_type] || TXN_TYPES.OUTFLOW_COST;
            const st = STATUS[r.status] || STATUS.DRAFT;
            return (
              <tr key={r.id} onClick={() => onOpen?.(r)} className="cursor-pointer border-b transition-colors hover:bg-muted/30">
                <td className="p-3"><Badge className={`border-0 text-micro ${t.className}`}>{t.label}</Badge></td>
                <td className="whitespace-nowrap p-3 text-caption text-muted-foreground">{r.txn_date || '—'}</td>
                <td className="max-w-[260px] p-3">
                  <p className="truncate font-medium">{r.client_name || '고객 미지정'}</p>
                  <p className="truncate text-caption text-muted-foreground">{r.card_title || r.category || '프로젝트 미연결'}</p>
                </td>
                <td className="whitespace-nowrap p-3 text-right font-mono">{money(r.amount, r.currency)}</td>
                <td className={`whitespace-nowrap p-3 text-right font-mono font-semibold ${r.signed_usd < 0 ? 'text-warning-text' : ''}`}>{money(r.signed_usd)}</td>
                <td className="whitespace-nowrap p-3 text-caption">{PAYMENT_METHODS[r.payment_method] || '—'}</td>
                <td className="p-3 text-center">
                  {hasEvidence(r)
                    ? <Paperclip className="mx-auto h-4 w-4 text-success-text" aria-label="증빙 있음" />
                    : <AlertTriangle className="mx-auto h-4 w-4 text-warning" aria-label="증빙 없음" />}
                </td>
                <td className="p-3 text-center">
                  <span className="inline-flex items-center gap-1">
                    <Badge className={`border-0 text-micro ${st.className}`}>{st.label}</Badge>
                    {r.needs_review && <span className="h-2 w-2 rounded-full bg-warning" title={r.review_reason} />}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}