import React from 'react';
import { CheckCircle2, CircleDashed, AlertTriangle, HelpCircle } from 'lucide-react';

const SEV = { HIGH: 'bg-destructive/10 text-destructive', MEDIUM: 'bg-warning/15 text-warning-text', LOW: 'bg-muted text-muted-foreground' };
const SEV_LABEL = { HIGH: '높음', MEDIUM: '보통', LOW: '낮음' };

// AI 가 분석한 '구현해야 할 기능'과 시뮬레이션에서 드러난 문제
export default function BehaviorAnalysis({ spec }) {
  const a = spec.analysis || {};
  const modeled = (a.functions || []).filter((f) => f.status === 'MODELED').length;
  return (
    <div className="space-y-4">
      {a.product_summary && <p className="text-body">{a.product_summary}</p>}
      <div className="space-y-1.5">
        <p className="text-label font-semibold">구현해야 할 기능 ({modeled}/{a.functions?.length || 0} 시뮬레이터에 반영)</p>
        <ul className="divide-y rounded-lg border">
          {(a.functions || []).map((f, i) => (
            <li key={i} className="flex gap-2 px-3 py-2">
              {f.status === 'MODELED' ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-success-text" /> : <CircleDashed className="w-4 h-4 mt-0.5 shrink-0 text-muted-foreground" />}
              <div className="min-w-0">
                <p className="text-label font-semibold">{f.name}</p>
                <p className="text-caption text-muted-foreground">{f.detail}{f.source ? ` · 근거: ${f.source}` : ''}</p>
                {f.status === 'NOT_MODELED' && f.reason && <p className="text-caption text-warning-text">시뮬레이터에 없음: {f.reason}</p>}
              </div>
            </li>
          ))}
        </ul>
      </div>
      {spec.issues?.length > 0 && (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-label font-semibold"><AlertTriangle className="w-4 h-4 text-warning-text" />검토할 문제</p>
          {spec.issues.map((x, i) => (
            <div key={i} className="rounded-lg border px-3 py-2 space-y-0.5">
              <p className="text-label font-semibold"><span className={`mr-1.5 rounded-full px-2 py-0.5 text-micro ${SEV[x.severity]}`}>{SEV_LABEL[x.severity]}</span>{x.title}</p>
              {x.detail && <p className="text-caption text-muted-foreground">{x.detail}</p>}
              {x.suggestion && <p className="text-caption">제안: {x.suggestion}</p>}
            </div>
          ))}
        </div>
      )}
      {(a.open_questions?.length > 0 || a.assumptions?.length > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {[['확인할 질문', a.open_questions], ['AI 가 정한 가정 (확인 필요)', a.assumptions]].map(([t, items]) => items?.length > 0 && (
            <div key={t} className="rounded-lg bg-muted/50 px-3 py-2">
              <p className="flex items-center gap-1.5 text-label font-semibold"><HelpCircle className="w-4 h-4" />{t}</p>
              <ul className="mt-1 list-disc pl-5 text-caption text-muted-foreground space-y-0.5">{items.map((q, i) => <li key={i}>{q}</li>)}</ul>
            </div>
          ))}
        </div>
      )}
      <p className="text-micro text-muted-foreground">AI 가 자료를 해석해 만든 동작 모델입니다. 실제 펌웨어·회로 검증을 대신하지 않습니다.</p>
    </div>
  );
}