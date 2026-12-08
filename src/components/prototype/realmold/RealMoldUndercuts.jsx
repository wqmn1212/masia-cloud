import React from 'react';
import { Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UC_FIX } from '@/lib/realMold';

const r1 = (v) => Math.round(v * 10) / 10;

// ② 언더컷마다 해결 방법을 정한다 (엔진 추천값이 기본). 형상 수정 요청이면 통과하지 못한다
export default function RealMoldUndercuts({ undercuts, plan, onChange, onShow }) {
  if (!undercuts.length) return null;
  return (
    <section className="space-y-2 rounded-xl border bg-card p-3">
      <p className="text-label font-semibold">언더컷 해결 방법 <span className="font-normal text-micro text-muted-foreground">슬라이드 이동 거리 = 깊이 + 2mm 기준</span></p>
      {undercuts.map((u, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-caption">
          <span className="font-semibold">언더컷 {i + 1}</span>
          <span className="text-muted-foreground">{Math.round(u.area)}mm² · 깊이 {r1(u.depth)}mm · 이동 {r1(u.depth + 2)}mm{u.complex ? ' · 복합 형상' : ''}</span>
          <select value={plan[i] || ''} onChange={(e) => onChange(i, e.target.value)} className="ml-auto h-8 rounded-md border bg-background px-2 text-caption" aria-label={`언더컷 ${i + 1} 해결 방법`}>
            <option value="">선택 (추천: {u.type === 'slide' ? '슬라이드' : '리프터'})</option>
            {UC_FIX.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <Button size="sm" variant="ghost" onClick={() => onShow(u)} aria-label={`언더컷 ${i + 1} 위치 보기`}><Eye className="h-4 w-4" /></Button>
        </div>
      ))}
    </section>
  );
}