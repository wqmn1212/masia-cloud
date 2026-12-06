import React from 'react';
import { Fan, Volume2, Flame } from 'lucide-react';
import { display, valueOf, clockText, weekdayOf, WEEKDAYS } from '@/lib/behavior/engine';

// 출력 하나의 켜짐·세기 (0~1)
export function levelOf(s, o) {
  const on = o.on_var ? !!valueOf(s, o.on_var) : true;
  if (!on) return 0;
  if (!o.level_var) return 1;
  const max = o.level_max || s.varMap[o.level_var]?.max || 100;
  return Math.max(0, Math.min(1, Number(valueOf(s, o.level_var)) / max));
}
const hexA = (hex, a) => `${hex}${Math.round(a * 255).toString(16).padStart(2, '0')}`;

// 무대: 빛은 방을 물들이고, 표시부·모터·소리는 카드로 보인다 (spec 의 출력 정의를 그대로 그린다)
export default function BehaviorOutputs({ run }) {
  const outs = run.spec.outputs;
  const lights = outs.filter((o) => o.kind === 'light');
  const glow = lights.map((o) => ({ o, k: levelOf(run, o) })).sort((a, b) => b.k - a.k)[0];
  const room = glow?.k ? `radial-gradient(70% 70% at 50% 45%, ${hexA(glow.o.color, 0.18 + glow.k * 0.5)} 0%, transparent 75%)` : 'none';
  return (
    <div className="relative overflow-hidden rounded-xl bg-sidebar p-4 text-sidebar-foreground min-h-[220px]">
      <div className="absolute inset-0 transition-[background] duration-300" style={{ background: room }} />
      {run.spec.clock?.enabled && (
        <p className="absolute right-4 top-3 text-right tabular-nums"><span className="text-2xl font-semibold">{clockText(run.clock)}</span><span className="block text-micro opacity-70">{WEEKDAYS[weekdayOf(run.clock)]}요일</span></p>
      )}
      <div className="relative flex flex-wrap items-end gap-4 pt-10">
        {outs.map((o) => {
          const k = levelOf(run, o);
          if (o.kind === 'light' || o.kind === 'indicator') {
            const size = o.kind === 'light' ? 'w-16 h-16' : 'w-5 h-5';
            return (
              <div key={o.id} className="flex flex-col items-center gap-1.5">
                <span className={`${size} rounded-full border border-sidebar-border transition-all duration-200`} style={{ background: k ? hexA(o.color, 0.35 + k * 0.65) : 'transparent', boxShadow: k ? `0 0 ${10 + k * 40}px ${hexA(o.color, k * 0.8)}` : 'none' }} />
                <span className="text-micro opacity-80">{o.label}{o.level_var ? ` ${Math.round(k * 100)}%` : ''}</span>
              </div>
            );
          }
          const Icon = { motor: Fan, sound: Volume2, heater: Flame }[o.kind];
          return (
            <div key={o.id} className="rounded-lg border border-sidebar-border bg-sidebar-accent/80 px-3 py-2 min-w-[96px]">
              <p className="text-micro opacity-70">{o.label}</p>
              <p className="flex items-center gap-1.5 text-body font-semibold tabular-nums">
                {Icon && <Icon className={`w-4 h-4 ${k ? 'text-primary' : 'opacity-40'} ${o.kind === 'motor' && k ? 'animate-spin' : ''}`} />}
                {o.text_var ? display(run, o.text_var) : k ? (o.level_var ? `${Math.round(k * 100)}%` : '켜짐') : '꺼짐'}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}