import React from 'react';
import { PlayCircle, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';

// 자료의 사용 시나리오: 누르면 처음 상태에서 단계대로 자동 진행된다
export default function BehaviorScenarios({ scenarios, active, onStart, onStop }) {
  if (!scenarios.length) return <p className="text-caption text-muted-foreground">자료에 시나리오가 없어 만들지 않았습니다.</p>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {scenarios.map((s) => (
          <Button key={s.id} size="sm" variant={active?.id === s.id ? 'default' : 'outline'} onClick={() => (active?.id === s.id ? onStop() : onStart(s))}>
            {active?.id === s.id ? <Square className="w-4 h-4" /> : <PlayCircle className="w-4 h-4" />}{s.title}
          </Button>
        ))}
      </div>
      {active && (
        <p className="rounded-lg bg-primary/5 px-3 py-2 text-label">
          <span className="text-micro text-muted-foreground">{active.title} · {Math.min(active.idx + 1, active.steps.length)}/{active.steps.length}단계</span><br />
          {active.caption || '시작합니다…'}
        </p>
      )}
    </div>
  );
}