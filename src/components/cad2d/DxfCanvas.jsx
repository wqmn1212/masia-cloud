import React, { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Minus, Plus, Maximize } from 'lucide-react';

export default function DxfCanvas({ drawing }) {
  const canvas=useRef(null), controls=useRef({});
  useEffect(()=>{
    const c=canvas.current,ctx=c.getContext('2d');
    let zoom=1,dx=0,dy=0,drag;
    function paint(){
      const w=c.clientWidth,h=c.clientHeight,dpr=Math.min(devicePixelRatio,2);
      if(!w||!h)return;
      c.width=w*dpr;c.height=h*dpr;
      const s=.9*zoom*Math.min(w/(drawing.w||1),h/(drawing.h||1));
      ctx.scale(dpr,dpr);ctx.translate(w/2+dx,h/2+dy);ctx.scale(s,-s);ctx.translate(-drawing.cx,-drawing.cy);
      ctx.strokeStyle=ctx.fillStyle=window.getComputedStyle(c).color;ctx.lineWidth=1.2/s;ctx.stroke(drawing.paths);
      ctx.font='100px sans-serif';
      for(const {text,t} of drawing.labels){ctx.save();ctx.transform(t.a,t.b,t.c,t.d,t.e,t.f);ctx.scale(.01,-.01);ctx.fillText(text,0,0);ctx.restore();}
    }
    function scale(f,x=0,y=0){const z=Math.max(.05,Math.min(500,zoom*f));dx=x+(dx-x)*z/zoom;dy=y+(dy-y)*z/zoom;zoom=z;paint();}
    controls.current={scale,fit:()=>{zoom=1;dx=dy=0;paint();}};
    const wheel=e=>{e.preventDefault();scale(e.deltaY<0?1.2:1/1.2,e.offsetX-c.clientWidth/2,e.offsetY-c.clientHeight/2);};
    c.addEventListener('wheel',wheel,{passive:false});
    c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);drag=[e.clientX-dx,e.clientY-dy];};
    c.onpointermove=e=>{if(drag && c.hasPointerCapture(e.pointerId)){dx=e.clientX-drag[0];dy=e.clientY-drag[1];paint();}};
    c.onlostpointercapture=()=>{drag=null;};
    const observer=new ResizeObserver(paint);observer.observe(c);
    return ()=>{observer.disconnect();c.removeEventListener('wheel',wheel);c.onpointerdown=c.onpointermove=c.onlostpointercapture=null;};
  },[drawing]);
  return <div className="space-y-2 min-w-0">
    <div className="flex flex-wrap gap-2 items-center">
      <Button size="icon" variant="outline" aria-label="축소" onClick={()=>controls.current.scale(.7)}><Minus/></Button>
      <Button size="icon" variant="outline" aria-label="확대" onClick={()=>controls.current.scale(1/.7)}><Plus/></Button>
      <Button size="sm" variant="outline" onClick={()=>controls.current.fit()}><Maximize/>전체 맞춤</Button>
      <span className="text-caption text-muted-foreground">휠로 확대·축소 · 드래그로 이동</span>
    </div>
    <canvas ref={canvas} className="block w-full h-[60dvh] touch-none rounded-lg border bg-card text-foreground cursor-grab active:cursor-grabbing" aria-label="2D CAD 도면" />
    <p className="text-caption text-muted-foreground">모델 공간 미리보기입니다. 문자·치수·선종류는 원본과 다를 수 있습니다.</p>
    {!!drawing.skipped.length && <p className="text-caption text-warning-text">표시하지 못한 요소: {drawing.skipped.join(', ')}</p>}
  </div>;
}