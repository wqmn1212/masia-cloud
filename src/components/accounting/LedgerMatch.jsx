import React from 'react';
import { CheckCircle2, Loader2, Scale } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLedgerMatch } from './useAccounting';
import { money } from './accountingMeta';

/** 정산 대시보드와 회계 정산의 수익이 같은지 알려 주고, 다르면 한 번에 맞춘다 */
export default function LedgerMatch({ onSync, busy }) {
  const m = useLedgerMatch();
  if (!m) return null;
  if (!m.diff.length) return (
    <p className="flex items-center gap-2 text-caption text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-success-text" />정산 대시보드와 같은 금액입니다 (수익 {money(m.settlement, 'CNY')})</p>
  );
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning/5 p-4">
      <Scale className="h-5 w-5 shrink-0 text-warning-text" />
      <div className="min-w-[220px] flex-1">
        <p className="text-body font-semibold">정산 대시보드와 금액이 다른 거래가 {m.diff.length}건 있습니다</p>
        <p className="text-caption text-muted-foreground">정산 {money(m.settlement, 'CNY')} · 회계 {money(m.accounting, 'CNY')}. 초안은 정산 원장에 맞추고, 확정했거나 직접 고친 기록은 금액을 바꾸지 않고 확인 표시만 합니다.</p>
      </div>
      <Button size="sm" onClick={() => onSync(m.tenants)} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}원장과 맞추기</Button>
    </div>
  );
}
