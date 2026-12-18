import React from 'react';
import { Button } from '@/components/ui/button';
import { Maximize,Minus,Plus } from 'lucide-react';
import CadMeasure from '@/components/cad2d/CadMeasure';
import useCadView from '@/components/cad2d/useCadView';

export default function CadStage({w,h,units,children}){
  const stage=useCadView(w,h);
  const {frame,events,measure,markers,zoom,fit}=stage;
  const [a,b]=markers;
  return <div className="min-w-0 space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <Button size="icon" variant="outline" aria-label="축소" onClick={()=>zoom(.75)}><Minus/></Button>
      <Button size="icon" variant="outline" aria-label="확대" onClick={()=>zoom(4/3)}><Plus/></Button>
      <Button size="sm" variant="outline" onClick={fit}><Maximize/>전체 맞춤</Button>
      <CadMeasure {...measure} unit={units}/>
    </div>
    <div ref={frame} {...events} className={`relative h-[60dvh] overflow-hidden rounded-lg bg-sidebar text-sidebar-foreground touch-none select-none ${measure.active?'cursor-crosshair':'cursor-grab active:cursor-grabbing'}`}>
      {children(stage)}
      {a && <svg className="absolute inset-0 pointer-events-none text-warning" width="100%" height="100%" aria-hidden="true">
        {b && <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="currentColor" strokeWidth="2" strokeDasharray="6 3"/>}
        {markers.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r="5" fill="currentColor" stroke="white" strokeWidth="1.5"/>)}
      </svg>}
    </div>
    <p className="text-caption text-muted-foreground">휠로 확대·축소 · 드래그로 이동 · 측정값은 모델 공간에서 직접 선택한 두 점의 직선거리입니다.</p>
  </div>;
}