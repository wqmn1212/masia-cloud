import React, { useState, useEffect, lazy, Suspense } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import DxfCanvas from '@/components/cad2d/DxfCanvas';
import DwgView from '@/components/cad2d/DwgView';
import { base44 } from '@/api/base44Client';
import { fileToBase64 } from '@/lib/clientFileUpload';
import { errorText } from '@/lib/prototypeApi';
import parseDxf from '@/components/cad2d/dxf';
import { flatFromDxf } from '@/lib/sheetmetal/flat';

const SheetFold = lazy(() => import('@/components/cad2d/SheetFold'));
// 굽힘선 레이어가 있는 전개도면 접기 시뮬레이션을 함께 준비한다
function sheetOf(bytes) {
  try { return { flat: flatFromDxf(bytes) }; } catch (e) { return { error: e.message }; }
}

export const isCad2d = name => /\.(dwg|dxf)$/i.test(name);
export default function CadPreview({ source, close }) {
  const [result,setResult]=useState(null);
  const [mode,setMode]=useState('2d');
  useEffect(()=>{
    setMode('2d');
    if(!source){setResult(null);return;}
    const controller=new AbortController();
    async function load(){
      const dwg=/\.dwg$/i.test(source.name);
      let file=source.file;
      if(!file){
        const url=await source.sign();
        if(!url)throw Error('도면 주소를 찾을 수 없습니다.');
        const response=await fetch(url,{signal:controller.signal});
        if(!response.ok)throw Error('도면을 불러오지 못했습니다. 다시 열어 주세요.');
        file=await response.blob();
      }
      if(file.size>25*1024*1024)throw Error('25MB 이하의 도면을 열어 주세요.');
      if(dwg){
        const data=await fileToBase64(file);
        if(controller.signal.aborted)return;
        const response=await base44.functions.invoke('previewDwg',{data});
        if(!response.data?.svg)throw Error('DWG 미리보기를 만들지 못했습니다.');
        if(!controller.signal.aborted)setResult({source,dwg:response.data});
        return;
      }
      const bytes=await file.arrayBuffer();
      if(!controller.signal.aborted)setResult({source,drawing:parseDxf(bytes),sheet:sheetOf(bytes)});
    }
    load().catch(e=>{if(!controller.signal.aborted)setResult({source,error:errorText(e)});});
    return ()=>controller.abort();
  },[source]);
  return <Dialog open={!!source} onOpenChange={open=>{if(!open)close();}}>
    <DialogContent className="w-[96vw] max-w-6xl max-h-[94dvh] overflow-auto grid-cols-1 p-4" aria-describedby={undefined}>
      <DialogTitle className="truncate pr-9">2D CAD · {source?.name}</DialogTitle>
      {result?.source===source && result.sheet && (result.sheet.flat || result.sheet.error) && <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="보기">
        {[['2d','2D 도면'],['fold','접기 시뮬레이션']].map(([id,label])=><button key={id} role="tab" aria-selected={mode===id} disabled={id==='fold'&&!result.sheet.flat} onClick={()=>setMode(id)} className={`rounded-md border px-3 py-1 text-label ${mode===id?'border-primary bg-primary text-primary-foreground':'border-border text-foreground'} disabled:opacity-50`}>{label}</button>)}
        {result.sheet.flat ? <span className="text-caption text-muted-foreground">굽힘선 {result.sheet.flat.bends.length}개를 찾았습니다.</span> : <span className="text-caption text-warning-text">접기 시뮬레이션: {result.sheet.error}</span>}
      </div>}
      {result?.source!==source ? <p role="status">도면 불러오는 중…</p> : result?.error ? <p role="alert" className="text-body text-warning-text">{result.error}</p> : result?.dwg ? <DwgView {...result.dwg}/> : mode==='fold' && result.sheet?.flat ? <Suspense fallback={<p role="status">3D 화면 준비 중…</p>}><SheetFold flat={result.sheet.flat} name={source.name}/></Suspense> : <DxfCanvas drawing={result.drawing}/>}
      {source?.original && <button className="justify-self-start text-label text-primary underline" onClick={source.original}>원본 파일 열기</button>}
    </DialogContent>
  </Dialog>;
}