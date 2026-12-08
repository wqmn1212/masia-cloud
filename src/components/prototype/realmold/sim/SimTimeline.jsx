import React from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

const COLORS = { fill: 'bg-chart-5', pack: 'bg-chart-3', cool: 'bg-chart-1', open: 'bg-chart-2', eject: 'bg-chart-4', take: 'bg-success', close: 'bg-muted-foreground' };

// 사이클 단계 막대 + 재생 · 시점 이동
export default function SimTimeline({ plan, t, setT, playing, setPlaying, speed, setSpeed, pose }) {
  return (
    <div className="space-y-2">
      <div className="flex h-7 overflow-hidden rounded-md border text-micro">
        {plan.phases.map((p) => (
          <button key={p.key} type="button" onClick={() => setT(p.start)} title={`${p.label} ${p.dur}초`} style={{ flexGrow: Math.max(p.dur, plan.total * 0.06) }}
            className={`min-w-0 truncate px-1 text-left font-semibold text-background ${COLORS[p.key]} ${pose.phase.key === p.key ? '' : 'opacity-50'}`}>{p.label}</button>
        ))}
      </div>
      <input type="range" min={0} max={plan.total} step={0.01} value={t} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }} className="w-full" aria-label="시뮬레이션 시점" />
      <div className="flex flex-wrap items-center gap-2 text-caption">
        <Button size="sm" onClick={() => setPlaying(!playing)}>{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}{playing ? '멈춤' : '재생'}</Button>
        <Button size="sm" variant="ghost" onClick={() => { setPlaying(false); setT(0); }}><RotateCcw className="h-4 w-4" />처음</Button>
        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="h-8 rounded-md border bg-background px-2 text-caption" aria-label="재생 속도">
          {[0.5, 1, 2, 4].map((v) => <option key={v} value={v}>{v}배속</option>)}
        </select>
        <span className="ml-auto font-semibold">{pose.phase.label} · {t.toFixed(1)} / {plan.total}초{pose.phase.key === 'fill' ? ` · 충전 ${Math.round(pose.fill * 100)}%` : ''}</span>
      </div>
    </div>
  );
}