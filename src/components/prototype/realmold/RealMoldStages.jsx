import React from 'react';
import { CheckCircle2, CircleDashed, XCircle } from 'lucide-react';

// ①~④ 단계 판정 목록. 막힌 단계는 이유를 그대로 보여 준다
export default function RealMoldStages({ stages, passed }) {
  return (
    <section className="space-y-2 rounded-xl border bg-card p-3">
      <p className="text-label font-semibold">금형 설계 1차 단계</p>
      {stages.map((s) => {
        const Icon = s.ok ? CheckCircle2 : s.waiting ? CircleDashed : XCircle;
        return (
          <div key={s.key} className={`rounded-lg border px-3 py-2 ${s.ok ? 'border-success/40 bg-success/5' : s.waiting ? 'bg-muted/30' : 'border-destructive/30 bg-destructive/5'}`}>
            <p className="flex items-center gap-1.5 text-label font-semibold">
              <Icon className={`h-4 w-4 ${s.ok ? 'text-success-text' : s.waiting ? 'text-muted-foreground' : 'text-destructive'}`} />
              {s.label}
              <span className="ml-auto text-micro font-normal text-muted-foreground">{s.ok ? '통과' : s.waiting ? '대기' : '막힘'}</span>
            </p>
            {s.notes.map((n) => <p key={n} className="mt-1 text-caption text-muted-foreground">{n}</p>)}
          </div>
        );
      })}
      <p className={`rounded-lg px-3 py-2 text-caption ${passed ? 'bg-success/10 text-success-text' : 'bg-muted text-muted-foreground'}`}>
        {passed ? '1차를 모두 통과했습니다. 다음 단계(코어 · 캐비티 분할)로 넘어갈 수 있는 형상입니다.' : '모든 단계를 통과해야 코어 · 캐비티 분할로 넘어갈 수 있습니다.'}
      </p>
    </section>
  );
}