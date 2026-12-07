import React, { useState } from 'react';
import { History } from 'lucide-react';

const when = (iso) => String(iso || '').slice(0, 16).replace('T', ' ');

// 공개했던 버전 이력 — 눌러서 그때 고객에게 보인 내용을 본다
export default function MfgReportHistory({ history }) {
  const [openV, setOpenV] = useState(null);
  if (!history?.length) return null;
  return (
    <details className="rounded-lg border p-3">
      <summary className="flex cursor-pointer items-center gap-1.5 text-label font-semibold"><History className="h-4 w-4" />공개 이력 {history.length}건</summary>
      <ul className="mt-2 space-y-1.5">
        {history.map((h) => (
          <li key={`${h.version}-${h.at}`} className="text-caption">
            <button type="button" className="text-left hover:text-primary" onClick={() => setOpenV(openV === h.version ? null : h.version)}>
              <b>v{h.version}</b> · {when(h.at)} · {h.by}{h.sources?.bom ? ` · BOM ${h.sources.bom.file || ''}` : ''}{h.sources?.molds?.length ? ` · 금형 검토 ${h.sources.molds.length}건` : ''}
            </button>
            {openV === h.version && <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-muted/40 p-2 font-mono text-micro">{h.text}</pre>}
          </li>
        ))}
      </ul>
    </details>
  );
}