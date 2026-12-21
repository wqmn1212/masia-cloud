import React from 'react';
import { Inbox, BookOpen, CheckCircle2, FileText } from 'lucide-react';

const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '-');

export default function PerfKpis({ totals }) {
  const items = [
    { icon: Inbox, label: '전체 문의', value: totals.leads, sub: '기간 내 접수' },
    { icon: BookOpen, label: '가이드 유입 문의', value: totals.guide_leads, sub: `전체의 ${pct(totals.guide_leads, totals.leads)}` },
    { icon: CheckCircle2, label: '전환 완료', value: totals.converted, sub: `전환율 ${pct(totals.converted, totals.leads)}` },
    { icon: FileText, label: '공개된 가이드 글', value: totals.published_guides, sub: '현재 기준' },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {items.map(({ icon: Icon, label, value, sub }) => (
        <div key={label} className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2 text-label text-muted-foreground"><Icon className="w-4 h-4" />{label}</div>
          <div className="mt-2 text-2xl font-bold">{value.toLocaleString()}</div>
          <div className="text-caption text-muted-foreground">{sub}</div>
        </div>
      ))}
    </div>
  );
}