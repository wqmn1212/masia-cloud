import React from 'react';

const rate = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '-');

export default function CampaignTable({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.leads));
  return (
    <div className="rounded-xl border bg-card p-4">
      <h2 className="text-title font-semibold">캠페인·유입 경로별 성과</h2>
      {rows.length === 0 ? (
        <p className="py-12 text-center text-body text-muted-foreground">기간 내 문의가 없습니다.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-label">
            <thead className="text-left text-muted-foreground">
              <tr><th className="py-2 pr-3 font-medium">출처 / 매체</th><th className="py-2 pr-3 font-medium">캠페인</th><th className="py-2 pr-3 font-medium w-40">문의</th><th className="py-2 font-medium text-right">전환</th></tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={`${r.source}|${r.medium}|${r.campaign}`}>
                  <td className="py-2 pr-3">{r.source}{r.medium && <span className="text-muted-foreground"> / {r.medium}</span>}</td>
                  <td className="py-2 pr-3 max-w-[160px] truncate">{r.campaign}</td>
                  <td className="py-2 pr-3">
                    <div className="flex items-center gap-2">
                      <div className="h-2 rounded bg-primary" style={{ width: `${(r.leads / max) * 100}%`, minWidth: 4 }} />
                      <span>{r.leads}</span>
                    </div>
                  </td>
                  <td className="py-2 text-right">{r.converted} <span className="text-muted-foreground">({rate(r.converted, r.leads)})</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}