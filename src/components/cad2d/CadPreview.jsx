import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import DxfCanvas from '@/components/cad2d/DxfCanvas';
import DwgView from '@/components/cad2d/DwgView';
import { base44 } from '@/api/base44Client';
import { fileToBase64 } from '@/lib/clientFileUpload';
import { errorText } from '@/lib/prototypeApi';
import parseDxf from '@/components/cad2d/dxf';

export const isCad2d = name => /\.(dwg|dxf)$/i.test(name);
export default function CadPreview({ source, close }) {
  const [result,setResult]=useState(null);
  useEffect(()=>{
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
      if(!controller.signal.aborted)setResult({source,drawing:parseDxf(bytes)});
    }
    load().catch(e=>{if(!controller.signal.aborted)setResult({source,error:errorText(e)});});
    return ()=>controller.abort();
  },[source]);
  return <Dialog open={!!source} onOpenChange={open=>{if(!open)close();}}>
    <DialogContent className="w-[96vw] max-w-6xl max-h-[94dvh] overflow-auto grid-cols-1 p-4" aria-describedby={undefined}>
      <DialogTitle className="truncate pr-9">2D CAD · {source?.name}</DialogTitle>
      {result?.source!==source ? <p role="status">도면 불러오는 중…</p> : result?.error ? <p role="alert" className="text-body text-warning-text">{result.error}</p> : result?.dwg ? <DwgView {...result.dwg}/> : <DxfCanvas drawing={result.drawing}/>}
      {source?.original && <button className="justify-self-start text-label text-primary underline" onClick={source.original}>원본 파일 열기</button>}
    </DialogContent>
  </Dialog>;
}