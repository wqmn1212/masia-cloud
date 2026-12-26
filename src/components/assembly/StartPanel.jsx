import React from 'react';
import { Box, FileBox, Loader2, MessageCircle, PencilRuler, Upload, Wrench } from 'lucide-react';
import { TEMPLATES, TEMPLATE_KEYS } from '@/lib/cad/catalog';

const card = 'flex w-full items-center gap-3 rounded-lg border bg-card px-3 py-2.5 text-left hover:border-primary disabled:opacity-60';

// 빈 조립의 첫 화면: 올라온 STEP, 저장된 3D 설계, 기본 케이스 가운데 하나로 시작한다
export default function StartPanel({ stepFiles, design, busy, onStep, onDesign, onTemplate, onFiles, onDraw, onChat, phone = false }) {
  return (
    <div className={`absolute inset-0 z-10 flex justify-center overflow-y-auto p-4 ${phone ? 'items-start' : 'items-center'}`} data-studio-panel="">
      <div className="w-full max-w-xl space-y-3 rounded-xl border bg-card/95 p-5 shadow-lg">
        <div><h2 className="text-title font-semibold">무엇부터 놓을까요?</h2><p className="text-caption text-muted-foreground">{phone ? '케이스를 먼저 놓고, 아래 부품 넣기에서 기판·전지·나사를 골라 조이스틱으로 자리를 맞춥니다.' : '케이스를 먼저 놓고, 왼쪽 부품함에서 기판·전지·나사를 끌어다 붙입니다.'}</p></div>
        {busy && <p role="status" className="flex items-center gap-2 text-caption text-primary"><Loader2 className="h-4 w-4 animate-spin" />{busy}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {stepFiles.slice(0, 6).map((f) => <button key={f.id} type="button" disabled={!!busy} onClick={() => onStep(f)} className={card}><FileBox className="h-5 w-5 shrink-0 text-primary" /><span className="min-w-0"><span className="block truncate text-label font-semibold">{f.name}</span><span className="block text-micro text-muted-foreground">이 시제품에 올린 파일</span></span></button>)}
          {design && <button type="button" disabled={!!busy} onClick={onDesign} className={card}><Wrench className="h-5 w-5 shrink-0 text-primary" /><span className="min-w-0"><span className="block truncate text-label font-semibold">저장된 3D 설계</span><span className="block text-micro text-muted-foreground">복사해서 엽니다. 원래 설계는 그대로입니다.</span></span></button>}
          <label className={`${card} cursor-pointer`}><Upload className="h-5 w-5 shrink-0 text-primary" /><span className="min-w-0"><span className="block text-label font-semibold">새 STEP 파일 넣기</span><span className="block text-micro text-muted-foreground">{phone ? '휴대폰에 받아 둔 파일을 고릅니다.' : '화면에 끌어다 놓아도 됩니다.'}</span></span><input type="file" className="sr-only" accept=".step,.stp,.stl" onChange={(e) => { onFiles([...e.target.files]); e.target.value = ''; }} /></label>
          <button type="button" disabled={!!busy} onClick={onChat} className={card}><MessageCircle className="h-5 w-5 shrink-0 text-primary" /><span className="min-w-0"><span className="block text-label font-semibold">채팅으로 시작</span><span className="block text-micro text-muted-foreground">말로 만들거나 부품표·데이터시트를 넣습니다.</span></span></button>
          {!phone && <button type="button" disabled={!!busy} onClick={onDraw} className={card}><PencilRuler className="h-5 w-5 shrink-0 text-primary" /><span className="min-w-0"><span className="block text-label font-semibold">직접 그리기</span><span className="block text-micro text-muted-foreground">바닥에 그리고 두께를 줍니다. 도면을 깔고 따라 그릴 수도 있습니다.</span></span></button>}
        </div>
        <div>
          <p className="mb-1.5 text-caption font-semibold">도면이 아직 없으면 기본 케이스로</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {TEMPLATE_KEYS.map((k) => <button key={k} type="button" disabled={!!busy} onClick={() => onTemplate(k)} title={TEMPLATES[k].hint} className={card}><Box className="h-5 w-5 shrink-0 text-muted-foreground" /><span className="min-w-0 truncate text-caption font-medium">{TEMPLATES[k].label}</span></button>)}
          </div>
        </div>
      </div>
    </div>
  );
}
