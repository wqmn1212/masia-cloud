import React from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend } from 'recharts';
import { Trophy } from 'lucide-react';

// 가이드 섹션(카테고리)별 문의·전환과 가장 효과적인 글
export default function GuideCategoryChart({ rows }) {
  const map = new Map();
  for (const r of rows) {
    const key = r.category || '미분류';
    if (!map.has(key)) map.set(key, { category: key, guides: 0, leads: 0, converted: 0 });
    const c = map.get(key);
    c.guides += 1;
    c.leads += r.leads;
    c.converted += r.converted;
  }
  const data = [...map.values()].sort((a, b) => b.leads - a.leads);
  const best = rows.filter((r) => r.leads > 0).sort((a, b) => b.converted - a.converted || b.leads - a.leads)[0];

  return (
    <div className="rounded-xl border bg-card p-4">
      <h2 className="text-title font-semibold">가이드 섹션별 문의 유입</h2>
      {best && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-primary/5 p-3 text-label">
          <Trophy className="w-4 h-4 mt-0.5 text-primary shrink-0" />
          <p>
            가장 효과적인 글: <a href={`/guides/${best.slug}`} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">{best.title}</a>
            <span className="text-muted-foreground"> · 문의 {best.leads} · 전환 {best.converted}</span>
          </p>
        </div>
      )}
      {data.length === 0 ? (
        <p className="py-12 text-center text-body text-muted-foreground">아직 섹션별로 집계할 가이드 글이 없습니다.</p>
      ) : (
        <div className="mt-3 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <XAxis dataKey="category" tick={{ fontSize: 11 }} interval={0} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v, n) => [v, n]} labelFormatter={(l) => {
                const c = data.find((d) => d.category === l);
                return `${l} (글 ${c?.guides ?? 0}개)`;
              }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="leads" name="문의" fill="hsl(var(--chart-1))" radius={[3, 3, 0, 0]} />
              <Bar dataKey="converted" name="전환" fill="hsl(var(--chart-2))" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}