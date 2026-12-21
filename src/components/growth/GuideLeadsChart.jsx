import React from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend } from 'recharts';

const rateOf = (r) => (r.leads ? Math.round((r.converted / r.leads) * 1000) / 10 : 0);

export default function GuideLeadsChart({ rows }) {
  const top = rows.slice(0, 10).map((r) => ({ ...r, rate: rateOf(r), name: r.title.length > 18 ? `${r.title.slice(0, 18)}…` : r.title }));
  return (
    <div className="rounded-xl border bg-card p-4">
      <h2 className="text-title font-semibold">가이드 글별 문의 유입·전환율</h2>
      {rows.length === 0 ? (
        <p className="py-12 text-center text-body text-muted-foreground">아직 공개된 가이드 글이나 가이드를 통한 문의가 없습니다.</p>
      ) : (
        <>
          <div className="mt-3" style={{ height: Math.max(200, top.length * 48) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={top} layout="vertical" margin={{ left: 8 }}>
                <XAxis xAxisId="count" type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <XAxis xAxisId="rate" type="number" orientation="top" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v, n) => (n === '전환율' ? [`${v}%`, n] : [v, n])} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar xAxisId="count" dataKey="leads" name="문의" fill="hsl(var(--chart-1))" radius={[0, 3, 3, 0]} />
                <Bar xAxisId="count" dataKey="converted" name="전환" fill="hsl(var(--chart-2))" radius={[0, 3, 3, 0]} />
                <Bar xAxisId="rate" dataKey="rate" name="전환율" fill="hsl(var(--chart-3))" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-3 divide-y text-label">
            {rows.map((r) => (
              <li key={r.slug} className="flex items-center justify-between gap-3 py-2">
                <a href={`/guides/${r.slug}`} target="_blank" rel="noreferrer" className="truncate text-primary hover:underline">{r.title}</a>
                <span className="shrink-0 text-muted-foreground">문의 {r.leads} · 전환 {r.converted} · 전환율 {r.leads ? `${rateOf(r)}%` : '-'}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}