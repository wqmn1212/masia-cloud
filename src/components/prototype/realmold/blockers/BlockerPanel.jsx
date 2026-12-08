import React, { useMemo } from 'react';
import { ShieldAlert } from 'lucide-react';
import { suggestOps, newOp } from '@/lib/realMold/productEdit';
import { PASSING } from '@/lib/realMold/blockerPolicy';
import BlockerRow, { STATUS } from './BlockerRow';

const uid = () => Math.random().toString(36).slice(2, 9);

// 1차 막힘 수정: 항목별 위치 · 근거 · 통과 기준을 보고 자동 제안 / 직접 편집 / 전문가 승인으로 푼다
export default function BlockerPanel({ blockers, base, result, report, draftMin, ed, approvals, canDecide, onShow, onRequest, onDecide }) {
  const sug = useMemo(() => (result && report ? suggestOps(result, report, draftMin) : []), [result, report, draftMin]);
  const now = new Set(blockers.map((b) => b.key));
  const resolved = ed.activeNo > 0 && base?.blockers ? base.blockers.filter((b) => !now.has(b.key)) : [];
  const baseKeys = new Set((base?.blockers || []).map((b) => b.key));
  const busy = !!ed.pv.busy || ed.applying;
  const open = blockers.filter((b) => !PASSING.includes(b.status)).length;
  const add = (op) => { ed.setOps([...ed.ops, { ...op, id: uid() }]); document.getElementById('product-edit-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const direct = (b) => {
    const kind = b.type === 'draft' ? 'draft' : b.type === 'undercut' ? 'fill' : 'cut';
    const op = newOp(kind, result, draftMin);
    if (op.c && b.center) op.c = b.center.map((v) => Math.round(v * 10) / 10);
    add({ ...op, reason: `${b.label} 직접 수정 (위치 · 크기 확인 필요)` });
  };
  const forItem = (b) => sug.filter((s) => s.target === (b.type === 'undercut' ? `uc:${b.index}` : b.type));

  if (!result || !report) return null;
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <p className="flex items-center gap-2 text-label font-semibold"><ShieldAlert className="h-4 w-4 text-primary" />1차 막힘 수정
        <span className="ml-auto text-caption font-normal text-muted-foreground">{blockers.length ? `남은 막힘 ${open}건 · 전체 ${blockers.length}건` : '막힘 없음'}</span>
      </p>
      {ed.unsaved && <p className="rounded-lg bg-warning/10 px-3 py-2 text-caption text-warning-text">아래 판정은 아직 재검토 전이거나 저장되지 않은 형상 기준입니다. 수정을 적용하면 재검토 후 새 버전으로 저장됩니다.</p>}
      {blockers.map((b) => (
        <BlockerRow key={b.key} b={b} isNew={ed.activeNo > 0 && !!base?.blockers && !baseKeys.has(b.key)} suggestions={forItem(b)} record={approvals[b.key]}
          canDecide={canDecide} approvalOff={ed.unsaved} busy={busy} onShow={onShow} onAdd={add} onDirect={direct} onRequest={onRequest} onDecide={onDecide} />
      ))}
      {resolved.map((b) => (
        <div key={b.key} className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/5 px-3 py-1.5 text-caption">
          <span className="font-semibold">{b.label}</span><span className={`rounded-full px-2 py-0.5 text-micro font-semibold ${STATUS.resolved[1]}`}>해결됨</span>
          <span className="text-muted-foreground">v{ed.activeNo} 재검토에서 사라졌습니다</span>
        </div>
      ))}
      {!blockers.length && !resolved.length && <p className="text-caption text-muted-foreground">금형 진행을 막는 항목이 없습니다.</p>}
      <p className="text-micro text-muted-foreground">승인으로 진행한 항목은 다음 단계에서도 표시됩니다. 계산 결과는 제조 적합성의 최종 확인을 대신하지 않습니다.</p>
    </section>
  );
}