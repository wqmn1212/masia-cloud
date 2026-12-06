import React, { useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WEEKDAYS, weekdayOf } from '@/lib/behavior/engine';

const SPEEDS = [1, 60, 600, 1800];

// 시간 흐름: 일시정지·배속·건너뛰기, 시계가 있는 제품은 요일·시각 맞추기
export default function BehaviorTimeBar({ run, speed, setSpeed, playing, setPlaying, onSkip, onSetClock, onReset }) {
  const [time, setTime] = useState(run.spec.clock?.start || '21:00');
  const [day, setDay] = useState(weekdayOf(run.clock));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => setPlaying(!playing)}>{playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}{playing ? '일시정지' : '진행'}</Button>
      {SPEEDS.map((x) => <Button key={x} size="sm" variant={speed === x ? 'default' : 'outline'} onClick={() => setSpeed(x)}>{x}×</Button>)}
      <Button size="sm" variant="outline" onClick={() => onSkip(600)}>+10분</Button>
      <Button size="sm" variant="outline" onClick={() => onSkip(3600)}>+1시간</Button>
      {run.spec.clock?.enabled && (
        <span className="flex items-center gap-1.5">
          <select value={day} onChange={(e) => setDay(Number(e.target.value))} className="h-8 rounded-md border bg-card px-2 text-label">{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}요일</option>)}</select>
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-8 w-28" />
          <Button size="sm" variant="outline" onClick={() => onSetClock(time, day)}>시각 맞추기</Button>
        </span>
      )}
      <Button size="sm" variant="ghost" onClick={onReset}><RotateCcw className="w-4 h-4" />처음부터</Button>
      <span className="ml-auto text-caption text-muted-foreground tabular-nums">경과 {Math.floor(run.t / 60)}분 {Math.floor(run.t % 60)}초</span>
    </div>
  );
}