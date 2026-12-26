import React, { useEffect, useState } from 'react';
import { Cpu, ExternalLink, Loader2, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import DxfCanvas from '@/components/cad2d/DxfCanvas';
import DwgView from '@/components/cad2d/DwgView';
import parseDxf from '@/components/cad2d/dxf';
import PdfViewer from '@/components/signature/PdfViewer';
import { fileToBase64 } from '@/lib/clientFileUpload';
import { isSheet } from '@/lib/assembly/sheetFile';
import { errorText, openProtoFile, signProtoFile } from '@/lib/prototypeApi';

export const isDrawing = (name = '') => /\.(pdf|dxf|dwg|png|jpe?g|webp)$/i.test(name);

async function read(projectId, file) {
  const url = await signProtoFile(file.project_id || projectId, file.id), n = file.name.toLowerCase();
  if (n.endsWith('.pdf')) return { kind: 'pdf', url };
  if (/\.(png|jpe?g|webp)$/.test(n)) return { kind: 'image', url };
  const res = await fetch(url);
  if (!res.ok) throw new Error('도면을 불러오지 못했습니다. 다시 열어 주세요.');
  const blob = await res.blob();
  if (blob.size > 25 * 1024 * 1024) throw new Error('25MB 이하의 도면을 열어 주세요.');
  if (n.endsWith('.dxf')) return { kind: 'dxf', drawing: parseDxf(await blob.arrayBuffer()) };
  const out = await base44.functions.invoke('previewDwg', { data: await fileToBase64(blob) });
  if (!out.data?.svg) throw new Error('DWG 미리보기를 만들지 못했습니다.');
  return { kind: 'dwg', dwg: out.data };
}

// 3D 옆에 나란히 두고 보는 도면·데이터시트 (PDF, DXF, DWG, 사진). 시제품 자료함의 파일을 그대로 연다
// onMakePart: 보고 있는 데이터시트로 부품 만들기 (컴퓨터에서만). page: 처음 보여 줄 쪽
export default function DrawingPane({ project, files, fileId, page = 0, onFile, onClose, onMakePart }) {
  const [state, setState] = useState({ loading: false, error: '', view: null });
  const file = files.find((f) => f.id === fileId) || files[0];
  useEffect(() => {
    if (!file) return undefined;
    let alive = true;
    setState({ loading: true, error: '', view: null });
    read(project.id, file).then((view) => alive && setState({ loading: false, error: '', view })).catch((e) => alive && setState({ loading: false, error: errorText(e), view: null }));
    return () => { alive = false; };
  }, [project.id, file?.id]);
  const v = state.view;
  return (
    <section aria-label="도면 보기" className="flex min-h-0 min-w-0 flex-col border-l bg-card" data-studio-panel="">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <select value={file?.id || ''} onChange={(e) => onFile(e.target.value)} aria-label="도면 고르기" className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-caption">
          {files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        {file && onMakePart && isSheet(file.name) && <Button size="sm" variant="outline" title="이 데이터시트의 치수를 읽어 3D 부품을 만듭니다" onClick={() => onMakePart(file)}><Cpu className="h-4 w-4" />부품 만들기</Button>}
        {file && <Button size="icon" variant="ghost" aria-label="원본 열기" onClick={() => openProtoFile(file.project_id || project.id, file.id)}><ExternalLink className="h-4 w-4" /></Button>}
        <Button size="icon" variant="ghost" aria-label="도면 닫기" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {!file && <p className="p-6 text-center text-caption text-muted-foreground">이 시제품에 올린 도면이 없습니다. PDF, DXF, DWG, 사진을 이 화면에 끌어다 놓으면 여기에 보입니다.</p>}
        {state.loading && <p role="status" className="flex items-center justify-center gap-2 py-16 text-caption text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />도면 여는 중</p>}
        {state.error && <p role="alert" className="p-6 text-center text-caption text-destructive">{state.error}</p>}
        {v?.kind === 'pdf' && <PdfViewer url={v.url} startPage={page} className="h-full" maxWidth={1100} endLabel="도면 끝" errorText="PDF 를 열지 못했습니다" />}
        {v?.kind === 'image' && <img src={v.url} alt={file.name} className="mx-auto max-w-full rounded" />}
        {v?.kind === 'dxf' && <DxfCanvas drawing={v.drawing} />}
        {v?.kind === 'dwg' && <DwgView {...v.dwg} />}
      </div>
    </section>
  );
}
