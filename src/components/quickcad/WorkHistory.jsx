import React, { useState } from 'react';
import { History, Undo2, FolderOpen, ChevronDown, ChevronRight, AlertTriangle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

// 채팅 3면도 작업 기록 — 바꿀 때마다 한 줄씩 쌓이고(CadWorkLog), 어느 줄이든 그 시점으로 되돌릴 수 있다.
// 되돌리기도 새 줄로 남는다 (앞 기록은 지우거나 고치지 않는다).

const KIND = {
  start: ['시작', 'bg-muted text-foreground'], chat: ['채팅', 'bg-primary/10 text-primary'], screen: ['도면 화면', 'bg-primary/10 text-primary'],
  table: ['치수표', 'bg-muted text-foreground'], part: ['부품', 'bg-warning/10 text-warning-text'], setting: ['설정', 'bg-muted text-foreground'],
  restore: ['되돌림', 'bg-destructive/10 text-destructive'], save: ['저장', 'bg-success/10 text-success-text'],
};
const when = (d) => {
  if (!d) return '';
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

function Entry({ log, latest, onRestore, busy }) {
  const [open, setOpen] = useState(false);
  const [label, cls] = KIND[log.kind] || [log.kind, 'bg-muted'];
  const more = (log.changes?.length || 0) > 0;
  return (
    <li className="space-y-1 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-micro text-muted-foreground">#{log.seq}</span>
        <span className={`rounded-full px-2 py-0.5 text-micro ${cls}`}>{label}</span>
        <span className="text-micro text-muted-foreground">{when(log.created_date)} · {log.created_by_name}</span>
        <span className="flex-1" />
        {latest ? <span className="text-micro text-muted-foreground">지금 상태</span>
          : <Button size="sm" variant="outline" className="h-6 px-2 text-micro" disabled={busy} onClick={() => onRestore(log)}><Undo2 className="h-3 w-3" />이 시점으로</Button>}
      </div>
      {log.said && <p className="rounded-md bg-muted/60 px-2 py-1 text-caption">“{log.said}”</p>}
      <button type="button" onClick={() => more && setOpen(!open)} className={`flex w-full items-start gap-1 text-left text-caption ${more ? 'hover:text-foreground' : 'cursor-default'}`} aria-expanded={more ? open : undefined}>
        {more ? (open ? <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0" />) : <span className="w-3.5 shrink-0" />}
        <span>{log.summary || '바뀐 값 없음'}</span>
      </button>
      {open && (
        <ul className="ml-5 space-y-0.5 text-micro text-muted-foreground">
          {log.changes.map((c) => <li key={c.key}>{c.label}: <span className="line-through">{c.from || '없음'}</span> → <b className="text-foreground">{c.to || '없음'}</b></li>)}
        </ul>
      )}
    </li>
  );
}

export default function WorkHistory({ logs, works, workId, onRestore, onOpenWork, state, busy }) {
  const list = [...logs].sort((a, b) => b.seq - a.seq);
  const others = works.filter((w) => w.work_id !== workId);
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <History className="h-4 w-4 text-primary" />
        <p className="flex-1 text-body font-bold">작업 기록 <span className="ml-1 text-caption font-normal text-muted-foreground">바꿀 때마다 자동으로 쌓이고 지워지지 않습니다 · 어느 시점으로든 되돌릴 수 있습니다</span></p>
        {state === 'saving' && <span className="flex items-center gap-1 text-micro text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />기록 중</span>}
        {state === 'failed' && <span className="flex items-center gap-1 text-micro text-destructive"><AlertTriangle className="h-3 w-3" />기록을 남기지 못한 변경이 있습니다 (연결 확인)</span>}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <p className="text-caption font-semibold">지금 작업 {list[0]?.title ? `· ${list[0].title}` : ''} <span className="font-normal text-muted-foreground">{list.length}줄</span></p>
          {!list.length ? <p className="py-2 text-caption text-muted-foreground">채팅을 보내면 여기부터 기록이 쌓입니다.</p> : (
            <ul className="max-h-[420px] divide-y overflow-y-auto pr-1">
              {list.map((l, i) => <Entry key={l.id || l.seq} log={l} latest={i === 0} onRestore={onRestore} busy={busy} />)}
            </ul>
          )}
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-caption font-semibold">다른 작업 불러오기 <span className="font-normal text-muted-foreground">최근 순</span></p>
          {!others.length ? <p className="text-caption text-muted-foreground">아직 없습니다.</p> : (
            <ul className="max-h-[420px] divide-y overflow-y-auto text-caption">
              {others.map((w) => (
                <li key={w.work_id} className="flex items-start gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{w.title || '이름 없는 도면'}</p>
                    <p className="truncate text-micro text-muted-foreground">{when(w.created_date)} · {w.created_by_name} · {w.seq}줄</p>
                    {w.summary && <p className="truncate text-micro text-muted-foreground">{w.summary}</p>}
                  </div>
                  <Button size="sm" variant="outline" className="h-7" disabled={busy} onClick={() => onOpenWork(w.work_id)}><FolderOpen className="h-3.5 w-3.5" />열기</Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
