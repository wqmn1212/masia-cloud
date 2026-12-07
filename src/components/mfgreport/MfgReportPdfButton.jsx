import React, { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { downloadMfgReportPDF } from '@/lib/mfgReportPdf';

// 검토 보고서 PDF 내려받기 (직원·고객 공용). 넘겨받은 본문만 PDF 로 만든다
export default function MfgReportPdfButton({ text, subtitle, fileTitle, footer, disabled }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { await downloadMfgReportPDF({ text, subtitle, fileTitle, footer }); }
    catch (e) { toast({ title: 'PDF 를 만들지 못했습니다', description: e.message, variant: 'destructive' }); }
    setBusy(false);
  };
  return (
    <Button type="button" size="sm" variant="outline" onClick={run} disabled={busy || disabled || !String(text || '').trim()}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}PDF 내려받기
    </Button>
  );
}