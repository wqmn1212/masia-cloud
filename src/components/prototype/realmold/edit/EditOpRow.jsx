import React from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { opLabel } from '@/lib/realMold/productEdit';

const Num = ({ label, value, onChange, step = 0.5 }) => (
  <label className="flex items-center gap-1 text-micro text-muted-foreground">{label}
    <input type="number" step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-7 w-16 rounded-md border bg-background px-1.5 text-base text-foreground md:text-caption" />
  </label>
);
const Vec = ({ label, v, onChange }) => (
  <div className="flex flex-wrap items-center gap-1.5"><span className="w-10 text-micro font-semibold">{label}</span>
    {['X', 'Y', 'Z'].map((a, k) => <Num key={a} label={a} value={v[k]} onChange={(x) => onChange(v.map((o, i) => (i === k ? x : o)))} />)}
  </div>
);

// 수정 한 건: 종류별 값 · 근거 · 적용 결과
export default function EditOpRow({ op, n, log, onChange, onRemove, disabled }) {
  const set = (patch) => onChange({ ...op, ...patch });
  return (
    <div className={`space-y-1.5 rounded-lg border p-2.5 ${log?.failed ? 'border-destructive/40 bg-destructive/5' : 'bg-card'}`}>
      <div className="flex items-center gap-2">
        <span className="text-caption font-semibold">{n}. {opLabel(op)}</span>
        <Button size="icon" variant="ghost" className="ml-auto h-7 w-7" onClick={onRemove} disabled={disabled} aria-label="수정 삭제"><Trash2 className="h-3.5 w-3.5" /></Button>
      </div>
      <fieldset disabled={disabled} className="space-y-1.5">
        {op.kind === 'draft' && (
          <div className="flex flex-wrap items-center gap-3">
            <Num label="구배 (°)" value={op.angle} step={0.5} onChange={(angle) => set({ angle })} />
            <label className="flex items-center gap-1 text-micro"><input type="checkbox" checked={!!op.region} onChange={(e) => set({ region: e.target.checked ? { c: [0, 0, 0], s: [20, 20, 20] } : null })} />범위 지정</label>
          </div>
        )}
        {op.kind === 'draft' && op.region && <><Vec label="중심" v={op.region.c} onChange={(c) => set({ region: { ...op.region, c } })} /><Vec label="크기" v={op.region.s} onChange={(s) => set({ region: { ...op.region, s } })} /></>}
        {(op.kind === 'fill' || op.kind === 'cut') && <><Vec label="중심" v={op.c} onChange={(c) => set({ c })} /><Vec label="크기" v={op.s} onChange={(s) => set({ s: s.map((x) => Math.max(0.1, x)) })} /></>}
        {op.kind === 'scale' && <Num label="배율" value={op.factor} step={0.005} onChange={(factor) => set({ factor })} />}
        <input value={op.reason || ''} onChange={(e) => set({ reason: e.target.value })} placeholder="수정 근거 (예: 언더컷 1 메워서 슬라이드 제거)" className="h-8 w-full rounded-md border bg-background px-2 text-base md:text-caption" />
      </fieldset>
      {log && <p className={`text-micro ${log.failed ? 'text-destructive' : log.ok ? 'text-success-text' : 'text-warning-text'}`}>{log.failed ? '실패: ' : '적용: '}{log.msg}</p>}
    </div>
  );
}