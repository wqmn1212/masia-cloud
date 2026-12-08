import React, { useState } from 'react';
import { Check, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

// 전문가 승인: 누구나 사유와 함께 요청하고, 대표 · 팀 관리자만 승인 · 반려한다 (버전 · 항목별 기록)
export default function BlockerApproval({ item, record, canDecide, disabled, onRequest, onDecide }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  if (record?.status === 'approved') return <p className="text-micro text-primary">승인: {record.decided_by} · {record.decided_at?.slice(0, 16).replace('T', ' ')} · {record.decision_note || record.reason}</p>;
  const pending = record?.status === 'requested';
  return (
    <div className="space-y-1.5">
      {pending && <p className="text-micro text-warning-text">승인 요청: {record.requested_by} · {record.reason}</p>}
      {record?.status === 'rejected' && <p className="text-micro text-destructive">반려: {record.decided_by} · {record.decision_note}</p>}
      {!open
        ? (pending && !canDecide ? null : <Button size="sm" variant="outline" disabled={disabled} onClick={() => setOpen(true)}>{canDecide ? '승인 · 반려' : '전문가 승인 요청'}</Button>)
        : (
          <div className="space-y-1.5">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={canDecide ? '판단 근거 (예: 4차에서 2점 게이트로 해결)' : '승인이 필요한 이유'} className="w-full rounded-md border bg-background px-2 py-1 text-base md:text-caption" />
            <div className="flex flex-wrap gap-1.5">
              {canDecide ? (
                <>
                  <Button size="sm" disabled={!text.trim()} onClick={() => { onDecide(item, 'approved', text.trim()); setOpen(false); }}><Check className="h-3.5 w-3.5" />승인</Button>
                  {pending && <Button size="sm" variant="outline" disabled={!text.trim()} onClick={() => { onDecide(item, 'rejected', text.trim()); setOpen(false); }}><X className="h-3.5 w-3.5" />반려</Button>}
                </>
              ) : <Button size="sm" disabled={!text.trim()} onClick={() => { onRequest(item, text.trim()); setOpen(false); }}><Send className="h-3.5 w-3.5" />요청</Button>}
              <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>취소</Button>
            </div>
          </div>
        )}
    </div>
  );
}