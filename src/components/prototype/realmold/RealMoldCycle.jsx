import React, { useEffect, useMemo, useState } from 'react';
import { Timer } from 'lucide-react';
import { planCycle } from '@/lib/realMold/cyclePlan';

const Row = ({ k, v, strong }) => <div className={`flex justify-between gap-2 ${strong ? 'font-semibold' : ''}`}><span>{k}</span><span>{v}</span></div>;
const s = (v) => `${v}초`;

// 4차 배치 결과로 사출 사이클 타임 · 냉각 시간을 계산한다
export default function RealMoldCycle({ material, materialKey, summary, feed, mechs, onResult }) {
  const [moldTemp, setMoldTemp] = useState('');
  const c = useMemo(() => planCycle({ material, materialKey, summary, weightG: feed.weight_g, feed: feed.feed, cool: feed.cool, mechs, moldTemp }),
    [material, materialKey, summary, feed, mechs, moldTemp]);
  useEffect(() => { if (!c.error) onResult(c); }, [c]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-2 rounded-lg bg-muted/40 px-3 py-2 text-caption">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-semibold"><Timer className="h-4 w-4 text-primary" />사이클 타임 · {c.rubber ? '경화' : '냉각'} 시간</p>
        {!c.rubber && (
          <label className="flex items-center gap-1.5">금형 온도
            <input type="number" value={moldTemp} placeholder={String(c.mold_temp ?? '')} onChange={(e) => setMoldTemp(e.target.value)} className="h-7 w-20 rounded-md border bg-background px-2 text-base md:text-caption" />°C
          </label>
        )}
      </div>
      {c.error ? <p className="text-destructive">{c.error}</p> : (
        <>
          <div className="grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
            <Row k="충전 (사출)" v={s(c.fill)} />
            {c.rubber ? <Row k={`경화 (두께 ${c.wall}mm)`} v={s(c.cure)} /> : <Row k="보압 (게이트가 굳을 때까지)" v={s(c.pack)} />}
            {!c.rubber && <Row k={`제품 냉각 (두꺼운 곳 ${c.wall}mm)`} v={s(c.cooling)} />}
            {!c.rubber && c.cool_use > c.cooling && <Row k="러너 · 스프루 냉각 (사이클 기준)" v={s(c.cool_use)} />}
            <Row k={`형 개폐 (${c.machine}톤급)`} v={s(c.open)} />
            <Row k={c.rubber ? '이형 · 재투입' : '이젝트 · 취출'} v={s(c.rubber ? c.demold : c.eject)} />
          </div>
          <Row strong k={`사이클 타임${c.shots_per_hour ? ` · 시간당 약 ${c.shots_per_hour}샷` : ''}`} v={s(c.cycle)} />
          <p className="text-muted-foreground">1샷 {c.shot_g}g (제품 {feed.weight_g}g + 스프루 · 러너 {c.feed_g}g){!c.rubber && ` · 수지 ${c.melt_temp}°C · 금형 ${c.mold_temp}°C · 취출 ${c.eject_temp}°C · 열확산율 ${c.alpha}mm²/s`}</p>
          {c.notes.map((t) => <p key={t} className="text-warning-text">{t}</p>)}
        </>
      )}
      <p className="text-micro text-muted-foreground">냉각 시간은 1차원 열전도 식(판 · 원기둥)으로 재료 대표 온도를 넣어 계산한 근사값이며, 실제 측정이나 유동 · 냉각 해석 결과가 아닙니다. 계량은 냉각 중에 끝난다고 보았습니다. 실제 사이클은 시사출에서 정합니다.</p>
    </div>
  );
}