import React, { useMemo, useState } from 'react';
import { GitCompare } from 'lucide-react';
import MeasureCanvas from '@/components/prototype/measure/MeasureCanvas';
import { partsBounds } from '@/lib/measure3d';

const r2 = (v) => Math.round(v * 100) / 100;
const Stage = ({ title, parts, bounds, view, setView }) => (
  <div className="space-y-1">
    <p className="text-caption font-semibold">{title}</p>
    <div className="overflow-hidden rounded-lg stage-bg"><MeasureCanvas parts={parts} bounds={bounds} visible={[true]} selectedPart={-1} view={view} setView={setView} /></div>
  </div>
);
const Diff = ({ k, a, b, unit = '' }) => (
  <div className="flex justify-between gap-2"><span>{k}</span><span>{a ?? '–'}{unit} → <b className={a !== b ? 'text-primary' : ''}>{b ?? '–'}{unit}</b></span></div>
);

// 원본과 수정본을 같은 시점 · 같은 축척으로 나란히 보고, 치수 · 검토 결과 차이를 본다
export default function ProductCompare({ original, edited, base, now }) {
  const [view, setView] = useState({ rotX: 0.35, rotY: 0.7, zoom: 1 });
  const a = useMemo(() => [{ part_name: '원본', mesh: original }], [original]);
  const b = useMemo(() => [{ part_name: '수정본', mesh: edited }], [edited]);
  const bounds = useMemo(() => partsBounds([...a, ...b]), [a, b]);
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <p className="flex items-center gap-2 text-label font-semibold"><GitCompare className="h-4 w-4 text-primary" />원본 ↔ 수정본 비교</p>
      <div className="grid gap-3 md:grid-cols-2">
        <Stage title="원본 STEP" parts={a} bounds={bounds} view={view} setView={setView} />
        <Stage title="수정본 (미리보기)" parts={b} bounds={bounds} view={view} setView={setView} />
      </div>
      <div className="grid gap-x-6 gap-y-0.5 rounded-lg bg-muted/40 px-3 py-2 text-caption sm:grid-cols-2">
        <Diff k="크기 (mm)" a={base?.size?.map(r2).join(' × ')} b={now?.size?.map(r2).join(' × ')} />
        <Diff k="부피" a={base?.volume_cm3} b={now?.volume_cm3} unit="cm³" />
        <Diff k="높음 판정" a={base?.hi} b={now?.hi} />
        <Diff k="주의 판정" a={base?.mid} b={now?.mid} />
        <Diff k="언더컷" a={base?.uc} b={now?.uc} />
      </div>
    </section>
  );
}