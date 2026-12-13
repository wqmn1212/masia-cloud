import React, { useState } from 'react';
import { useBreakdown } from './useAccounting';
import { money } from './accountingMeta';

const VIEWS = [['card_title', '프로젝트별'], ['client_name', '고객사별'], ['month', '월별']];

// 프로젝트 · 고객사 · 월별 유입 / 지출 / 잔액
export default function BreakdownTable({ filters, onPick }) {
  const [by, setBy] = useState('card_title');
  const q = useBreakdown(filters, by);
  const rows = by === 'month' ? [...(q.data || [])].sort((a, b) => String(b.month).localeCompare(String(a.month))) : q.data || [];
  return (
    <div className="rounded-2xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
        <h2 className="text-title font-semibold">마진 잔액 현황</h2>
        <div className="flex rounded-lg bg-muted p-1">
          {VIEWS.map(([k, label]) => (
            <button key={k} onClick={() => setBy(k)} className={`rounded-md px-3 py-1 text-label transition-colors ${by === k ? 'bg-card font-semibold shadow-sm' : 'text-muted-foreground'}`}>{label}</button>
          ))}
        </div>
      </div>
      <div className="max-h-[360px] overflow-y-auto">
        <table className="w-full text-label">
          <thead className="sticky top-0 bg-card">
            <tr className="border-b text-caption text-muted-foreground">
              <th className="p-3 text-left font-medium">{VIEWS.find(([k]) => k === by)[1].replace('별', '')}</th>
              <th className="p-3 text-right font-medium">건수</th>
              <th className="p-3 text-right font-medium">유입</th>
              <th className="p-3 text-right font-medium">지출</th>
              <th className="p-3 text-right font-medium">잔액</th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading && <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">불러오는 중…</td></tr>}
            {!q.isLoading && rows.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">기록이 없습니다</td></tr>}
            {rows.map((r) => (
              <tr key={r[by] || '-'} className="border-b last:border-0 hover:bg-muted/30">
                <td className="max-w-[280px] truncate p-3 font-medium">
                  {by === 'card_title' && r[by] ? <button className="hover:text-primary hover:underline" onClick={() => onPick?.({ search: r[by] })}>{r[by]}</button> : (r[by] || '미지정')}
                </td>
                <td className="p-3 text-right text-muted-foreground">{r.count}</td>
                <td className="p-3 text-right font-mono">{money(r.sum_inflow_usd)}</td>
                <td className="p-3 text-right font-mono text-warning-text">{money(-(r.sum_outflow_usd || 0))}</td>
                <td className="p-3 text-right font-mono font-semibold text-primary">{money(r.sum_signed_usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}