import React from 'react';

const rate = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '-');

export default function OutreachTable({ rows }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <h2 className="text-title font-semibold">콜드메일 캠페인 성과 <span className="text-caption font-normal text-muted-foreground">(전체 누적)</span></h2>
      {rows.length === 0 ? (
        <p className="py-10 text-center text-body text-muted-foreground">캠페인에 연결된 영업 대상이 아직 없습니다.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-label">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-2 pr-3 font-medium">캠페인</th>
                <th className="py-2 pr-3 font-medium text-right">대상</th>
                <th className="py-2 pr-3 font-medium text-right">발송</th>
                <th className="py-2 pr-3 font-medium text-right">회신</th>
                <th className="py-2 pr-3 font-medium text-right">회신율</th>
                <th className="py-2 font-medium text-right">수주</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-3">{r.name}</td>
                  <td className="py-2 pr-3 text-right">{r.prospects}</td>
                  <td className="py-2 pr-3 text-right">{r.sent}</td>
                  <td className="py-2 pr-3 text-right">{r.replied}</td>
                  <td className="py-2 pr-3 text-right">{rate(r.replied, r.sent)}</td>
                  <td className="py-2 text-right font-semibold">{r.won}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}