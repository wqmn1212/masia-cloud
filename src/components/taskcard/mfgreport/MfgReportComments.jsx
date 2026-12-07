import React, { useState } from 'react';
import { CheckCircle2, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const when = (iso) => String(iso || '').slice(0, 16).replace('T', ' ');

// 고객 협의 의견 — 담당자가 답을 적고 처리 완료로 표시한다
export default function MfgReportComments({ comments, canEdit, busy, onResolve }) {
  const [replies, setReplies] = useState({});
  if (!comments?.length) return <p className="text-caption text-muted-foreground">아직 고객 의견이 없습니다.</p>;
  return (
    <ul className="space-y-2">
      {[...comments].reverse().map((c) => (
        <li key={c.id} className={`rounded-lg border p-3 text-caption ${c.resolved ? 'bg-muted/30' : 'border-primary/30 bg-primary/5'}`}>
          <p className="flex flex-wrap items-center gap-1.5 text-muted-foreground"><MessageSquare className="h-3.5 w-3.5" /><b className="text-foreground">{c.by}</b> · v{c.version} · {when(c.at)}
            {c.resolved && <span className="ml-auto inline-flex items-center gap-1 text-success-text"><CheckCircle2 className="h-3.5 w-3.5" />처리됨</span>}</p>
          <p className="mt-1 whitespace-pre-wrap text-body">{c.text}</p>
          {c.reply && <p className="mt-1 rounded-md bg-background px-2 py-1 text-muted-foreground">답변: {c.reply}</p>}
          {!c.resolved && canEdit && (
            <div className="mt-2 flex gap-2">
              <Input value={replies[c.id] || ''} onChange={(e) => setReplies((r) => ({ ...r, [c.id]: e.target.value }))} placeholder="고객에게 보일 답변 (선택)" className="h-8" aria-label="답변" />
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => onResolve(c.id, replies[c.id] || '')}>처리 완료</Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}