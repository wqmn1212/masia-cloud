import React, { useState } from 'react';
import { Droplets, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { splitCall } from '@/lib/realMold/splitClient';
import { GATE_TYPES } from '@/lib/realMold/feedPlan';
import { COOL_SIZES } from '@/lib/realMold/coolPlan';
import { getMaterial } from '@/lib/moldReview/materials';
import { errorText } from '@/lib/prototypeApi';
import RealMoldCycle from './RealMoldCycle';

const AX = ['X', 'Y'];
const Note = ({ t }) => <p className="text-warning-text">{t}</p>;

// 4차: 3차 결과 위에 스프루 · 러너 · 게이트를 파고 냉각 회로 · 버블러를 뚫는다
export default function RealMoldFeed({ result, materialKey, feed, mechs, onBuilt, onCycle, disabled }) {
  const [gate, setGate] = useState('auto');
  const [coolDia, setCoolDia] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const mat = getMaterial(materialKey);

  const build = async () => {
    setBusy('준비 중'); setError('');
    try {
      const material = { name: mat.name, density: mat.density, gateN: mat.gateN, lt: mat.lt, rubber: !!mat.rubber };
      onBuilt(await splitCall('feed', { gate, coolDia: Number(coolDia) || null, wall: result.summary.nominal, material }, setBusy));
    } catch (e) { setError(errorText(e)); } finally { setBusy(''); }
  };

  const f = feed?.feed, c = feed?.cool;
  const sel = 'h-8 w-full rounded-md border bg-background px-2 text-caption';
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <p className="flex items-center gap-2 text-label font-semibold"><Droplets className="h-4 w-4 text-primary" />4차 · 게이트 · 러너 · 냉각 회로</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="space-y-1 text-caption"><span className="font-medium">게이트</span>
          <select value={gate} onChange={(e) => setGate(e.target.value)} className={sel}>{GATE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <label className="space-y-1 text-caption"><span className="font-medium">냉각 회로 지름</span>
          <select value={coolDia} onChange={(e) => setCoolDia(e.target.value)} className={sel}>
            <option value="">자동 (살 두께 기준)</option>{COOL_SIZES.map((s) => <option key={s} value={s}>Ø{s}mm</option>)}
          </select>
        </label>
        <div className="flex items-end"><Button className="w-full" onClick={build} disabled={disabled || !!busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Droplets className="h-4 w-4" />}{busy || (feed ? '다시 배치' : '게이트 · 냉각 배치')}</Button></div>
      </div>
      {error && <p className="text-caption text-destructive">{error}</p>}
      {f && (
        <div className="space-y-1.5 text-caption">
          <div className="rounded-lg bg-muted/40 px-3 py-2">
            <p className="font-semibold">{f.type === 'side' ? `사이드 게이트 ${f.side} 쪽 · 폭 ${f.gate.w} × 깊이 ${f.gate.h} × 랜드 ${f.gate.land}mm (${f.gate.up ? '캐비티' : '코어'} 쪽)` : `직접 게이트 · 게이트 지름 Ø${f.gate.d}mm`} · 위치 ({f.gate.at.join(', ')})</p>
            {f.runner && <p>러너 Ø{f.runner.d}mm 원형 × {f.runner.len}mm · 콜드 슬러그 웰 Ø{f.well.d} × {f.well.depth}mm</p>}
            <p>스프루 위 Ø{f.sprue.d1} → 아래 Ø{f.sprue.d2}mm (한쪽 1°) × {f.sprue.len}mm · 노즐 구멍 3mm 가정</p>
            <p>제품 약 {feed.weight_g}g · 겉넓이 {feed.area_cm2}cm² · 유동 길이 {f.flow.length}mm (L/t {f.flow.ratio} / 한계 {f.flow.limit})</p>
            {f.notes.map((t) => <Note key={t} t={t} />)}
          </div>
          <div className="rounded-lg bg-muted/40 px-3 py-2">
            <p className="font-semibold">냉각 회로 Ø{c.d}mm · 성형면에서 {c.depth}mm · 간격 {c.pitch}mm · {AX[c.axis]} 방향 관통</p>
            <p>캐비티 {c.lines.filter((l) => l.side === 'cavity').length}줄 · 코어 {c.lines.filter((l) => l.side === 'core').length}줄{c.bubblers.length ? ` · 버블러 ${c.bubblers.length}개 (코어 아래에서 뚫음)` : ''}</p>
            {c.notes.map((t) => <Note key={t} t={t} />)}
          </div>
          <RealMoldCycle material={mat} materialKey={materialKey} summary={result.summary} feed={feed} mechs={mechs} onResult={onCycle} />
        </div>
      )}
      <p className="text-micro text-muted-foreground">게이트 폭 · 깊이는 Pye 공식(재질 상수 × 겉넓이 · 살 두께), 러너는 무게 · 길이 공식으로 표준 지름에 맞춥니다. 냉각 회로는 핀 · 슬라이드 · 러너에서 3mm 이상 떨어뜨려 블록을 관통해 뚫고, 양 끝은 커플러 · 막음 플러그로 잇습니다(회로끼리 외부 호스 직렬 연결). 단일 캐비티 블록 기준이라 실제 몰드 베이스에서는 스프루가 로케이트 링 가운데 오도록 제품을 옮깁니다. 유동 · 냉각 해석(Moldflow 등)과 금형 업체 확인이 필요합니다.</p>
    </div>
  );
}