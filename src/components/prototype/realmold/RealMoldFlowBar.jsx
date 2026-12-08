import React from 'react';
import { CheckCircle2, ChevronRight, Circle, CircleAlert } from 'lucide-react';

export const FLOW = [['product', '① 제품 검토 · 수정'], ['mold', '② 금형 설계 · 수정'], ['sim', '③ 작동 · 사출 검토'], ['export', '④ 내보내기 · 저장']];

// 흐름 단계 탭: 상태(done · stale · todo)를 함께 보여 준다
export default function RealMoldFlowBar({ tab, setTab, status }) {
  return (
    <nav className="flex flex-wrap items-center gap-1 rounded-xl border bg-card p-1.5" aria-label="금형 설계 흐름">
      {FLOW.map(([k, l], i) => {
        const s = status[k];
        const Icon = s === 'done' ? CheckCircle2 : s === 'stale' ? CircleAlert : Circle;
        return (
          <React.Fragment key={k}>
            {i > 0 && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
            <button type="button" onClick={() => setTab(k)} aria-current={tab === k ? 'step' : undefined}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-label font-semibold ${tab === k ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
              <Icon className={`h-4 w-4 ${tab === k ? '' : s === 'done' ? 'text-success-text' : s === 'stale' ? 'text-warning-text' : ''}`} />{l}
            </button>
          </React.Fragment>
        );
      })}
    </nav>
  );
}