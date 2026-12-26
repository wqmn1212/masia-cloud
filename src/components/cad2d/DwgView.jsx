import React, { useEffect, useMemo, useState } from 'react';
import CadStage from '@/components/cad2d/CadStage';

// SVG is kept in an isolated image. Size it from model extents, not rounded export pixels.
export function dwgImage(svg,ink='#eeeeee') {
  const box=svg.match(/viewBox="([^"]+)"/)?.[1].trim().split(/[ ,]+/).map(Number);
  if(!box || !box.every(Number.isFinite) || !(box[2]>0 && box[3]>0))return null;
  const [,,w,h]=box;
  const body=svg.replace(/<svg[^>]*>/,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" preserveAspectRatio="none">`)
    .replace(/(stroke|fill)="(?:#000000|#000|black)"/gi,`$1="${ink}"`)
    .replace(/<g fill="none" stroke-width="[^"]+"/,'<g fill="none" stroke-width="1.25"')
    .replace(/<(path|line|circle|ellipse|rect|polyline|polygon) /g,'<$1 vector-effect="non-scaling-stroke" ');
  return {w,h,body};
}

export default function DwgView({svg,warnings,units,hidden}) {
  const [url,setUrl]=useState(''),[failed,setFailed]=useState(false);
  const image=useMemo(()=>dwgImage(svg),[svg]);
  useEffect(()=>{
    if(!image)return;
    const src=URL.createObjectURL(new Blob([image.body],{type:'image/svg+xml'}));
    setUrl(src);return ()=>URL.revokeObjectURL(src);
  },[image]);
  if(!image||failed)return <p role="alert" className="text-destructive">DWG 표시 범위를 읽지 못했습니다.</p>;
  return <div className="min-w-0 space-y-2">
    <CadStage w={image.w} h={image.h} units={units}>
      {({scale,cx,cy})=>url && <img src={url} alt="DWG 모델 공간" draggable={false} onError={()=>setFailed(true)} className="absolute pointer-events-none max-w-none" style={{width:image.w*scale,height:image.h*scale,left:cx-image.w*scale/2,top:cy-image.h*scale/2}}/>}
    </CadStage>
    <p className="text-caption text-muted-foreground">DWG 모델 공간 · 폰트와 일부 객체는 원본과 다를 수 있습니다.</p>
    {hidden>0 && <p className="text-caption text-muted-foreground">꺼진 레이어·숨은 요소 {hidden.toLocaleString('ko-KR')}개는 AutoCAD 화면처럼 빼고 표시했습니다.</p>}
    {warnings>0 && <p className="text-caption text-warning-text">도면 읽기 경고 {warnings}건 · 누락된 요소가 있을 수 있습니다.</p>}
  </div>;
}