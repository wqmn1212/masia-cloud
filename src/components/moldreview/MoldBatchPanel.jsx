import React from 'react';
import { Eye, Loader2, Save, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';

// 모든 부품 검토 결과 — 저장할 부품을 고르고 한 번에 저장한다
export default function MoldBatchPanel({ batch, reportOf, viewIndex, onView, onSave, busy }) {
  const { items, progress } = batch;
  if (!items) return null;
  const done = items.filter((it) => it.result);
  const selected = done.filter((it) => it.selected);
  return (
    <div className="mt-4 space-y-3 rounded-xl border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-body font-semibold">전체 부품 검토 · {done.length}/{items.length}</p>
        {progress ? (
          <div className="flex flex-1 items-center gap-2 text-caption text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span className="truncate">{progress.done + 1}/{progress.total} {progress.label}</span>
            <Progress value={progress.percent} className="max-w-[160px]" />
            <Button type="button" size="sm" variant="ghost" onClick={batch.cancel}><X className="h-3.5 w-3.5" />멈춤</Button>
          </div>
        ) : (
          <div className="ml-auto flex gap-1">
            <Button type="button" size="sm" variant="ghost" onClick={() => batch.setAll(true)}>전체 선택</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => batch.setAll(false)}>선택 해제</Button>
          </div>
        )}
      </div>
      <ul className="max-h-[320px] divide-y overflow-auto rounded-lg border bg-card">
        {items.map((it) => {
          const rep = it.result ? reportOf(it) : null;
          return (
            <li key={it.index} className={`flex items-center gap-3 px-3 py-2 text-caption ${viewIndex === it.index ? 'bg-primary/5' : ''}`}>
              <Checkbox aria-label={`${it.part_name} 저장`} checked={it.selected} disabled={!it.result} onCheckedChange={(v) => batch.toggle(it.index, !!v)} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{it.part_name}</p>
                <p className="text-micro text-muted-foreground">
                  {!it.molded && `검토 제외 추정 (${it.reason}) · `}
                  {rep ? `${rep.material.name} · 약 ${Math.round(rep.calc.weight * 10) / 10}g · ` : ''}
                  {it.error ? <span className="text-destructive">{it.error}</span> : !it.result ? '대기 중' : null}
                </p>
              </div>
              {rep && (
                <span className="shrink-0 text-micro">
                  <b className={rep.counts.hi ? 'text-destructive' : 'text-muted-foreground'}>높음 {rep.counts.hi}</b>
                  {' · '}<b className={rep.counts.mid ? 'text-warning-text' : 'text-muted-foreground'}>주의 {rep.counts.mid}</b>
                </span>
              )}
              <Button type="button" size="sm" variant="ghost" disabled={!it.result} onClick={() => onView(it)} aria-label={`${it.part_name} 보기`}><Eye className="h-4 w-4" /></Button>
            </li>
          );
        })}
      </ul>
      <Button type="button" className="w-full" disabled={busy || !!progress || !selected.length} onClick={onSave}>
        <Save className="h-4 w-4" />선택한 {selected.length}개 부품 검토 한 번에 저장
      </Button>
    </div>
  );
}