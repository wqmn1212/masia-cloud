import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Maximize, Minus, Plus } from 'lucide-react';

export default function DwgView({svg,warnings}) {
  const frame=useRef(null),drag=useRef(null);
  const [url,setUrl]=useState(''), [failed,setFailed]=useState(false);
  const [view,setView]=useState({x:0,y:0,z:1});
  function zoom(f,x=0,y=0){
    setView(old=>{const z=Math.max(.1,Math.min(100,old.z*f)); return {z,x:x+(old.x-x)*z/old.z,y:y+(old.y-y)*z/old.z};});
  }
  useEffect(()=>{
    const src=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
    setUrl(src);
    const el=frame.current;
    const wheel=e=>{e.preventDefault();const r=el.getBoundingClientRect();zoom(e.deltaY<0?1.2:1/1.2,e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);};
    el.addEventListener('wheel',wheel,{passive:false});
    return ()=>{URL.revokeObjectURL(src);el.removeEventListener('wheel',wheel);};
  },[svg]);
  return <div className="min-w-0 space-y-2">
    <div className="flex gap-2 items-center">
      <Button aria-label="축소" size="icon" variant="outline" onClick={()=>zoom(.75)}><Minus/></Button>
      <Button aria-label="확대" size="icon" variant="outline" onClick={()=>zoom(4/3)}><Plus/></Button>
      <Button variant="outline" onClick={()=>setView({x:0,y:0,z:1})}><Maximize/>전체 맞춤</Button>
      <span className="text-caption tabular-nums">{Math.round(view.z*100)}%</span>
    </div>
    <div ref={frame} className="h-[60dvh] overflow-hidden rounded-lg border bg-landing-paper touch-none cursor-grab active:cursor-grabbing"
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX-view.x,y:e.clientY-view.y,id:e.pointerId};}}
      onPointerMove={e=>{const d=drag.current;if(d?.id===e.pointerId)setView({...view,x:e.clientX-d.x,y:e.clientY-d.y});}}
      onLostPointerCapture={()=>{drag.current=null;}}>
      {failed ? <p role="alert" className="p-4 text-destructive">미리보기를 표시할 수 없습니다.</p> : url && <img src={url} alt="DWG 모델 공간" draggable={false} onError={()=>setFailed(true)} className="pointer-events-none h-full w-full object-contain" style={{transform:`translate(${view.x}px,${view.y}px) scale(${view.z})`}}/>}
    </div>
    <p className="text-caption text-muted-foreground">DWG 모델 공간 · 드래그로 이동 · 폰트와 일부 객체는 원본과 다를 수 있습니다.</p>
    {warnings>0 && <p className="text-caption text-warning-text">도면 읽기 경고 {warnings}건 · 누락된 요소가 있을 수 있습니다.</p>}
  </div>;
}