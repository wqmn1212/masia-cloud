import React from 'react';
import { Factory } from 'lucide-react';
import { cn } from '@/lib/utils';
import { NO_PLAN } from '@/lib/processBoard';
import ProcessCard from '@/components/processboard/ProcessCard';

export default function FactoryBoard({ board, onOpen }) {
  return (
    <section className="rounded-xl border bg-card/60">
      <header className="flex flex-wrap items-center gap-3 px-4 py-3 border-b">
        <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
          <Factory className="w-4 h-4" />
        </div>
        <h2 className="text-title font-bold">{board.name}</h2>
        <span className="text-caption text-muted-foreground">진행 {board.count}건</span>
        {board.overdue > 0 && (
          <span className="text-micro font-semibold text-destructive bg-destructive/10 rounded-full px-2 py-0.5">기한 지남 {board.overdue}</span>
        )}
      </header>
      <div className="overflow-x-auto">
        <div className="flex gap-3 p-4 min-w-max">
          {board.columns.map((col) => (
            <div key={col.key} className={cn('w-64 shrink-0 rounded-lg p-2', col.key === NO_PLAN ? 'bg-warning/10' : 'bg-muted/60')}>
              <div className="flex items-center justify-between px-1 pb-2">
                <span className="text-label font-semibold truncate">{col.label}</span>
                <span className="text-micro text-muted-foreground">{col.items.length}</span>
              </div>
              <div className="space-y-2 min-h-[48px]">
                {col.items.map((it) => (
                  <ProcessCard key={it.card.id} item={it} factoryName={board.name} onOpen={onOpen} />
                ))}
                {!col.items.length && <p className="text-micro text-muted-foreground text-center py-3">없음</p>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}