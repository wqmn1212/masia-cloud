import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Loader2, Send } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { withClientView, getViewCompanyId } from '@/lib/clientView';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import MfgReportPdfButton from '@/components/mfgreport/MfgReportPdfButton';

const when = (iso) => String(iso || '').slice(0, 16).replace('T', ' ');

// 고객 포털: 담당자가 공개한 BOM·금형·사출 검토 보고서와 협의 의견 (공개본이 없으면 아무것도 그리지 않는다)
export default function ClientMfgReport({ cardId }) {
  const qc = useQueryClient();
  const key = ['client-mfg-report', cardId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: async () => (await base44.functions.invoke('mfgReport', withClientView({ action: 'client_get', card_id: cardId }))).data,
    staleTime: 30_000,
  });
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const report = data?.report;
  if (!report) return null;
  const readOnly = !!getViewCompanyId();

  const send = async () => {
    setSending(true);
    try {
      await base44.functions.invoke('mfgReport', { action: 'client_comment', card_id: cardId, text });
      setText('');
      await qc.invalidateQueries({ queryKey: key });
      toast({ title: '의견을 보냈습니다', description: '담당자가 확인 후 답변드립니다' });
    } catch (e) { toast({ title: e?.response?.data?.error || '보내지 못했습니다', variant: 'destructive' }); }
    setSending(false);
  };

  return (
    <section className="mb-5 space-y-3 rounded-xl border p-4">
      <p className="flex flex-wrap items-center gap-2 text-body font-semibold"><ClipboardList className="h-4 w-4 text-primary" />BOM · 금형 · 사출 검토 보고서
        <span className="rounded-full bg-muted px-2 py-0.5 text-micro text-muted-foreground">v{report.version} · {when(report.at)}</span>
        <span className="ml-auto"><MfgReportPdfButton text={report.text} subtitle={`v${report.version} · ${String(report.at || '').slice(0, 10)} 공개`} /></span></p>
      <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-lg bg-muted/40 p-3 font-sans text-caption leading-relaxed">{report.text}</pre>
      {report.comments.length > 0 && (
        <ul className="space-y-1.5">
          {report.comments.map((c) => (
            <li key={c.id} className="rounded-lg border p-2 text-caption">
              <p className="text-muted-foreground"><b className="text-foreground">{c.by}</b> · v{c.version} · {when(c.at)}{c.resolved && <span className="ml-1 text-success-text">· 처리됨</span>}</p>
              <p className="whitespace-pre-wrap">{c.text}</p>
              {c.reply && <p className="mt-1 rounded-md bg-primary/5 px-2 py-1 text-primary">이지스 답변: {c.reply}</p>}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <div className="space-y-2">
          <Textarea aria-label="보고서 의견" value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="재질·캐비티·주의 항목 등 협의할 내용을 남겨 주세요" />
          <Button size="sm" onClick={send} disabled={sending || !text.trim()}>{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}의견 보내기</Button>
        </div>
      )}
    </section>
  );
}