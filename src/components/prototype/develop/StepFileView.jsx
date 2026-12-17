import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Box, Loader2, RotateCcw, Paintbrush } from 'lucide-react';
import { Button } from '@/components/ui/button';
import MeasureCanvas from '@/components/prototype/measure/MeasureCanvas';
import { signProtoFile, errorText } from '@/lib/prototypeApi';
import { isModelFile, loadModelParts } from '@/lib/protoModel';
import { partsBounds } from '@/lib/measure3d';

export const stepFilesOf = (project) => (project.files || []).filter((f) => f.uri && isModelFile(f.name));

// 업무 카드·자료함에 올라온 실제 STEP(STP)·STL 도면을 그대로 3D 로 보여 준다
export default function StepFileView({ project, privateSigner }) {
  const files = stepFilesOf(project);
  const [fileId, setFileId] = useState(files[0]?.id || '');
  const [parts, setParts] = useState(null);
  const [visible, setVisible] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState({ rotX: 0.5, rotY: 0.8, zoom: 1 });
  const bounds = useMemo(() => (parts?.length ? partsBounds(parts) : null), [parts]);
  const file = files.find((f) => f.id === fileId);

  useEffect(() => {
    if (!file) return;
    let alive = true;
    setLoading(true); setError(''); setParts(null);
    (privateSigner ? privateSigner(file.id) : signProtoFile(project.id, file.id))
      .then((url) => loadModelParts(url, file.name))
      .then((loaded) => {
        if (!alive) return;
        if (!loaded.length) throw new Error('이 파일에서 3D 형상을 찾지 못했습니다. 솔리드가 들어 있는 STEP·STL 인지 확인해 주세요.');
        setParts(loaded); setVisible(loaded.map(() => true)); setView({ rotX: 0.5, rotY: 0.8, zoom: 1 });
      })
      .catch((e) => alive && setError(errorText(e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [project.id, fileId]);

  if (!files.length) {
    return <div className="rounded-xl border bg-card p-8 text-center text-body text-muted-foreground">업무 카드나 자료함에 STEP(STP)·STL 도면이 없습니다. 파일을 올리면 여기서 바로 3D 로 보입니다.</div>;
  }
  return (
    <div className="rounded-xl border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Box className="w-4 h-4 text-primary" />
        <span className="text-label font-semibold">실제 도면</span>
        <select value={fileId} onChange={(e) => setFileId(e.target.value)} className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-label" aria-label="도면 파일">
          {files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <Button size="sm" variant="ghost" onClick={() => setView({ rotX: 0.5, rotY: 0.8, zoom: 1 })}><RotateCcw className="w-4 h-4" />시점 초기화</Button>
        {!privateSigner && <Button size="sm" variant="outline" asChild><Link to={`/prototypes/${project.id}?tab=finish`}><Paintbrush className="w-4 h-4" />후처리 입히기</Link></Button>}
      </div>
      <div className="relative h-[520px] overflow-hidden rounded-lg stage-bg">
        {/* 3D 화면은 정사각형으로 그려지므로, 넓은 화면에서 위쪽만 잘려 보이지 않게 상자 높이에 맞춘 정사각형 안에 둔다 */}
        {parts && <div className="mx-auto flex h-full max-w-full aspect-square items-center"><MeasureCanvas parts={parts} bounds={bounds} visible={visible} selectedPart={-1} view={view} setView={setView} /></div>}
        {loading && <div className="absolute inset-0 flex items-center justify-center gap-2 text-label text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin" />STEP 도면 여는 중 (큰 파일은 잠시 걸립니다)</div>}
        {error && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-label text-destructive">{error}</div>}
      </div>
      {parts && <p className="text-caption text-muted-foreground">부품 {parts.length}개 · 드래그로 회전, 휠로 확대합니다.{!privateSigner && ' 치수 측정은 시제품 상세의 3D 뷰어 탭에서 할 수 있습니다.'}</p>}
    </div>
  );
}