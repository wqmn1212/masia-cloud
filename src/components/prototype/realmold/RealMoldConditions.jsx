import React from 'react';
import { Input } from '@/components/ui/input';
import { MOLD_MATERIALS, TEXTURE_OPTIONS } from '@/lib/moldReview/materials';
import { PULL_OPTIONS, cavitySize } from '@/lib/realMold';

const Field = ({ label, children }) => <label className="space-y-1 text-caption"><span className="font-medium">{label}</span>{children}</label>;
const cls = 'h-8 w-full rounded-md border bg-background px-2 text-caption';

// 빼기 방향 · 재질 · 구배 기준 · 부식 · 수축률
export default function RealMoldConditions({ cfg, set, disabled, size, defaultPct, calc }) {
  const pct = cfg.shrink_pct ?? defaultPct;
  return (
    <section className="space-y-3 rounded-xl border bg-card p-3">
      <p className="text-label font-semibold">설계 조건</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="빼기 방향">
          <select value={cfg.pull || 'auto'} onChange={(e) => set({ pull: e.target.value, uc_plan: {} })} disabled={disabled} className={cls}>{PULL_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </Field>
        <Field label="재질">
          <select value={cfg.material_key} onChange={(e) => set({ material_key: e.target.value, shrink_pct: null })} disabled={disabled} className={cls}>{MOLD_MATERIALS.map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}</select>
        </Field>
        <Field label="최소 구배 (°)">
          <Input type="number" min={0.25} max={5} step={0.25} value={cfg.draft_min ?? 1} onChange={(e) => set({ draft_min: Number(e.target.value) })} disabled={disabled} className="h-8" />
        </Field>
        <Field label="외관 부식">
          <select value={cfg.texture_depth ?? 0} onChange={(e) => set({ texture_depth: Number(e.target.value) })} disabled={disabled} className={cls}>{TEXTURE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
        </Field>
        <Field label={`수축률 (%) · 재질 기본 ${defaultPct}%`}>
          <Input type="number" min={0} max={3} step={0.05} value={pct} onChange={(e) => set({ shrink_pct: e.target.value === '' ? null : Number(e.target.value) })} disabled={disabled} className="h-8" />
        </Field>
      </div>
      {size && (
        <div className="rounded-lg bg-muted/40 px-3 py-2 text-caption">
          <p>제품 {size.map((v) => Math.round(v * 100) / 100).join(' × ')} mm → <b>금형 안쪽 {cavitySize(size, pct).join(' × ')} mm</b></p>
          {calc && <p className="text-muted-foreground">약 {Math.round(calc.weight * 10) / 10}g · 캐비티 {calc.cavities}개 · 추천 사출기 {calc.machine}톤급</p>}
        </div>
      )}
    </section>
  );
}