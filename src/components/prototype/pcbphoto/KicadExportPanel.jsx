import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CircuitBoard, Download, Loader2, Save, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { addProtoFiles, errorText, uploadProtoFile } from '@/lib/prototypeApi';
import { makeZip } from '@/lib/zipStore';
import { putHandoff } from '@/lib/pcbArt/handoff';

const safe = (s) => String(s || 'board').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
// KiCad 라이브러리(큰 파일)와 변환기는 누를 때만 불러온다
const loadKicad = () => Promise.all([import('@/lib/hw/kicadLib.data.js'), import('@/lib/pcbPhotoKicad')]);

/**
 * 3단계: 사진 배치 → KiCad 기판. 앞면 + 짝 뒷면을 한 기판으로 묶어 .kicad_pcb · 좌표(CPL) · 부품표를 만든다.
 * 내려받기 · 시제품 파일에 저장 · PCB 아트웍 스튜디오에서 바로 열기
 */
export default function KicadExportPanel({ project, layout, user, onClose }) {
  const nav = useNavigate();
  const [busy, setBusy] = useState('');
  const [unplaced, setUnplaced] = useState(true);
  const [result, setResult] = useState(null);
  const title = project.title || 'board';

  const build = async () => {
    if (result && result.unplaced === unplaced) return result;
    const [lib, K] = await loadKicad();
    const bundle = K.photoKicadBundle(layout, lib, { title, includeUnplaced: unplaced });
    const zip = makeZip(bundle.files);
    const out = { ...bundle, zip, unplaced };
    setResult(out);
    return out;
  };
  const run = (key, fn) => async () => {
    setBusy(key);
    try { await fn(await build()); } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };

  const download = run('dl', ({ zip }) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
    a.download = `${safe(title)}_사진배치_KiCad.zip`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  const save = run('save', async ({ zip }) => {
    const file = new File([zip], `${safe(title)}_photo_kicad_${new Date().toISOString().slice(0, 10)}.zip`, { type: 'application/zip' });
    const f = await uploadProtoFile(file, user, { category: 'PCB', note: '기판 사진 배치도에서 만든 KiCad 기판 (배선 없음)' });
    await addProtoFiles(project.id, [f]);
    toast({ title: '시제품 파일(PCB·회로)에 저장했습니다' });
  });
  const open = (i) => run(`open${i}`, ({ files }) => {
    const pcb = files.filter((f) => f.name.endsWith('.kicad_pcb'))[i];
    putHandoff({ bytes: pcb.data, name: pcb.name.split('/').pop() });
    nav(`/pcb-studio?project=${project.id}&from=fab`);
  })();

  const report = result?.report;
  return (
    <div className="rounded-lg border p-3 space-y-2" data-testid="pcb-photo-kicad">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-label font-semibold">KiCad 기판으로 내보내기</p>
        <span className="text-caption text-muted-foreground">외곽 + 부품 실장 모양을 사진 위치 그대로 놓은 역설계 출발점입니다. 배선·넷은 비어 있습니다.</span>
        <Button size="icon" variant="ghost" className="ml-auto h-7 w-7" onClick={onClose} aria-label="닫기"><X className="w-4 h-4" /></Button>
      </div>
      <label className="flex items-center gap-2 text-caption"><input type="checkbox" className="accent-primary" checked={unplaced} onChange={(e) => { setUnplaced(e.target.checked); setResult(null); }} />위치를 모르는 BOM 부품도 첫 기판 오른쪽 밖에 늘어놓기</label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={download} disabled={!!busy}>{busy === 'dl' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}KiCad 묶음 (.zip) 내려받기</Button>
        <Button size="sm" variant="outline" onClick={save} disabled={!!busy}>{busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}시제품 파일에 저장</Button>
        {!report ? <Button size="sm" variant="ghost" onClick={run('preview', () => {})} disabled={!!busy}>{busy === 'preview' ? <Loader2 className="w-4 h-4 animate-spin" /> : null}무엇이 들어가는지 보기</Button> : null}
      </div>
      {report ? (
        <ul className="space-y-1 text-caption">
          {report.map((r, i) => (
            <li key={r.name} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-muted/40 px-2 py-1">
              <b>{r.name}</b>
              <span className="text-muted-foreground">{r.size[0]}×{r.size[1]}mm · {r.faces.join(' + ')} · 부품 {r.placed}개{r.back ? ` (뒷면 ${r.back})` : ''} · 근사 실장 모양 {r.approx} · 위치 추정 {r.est}{r.outside.length ? ` · 위치 모름 ${r.outside.length}` : ''}</span>
              <Button size="sm" variant="ghost" className="h-7" onClick={() => open(i)} disabled={!!busy}>{busy === `open${i}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <CircuitBoard className="w-4 h-4" />}아트웍 스튜디오에서 열기</Button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-micro text-muted-foreground">
        묶음에는 기판마다 .kicad_pcb, JLCPCB 좌표 파일(CPL), 부품표(BOM), 안내(README)가 들어 있습니다. 뒷면 사진은 면 설정에서 “○○의 뒷면”으로 지정해야 같은 기판의 B 면으로 들어갑니다.
        “AEGIS_Photo:” 로 시작하거나 근사로 만든 실장 모양은 KiCad 에서 라이브러리 모양으로 바꾸세요.
      </p>
    </div>
  );
}
