import React from 'react';
import { Crosshair, PenLine, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { policyOf, FIX_LABEL } from '@/lib/realMold/blockerPolicy';
import BlockerApproval from './BlockerApproval';

export const STATUS = {
  open: ['막힘', 'bg-destructive/10 text-destructive'],
  planned: ['처리 방법 정함', 'bg-success/10 text-success-text'],
  approval_needed: ['승인 필요', 'bg-warning/10 text-warning-text'],
  requested: ['승인 대기', 'bg-warning/10 text-warning-text'],
  approved: ['승인으로 진행', 'bg-primary/10 text-primary'],
  resolved: ['해결됨', 'bg-success/10 text-success-text'],
};

// 막힘 한 건: 상태 · 근거 · 통과 기준 · 3D 위치 · 자동 수정 · 직접 편집 · 승인
export default function BlockerRow({ b, isNew, suggestions, record, canDecide, approvalOff, busy, onShow, onAdd, onDirect, onRequest, onDecide }) {
  const p = policyOf(b.type);
  const [label, cls] = STATUS[b.status];
  const showApproval = b.approvable;
  return (
    <div className="space-y-1.5 rounded-lg border bg-background px-3 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-label font-semibold">{b.label}</span>
        <span className={`rounded-full px-2 py-0.5 text-micro font-semibold ${cls}`}>{label}</span>
        {isNew && <span className="rounded-full bg-destructive px-2 py-0.5 text-micro font-semibold text-destructive-foreground">수정 후 새로 발생</span>}
        <span className="ml-auto text-micro text-muted-foreground">{FIX_LABEL[p.fix]}</span>
      </div>
      <p className="text-caption text-muted-foreground">{b.evidence}</p>
      <p className="text-micro"><b>통과 기준</b> {p.pass}{p.approval ? ` · ${p.approval}` : ''}</p>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="ghost" onClick={() => onShow(b.show)}><Crosshair className="h-3.5 w-3.5" />3D 위치</Button>
        {suggestions.map((s) => <Button key={s.why} size="sm" variant="outline" disabled={busy} onClick={() => onAdd(s.op)} title={s.op.reason}><Sparkles className="h-3.5 w-3.5" />{s.short}</Button>)}
        {p.fix !== 'external' && <Button size="sm" variant="outline" disabled={busy} onClick={() => onDirect(b)}><PenLine className="h-3.5 w-3.5" />직접 편집</Button>}
      </div>
      {showApproval && (approvalOff
        ? <p className="text-micro text-muted-foreground">승인은 저장된 버전에서만 할 수 있습니다 (수정을 적용하면 새 버전으로 저장됩니다).</p>
        : <BlockerApproval item={b} record={record} canDecide={canDecide} disabled={busy} onRequest={onRequest} onDecide={onDecide} />)}
    </div>
  );
}