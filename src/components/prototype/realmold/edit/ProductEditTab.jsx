import React from 'react';
import ProductVersionBar from './ProductVersionBar';
import ProductEditPanel from './ProductEditPanel';
import ProductCompare from './ProductCompare';

const dl = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href); };

// ① 제품 수정: 버전 고르기 · 수정 레시피 · 원본 ↔ 수정본 비교
export default function ProductEditTab({ ed, part, result, report, draftMin }) {
  const { versions, activeNo, ops, setOps, applied, pv, stale, unsaved, base, select, apply, saveVersion } = ed;
  const now = pv.out && result && report ? { size: pv.out.size, volume_cm3: pv.out.volume_cm3, hi: report.counts.hi, mid: report.counts.mid, uc: result.undercuts.length } : null;
  return (
    <div className="space-y-3">
      <ProductVersionBar versions={versions} active={activeNo} onSelect={select} busy={!!pv.busy}
        canSave={unsaved && !stale && !!pv.out && !!result} onSave={(reason) => saveVersion(reason, now ? { hi: now.hi, mid: now.mid, uc: now.uc } : {})}
        onDownload={pv.out && !stale ? () => dl(pv.out.blob, `${part.part_name}_${unsaved ? 'draft' : `v${activeNo}`}.step`) : null} />
      {unsaved && applied.length > 0 && <p className="rounded-lg bg-warning/10 px-3 py-2 text-caption text-warning-text">저장하지 않은 수정본을 검토 중입니다. 새 버전으로 저장해야 금형 설계(②)에 쓸 수 있습니다.</p>}
      <div className="grid gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
        <ProductEditPanel result={result} report={report} draftMin={draftMin} ops={ops} setOps={setOps} preview={pv} stale={stale} onApply={apply} />
        {pv.out && part ? <ProductCompare original={part.mesh} edited={pv.out.mesh} base={base} now={now} />
          : <div className="grid place-items-center rounded-xl border border-dashed p-6 text-center text-caption text-muted-foreground">수정을 추가하고 적용하면 원본과 수정본을 나란히 비교하고, 위 형상 검토도 수정본 기준으로 다시 계산됩니다.</div>}
      </div>
    </div>
  );
}