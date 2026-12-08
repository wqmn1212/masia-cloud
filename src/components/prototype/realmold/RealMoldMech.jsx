import React, { useState } from 'react';
import { Loader2, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { splitCall } from '@/lib/realMold/splitClient';
import { undercutBoxes } from '@/lib/realMold/undercutBoxes';
import { PIN_SIZES } from '@/lib/realMold/ejectors';
import { errorText } from '@/lib/prototypeApi';

const AXIS = ['X', 'Y'];

// 3차: 1차에서 정한 슬라이드 · 리프터 블록을 코어 · 캐비티에서 잘라내고, 이젝터 핀을 최소 개수로 배치한다
export default function RealMoldMech({ result, ucPlan, mech, onBuilt, disabled }) {
  const [pinCount, setPinCount] = useState('');
  const [pinDia, setPinDia] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const build = async () => {
    setBusy('준비 중'); setError('');
    try {
      const boxes = undercutBoxes(result);
      const undercuts = result.undercuts.map((u, i) => ({ box: boxes[i], release: u.release, depth: u.depth, kind: ucPlan[i] === 'lifter' ? 'lifter' : 'slide' }));
      const minWall = Math.max(0.8, result.summary.nominal * 0.7);
      onBuilt(await splitCall('mech', { undercuts, pinCount: Number(pinCount) || null, pinDia: Number(pinDia) || null, minWall }, setBusy));
    } catch (e) { setError(errorText(e)); } finally { setBusy(''); }
  };

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <p className="flex items-center gap-2 text-label font-semibold"><Wrench className="h-4 w-4 text-primary" />3차 · 슬라이드 · 이젝터 배치</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="space-y-1 text-caption"><span className="font-medium">이젝터 핀 개수 (비우면 자동)</span><Input type="number" min={1} max={20} value={pinCount} onChange={(e) => setPinCount(e.target.value)} className="h-8" placeholder="자동" /></label>
        <label className="space-y-1 text-caption"><span className="font-medium">핀 지름</span>
          <select value={pinDia} onChange={(e) => setPinDia(e.target.value)} className="h-8 w-full rounded-md border bg-background px-2 text-caption">
            <option value="">자동 (살 두께 기준)</option>{PIN_SIZES.map((s) => <option key={s} value={s}>Ø{s}mm</option>)}
          </select>
        </label>
        <div className="flex items-end"><Button className="w-full" onClick={build} disabled={disabled || !!busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wrench className="h-4 w-4" />}{busy || (mech ? '다시 배치' : '슬라이드 · 이젝터 배치')}</Button></div>
      </div>
      {error && <p className="text-caption text-destructive">{error}</p>}
      {mech && (
        <div className="space-y-1.5 text-caption">
          {mech.mechs.map((m) => (
            <div key={m.no} className={`rounded-lg px-3 py-2 ${m.blocked ? 'bg-destructive/5' : 'bg-muted/40'}`}>
              <p className="font-semibold">{m.kind === 'slide' ? `슬라이드 ${m.no} · ${m.sign > 0 ? '+' : '−'}${AXIS[m.axis]} 방향` : `리프터 ${m.no} · 각도 ${m.angle}°`} · 이동 {m.stroke}mm · 블록 {m.size.join(' × ')}mm</p>
              {m.notes.map((t) => <p key={t} className={m.blocked ? 'text-destructive' : 'text-warning-text'}>{t}</p>)}
            </div>
          ))}
          <p className="rounded-lg bg-muted/40 px-3 py-2">이젝터 핀 Ø{mech.pin_dia}mm × {mech.pins.length}개 (목표 {mech.pin_target}개) · 이젝터 행정 {mech.eject_stroke}mm{mech.pins.length ? ` · 위치 ${mech.pins.map((p) => `(${p.x}, ${p.y})`).join(' ')}` : ''}</p>
          {mech.pin_note && <p className="text-warning-text">{mech.pin_note}</p>}
        </div>
      )}
      <p className="text-micro text-muted-foreground">핀은 코어 쪽 평평한 면(핀 지름 + 1mm 원 전체가 같은 높이)에만, 살 두께가 충분한 곳에 넓게 퍼뜨려 필요한 최소 개수만 넣습니다. 리프터도 제품을 밀어 주므로 그만큼 핀을 줄입니다. 경사 핀 · 가이드 · 앵귤러 핀 치수는 금형 업체 표준 부품으로 확정하세요.</p>
    </div>
  );
}