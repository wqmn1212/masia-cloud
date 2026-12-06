import React from 'react';
import ReactMarkdown from 'react-markdown';
import { ClipboardList, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) : '');

/** 담당자가 공개한 설계·금형·제조 검토 보고서 (인쇄·PDF 저장 가능) */
export default function ClientReportBlock({ title, report }) {
  const print = () => {
    const el = document.getElementById(`report-${report.version}`);
    const w = window.open('', '_blank');
    if (!w || !el) return;
    w.document.write(`<html><head><title>${title} 검토 보고서</title><style>body{font-family:sans-serif;padding:32px;line-height:1.6}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:6px;font-size:13px;text-align:left}blockquote{color:#666;border-left:3px solid #ddd;margin:0;padding-left:12px}</style></head><body>${el.innerHTML}</body></html>`);
    w.document.close(); w.focus(); w.print();
  };
  return (
    <div className="space-y-2 rounded-xl border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-1.5 text-label font-semibold"><ClipboardList className="h-4 w-4 text-primary" />검토 보고서 <span className="font-normal text-caption text-muted-foreground">v{report.version} · {fmt(report.at)}</span></p>
        <Button size="sm" variant="outline" className="ml-auto" onClick={print}><Printer className="h-4 w-4" />인쇄·PDF</Button>
      </div>
      <div id={`report-${report.version}`} className="prose prose-sm max-w-none max-h-[480px] overflow-auto rounded-lg bg-secondary px-4 py-3 text-body [&_table]:w-full [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_h1]:text-title [&_h1]:font-bold [&_h2]:mt-4 [&_h2]:text-label [&_h2]:font-semibold [&_h3]:text-label [&_ul]:list-disc [&_ul]:pl-5 [&_blockquote]:text-muted-foreground">
        <ReactMarkdown>{report.text}</ReactMarkdown>
      </div>
    </div>
  );
}