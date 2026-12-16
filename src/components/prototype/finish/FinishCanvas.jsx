import React, { useEffect, useRef, useState } from 'react';
import { Camera, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createFinishScene } from '@/lib/finish/finishScene';

const VIEWS = [['hero', '대표'], ['front', '앞'], ['back', '뒤'], ['left', '왼쪽'], ['right', '오른쪽'], ['top', '위']];

// 후처리 3D 화면: 재질·인쇄가 바로 바뀐다. 부품을 누르면 고르고(Shift 로 여럿), 분해·시점·배경·이미지 저장
export default function FinishCanvas({ parts, boxes, asm, state, selected, visible, onPick, onMissed, fileName }) {
  const hostRef = useRef(null);
  const sceneRef = useRef(null);
  const [ex, setEx] = useState(0);
  const [bg, setBg] = useState('light');
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    const s = createFinishScene(hostRef.current, parts, boxes, asm);
    s.onPick((i, add) => pickRef.current?.(i, add));
    sceneRef.current = s;
    return () => { s.dispose(); sceneRef.current = null; };
  }, [parts, boxes, asm]);

  useEffect(() => { if (sceneRef.current && state) onMissed?.(sceneRef.current.setState(state)); }, [state, parts]);
  useEffect(() => { sceneRef.current?.setSelected(selected); }, [selected, parts]);
  useEffect(() => { sceneRef.current?.setVisible(visible); }, [visible, parts]);
  useEffect(() => { sceneRef.current?.setExplode(ex / 100); }, [ex]);
  useEffect(() => { sceneRef.current?.setBackground(bg); }, [bg, parts]);

  const save = () => {
    const url = sceneRef.current?.capture();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url; a.download = `${(fileName || '렌더').replace(/\.(stp|step|stl)$/i, '')}_후처리.png`; a.click();
  };

  return (
    <div className="space-y-2">
      <div className="relative h-[460px] overflow-hidden rounded-lg border sm:h-[560px]">
        <div ref={hostRef} className="absolute inset-0 touch-none" />
        <div className="pointer-events-none absolute left-3 top-3 rounded-md bg-background/80 px-2 py-1 text-micro text-muted-foreground">부품을 누르면 고릅니다 · Shift 로 여러 개</div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label="시점">
          {VIEWS.map(([k, l]) => <Button key={k} size="sm" variant="outline" onClick={() => sceneRef.current?.setView(k)}>{l}</Button>)}
        </div>
        <label className="flex min-w-[180px] flex-1 items-center gap-2 text-caption text-muted-foreground">
          분해
          <input type="range" min="0" max="100" value={ex} onChange={(e) => setEx(Number(e.target.value))} className="flex-1 accent-primary" aria-label="분해 정도" />
          <span className="w-10 text-right tabular-nums">{ex}%</span>
        </label>
        <Button size="sm" variant="ghost" onClick={() => setBg((b) => (b === 'light' ? 'dark' : 'light'))} aria-label="배경 바꾸기">{bg === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}배경</Button>
        <Button size="sm" variant="outline" onClick={save}><Camera className="w-4 h-4" />이미지 저장</Button>
      </div>
    </div>
  );
}
