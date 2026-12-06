import React, { useMemo } from 'react';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import GestureButton from '@/components/prototype/behavior/GestureButton';
import { gesturesOf, GESTURES } from '@/lib/behavior/engine';

const KIND_TITLE = { button: '버튼', switch: '앱·환경 상태', event: '외부 사건' };

// spec 의 입력을 위치(group)별로 묶어 그린다. 버튼은 규칙에 쓰인 누르는 방식만 판별한다
export default function BehaviorInputs({ spec, run, onPress, onSwitch }) {
  const groups = useMemo(() => {
    const m = new Map();
    spec.inputs.forEach((i) => {
      const key = i.kind === 'button' ? i.group || '버튼' : KIND_TITLE[i.kind];
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(i);
    });
    return [...m.entries()];
  }, [spec]);
  return (
    <div className="space-y-3">
      {groups.map(([title, items]) => (
        <div key={title} className="space-y-1.5">
          <p className="text-caption text-muted-foreground">{title}</p>
          <div className="flex flex-wrap items-center gap-2">
            {items.map((i) => {
              if (i.kind === 'switch') return (
                <label key={i.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-label">
                  <Switch checked={!!run.vars[i.var]} onCheckedChange={(v) => onSwitch(i, v)} />{i.label}
                </label>
              );
              if (i.kind === 'event') return <Button key={i.id} size="sm" variant="outline" title={i.hint || undefined} onClick={() => onPress(i, 'tap')}>{i.label}</Button>;
              const g = gesturesOf(spec, i.id);
              return (
                <div key={i.id} className="flex flex-col items-center gap-0.5">
                  <GestureButton input={i} gestures={g} onGesture={(x) => onPress(i, x)} />
                  <span className="text-micro text-muted-foreground">{[...g].filter((x) => x !== 'press' && x !== 'release').map((x) => (x === 'long' ? `${i.long_sec}초 길게` : GESTURES[x])).join('·')}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}