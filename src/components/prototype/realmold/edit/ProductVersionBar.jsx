import React, { useState } from 'react';
import { Download, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { versionLabel } from '@/lib/realMold/productEdit';

// 제품 버전 고르기 · 수정본 저장 · 수정본 STEP 내려받기. 금형 설계는 고른 버전으로 진행한다
export default function ProductVersionBar({ versions, active, onSelect, canSave, onSave, onDownload, busy }) {
  const [reason, setReason] = useState('');
  return (
    <section className="space-y-2 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-label font-semibold">금형 설계에 쓸 제품</span>
        <select value={active} onChange={(e) => onSelect(Number(e.target.value))} disabled={busy} className="h-9 min-w-[220px] flex-1 rounded-md border bg-background px-2 text-label" aria-label="제품 버전">
          <option value={0}>원본 STEP</option>
          {versions.map((v) => <option key={v.no} value={v.no}>{versionLabel(v)} · {v.by} · {v.at?.slice(0, 10)}</option>)}
        </select>
        {onDownload && <Button size="sm" variant="outline" onClick={onDownload} disabled={busy}><Download className="h-4 w-4" />수정본 STEP</Button>}
      </div>
      {canSave && (
        <div className="flex flex-wrap gap-2">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="이 버전의 수정 이유 (계약 · 금형 업체 공유용)" className="h-9 min-w-[220px] flex-1 rounded-md border bg-background px-2 text-base md:text-label" />
          <Button onClick={() => { onSave(reason.trim()); setReason(''); }} disabled={busy}><Save className="h-4 w-4" />새 버전으로 저장</Button>
        </div>
      )}
    </section>
  );
}