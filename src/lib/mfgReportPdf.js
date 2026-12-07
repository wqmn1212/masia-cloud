import { createDoc, heading, paragraph, finish } from '@/lib/reportPdf';
import { safeName } from '@/lib/csv';

// BOM·금형·사출 검토 보고서 PDF. 받은 본문(직원: 지금 보는 초안, 고객: 공개본)만 그린다 — 금액은 본문에 없다.
export async function downloadMfgReportPDF({ text, subtitle, fileTitle, footer }) {
  const lines = String(text || '').split('\n');
  const title = lines[0]?.startsWith('[') ? lines.shift() : 'BOM · 금형 · 사출 검토 보고서';
  const d = await createDoc(title, subtitle);
  let buf = [];
  const flush = () => { if (buf.length) paragraph(d, buf.join('\n')); buf = []; };
  for (const line of lines) {
    if (/^\d+\.\s/.test(line) || line.startsWith('■')) { flush(); heading(d, line.replace(/^■\s*/, '')); }
    else if (!line.trim()) flush();
    else buf.push(line);
  }
  flush();
  finish(d, `${safeName(fileTitle || title)}_검토보고서.pdf`, footer);
}