import React, { useCallback } from 'react';
import CadStage from '@/components/cad2d/CadStage';

export default function DxfCanvas({drawing}) {
  const paint=useCallback(({width,height,cx,cy,scale})=>canvas=>{
    if(!canvas)return;
    const ctx=canvas.getContext('2d'),dpr=Math.min(window.devicePixelRatio,2);
    canvas.width=width*dpr;canvas.height=height*dpr;
    ctx.scale(dpr,dpr);ctx.translate(cx,cy);ctx.scale(scale,-scale);ctx.translate(-drawing.cx,-drawing.cy);
    ctx.strokeStyle=ctx.fillStyle=window.getComputedStyle(canvas).color;
    ctx.lineWidth=1.3/scale;ctx.stroke(drawing.paths);
    ctx.font='100px sans-serif';
    for(const {text,t} of drawing.labels){
      ctx.save();ctx.transform(t.a,t.b,t.c,t.d,t.e,t.f);ctx.scale(.01,-.01);ctx.fillText(text,0,0);ctx.restore();
    }
  },[drawing]);
  return <div className="min-w-0 space-y-2">
    <CadStage w={drawing.w} h={drawing.h} units={drawing.units}>
      {stage=><canvas ref={paint(stage)} className="block w-full h-full pointer-events-none" aria-label="DXF 도면"/>}
    </CadStage>
    {!!drawing.skipped.length && <p className="text-caption text-warning-text">표시하지 못한 요소: {drawing.skipped.join(', ')}</p>}
  </div>;
}