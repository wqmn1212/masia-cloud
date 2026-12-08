import React from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';

// 작동 간섭 검사 결과 (실제 솔리드를 옮겨 놓고 겹친 부피로 판정)
export default function SimCheckList({ checks }) {
  if (!checks?.length) return null;
  const bad = checks.filter((c) => !c.ok).length;
  return (
    <div className="space-y-1.5 text-caption">
      <p className={`rounded-lg px-3 py-2 font-semibold ${bad ? 'bg-destructive/5 text-destructive' : 'bg-success/10 text-success-text'}`}>
        {bad ? `간섭 ${bad}건 — 금형 수정이나 제품 수정이 필요합니다` : '움직이는 부품이 제품과 겹치지 않습니다'}
      </p>
      {checks.map((c) => (
        <div key={c.key} className={`rounded-lg border px-3 py-1.5 ${c.ok ? '' : 'border-destructive/40 bg-destructive/5'}`}>
          <p className="flex items-center gap-1.5 font-semibold">
            {c.ok ? <CheckCircle2 className="h-4 w-4 text-success-text" /> : <XCircle className="h-4 w-4 text-destructive" />}
            {c.label}<span className="ml-auto font-normal text-muted-foreground">겹침 {c.overlap_mm3}mm³</span>
          </p>
          {!c.ok && <p className="text-muted-foreground">{c.note}</p>}
        </div>
      ))}
    </div>
  );
}