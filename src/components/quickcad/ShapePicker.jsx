import React, { useState } from 'react';
import { SHAPES, SHEET_MATERIALS } from '@/lib/cad/shapeLibrary';

const ART = {
  bracket_l: <><path d="M22 10v38a8 8 0 0 0 8 8h38v-7H31a2 2 0 0 1-2-2V10z" /><path d="M22 10l10-6h7l-10 6M68 49l10-6v7l-10 6M29 47l10-6h39l-10 8" /></>,
  bracket_u: <><path d="M14 14v34a8 8 0 0 0 8 8h36a8 8 0 0 0 8-8V14h-7v33a2 2 0 0 1-2 2H23a2 2 0 0 1-2-2V14z" /><path d="M14 14l10-6h7l-10 6M59 14l10-6h7l-10 6M76 8v34l-10 6" /></>,
};

// 모양 고르기: AI 를 쓰지 않고 정해진 모양에서 바로 시작한다 (치수는 다음 화면의 칸에서 고친다)
export default function ShapePicker({ onPick, disabled }) {
  const [material, setMaterial] = useState(SHEET_MATERIALS[0]);
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4" aria-label="모양 고르기">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-body font-bold">모양 고르기 <span className="ml-1 text-caption font-normal text-muted-foreground">AI 없이 바로 만들고 숫자로 고칩니다</span></p>
        <label className="flex items-center gap-2 text-caption">재질
          <select value={material} onChange={(e) => setMaterial(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-caption" aria-label="재질">
            {SHEET_MATERIALS.map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {SHAPES.map((s) => (
          <button key={s.key} type="button" disabled={disabled} onClick={() => onPick(s.key, material)} className="flex items-center gap-3 rounded-lg border p-3 text-left hover:border-primary/50 hover:bg-primary/5 disabled:opacity-50">
            <svg viewBox="0 0 90 64" className="h-14 w-20 shrink-0 fill-none stroke-current text-foreground/80" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">{ART[s.key]}</svg>
            <span className="min-w-0"><b className="block text-label">{s.name}</b><span className="text-micro text-muted-foreground">{s.desc}</span></span>
          </button>
        ))}
      </div>
    </section>
  );
}
