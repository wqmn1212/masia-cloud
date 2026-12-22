import React from 'react';
import { ArrowDownLeft, ArrowUpRight, Scale, Wallet } from 'lucide-react';
import { money } from './accountingMeta';

// 핵심 합계 4칸: 위안(정산 대시보드와 같은 단위), 아래에 달러 환산
export default function AccountingSummary({ totals, loading }) {
  const c = totals.cny || {};
  const items = [
    { key: 'inflow', label: '유입 (마진)', icon: ArrowDownLeft, tone: 'text-success-text', value: c.inflow, usd: totals.inflow, sub: '정산 대시보드의 수익과 같은 금액' },
    { key: 'outflow', label: '지출 (샘플·활동·비용)', icon: ArrowUpRight, tone: 'text-warning-text', value: -(c.outflow || 0), usd: -totals.outflow },
    { key: 'adjust', label: '조정 · 상계', icon: Scale, tone: 'text-chart-4', value: c.adjust, usd: totals.adjust },
    { key: 'balance', label: '마진 잔액', icon: Wallet, tone: 'text-primary', value: c.balance, usd: totals.balance, strong: true,
      sub: totals.drafts > 0 ? `확정만 ${money(c.confirmedBalance, 'CNY')} · 미확정 ${totals.drafts}건 포함` : '모두 확정된 금액' },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(({ key, label, icon: Icon, tone, value, usd, strong, sub }) => (
        <div key={key} className={`rounded-2xl border bg-card p-5 transition-shadow hover:shadow-sm ${strong ? 'ring-1 ring-primary/20' : ''}`}>
          <div className="flex items-center gap-2 text-caption text-muted-foreground">
            <Icon className={`h-4 w-4 ${tone}`} />{label}
          </div>
          <p className={`mt-3 font-mono text-2xl font-bold tracking-tight ${strong ? tone : ''}`}>
            {loading ? <span className="inline-block h-7 w-28 animate-pulse rounded bg-muted" /> : money(value, 'CNY')}
          </p>
          {!loading && <p className="mt-0.5 font-mono text-caption text-muted-foreground">{money(usd)}</p>}
          {sub && !loading && <p className="mt-1 text-micro text-muted-foreground">{sub}</p>}
        </div>
      ))}
    </div>
  );
}