import React, { useState } from 'react';
import { Hammer, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { splitCall } from '@/lib/realMold/splitClient';
import { errorText } from '@/lib/prototypeApi';

const PARTS = [['core', '코어'], ['cavity', '캐비티']];
const KINDS = [['cut', '강재 빼기 (포켓 · 벤트 · 도피)'], ['add', '강재 더하기 (보강 · 막음)']];
const Num = ({ v, onChange }) => <input type="number" step={0.5} value={v} onChange={(e) => onChange(Number(e.target.value))} className="h-7 w-16 rounded-md border bg-background px-1.5 text-base md:text-caption" />;

// 금형 부품 직접 수정: 3 · 4차가 끝난 코어 · 캐비티에 상자 단위로 강재를 빼거나 더한다 (금형 좌표, 빼기 방향 +Z)
export default function RealMoldPartEdit({ center, ops, setOps, onBuilt, disabled }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [log, setLog] = useState([]);
  const upd = (i, patch) => setOps(ops.map((o, k) => (k === i ? { ...o, ...patch } : o)));
  const apply = async () => {
    setBusy('준비 중'); setError('');
    try { const r = await splitCall('moldEdit', { ops }, setBusy); setLog(r.log); onBuilt(r, ops); } catch (e) { setError(errorText(e)); } finally { setBusy(''); }
  };
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="flex items-center gap-2 text-label font-semibold"><Hammer className="h-4 w-4 text-primary" />금형 부품 직접 수정</p>
      {ops.map((o, i) => (
        <fieldset key={o.id} disabled={!!busy || disabled} className={`space-y-1.5 rounded-lg p-2 text-caption ${log[i]?.ok === false ? 'bg-destructive/5' : 'bg-muted/40'}`}>
          <div className="flex flex-wrap items-center gap-2">
            <select value={o.part} onChange={(e) => upd(i, { part: e.target.value })} className="h-7 rounded-md border bg-background px-1 text-caption">{PARTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select value={o.kind} onChange={(e) => upd(i, { kind: e.target.value })} className="h-7 rounded-md border bg-background px-1 text-caption">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <Button size="icon" variant="ghost" className="ml-auto h-7 w-7" onClick={() => setOps(ops.filter((_, k) => k !== i))} aria-label="삭제"><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5"><span className="w-8 font-semibold">중심</span>{[0, 1, 2].map((k) => <Num key={k} v={o.c[k]} onChange={(v) => upd(i, { c: o.c.map((x, j) => (j === k ? v : x)) })} />)}
            <span className="ml-2 w-8 font-semibold">크기</span>{[0, 1, 2].map((k) => <Num key={k} v={o.s[k]} onChange={(v) => upd(i, { s: o.s.map((x, j) => (j === k ? Math.max(0.1, v) : x)) })} />)}</div>
          <input value={o.reason || ''} onChange={(e) => upd(i, { reason: e.target.value })} placeholder="수정 이유" className="h-7 w-full rounded-md border bg-background px-2 text-base md:text-caption" />
          {log[i]?.msg && <p className="text-destructive">{log[i].msg}</p>}
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!!busy || disabled} onClick={() => setOps([...ops, { id: Math.random().toString(36).slice(2, 9), part: 'core', kind: 'cut', c: center.map((v) => Math.round(v)), s: [10, 10, 3], reason: '' }])}><Plus className="h-3.5 w-3.5" />수정 추가</Button>
        <Button size="sm" onClick={apply} disabled={!!busy || disabled}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Hammer className="h-4 w-4" />}{busy || (ops.length ? '금형에 적용' : '수정 모두 되돌리기')}</Button>
      </div>
      {error && <p className="text-caption text-destructive">{error}</p>}
      <p className="text-micro text-muted-foreground">좌표는 이 화면의 금형 좌표(mm, 빼기 방향 +Z)입니다. 3차 · 4차를 다시 만들면 이 수정은 지워지므로 다시 적용하세요. 적용한 결과는 STEP 내려받기에 그대로 들어갑니다.</p>
    </div>
  );
}