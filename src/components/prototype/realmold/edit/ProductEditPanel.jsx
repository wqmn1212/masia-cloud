import React, { useMemo, useState } from 'react';
import { Loader2, Plus, Sparkles, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { OP_KINDS, newOp, suggestOps } from '@/lib/realMold/productEdit';
import EditOpRow from './EditOpRow';

// 제품 수정 레시피 편집: 검토 결과 제안 → 수정 목록 → 적용(미리보기). 원본 STEP 은 바뀌지 않는다
export default function ProductEditPanel({ result, report, draftMin, ops, setOps, preview, stale, onApply }) {
  const [kind, setKind] = useState('draft');
  const sug = useMemo(() => (result && report ? suggestOps(result, report, draftMin) : []), [result, report, draftMin]);
  const busy = !!preview.busy;
  const log = !stale ? preview.out?.log : null;
  const update = (i, op) => setOps(ops.map((o, k) => (k === i ? op : o)));

  return (
    <section id="product-edit-panel" className="scroll-mt-4 space-y-3 rounded-xl border bg-card p-4">
      <p className="flex items-center gap-2 text-label font-semibold"><Wand2 className="h-4 w-4 text-primary" />실제 STEP 바로 수정</p>
      {sug.length > 0 && (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1 text-caption font-semibold"><Sparkles className="h-3.5 w-3.5 text-primary" />검토 결과 수정 제안</p>
          {sug.map((s) => (
            <div key={s.why} className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-1.5 text-caption">
              <span className="min-w-0 flex-1">{s.why}</span>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setOps([...ops, { ...s.op, id: Math.random().toString(36).slice(2, 9) }])}><Plus className="h-3.5 w-3.5" />추가</Button>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <select value={kind} onChange={(e) => setKind(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-caption" aria-label="수정 종류">
          {OP_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <Button size="sm" variant="outline" disabled={busy || !result} onClick={() => setOps([...ops, newOp(kind, result, draftMin)])}><Plus className="h-3.5 w-3.5" />직접 추가</Button>
      </div>
      {ops.map((op, i) => <EditOpRow key={op.id || i} op={op} n={i + 1} log={log?.[i]} disabled={busy} onChange={(o) => update(i, o)} onRemove={() => setOps(ops.filter((_, k) => k !== i))} />)}
      {!ops.length && <p className="text-caption text-muted-foreground">수정이 없으면 원본 STEP 으로 금형을 설계합니다.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={onApply} disabled={busy || !ops.length}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}{busy || (stale ? '수정 적용해 다시 검토' : '다시 적용')}</Button>
        {stale && ops.length > 0 && !busy && <span className="text-caption text-warning-text">목록이 바뀌었습니다. 적용해야 형상 · 검토에 반영됩니다</span>}
      </div>
      {preview.error && <p className="text-caption text-destructive">{preview.error}</p>}
      <p className="text-micro text-muted-foreground">구배는 평면 · 원통 측벽에만 넣을 수 있고, 파팅면 위는 빼기 방향으로 · 아래는 반대로 기울입니다. 자유곡면 · 복잡한 연결부는 원본 CAD 에서 고쳐야 합니다. 상자 수정은 위치를 비교 화면에서 꼭 확인하세요.</p>
    </section>
  );
}