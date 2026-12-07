import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const NumField = ({ label, value, onChange, suffix }) => (
  <div className="space-y-1">
    <Label className="text-micro text-muted-foreground">{label}</Label>
    <div className="flex items-center gap-1">
      <Input
        type="number"
        value={value ?? ''}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 text-caption text-right"
      />
      {suffix && <span className="text-micro text-muted-foreground whitespace-nowrap">{suffix}</span>}
    </div>
  </div>
);

/** 가견적 계수 수정 패널 */
export default function CostModelEditor({ model, onChange }) {
  const set = (patch) => onChange({ ...model, ...patch });
  const setMachine = (key, v) => set({ machine_rate_per_hour: { ...model.machine_rate_per_hour, [key]: v } });

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <NumField label="기본 재료 단가" value={model.default_material_price_per_kg}
        onChange={(v) => set({ default_material_price_per_kg: v })} suffix="CNY/kg" />
      <NumField label="스크랩률" value={model.scrap_rate_percent}
        onChange={(v) => set({ scrap_rate_percent: v })} suffix="%" />
      <NumField label="소형기 시간당" value={model.machine_rate_per_hour.SMALL}
        onChange={(v) => setMachine('SMALL', v)} suffix="CNY/h" />
      <NumField label="중형기 시간당" value={model.machine_rate_per_hour.MEDIUM}
        onChange={(v) => setMachine('MEDIUM', v)} suffix="CNY/h" />
      <NumField label="금형 기본비" value={model.mold_base_cost}
        onChange={(v) => set({ mold_base_cost: v })} suffix="CNY" />
      <NumField label="캐비티당 금형비" value={model.mold_cost_per_cavity}
        onChange={(v) => set({ mold_cost_per_cavity: v })} suffix="CNY" />
      <NumField label="투영면적당 금형비" value={model.mold_cost_per_cm2}
        onChange={(v) => set({ mold_cost_per_cm2: v })} suffix="CNY/cm²" />
      <NumField label="인서트 단가" value={model.insert_cost_each}
        onChange={(v) => set({ insert_cost_each: v })} suffix="CNY/개" />
      <p className="col-span-2 md:col-span-4 text-micro font-semibold text-muted-foreground pt-1">실리콘 (금형비 = 일반 금형비 × 배율 + 설비 추가)</p>
      <NumField label="LSR 금형 배율" value={model.lsr_mold_factor}
        onChange={(v) => set({ lsr_mold_factor: v })} suffix="배" />
      <NumField label="LSR 설비 추가 (콜드 러너·밸브·진공)" value={model.lsr_mold_extra}
        onChange={(v) => set({ lsr_mold_extra: v })} suffix="CNY" />
      <NumField label="LSR 후가공 (후경화·정리)" value={model.lsr_post_cost}
        onChange={(v) => set({ lsr_post_cost: v })} suffix="CNY/개" />
      <span className="hidden md:block" />
      <NumField label="HTV 금형 배율" value={model.htv_mold_factor}
        onChange={(v) => set({ htv_mold_factor: v })} suffix="배" />
      <NumField label="HTV 설비 추가 (히터·버 홈)" value={model.htv_mold_extra}
        onChange={(v) => set({ htv_mold_extra: v })} suffix="CNY" />
      <NumField label="HTV 후가공 (버 제거·후경화)" value={model.htv_post_cost}
        onChange={(v) => set({ htv_post_cost: v })} suffix="CNY/개" />
    </div>
  );
}