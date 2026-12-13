import React from 'react';
import { ArrowDownLeft, ArrowUpRight, Scale, Wallet } from 'lucide-react';
import { money } from './accountingMeta';

// 핵심 합계 4칸 (USD 환산)
export default function AccountingSummary({ totals, loading }) {
  const items = [
    { key: 'inflow', label: '유입 (마진)', icon: ArrowDownLeft, tone: 'text-success-text', value: totals.inflow },
    { key: 'outflow', label: '지출 (샘플·활동·비용)', icon: ArrowUpRight, tone: 'text-warning-text', value: -totals.outflow },
    { key: 'adjust', label: '조정 · 상계', icon: Scale, tone: 'text-chart-4', value: totals.adjust },
    { key: 'balance', label: '마진 잔액', icon: Wallet, tone: 'text-primary', value: totals.balance, strong: true,
      sub: totals.drafts > 0 ? `확정만 ${money(totals.confirmedBalance)} · 미확정 ${totals.drafts}건 포함` : '모두 확정된 금액' },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(({ key, label, icon: Icon, tone, value, strong, sub }) => (
        <div key={key} className={`rounded-2xl border bg-card p-5 transition-shadow hover:shadow-sm ${strong ? 'ring-1 ring-primary/20' : ''}`}>
          <div className="flex items-center gap-2 text-caption text-muted-foreground">
            <Icon className={`h-4 w-4 ${tone}`} />{label}
          </div>
          <p className={`mt-3 font-mono text-2xl font-bold tracking-tight ${strong ? tone : ''}`}>
            {loading ? <span className="inline-block h-7 w-28 animate-pulse rounded bg-muted" /> : money(value)}
          </p>
          {sub && !loading && <p className="mt-1 text-micro text-muted-foreground">{sub}</p>}
        </div>
      ))}
    </div>
  );
}