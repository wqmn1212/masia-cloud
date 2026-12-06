import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileBox, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const MODEL = /\.(stp|step|stl)$/i;

/** 업무 카드에 첨부된 STEP·STL 도면을 골라 바로 금형 검토에 넣는다 (직원) */
export default function CardDrawingPicker({ cardId, onCardChange, onFile, disabled }) {
  const [loading, setLoading] = useState('');
  const [error, setError] = useState('');
  const { data: cards = [] } = useQuery({ queryKey: ['taskcards-for-mold-review'], queryFn: () => base44.entities.TaskCard.list('-created_date', 100), staleTime: 60_000 });
  const { data: files = [], isLoading } = useQuery({
    queryKey: ['card-drawings', cardId],
    queryFn: async () => (await base44.entities.CardAttachment.filter({ card_id: cardId }, '-created_date', 200)).filter((a) => MODEL.test(a.file_name || '') && a.file_url),
    enabled: !!cardId,
  });
  const pick = async (a) => {
    setLoading(a.id); setError('');
    try {
      const url = /^https?:/i.test(a.file_url) ? a.file_url : (await base44.integrations.Core.CreateFileSignedUrl({ file_uri: a.file_url, expires_in: 600 })).signed_url;
      const res = await fetch(url);
      if (!res.ok) throw new Error('도면을 내려받지 못했습니다');
      await onFile(new File([await res.blob()], a.file_name));
    } catch (e) { setError(e.message); }
    setLoading('');
  };
  return (
    <div className="space-y-2 rounded-lg border bg-secondary/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-label font-semibold"><FileBox className="h-4 w-4 text-primary" />업무 카드 도면으로 검토</span>
        <Select value={cardId || ''} onValueChange={onCardChange} disabled={disabled}>
          <SelectTrigger className="h-8 w-[280px] max-w-full text-caption"><SelectValue placeholder="업무 카드 선택" /></SelectTrigger>
          <SelectContent>{cards.map((c) => <SelectItem key={c.id} value={c.id}>{c.title}{c.client_name ? ` · ${c.client_name}` : ''}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {cardId && (isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : files.length === 0
        ? <p className="text-caption text-muted-foreground">이 카드에 STEP·STL 첨부가 없습니다.</p>
        : <div className="flex flex-wrap gap-1.5">{files.map((a) => (
          <button key={a.id} type="button" disabled={disabled || !!loading} onClick={() => pick(a)} className="flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-caption hover:bg-muted disabled:opacity-50">
            {loading === a.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{a.file_name}
          </button>
        ))}</div>)}
      {error && <p className="text-caption text-destructive">{error}</p>}
    </div>
  );
}