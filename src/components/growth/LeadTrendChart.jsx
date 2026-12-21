import React from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from 'recharts';

export default function LeadTrendChart({ daily }) {
  const data = daily.map((d) => ({ ...d, label: d.date.slice(5) }));
  return (
    <div className="rounded-xl border bg-card p-4">
      <h2 className="text-title font-semibold">일별 문의 추이</h2>
      <div className="mt-3 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="guide" name="가이드 유입" stackId="a" fill="hsl(var(--chart-1))" />
            <Bar dataKey="other" name="그 밖의 유입" stackId="a" fill="hsl(var(--chart-2))" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}