import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

export const inputClass = 'h-8 rounded-md border bg-background px-2 text-caption';
export const Panel = ({ title, children }) => <section className="space-y-2"><h3 className="truncate text-label font-semibold">{title}</h3>{children}</section>;
export const Tool = ({ icon: I, label, on, onClick }) => <button type="button" title={label} aria-label={label} aria-pressed={!!on} onClick={onClick} className={`flex h-9 w-9 items-center justify-center rounded-md ${on ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}><I className="h-4 w-4" /></button>;

/** 숫자 칸: 쓰는 동안은 그대로 두고 Enter·벗어날 때 반영 */
export function Num({ label, value, onChange, min = -100000, max = 100000, step = 1 }) {
  const [v, setV] = useState(String(value ?? 0));
  useEffect(() => { setV(String(value ?? 0)); }, [value]);
  const done = () => { const n = Number(v); if (v === '' || !Number.isFinite(n)) { setV(String(value)); return; } const k = Math.min(max, Math.max(min, n)); setV(String(k)); if (k !== Number(value)) onChange(k); };
  return <label className="flex min-w-0 items-center gap-1.5 text-caption"><span className="shrink-0">{label}</span><input type="number" step={step} value={v} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} className={`${inputClass} w-full min-w-0 tabular-nums`} /></label>;
}
export function Range({ label, value, onChange, onEnd, min, max, step }) {
  return <label className="flex items-center gap-2 text-caption"><span className="w-14 shrink-0">{label}</span><input type="range" className="min-w-0 flex-1 accent-primary" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} onPointerUp={onEnd} onKeyUp={onEnd} /><span className="w-9 text-right tabular-nums">{step < 1 ? Number(value).toFixed(2) : Math.round(value)}</span></label>;
}
export function FileMenu({ label, items }) {
  return <DropdownMenu><DropdownMenuTrigger asChild><Button size="sm" variant="outline">{label}<ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="start">{items.map((it, i) => (it ? <DropdownMenuItem key={it[0]} onSelect={it[1]}>{it[0]}</DropdownMenuItem> : <DropdownMenuSeparator key={i} />))}</DropdownMenuContent></DropdownMenu>;
}
