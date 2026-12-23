import React, { useState } from 'react';
import { SHAPES, SHAPE_GROUPS } from '@/lib/cad/shapeLibrary';

// 그림용 톱니바퀴 (실제 이 곡선은 gear.js)
const cog = (cx, cy, r, n, turn = 0) => {
  const at = (rad, a) => `${(cx + rad * Math.cos(a)).toFixed(1)} ${(cy + rad * Math.sin(a)).toFixed(1)}`;
  const step = (Math.PI * 2) / n;
  return `M${Array.from({ length: n }, (_, i) => { const a = turn + i * step; return [at(r - 4, a - step * 0.3), at(r, a - step * 0.16), at(r, a + step * 0.16), at(r - 4, a + step * 0.3)].join('L'); }).join('L')}Z`;
};
const teeth = (x, y, n, w = 9) => `M${x} ${y + 14}V${y}${Array.from({ length: n }, () => `l2 0l2-6h${w - 6}l2 6`).join('')}V${y + 14}Z`;
const ART = {
  bracket_l: <><path d="M22 10v38a8 8 0 0 0 8 8h38v-7H31a2 2 0 0 1-2-2V10z" /><path d="M22 10l10-6h7l-10 6M68 49l10-6v7l-10 6M29 47l10-6h39l-10 8" /></>,
  bracket_u: <><path d="M14 14v34a8 8 0 0 0 8 8h36a8 8 0 0 0 8-8V14h-7v33a2 2 0 0 1-2 2H23a2 2 0 0 1-2-2V14z" /><path d="M14 14l10-6h7l-10 6M59 14l10-6h7l-10 6M76 8v34l-10 6" /></>,
  gear: <><path d={cog(45, 32, 27, 14)} /><circle cx="45" cy="32" r="7" /></>,
  gear_pair: <><path d={cog(23, 32, 17, 10)} /><circle cx="23" cy="32" r="4" /><path d={cog(60, 32, 24, 14, Math.PI / 14)} /><circle cx="60" cy="32" r="6" /></>,
  rack: <path d={teeth(9, 34, 8)} />,
  gear_rack: <><path d={cog(45, 21, 18, 11, 0.28)} /><circle cx="45" cy="21" r="4.5" /><path d={teeth(9, 44, 8)} /></>,
};

// 모양 고르기: AI 를 쓰지 않고 정해진 모양에서 바로 시작한다 (치수는 다음 화면의 칸에서 고친다)
export default function ShapePicker({ onPick, disabled }) {
  const [mats, setMats] = useState(() => Object.fromEntries(SHAPE_GROUPS.map((g) => [g.key, g.materials[0]])));
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4" aria-label="모양 고르기">
      <p className="text-body font-bold">모양 고르기 <span className="ml-1 text-caption font-normal text-muted-foreground">AI 없이 바로 만들고 숫자로 고칩니다</span></p>
      {SHAPE_GROUPS.map((g) => (
        <div key={g.key} className="space-y-2" role="group" aria-label={g.label}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-label font-semibold">{g.label}</p>
            <label className="flex items-center gap-2 text-caption">재질
              <select value={mats[g.key]} onChange={(e) => setMats((m) => ({ ...m, [g.key]: e.target.value }))} className="h-8 rounded-md border bg-background px-2 text-caption" aria-label={`${g.label} 재질`}>
                {g.materials.map((m) => <option key={m}>{m}</option>)}
              </select>
            </label>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {SHAPES.filter((s) => s.group === g.key).map((s) => (
              <button key={s.key} type="button" disabled={disabled} onClick={() => onPick(s.key, mats[g.key])} className="flex items-center gap-3 rounded-lg border p-3 text-left hover:border-primary/50 hover:bg-primary/5 disabled:opacity-50">
                <svg viewBox="0 0 90 64" className="h-14 w-20 shrink-0 fill-none stroke-current text-foreground/80" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">{ART[s.key]}</svg>
                <span className="min-w-0"><b className="block text-label">{s.name}</b><span className="text-micro text-muted-foreground">{s.desc}</span></span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
