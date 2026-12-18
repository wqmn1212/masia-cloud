import React from 'react';
import { Ruler, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

const units={1:'in',2:'ft',3:'mi',4:'mm',5:'cm',6:'m',7:'km',8:'µin',9:'mil',10:'yd',11:'Å',12:'nm',13:'µm',14:'dm',15:'dam',16:'hm',17:'Gm',18:'AU',19:'ly',20:'pc',21:'US ft',22:'US in',23:'US yd',24:'US mi'};
export default function CadMeasure({active,toggle,points,reset,unit}){
  const [a,b]=points;
  const distance=b && Math.hypot(b.x-a.x,b.y-a.y);
  return <>
    <Button size="sm" variant={active?'default':'outline'} aria-pressed={active} onClick={toggle}><Ruler/>치수 측정</Button>
    {active && <>
      <Button size="sm" variant="ghost" disabled={!a} onClick={reset}><RotateCcw/>초기화</Button>
      <span role="status" className="text-label font-semibold tabular-nums">
        {b ? `거리 ${distance.toLocaleString('ko-KR',{maximumFractionDigits:4})} ${units[unit] || '도면 단위 (단위 미지정)'} · 새 시작점을 선택하세요` : a ? '끝점을 선택하세요' : '시작점을 선택하세요'}
      </span>
    </>}
  </>;
}