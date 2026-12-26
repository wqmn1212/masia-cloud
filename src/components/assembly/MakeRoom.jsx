import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import MakeBom from '@/components/assembly/MakeBom';
import MakeMold from '@/components/assembly/MakeMold';
import MakeShare from '@/components/assembly/MakeShare';
import MakeShip from '@/components/assembly/MakeShip';
import { liveIssues, planOf } from '@/lib/assembly/live';
import { makeRows, moldRows, withMake, withRow } from '@/lib/assembly/make';
import { partKey } from '@/lib/assembly/model';
import { unsureOf } from '@/lib/assembly/partData';
import { materialKeyFromGuess } from '@/lib/moldReview/materials';
import { DEFAULT_ANALYSIS_OPTIONS } from '@/lib/moldReview/options';
import { buildMoldReport } from '@/lib/moldReview/report';
import { moldReviewRecord } from '@/lib/moldReview/reviewRecord';
import { runMoldReview } from '@/lib/moldReview/runMoldReview';
import { errorText } from '@/lib/prototypeApi';

const TABS = [['ship', '확인 · 공장 전달'], ['mold', '금형 검사'], ['bom', '부품표와 견적'], ['share', '고객 보기']];
const KEEP = 10; // 검사 결과를 몇 개까지 들고 있을지 (3D 색칠 자료가 크다)

// 마무리: 조립한 것을 금형 검사, 부품표와 견적, 고객 보기 링크, 공장 전달로 잇는다. 조립 자체는 여기서 바꾸지 않는다
export default function MakeRoom({ asm, store, version, title, project, user, apply, quiet, issues, checking, lost, boxes, solidData, keepFile, onDraw, onClose }) {
  const panel = useRef(null), [tab, setTab] = useState('ship'), [busy, setBusy] = useState(''), [pick, setPick] = useState(null);
  const cache = useRef(new Map()), job = useRef(null), alive = useRef(true), [run, setRun] = useState(null), [seen, setSeen] = useState(0);
  useEffect(() => { panel.current?.focus(); alive.current = true; return () => { alive.current = false; job.current?.cancel(); }; }, []);
  const rows = useMemo(() => makeRows(asm, { of: store.of, matOf: (s) => (s.kind === 'design' ? store.designs.get(s.design)?.parts?.find((p) => p.id === s.part)?.material || '' : ''), volumeOf: (s) => store.editOf(s)?.volume || 0 }), [asm.items, asm.make, asm.parts, store, version]);
  const molds = useMemo(() => moldRows(rows), [rows]), make = asm.make || {}, tex = make.tex ?? 0, draft = make.draft ?? 1;
  const plan = useMemo(() => planOf(asm, boxes), [asm, boxes]);
  const { data: card = null } = useQuery({ queryKey: ['task-card', project.card_id], queryFn: () => base44.entities.TaskCard.get(project.card_id), enabled: !!project.card_id, staleTime: 60_000 });

  // ── 금형 검사. 모양 계산은 한 번만 하고, 재질과 조건을 바꾸면 판정만 다시 한다
  const idOf = (r) => `${r.key}|${r.sig}|${r.pull}`;
  const reviewed = (r) => {
    const hit = cache.current.get(idOf(r));
    if (!hit) return null;
    const settings = { materialKey: materialKeyFromGuess(r.mat).key, draftMin: draft, textureDepth: tex, partName: r.name, fileName: '' }, sig = JSON.stringify(settings);
    if (hit.sig !== sig) { hit.sig = sig; hit.report = buildMoldReport(hit.result, settings); hit.record = moldReviewRecord({ result: hit.result, report: hit.report, settings, partName: r.name, fileName: '' }); }
    return hit;
  };
  const note = (r) => {
    const { record: { summary: s, high_count: hi, caution_count: mid, pull_direction } } = reviewed(r);
    quiet((a) => withMake(a, { mold: { ...a.make?.mold, [r.key]: { sig: r.sig, mat: materialKeyFromGuess(r.mat).key, hi, mid, slide: s.slide_count, lifter: s.lifter_count, area: s.projected_area_cm2, ton: s.machine_ton, wall: s.nominal_wall_mm, pull: pull_direction, at: new Date().toISOString().slice(0, 16) } } }));
  };
  useEffect(() => { for (const r of molds) if ((!r.mold || r.mold.old) && reviewed(r)) note(r); }, [molds, tex, draft, seen]);
  const review = async (r) => {
    if (!cache.current.has(idOf(r))) {
      const rec = store.of(r.src);
      if (!rec) throw new Error(`${r.name} 모양을 열지 못해 검사할 수 없습니다`);
      setRun({ key: r.key, label: '준비 중', percent: 0 });
      job.current = runMoldReview({ positions: rec.V, indices: rec.F }, { ...DEFAULT_ANALYSIS_OPTIONS, pull: r.pull }, (p) => alive.current && setRun({ key: r.key, ...p }));
      try { const result = await job.current.promise; cache.current.set(idOf(r), { result }); while (cache.current.size > KEEP) cache.current.delete(cache.current.keys().next().value); } finally { job.current = null; if (alive.current) setRun(null); }
    }
    const hit = reviewed(r);
    if (alive.current) setSeen((n) => n + 1);
    return hit;
  };
  const runMany = async (list) => {
    for (const r of list) { if (!alive.current) return; setPick(r.key); try { await review(r); } catch (e) { if (e.cancelled) return; toast({ title: `${r.name} 을 검사하지 못했습니다`, description: errorText(e), variant: 'destructive' }); } }
    if (alive.current && list.length > 1) setPick(list[0].key);
  };
  /** 구배·부식·빼는 방향을 바꾸면 저장된 요약은 맞지 않으므로 지운다. 방금 검사한 것은 바로 다시 판정한다 */
  const setCond = (patch) => apply((a) => withMake(a, { ...patch, mold: {} }));
  const setPull = (row, pull) => { const same = new Set(rows.filter((r) => r.base === row.base).map((r) => r.key)); apply((a) => withMake(withRow(a, row.base, { pull }), { mold: Object.fromEntries(Object.entries(a.make?.mold || {}).filter(([k]) => !same.has(k))) })); };

  const live = useMemo(() => (plan.src?.ok && plan.outs.some((o) => o.ready) ? { bad: liveIssues(plan, boxes).filter((i) => i.level === 'bad').length } : null), [plan, boxes]);
  const unsure = useMemo(() => [...new Set(asm.items.map((i) => partKey(i.src)).filter(Boolean))].reduce((n, k) => n + unsureOf(asm.parts[k]), 0), [asm.items, asm.parts]);
  const props = { asm, store, title, project, user, card, apply, rows, molds, make, plan, busy, setBusy, setTab };
  const name = make.name || project.title;
  return (
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label="마무리" onKeyDown={(e) => { if (e.key === 'Escape' && !busy && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) onClose(); }} onDragOver={(e) => e.stopPropagation()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); }} className="absolute inset-0 z-30 flex flex-col bg-background outline-none">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-card px-2">
        <Button size="icon" variant="ghost" aria-label="닫기" onClick={onClose}><X className="h-4 w-4" /></Button>
        <h2 className="shrink-0 text-label font-semibold">마무리</h2>
        <div role="tablist" aria-label="마무리 단계" className="ml-2 flex gap-1">
          {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`h-8 rounded-md px-3 text-caption ${tab === k ? 'bg-primary/10 font-semibold text-primary' : 'hover:bg-secondary'}`}>{l}</button>)}
        </div>
        {(busy || run) && <span role="status" className="ml-auto flex items-center gap-1.5 pr-2 text-micro text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{busy || `금형 검사 ${run.label} ${run.percent}%`}</span>}
      </header>
      <div className="min-h-0 flex-1" role="tabpanel" aria-label={TABS.find((t) => t[0] === tab)[1]}>
        {tab === 'ship' && <MakeShip {...props} name={name} issues={issues} checked={!checking} lost={lost} live={live} unsure={unsure} review={review} solidData={solidData} keepFile={keepFile} onDraw={onDraw} onClose={onClose} />}
        {tab === 'mold' && <MakeMold {...props} run={run} pick={pick} onPick={setPick} reviewed={reviewed} review={(r) => runMany([r])} reviewAll={() => runMany(molds.filter((r) => !r.mold || r.mold.old))} stop={() => job.current?.cancel()} tex={tex} draft={draft} setCond={setCond} setPull={setPull} />}
        {tab === 'bom' && <MakeBom {...props} keepFile={keepFile} />}
        {tab === 'share' && <MakeShare {...props} />}
      </div>
    </div>
  );
}
