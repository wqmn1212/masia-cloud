import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, FolderOpen, Save, Paperclip } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { fetchStored, listWorks, saveToCard, saveWork } from '@/lib/studio/store';

/** 업무 카드 고르기 (이름으로 찾기) */
function CardPick({ value, onChange }) {
  const [q, setQ] = useState('');
  const { data: cards = [], isLoading, error } = useQuery({ queryKey: ['taskcards-for-artcraft'], queryFn: () => base44.entities.TaskCard.list('-updated_date', 300), staleTime: 60_000 });
  const rows = cards.filter((c) => c.status !== 'CANCELLED' && `${c.title} ${c.client_name || ''}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 40);
  return (
    <div className="space-y-2">
      <Input aria-label="업무 카드 찾기" placeholder="업무 카드 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-56 overflow-y-auto rounded-md border">
        {isLoading && <p className="p-3 text-caption text-muted-foreground">불러오는 중…</p>}
        {error && <p className="p-3 text-caption text-destructive">업무 카드를 불러오지 못했습니다</p>}
        {!isLoading && !error && !rows.length && <p className="p-3 text-caption text-muted-foreground">찾는 카드가 없습니다</p>}
        {rows.map((c) => <button key={c.id} type="button" aria-pressed={value?.id === c.id} onClick={() => onChange(c)} className={`block w-full border-b px-3 py-2 text-left text-label last:border-0 ${value?.id === c.id ? 'bg-primary/10 text-primary' : 'hover:bg-muted'}`}>{c.title}{c.client_name ? <span className="text-muted-foreground"> · {c.client_name}</span> : null}</button>)}
      </div>
    </div>
  );
}

function CardFiles({ card, accept, busy, onPick }) {
  const { data = [], isLoading, error } = useQuery({ queryKey: ['artcraft-card-files', card.id], queryFn: () => base44.entities.CardAttachment.filter({ card_id: card.id }, '-created_date', 200) });
  const rows = data.filter((a) => a.file_url && accept.test(a.file_name || ''));
  if (isLoading) return <p className="text-caption text-muted-foreground">파일을 불러오는 중…</p>;
  if (error) return <p className="text-caption text-destructive">파일을 불러오지 못했습니다</p>;
  if (!rows.length) return <p className="text-caption text-muted-foreground">이 카드에 열 수 있는 파일이 없습니다</p>;
  return <div className="max-h-40 space-y-1 overflow-y-auto">{rows.map((a) => <button key={a.id} type="button" disabled={!!busy} onClick={() => onPick(a)} className="flex w-full items-center gap-2 rounded-md border px-3 py-1.5 text-left text-caption hover:bg-muted disabled:opacity-50">{busy === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />}<span className="truncate">{a.file_name}</span></button>)}</div>;
}

/**
 * 저장·불러오기 창 세 가지.
 * mode: 'open' 이지스에 저장한 작업 열기 · 'import' 업무 카드 파일 넣기 · 'card' 결과를 카드에 붙이기 · 'save' 이지스에 저장
 */
export default function StudioFiles({ mode, onClose, user, kinds, kind, title, prev, accept, makeWork, makeOutput, onOpenWork, onImport, onSaved }) {
  const [card, setCard] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const qc = useQueryClient();
  const { toast } = useToast();
  const works = useQuery({ queryKey: ['studio-works', kinds.join()], queryFn: () => listWorks(kinds), enabled: mode === 'open' });
  const run = async (id, fn) => { setBusy(id); setError(''); try { await fn(); onClose(); } catch (e) { setError(e.message || '처리하지 못했습니다'); } setBusy(''); };
  const text = { open: ['저장한 작업 열기', '팀에서 이지스에 저장한 작업입니다. 저장할 때마다 새 번호로 남아 앞 번호도 열 수 있습니다.'], import: ['업무 카드 파일 넣기', '카드에 있는 파일을 지금 작업에 넣습니다.'], card: ['업무 카드에 붙이기', '완성본을 카드 파일로 저장합니다. 고객에게는 보이지 않습니다.'], save: ['이지스에 저장', '나중에 이어서 고칠 수 있는 작업 파일로 저장합니다.'] }[mode];
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{text[0]}</DialogTitle><DialogDescription>{text[1]}</DialogDescription></DialogHeader>
        {mode === 'open' && (works.isLoading ? <p className="text-caption text-muted-foreground">불러오는 중…</p> : works.error ? <p className="text-caption text-destructive">저장한 작업을 불러오지 못했습니다</p> : !works.data.length ? <p className="text-caption text-muted-foreground">아직 저장한 작업이 없습니다</p> : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{works.data.map((w) => (
            <button key={w.id} type="button" disabled={!!busy} onClick={() => run(w.id, async () => onOpenWork(JSON.parse(await (await fetchStored(w.file_uri)).text()), w))} className="overflow-hidden rounded-lg border text-left hover:border-primary disabled:opacity-50">
              <span className="flex h-24 items-center justify-center bg-muted">{busy === w.id ? <Loader2 className="h-5 w-5 animate-spin" /> : w.thumb ? <img src={w.thumb} alt="" className="max-h-full max-w-full" /> : <FolderOpen className="h-5 w-5" />}</span>
              <span className="block truncate px-2 pt-1.5 text-label font-semibold">{w.title}</span><span className="block px-2 pb-2 text-micro text-muted-foreground">{w.rev}번째 저장 · {w.created_by_name} · {String(w.created_date).slice(0, 10)}</span>
            </button>))}</div>
        ))}
        {(mode === 'import' || mode === 'card') && <CardPick value={card} onChange={setCard} />}
        {mode === 'import' && card && <CardFiles card={card} accept={accept} busy={busy} onPick={(a) => run(a.id, async () => { const b = await fetchStored(a.file_url); await onImport(new File([b], a.file_name, { type: b.type })); })} />}
        {mode === 'card' && <Button disabled={!card || !!busy} onClick={() => run('card', async () => { const { blob, name } = await makeOutput(); await saveToCard(card, blob, name, user); qc.invalidateQueries({ queryKey: ['artcraft-card-files', card.id] }); toast({ title: `'${card.title}' 카드에 ${name} 을 저장했습니다` }); })}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}카드에 저장</Button>}
        {mode === 'save' && <Button disabled={!!busy || !user?.tenant_id} onClick={() => run('save', async () => { const { blob, thumb } = await makeWork(); const row = await saveWork({ kind, title, blob, thumb, prev, user }); qc.invalidateQueries({ queryKey: ['studio-works'] }); onSaved(row); toast({ title: `'${title}' ${row.rev}번째로 저장했습니다` }); })}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{prev ? `${prev.rev + 1}번째로 저장` : '저장'}</Button>}
        {error && <p role="alert" className="text-label text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
