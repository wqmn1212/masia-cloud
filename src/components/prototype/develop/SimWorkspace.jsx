import React, { useState } from 'react';
import { Gamepad2, Cpu } from 'lucide-react';
import BehaviorSimPanel from '@/components/prototype/behavior/BehaviorSimPanel';
import ModelShowcase from '@/components/prototype/develop/ModelShowcase';

// 동작 시뮬레이션 단계: 제품마다 AI 가 만드는 맞춤 작동 시뮬레이터가 먼저, 전압·전류·발열을 계산하는 규칙 기반 시뮬레이션은 다음 탭
export default function SimWorkspace({ onConceptChanged, ...props }) {
  const [tab, setTab] = useState('behavior');
  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-lg border bg-card p-0.5" role="tablist" aria-label="시뮬레이션 종류">
        {[['behavior', '제품 맞춤 작동 시뮬레이터', Gamepad2], ['electric', '전기·발열 시뮬레이션', Cpu]].map(([k, l, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-label font-semibold ${tab === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}><Icon className="w-4 h-4" />{l}</button>
        ))}
      </div>
      {tab === 'behavior'
        ? <BehaviorSimPanel project={props.project} user={props.user} />
        : <ModelShowcase {...props} viewer={false} initial="detail" labels={['고객 시연 미리보기', '동작 시뮬레이션']} onConceptChanged={onConceptChanged} />}
    </div>
  );
}