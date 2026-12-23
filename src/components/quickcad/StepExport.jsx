import React, { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { errorText } from '@/lib/prototypeApi';

// 채팅 3면도에서 STEP 바로 내려받기. 진행 상황(busy)과 결과 안내(info)는 누른 자리(at)에 보여 준다: 'edit' = 편집 화면, 그 밖에는 저장한 도면 id
export function useStepExport() {
  const [busy, setBusy] = useState(null); // { at, text }
  const [info, setInfo] = useState(null); // { at, name, parts, notes }
  const run = async (at, brief, rev = null) => {
    if (busy) return;
    setInfo(null); setBusy({ at, text: '3D 엔진 불러오는 중' });
    try {
      // three.js 와 CAD 엔진은 누를 때만 불러온다
      const [{ threeViewStep, stepFileName }, { cadCall }] = await Promise.all([import('@/lib/cad/threeViewStep'), import('@/lib/cad/cadClient')]);
      const r = await threeViewStep(brief, (program, params) => cadCall('programStep', { program, params }, (text) => setBusy({ at, text })));
      const name = stepFileName(brief.title, rev);
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.buffer], { type: 'application/step' })); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      setInfo({ at, name, parts: r.parts, notes: r.notes });
      toast({ title: 'STEP 을 내려받았습니다', description: name });
    } catch (e) { toast({ title: 'STEP 을 만들지 못했습니다', description: errorText(e), variant: 'destructive' }); }
    finally { setBusy(null); }
  };
  return { busy, info, run, close: () => setInfo(null) };
}

export function StepNotice({ info, at, onClose }) {
  if (info?.at !== at) return null;
  return (
    <div className="w-full space-y-1 rounded-lg border bg-muted/40 p-3 text-caption" role="status" data-testid="step-notice">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 break-all font-semibold">{info.name} · 부품 {info.parts.length}개</p>
        <Button type="button" size="icon" variant="ghost" className="h-6 w-6 shrink-0" onClick={onClose} aria-label="안내 닫기"><X className="h-3.5 w-3.5" /></Button>
      </div>
      <p className="text-muted-foreground">화면에 보이는 모양 그대로이고, 파일을 다시 읽어 확인했습니다. 외형 전달용이라 나사 보스와 맞물림 턱은 없습니다. 금형까지 검토하려면 ‘3D 설계로 넘기기’를 쓰세요.</p>
      {info.notes.length > 0 && <ul className="list-disc space-y-0.5 pl-5">{info.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
    </div>
  );
}
