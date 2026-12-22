import React from 'react';
import { Card } from '@/components/ui/card';
import { DollarSign, TrendingUp, Crown, AlertCircle } from 'lucide-react';
import { countedProfit, isReceived, needsMargin, splitLedger } from '@/lib/settlementRule';

export default function LedgerSummaryCards({ ledgers }) {
  const totalExpectedKickback = ledgers.reduce((s, l) => s + (Number(l.expected_kickback_usd) || 0), 0);
  const totalActualRmb = ledgers.reduce((s, l) => s + countedProfit(l), 0);
  const totalHQShare = ledgers.reduce((s, l) => s + splitLedger(l).hq, 0);
  const received = ledgers.filter(isReceived);
  const missing = received.filter(needsMargin).length;

  const cards = [
    {
      label: '예상 마진 합계',
      value: `$${totalExpectedKickback.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      sub: '견적으로 계산한 참고 값 (합계에 안 넣음)',
      icon: DollarSign,
      bg: 'bg-warning/10',
      iconColor: 'text-warning-text',
      valueColor: 'text-warning-text',
    },
    {
      label: '수익 합계',
      value: `¥${totalActualRmb.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      sub: `선금 받은 ${received.length}건 중 실제 마진 입력 ${received.length - missing}건`,
      icon: TrendingUp,
      bg: 'bg-accent/10',
      iconColor: 'text-accent',
      valueColor: 'text-accent',
    },
    {
      label: '본사 몫 합계 (50%)',
      value: `¥${totalHQShare.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      sub: '월 고정비와 따로 계산',
      icon: Crown,
      bg: 'bg-primary/10',
      iconColor: 'text-primary',
      valueColor: 'text-primary',
    },
    {
      label: '실제 마진 입력 필요',
      value: `${missing}건`,
      sub: '입력하기 전에는 0원으로 계산',
      icon: AlertCircle,
      bg: 'bg-destructive/10',
      iconColor: 'text-destructive',
      valueColor: 'text-destructive',
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((c) => (
        <Card key={c.label} className={`p-4 ${c.bg} border-0`}>
          <div className="flex items-start justify-between">
            <div>
              <p className="text-caption font-medium text-muted-foreground">{c.label}</p>
              <p className={`text-xl font-extrabold font-mono mt-1 ${c.valueColor}`}>{c.value}</p>
              <p className="text-micro text-muted-foreground mt-0.5">{c.sub}</p>
            </div>
            <c.icon className={`w-5 h-5 ${c.iconColor}`} />
          </div>
        </Card>
      ))}
    </div>
  );
}