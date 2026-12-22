import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { MONTHLY_FEE_RMB, monthlySettlement } from '@/lib/settlementRule';

const rmb = (n) => `¥${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

/** 월별 수익 50:50 배분과 월 고정비 (고정비는 배분에서 빼지 않고 따로 보여 준다) */
export default function MonthlySettlement({ ledgers }) {
  const now = new Date();
  const rows = monthlySettlement(ledgers, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  if (!rows.length) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-title">월별 정산</CardTitle>
        <p className="text-caption text-muted-foreground">선금을 받은 거래만 프로젝트 날짜의 달에 넣습니다. 수익은 본사와 지사가 50%씩 나누고, 고정비 {rmb(MONTHLY_FEE_RMB)}은 본사가 지사에 매달 따로 지급합니다.</p>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <table className="w-full text-body">
          <thead><tr className="border-b bg-muted/50 text-caption">
            <th className="p-3 text-left font-medium">월</th>
            {['정산 건수', '수익', '본사 몫', '지사 몫', '월 고정비 (본사 → 지사, 별도)'].map((h) => <th key={h} className="whitespace-nowrap p-3 text-right font-medium">{h}</th>)}
          </tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.month} className="border-b text-caption tabular-nums last:border-0">
              <td className="p-3">{r.month}</td>
              <td className="p-3 text-right">{r.count}</td>
              <td className="p-3 text-right">{rmb(r.profit)}{r.missing > 0 && <span className="block text-micro text-warning-text">입력 필요 {r.missing}건</span>}</td>
              <td className="p-3 text-right font-semibold text-primary">{rmb(r.hq)}</td>
              <td className="p-3 text-right font-semibold">{rmb(r.branch)}</td>
              <td className="p-3 text-right">{rmb(r.fee)}</td>
            </tr>))}</tbody>
        </table>
      </CardContent>
    </Card>
  );
}
