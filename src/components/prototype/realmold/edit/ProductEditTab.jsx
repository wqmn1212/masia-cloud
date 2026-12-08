import React from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ProductVersionBar from './ProductVersionBar';
import ProductEditPanel from './ProductEditPanel';
import ProductCompare from './ProductCompare';

const dl = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href); };

// ① 제품 수정: 버전 고르기 · 수정 레시피 · 원본 ↔ 수정본 비교. 적용하면 새 버전으로 저장되어 ② 금형 설계로 이어진다
export default function ProductEditTab({ ed, part, result, report, draftMin, passed, onNext }) {
  const { versions, activeNo, ops, setOps, pv, stale, unsaved, base, select, apply, applying } = ed;
  const now = pv.out && result && report ? { size: pv.out.size, volume_cm3: pv.out.volume_cm3, hi: report.counts.hi, mid: report.counts.mid, uc: result.undercuts.length } : null;
  return (
    <div className="space-y-3">
      <ProductVersionBar versions={versions} active={activeNo} onSelect={select} busy={!!pv.busy || applying} canSave={false}
        onDownload={pv.out && !stale && !unsaved ? () => dl(pv.out.blob, `${part.part_name}_v${activeNo}.step`) : null} />
      {applying && <p className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-caption"><Loader2 className="h-4 w-4 animate-spin text-primary" />수정본 STEP 을 만들고 새 버전으로 저장하는 중입니다</p>}
      {!applying && !unsaved && activeNo > 0 && result && (
        passed
          ? <div className="flex flex-wrap items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-caption text-success-text">수정본 v{activeNo} 이 1차 검토를 통과해 금형 설계 기준으로 정해졌습니다. 코어 · 캐비티를 이 형상으로 다시 만듭니다.<Button size="sm" onClick={onNext}>② 금형 설계로<ArrowRight className="h-4 w-4" /></Button></div>
          : <p className="rounded-lg bg-warning/10 px-3 py-2 text-caption text-warning-text">수정본 v{activeNo} 에 아직 높음 항목이나 미정 언더컷이 남아 금형 설계로 넘어갈 수 없습니다. 위 검토 결과를 보고 수정을 더 추가하세요.</p>
      )}
      <div className="grid gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
        <ProductEditPanel result={result} report={report} draftMin={draftMin} ops={ops} setOps={setOps} preview={pv} stale={stale} onApply={apply} />
        {pv.out && part ? <ProductCompare original={part.mesh} edited={pv.out.mesh} base={base} now={now} />
          : <div className="grid place-items-center rounded-xl border border-dashed p-6 text-center text-caption text-muted-foreground">수정을 추가하고 적용하면 원본과 수정본을 나란히 비교하고, 형상 검토 · 금형 설계가 수정본 기준으로 다시 이어집니다.</div>}
      </div>
    </div>
  );
}