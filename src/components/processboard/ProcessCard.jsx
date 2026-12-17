import React from 'react';
import { CalendarClock, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { daysLeft } from '@/lib/processBoard';

function DueBadge({ date }) {
  const d = daysLeft(date);
  if (d === null) return <span className="text-micro text-muted-foreground">기한 미정</span>;
  const tone = d < 0 ? 'text-destructive' : d <= 3 ? 'text-warning-text' : 'text-muted-foreground';
  const text = d < 0 ? `${-d}일 지남` : d === 0 ? '오늘' : `D-${d}`;
  return <span className={cn('text-micro font-semibold', tone)}>{text}</span>;
}

export default function ProcessCard({ item, factoryName, onOpen, hasHandle }) {
  const { card, milestones, current } = item;
  const done = milestones.filter((m) => m.status === 'done' || m.status === 'skipped').length;
  const total = milestones.length;
  const late = (daysLeft(current?.planned_date) ?? 0) < 0;
  return (
    <button
      type="button"
      onClick={() => onOpen(card)}
      className={cn(
        'w-full text-left rounded-lg border bg-card p-3 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md hover:border-primary/40',
        late && 'border-destructive/40'
      )}
    >
      <div className={cn('flex items-start justify-between gap-2', hasHandle && 'pr-6')}>
        <p className="text-label font-semibold leading-snug line-clamp-2">{card.title}</p>
        {late && <AlertTriangle className="w-3.5 h-3.5 text-destructive shrink-0 mt-0.5" />}
      </div>
      <p className="mt-1 text-micro text-muted-foreground truncate">{factoryName}{card.client_name ? ` · ${card.client_name}` : ''}</p>
      <div className="mt-2.5 rounded-md bg-muted px-2 py-1.5">
        <p className="text-micro text-muted-foreground">현재 단계</p>
        <p className="text-caption font-medium">{current?.label || '마일스톤 없음'}</p>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-micro text-muted-foreground">
          <CalendarClock className="w-3 h-3" />
          {current?.planned_date || '—'}
        </span>
        {current && <DueBadge date={current.planned_date} />}
      </div>
      {total > 0 && (
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1 flex-1 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-primary rounded-full" style={{ width: `${(done / total) * 100}%` }} />
          </div>
          <span className="text-micro text-muted-foreground">{done}/{total}</span>
        </div>
      )}
    </button>
  );
}