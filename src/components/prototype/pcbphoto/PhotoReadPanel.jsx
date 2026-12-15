import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Loader2, ScanText, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { errorText, readPcbPhoto } from '@/lib/prototypeApi';
import { applyProposals, chunk, compareReads, mergeReads, planTiles, readSummary } from '@/lib/pcbPhotoRead';

const KIND = { new: ['새로 놓기', 'BOM 부품인데 이 면에 아직 없음'], move: ['위치 고치기', '지금 위치와 다름'], other: ['다른 면에도 있음', '다른 면에 이미 놓은 부품 — 관통 부품이거나 반대면 실크가 비친 것일 수 있어 직접 확인 후 고르세요'], extra: ['BOM 에 없음', '기판에만 인쇄된 참조'] };
const ISSUE = { dnp_populated: 'BOM 삭제인데 실장됨', live_empty: 'BOM 실장인데 빈 패드', not_in_bom: 'BOM 에 없는 참조', marking: '부품 인쇄 확인', dup: '같은 글자 두 곳' };
const CONF = { HIGH: '선명', MEDIUM: '흐림', LOW: '추정' };

/**
 * 사진에서 부품 글자 읽기 (2단계): 기판 외곽을 조각내 AI 로 실크 참조를 읽고,
 * BOM·지금 배치와 비교해 놓을 곳·고칠 곳·확인할 것을 보여 준다. 적용은 사람이 고른다.
 */
export default function PhotoReadPanel({ project, board, geom, natural, layout, merged, onBoard, user, onApply, onGhosts, onPick }) {
  const [state, setState] = useState(null); // { running, done, total, reads, failed }
  const [chosen, setChosen] = useState(new Set());
  const stop = useRef(false);
  const saved = layout.reads?.[board.id];

  const result = useMemo(() => {
    if (!state?.reads) return null;
    return compareReads(state.reads, { board, geom, merged, onBoard });
  }, [state?.reads, board, geom, merged, onBoard]);

  const ready = !!(board.photo_file_id && natural);
  const run = async () => {
    if (!ready) return;
    if (!board.box && !window.confirm('기판 외곽을 아직 정하지 않았습니다. 사진 전체를 기판으로 보고 읽을까요? (외곽을 먼저 정하면 위치가 정확합니다)')) return;
    const tiles = planTiles(board, natural);
    const batches = chunk(tiles);
    const refs = merged.map((m) => m.ref);
    stop.current = false;
    setChosen(new Set());
    onGhosts([]);
    setState({ running: true, done: 0, total: tiles.length, reads: null, failed: 0, notes: [] });
    const items = [];
    let failed = 0;
    const notes = [];
    for (const [k, tilesK] of batches.entries()) {
      if (stop.current) break;
      try {
        const res = await readPcbPhoto({ project_id: project.id, file_id: board.photo_file_id, tiles: tilesK, refs, display_w: natural.w, display_h: natural.h });
        items.push(...(res.items || []));
        for (const t of res.tiles || []) { if (!t.ok) failed++; if (t.notes) notes.push(t.notes); }
      } catch (e) {
        failed += tilesK.length;
        if (k === 0) { toast({ title: errorText(e), variant: 'destructive' }); setState(null); return; }
      }
      const done = batches.slice(0, k + 1).flat().length;
      setState((s) => ({ ...s, done }));
    }
    const pxPerMm = (geom.box[2] - geom.box[0]) / board.size_mm[0];
    const reads = mergeReads(items, pxPerMm);
    const cmp = compareReads(reads, { board, geom, merged, onBoard });
    // 선명하게 읽은 새 자리·위치 고침은 미리 고른다 (BOM 에 없는 것은 사람이 고른다)
    const pre = new Set(cmp.proposals.filter((p) => (p.kind === 'new' || p.kind === 'move') && p.confidence !== 'LOW' && !p.dup).map((p) => p.id));
    setChosen(pre);
    onGhosts(cmp.proposals);
    setState({ running: false, done: tiles.length, total: tiles.length, reads, failed, notes: [...new Set(notes)].slice(0, 4), stopped: stop.current });
    onApply((l) => ({ ...l, reads: { ...(l.reads || {}), [board.id]: readSummary({ ...cmp, found: reads.length }, user?.full_name || user?.email) } }), true);
    if (failed) toast({ title: `조각 ${failed}개를 읽지 못했습니다`, description: '나머지 결과는 아래에 있습니다. 다시 읽으면 다시 시도합니다.' });
  };

  const apply = () => {
    const pick = result.proposals.filter((p) => chosen.has(p.id));
    if (!pick.length) return;
    const pkgOf = (ref) => merged.find((m) => m.ref === ref)?.pkg || 'ETC';
    onApply((l) => {
      const next = applyProposals(l, board.id, pick, pkgOf);
      const r = next.reads?.[board.id];
      return r ? { ...next, reads: { ...next.reads, [board.id]: { ...r, applied: (r.applied || 0) + pick.length } } } : next;
    });
    toast({ title: `${pick.length}개를 배치에 반영했습니다`, description: '저장을 눌러야 다른 사람에게도 보입니다. 위치가 확실하지 않은 것은 점선(위치 추정)으로 표시됩니다.' });
    const left = result.proposals.filter((p) => !chosen.has(p.id));
    setChosen(new Set());
    onGhosts(left);
    setState((s) => ({ ...s, reads: s.reads.filter((r) => !pick.some((p) => p.ref === r.ref)) }));
  };

  const toggle = (id) => setChosen((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const groups = result ? ['new', 'move', 'other', 'extra'].map((k) => [k, result.proposals.filter((p) => p.kind === k)]).filter(([, l]) => l.length) : [];
  const issues = result?.issues || saved?.issues || [];

  return (
    <div className="rounded-lg border p-3 space-y-2" data-testid="pcb-photo-read">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={run} disabled={!ready || state?.running} title={ready ? '' : '사진을 올린 면에서만 읽을 수 있습니다'}>
          {state?.running ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanText className="w-4 h-4" />}사진에서 부품 글자 읽기
        </Button>
        {state?.running ? (
          <>
            <span className="text-caption tabular-nums">조각 {state.done} / {state.total} 읽는 중…</span>
            <div className="h-1.5 w-32 overflow-hidden rounded bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${(state.done / Math.max(1, state.total)) * 100}%` }} /></div>
            <Button size="sm" variant="ghost" onClick={() => { stop.current = true; }}>멈추기</Button>
          </>
        ) : result ? (
          <span className="text-caption text-muted-foreground">
            글자 {state.reads.length}개 읽음 · 이미 맞음 {result.same.length} · 제안 {result.proposals.length} · 확인 {result.issues.length}{state.failed ? ` · 못 읽은 조각 ${state.failed}` : ''}{state.stopped ? ' · 중간에 멈춤' : ''}
          </span>
        ) : saved ? (
          <span className="text-caption text-muted-foreground">마지막 읽기 {new Date(saved.at).toLocaleString('ko-KR')} · 글자 {saved.found}개 · 반영 {saved.applied}개{saved.by ? ` · ${saved.by}` : ''}</span>
        ) : (
          <span className="text-caption text-muted-foreground">기판 외곽을 조각내 AI 가 인쇄된 참조(R12, U16…)를 읽고, 놓을 자리와 BOM 과 다른 점을 찾습니다.</span>
        )}
        {result ? <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { setState(null); onGhosts([]); }}><X className="w-4 h-4" />결과 닫기</Button> : null}
      </div>

      {result && groups.length ? (
        <div className="space-y-2">
          {groups.map(([k, list]) => (
            <div key={k}>
              <div className="flex items-center gap-2 text-caption">
                <b>{KIND[k][0]}</b><span className="text-muted-foreground">{KIND[k][1]} · {list.length}</span>
                <button type="button" className="underline text-muted-foreground" onClick={() => setChosen((c) => { const n = new Set(c); const all = list.every((p) => n.has(p.id)); list.forEach((p) => (all ? n.delete(p.id) : n.add(p.id))); return n; })}>모두 고르기·풀기</button>
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {list.map((p) => (
                  <label key={p.id} className={`inline-flex cursor-pointer items-center gap-1 rounded border px-1.5 py-0.5 text-micro ${chosen.has(p.id) ? 'border-primary bg-primary/10' : ''}`} title={`${p.part || '품번 없음'} · ${CONF[p.confidence] || ''}${p.marking ? ` · 인쇄 ${p.marking}` : ''}${p.populated === 'NO' ? ' · 빈 패드' : ''}`}
                    onMouseEnter={() => onPick(p.ref)}>
                    <input type="checkbox" className="h-3 w-3 accent-primary" checked={chosen.has(p.id)} onChange={() => toggle(p.id)} />
                    <span className="font-medium">{p.ref}</span>
                    {p.confidence !== 'HIGH' ? <span className="text-warning-text">{CONF[p.confidence]}</span> : null}
                    {p.populated === 'NO' ? <span className="text-muted-foreground">빈패드</span> : null}
                  </label>
                ))}
              </div>
            </div>
          ))}
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={apply} disabled={!chosen.size}><Check className="w-4 h-4" />고른 {chosen.size}개 배치에 반영</Button>
            <span className="text-micro text-muted-foreground">하늘색 점선 = 읽은 자리. 부품 위에 마우스를 올리면 배치도에서 강조됩니다. 선명하지 않은 것은 점선(위치 추정)으로 놓입니다.</span>
          </div>
        </div>
      ) : result && !state.reads.length ? (
        <p className="text-caption text-muted-foreground">읽은 글자가 없습니다. 사진이 흐리거나 글자가 작으면 기판을 더 가까이, 반사 없이 다시 찍어 올려 주세요.</p>
      ) : null}

      {issues.length ? (
        <div className="rounded-md bg-warning/10 p-2 space-y-1">
          <p className="flex items-center gap-1 text-caption font-medium"><AlertTriangle className="w-3.5 h-3.5" />확인할 것 {issues.length}{!result && saved ? ' (마지막 읽기 기준)' : ''}</p>
          <ul className="space-y-0.5 text-micro">
            {issues.slice(0, 30).map((i, k) => (
              <li key={`${i.type}-${i.ref}-${k}`}><button type="button" className="text-left hover:underline" onClick={() => onPick(i.ref)}><span className="mr-1 rounded bg-background px-1">{ISSUE[i.type] || i.type}</span>{i.text}</button></li>
            ))}
          </ul>
        </div>
      ) : null}
      {state?.notes?.length && !state.running ? <p className="text-micro text-muted-foreground">AI 메모: {state.notes.join(' / ')}</p> : null}
    </div>
  );
}
