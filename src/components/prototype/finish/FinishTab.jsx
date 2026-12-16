import React, { useEffect, useMemo, useState } from 'react';
import { Paintbrush, Loader2, Undo2, Redo2, Save, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { base44 } from '@/api/base44Client';
import { signProtoFile, errorText, actorName } from '@/lib/prototypeApi';
import { isModelFile, loadModelParts } from '@/lib/protoModel';
import { AXES } from '@/lib/finish/finishes';
import { partBoxes, boxesUnion, fitState, partInfo, applyOps, setPart } from '@/lib/finish/finishSpec';
import FinishCanvas from './FinishCanvas';
import FinishAiBox from './FinishAiBox';
import FinishPartPanel from './FinishPartPanel';
import FinishSpecTable from './FinishSpecTable';

const sel = 'h-9 rounded-md border bg-background px-2 text-label';

// 후처리·렌더 탭: STEP 도면 위에 사출 후처리(도장·도금·증착·부식·인쇄·각인)를 말로 지시하면 AI 가 바로 입힌다.
// 저장하면 project.finish[파일 id] 에 남는다 (부품 수·이름이 같은 도면이면 다시 열 때 그대로).
export default function FinishTab({ project, user, onChanged }) {
  const files = (project.files || []).filter((f) => f.uri && isModelFile(f.name));
  const [fileId, setFileId] = useState(files[0]?.id || '');
  const [parts, setParts] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [st, setSt] = useState(null);
  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);
  const [selected, setSelected] = useState([]);
  const [visible, setVisible] = useState([]);
  const [missed, setMissed] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const file = files.find((f) => f.id === fileId);
  const boxes = useMemo(() => (parts ? partBoxes(parts) : null), [parts]);
  const asm = useMemo(() => (boxes ? boxesUnion(boxes) : null), [boxes]);

  useEffect(() => {
    if (!file) return undefined;
    let alive = true;
    setLoading(true); setError(''); setParts(null); setSt(null); setSelected([]); setPast([]); setFuture([]); setDirty(false);
    signProtoFile(project.id, file.id)
      .then((url) => loadModelParts(url, file.name))
      .then((loaded) => {
        if (!alive) return;
        if (!loaded.length) throw new Error('이 파일에서 3D 형상을 찾지 못했습니다.');
        setParts(loaded); setVisible(loaded.map(() => true));
        setSt(fitState(project.finish?.[file.id], loaded));
      })
      .catch((e) => alive && setError(errorText(e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [project.id, fileId]);

  // 바꾸기 (되돌리기 기록과 함께)
  const commit = (next) => { setPast((p) => [...p.slice(-40), st]); setFuture([]); setSt(next); setDirty(true); };
  const undo = () => { if (!past.length) return; setFuture((f) => [st, ...f]); setSt(past.at(-1)); setPast((p) => p.slice(0, -1)); setDirty(true); };
  const redo = () => { if (!future.length) return; setPast((p) => [...p, st]); setSt(future[0]); setFuture((f) => f.slice(1)); setDirty(true); };

  const onPlan = (text, plan) => {
    const { state, changes } = applyOps(st, plan.ops);
    const log = [...(st.log || []), { at: new Date().toISOString(), by: actorName(user), text, understanding: plan.understanding, changes: changes.map((c) => `${c.i + 1}. ${c.text}`), process: plan.process.map((p) => p.step), warnings: plan.warnings }].slice(-30);
    commit({ ...state, log });
    setSelected([]); // 고른 표시(파란 기운) 없이 바뀐 색을 그대로 보이게
    return changes;
  };
  const patch = (i, p, all) => {
    let next = st;
    for (const k of all ? selected : [i]) next = setPart(next, k, p);
    commit(next);
  };
  const addMark = (i, m) => commit(applyOps(st, [{ parts: [i], marks_add: [m] }]).state);
  const removeMark = (i, id) => commit(setPart(st, i, { marks: st.parts[i].marks.filter((m) => m.id !== id) }));
  const pick = (i, add) => setSelected((s) => (i < 0 ? [] : add ? (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]) : [i]));

  const save = async () => {
    setSaving(true);
    try {
      const fresh = await base44.entities.ProtoProject.get(project.id);
      await base44.entities.ProtoProject.update(project.id, { finish: { ...(fresh.finish || {}), [file.id]: { ...st, file_name: file.name, updated_at: new Date().toISOString(), updated_by_name: actorName(user) } } });
      setDirty(false); toast({ title: '후처리 사양을 저장했습니다' }); onChanged?.();
    } catch (e) { toast({ title: '저장하지 못했습니다', description: errorText(e), variant: 'destructive' }); }
    setSaving(false);
  };

  if (!files.length) return <div className="rounded-xl border bg-card p-8 text-center text-body text-muted-foreground">STEP(STP)·STL 도면이 없습니다. 자료함이나 업무 카드에 도면을 올리면 여기서 후처리를 입혀 볼 수 있습니다.</div>;
  const info = st && boxes ? partInfo(st, boxes, asm) : [];

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Paintbrush className="w-4 h-4 text-primary" />
        <span className="text-label font-semibold">후처리·렌더</span>
        <select value={fileId} onChange={(e) => setFileId(e.target.value)} className={`${sel} min-w-0 flex-1`} aria-label="도면 파일">
          {files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        {st && (
          <>
            <label className="flex items-center gap-1 text-caption text-muted-foreground">앞
              <select className={sel} value={st.axes.front} onChange={(e) => commit({ ...st, axes: { ...st.axes, front: e.target.value } })} aria-label="앞 방향">{Object.keys(AXES).map((a) => <option key={a}>{a}</option>)}</select>
            </label>
            <label className="flex items-center gap-1 text-caption text-muted-foreground">위
              <select className={sel} value={st.axes.up} onChange={(e) => commit({ ...st, axes: { ...st.axes, up: e.target.value } })} aria-label="위 방향">{Object.keys(AXES).map((a) => <option key={a}>{a}</option>)}</select>
            </label>
            <Button size="sm" variant="ghost" onClick={undo} disabled={!past.length} aria-label="되돌리기"><Undo2 className="w-4 h-4" /></Button>
            <Button size="sm" variant="ghost" onClick={redo} disabled={!future.length} aria-label="다시 하기"><Redo2 className="w-4 h-4" /></Button>
            <Button size="sm" onClick={save} disabled={saving || !dirty}>{saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}저장</Button>
          </>
        )}
      </div>
      {loading && <div className="flex h-64 items-center justify-center gap-2 text-label text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin" />STEP 도면 여는 중 (큰 파일은 잠시 걸립니다)</div>}
      {error && <p className="text-label text-destructive">{error}</p>}
      {parts && st && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0 space-y-4">
            <FinishCanvas parts={parts} boxes={boxes} asm={asm} state={st} selected={selected} visible={visible} onPick={pick} onMissed={setMissed} fileName={file?.name} />
            {missed.length > 0 && <p className="flex gap-1 text-caption text-warning"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />인쇄 위치를 찾지 못했습니다: {missed.join(', ')} — 면이나 앞·위 방향을 바꿔 보세요</p>}
            <FinishSpecTable state={st} boxes={boxes} fileName={file?.name} />
          </div>
          <div className="space-y-4">
            <FinishAiBox projectId={project.id} info={info} selected={selected} recent={(st.log || []).slice(-5).map((l) => l.text)} onPlan={onPlan} />
            <FinishPartPanel state={st} boxes={boxes} selected={selected} visible={visible} onSelect={pick} onVisible={(k) => setVisible((v) => v.map((x, j) => (j === k ? x === false : x)))} onPatch={patch} onAddMark={addMark} onRemoveMark={removeMark} />
            {(st.log || []).length > 0 && (
              <details className="rounded-lg border p-3 text-caption">
                <summary className="cursor-pointer font-medium">지시 기록 {st.log.length}개</summary>
                <ul className="mt-2 space-y-2">{[...st.log].reverse().map((l, k) => <li key={k}><p><b>{l.text}</b></p><p className="text-muted-foreground">{l.by} · {new Date(l.at).toLocaleString('ko-KR')} · {l.changes.join(' / ') || '변경 없음'}</p></li>)}</ul>
              </details>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
