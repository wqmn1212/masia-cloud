import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Upload, Loader2, FileCheck2, ExternalLink, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import DocumentOpenButton from '@/components/files/DocumentOpenButton';

// 증빙: 카드 첨부(송금증 · 인보이스 등) 선택, 직접 업로드, 가격 결정 기록(PRICING) 매칭
export default function EvidencePanel({ record, onLink }) {
  const [busy, setBusy] = useState(false);
  const cardId = record.card_id;
  const atts = useQuery({ queryKey: ['acc-atts', cardId], queryFn: () => base44.entities.CardAttachment.filter({ card_id: cardId }, '-created_date', 50), enabled: !!cardId });
  const logs = useQuery({ queryKey: ['acc-dl', cardId], queryFn: () => base44.entities.DecisionLog.filter({ card_id: cardId, category: 'PRICING' }, '-created_date', 20), enabled: !!cardId });
  const ids = record.evidence_attachment_ids || [];
  const run = async (payload) => { setBusy(true); try { await onLink(payload); } finally { setBusy(false); } };
  const toggle = (id) => run({ attachment_ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] });
  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      await onLink({ file_uri, file_name: file.name });
    } finally { setBusy(false); }
  };
  const openUploaded = async () => {
    const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: record.evidence_file_uri });
    window.open(signed_url, '_blank', 'noopener');
  };
  return (
    <div className="space-y-3 rounded-xl border p-4">
      <div className="flex items-center justify-between">
        <p className="text-label font-semibold">증빙 {record.is_verified ? <span className="ml-1 text-success-text">· 연결됨</span> : <span className="ml-1 text-warning-text">· 없음</span>}</p>
        {busy && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
      </div>
      {record.evidence_file_uri && (
        <div className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-label">
          <FileCheck2 className="h-4 w-4 text-success-text" /><span className="flex-1 truncate">{record.evidence_file_name || '업로드한 증빙'}</span>
          <Button size="icon" variant="ghost" onClick={openUploaded} aria-label="열기"><ExternalLink /></Button>
          <Button size="icon" variant="ghost" disabled={busy} onClick={() => run({ file_uri: '', file_name: '' })} aria-label="해제"><X /></Button>
        </div>
      )}
      {cardId && (
        <div className="space-y-1">
          <p className="text-caption text-muted-foreground">카드 첨부에서 선택</p>
          {atts.isLoading && <p className="text-caption text-muted-foreground">불러오는 중…</p>}
          {atts.data?.length === 0 && <p className="text-caption text-muted-foreground">카드에 첨부가 없습니다</p>}
          <div className="max-h-40 space-y-1 overflow-y-auto">
            {(atts.data || []).map((a) => (
              <label key={a.id} className="flex items-center gap-2 rounded-md px-2 py-1 text-label hover:bg-muted/40">
                <input type="checkbox" checked={ids.includes(a.id)} disabled={busy} onChange={() => toggle(a.id)} />
                <span className="flex-1 truncate">{a.file_name}</span>
                <span className="text-micro text-muted-foreground">{a.document_type !== 'GENERAL' ? a.document_type : ''}</span>
                <DocumentOpenButton document={a} />
              </label>
            ))}
          </div>
        </div>
      )}
      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed py-2 text-label text-muted-foreground hover:bg-muted/30">
        <Upload className="h-4 w-4" />송금증 · 세금계산서 직접 올리기
        <input type="file" className="hidden" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
      </label>
      {cardId && (
        <div>
          <p className="mb-1 text-caption text-muted-foreground">가격 결정 기록 (PRICING) 매칭</p>
          <select value={record.decision_log_id || ''} disabled={busy} onChange={(e) => run({ decision_log_id: e.target.value })} className="h-9 w-full rounded-md border bg-background px-2 text-label">
            <option value="">연결 안 함</option>
            {(logs.data || []).map((d) => <option key={d.id} value={d.id}>{d.topic} — {d.decision?.slice(0, 40)}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}