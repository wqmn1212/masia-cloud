import React from 'react';
import { Tag } from 'lucide-react';
import { useBreakdown } from './useAccounting';
import { money } from './accountingMeta';

// 회계 마스터: 분류(헤어롤 · 자석 등)별 수익 / 지출 / 잔액. 분류를 누르면 그 거래만 아래 표에 보인다
export default function CategoryMaster({ filters, selected, onSelect }) {
  const q = useBreakdown({ ...filters, category: '' }, 'category');
  const rows = q.data || [];
  return (
    <div className="rounded-2xl border bg-card">
      <div className="border-b px-5 py-4">
        <h2 className="text-title font-semibold">분류별 수익 · 지출</h2>
        <p className="text-caption text-muted-foreground">분류를 누르면 해당 거래만 아래에 보입니다. 분류는 각 거래에서 바꿀 수 있습니다</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-label">
          <thead>
            <tr className="border-b bg-muted/40 text-caption text-muted-foreground">
              <th className="p-3 text-left font-medium">분류</th>
              <th className="p-3 text-right font-medium">건수</th>
              <th className="p-3 text-right font-medium">수익 (유입)</th>
              <th className="p-3 text-right font-medium">지출</th>
              <th className="p-3 text-right font-medium">잔액</th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading && <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">불러오는 중…</td></tr>}
            {!q.isLoading && rows.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">기록이 없습니다</td></tr>}
            {rows.map((r) => {
              const key = r.category || '';
              const on = selected === key && selected !== '';
              return (
                <tr key={key || '-'} onClick={() => onSelect(on ? '' : key)} className={`cursor-pointer border-b last:border-0 transition-colors ${on ? 'bg-primary/5' : 'hover:bg-muted/30'}`}>
                  <td className="max-w-[320px] p-3"><span className="flex items-center gap-2 truncate font-medium"><Tag className={`h-3.5 w-3.5 ${on ? 'text-primary' : 'text-muted-foreground'}`} />{key || '미분류'}</span></td>
                  <td className="p-3 text-right text-muted-foreground">{r.count}</td>
                  <td className="p-3 text-right font-mono text-success-text">{money(r.sum_inflow_usd)}</td>
                  <td className="p-3 text-right font-mono text-warning-text">{money(-(r.sum_outflow_usd || 0))}</td>
                  <td className="p-3 text-right font-mono font-semibold">{money(r.sum_signed_usd)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}