import React, { useEffect, useMemo, useState } from 'react';
import { Factory, Loader2 } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { toast } from '@/components/ui/use-toast';
import { stepFilesOf } from '@/components/prototype/develop/StepFileView';
import MoldPartPicker from '@/components/moldreview/MoldPartPicker';
import { guessMaterial } from '@/lib/materialGuess';
import { materialKeyFromGuess } from '@/lib/moldReview/materials';
import { DEFAULT_ANALYSIS_OPTIONS } from '@/lib/moldReview/options';
import { buildMoldReport } from '@/lib/moldReview/report';
import { runMoldReview } from '@/lib/moldReview/runMoldReview';
import { evaluateStages, defaultShrink, fixRequestText, cavitySize } from '@/lib/realMold';
import { actorName } from '@/lib/prototypeApi';
import useRealMoldSource from './useRealMoldSource';
import RealMoldReview, { MODES } from './RealMoldReview';
import RealMoldSplit from './RealMoldSplit';
import RealMoldFlowBar from './RealMoldFlowBar';
import RealMoldExport from './RealMoldExport';
import RealMoldSim from './sim/RealMoldSim';
import ProductEditTab from './edit/ProductEditTab';
import useProductEditing from './edit/useProductEditing';
import BlockerPanel from './blockers/BlockerPanel';
import { approvalsFor, approvedKeys, listBlockers, blockerSummary, canApprove } from '@/lib/realMold/blockerPolicy';

// 금형 설계 (실제 STEP): ① 제품 검토 · 수정(버전) → ② 금형 설계 · 수정 → ③ 작동 · 사출 검토 → ④ 내보내기. 기록은 dev.mold_real 에 남는다
export default function RealMoldStep({ project, dev, change, user }) {
  const files = stepFilesOf(project);
  const cfg = { pull: 'auto', draft_min: 1, texture_depth: 0, uc_plan: {}, ...(dev.mold_real || {}) };
  const set = (patch) => change((d) => {
    const cur = { ...cfg, ...(d.mold_real || {}) };
    return { mold_real: { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch), updated_at: new Date().toISOString() } };
  });
  const file = files.find((f) => f.id === cfg.file_id) || files[0];
  const src = useRealMoldSource(project.id, file);
  const [partIndex, setPartIndex] = useState(null);
  const [run, setRun] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState('all');
  const [focus, setFocus] = useState(null);
  const [tab, setTab] = useState('product');
  const [asm, setAsm] = useState(null);

  useEffect(() => {
    if (!src.parts) { setPartIndex(null); return; }
    const saved = src.parts.findIndex((p) => p.part_name === cfg.part_name);
    setPartIndex(saved >= 0 ? saved : 0);
  }, [src.parts]); // eslint-disable-line react-hooks/exhaustive-deps
  const part = src.parts && partIndex != null ? src.parts[partIndex] : null;
  const partKey = `${file?.id}|${part?.part_name}`;
  const settings = { pull: cfg.pull, draft_min: cfg.draft_min, texture_depth: cfg.texture_depth };
  const ed = useProductEditing({ cfg, set, src, part, user, partKey, sourceRev: `${file?.id}:${file?.size || ''}:${file?.uploaded_at || ''}`, settings });
  const active = ed.activePart;
  const materialKey = cfg.material_key || (part ? materialKeyFromGuess(guessMaterial(part.part_name).material).key : 'ABS');
  const approvals = approvalsFor(cfg.approvals, partKey, ed.activeNo);

  // 검토할 제품(원본 또는 수정본) · 빼기 방향이 바뀌면 형상을 다시 검토한다 (브라우저 안 계산)
  useEffect(() => {
    setResult(null); setError('');
    if (!active) return undefined;
    setRun({ label: '형상 검토 시작', percent: 0 });
    const job = runMoldReview({ positions: active.mesh.positions, indices: active.mesh.indices }, { ...DEFAULT_ANALYSIS_OPTIONS, pull: cfg.pull }, (p) => setRun(p));
    job.promise.then(setResult).catch((e) => !e.cancelled && setError(e.message)).finally(() => setRun(null));
    return () => job.cancel();
  }, [active, cfg.pull]); // eslint-disable-line react-hooks/exhaustive-deps

  const report = useMemo(() => (result ? buildMoldReport(result, { materialKey, draftMin: cfg.draft_min, textureDepth: cfg.texture_depth, partName: part?.part_name, fileName: file?.name }) : null), [result, materialKey, cfg.draft_min, cfg.texture_depth]); // eslint-disable-line react-hooks/exhaustive-deps
  const pctDefault = defaultShrink(materialKey);
  const shrinkPct = cfg.shrink_pct ?? pctDefault;
  // 승인은 저장된 버전에만 붙는다 (재검토 전 형상에 승인이 넘어가지 않게)
  const approved = ed.unsaved ? new Set() : approvedKeys(approvals);
  const ev = evaluateStages({ part: active, result, report, ucPlan: cfg.uc_plan, shrinkPct, approved });
  const blockers = useMemo(() => listBlockers({ result, report, ucPlan: cfg.uc_plan, approvals: ed.unsaved ? {} : approvals }), [result, report, cfg.uc_plan, cfg.approvals, ed.unsaved, ed.activeNo]); // eslint-disable-line react-hooks/exhaustive-deps

  // 원본 검토 결과를 비교 기준으로 기억한다
  useEffect(() => {
    if (!ed.applied.length && result && report && part) ed.setBase({ size: result.summary.size, volume_cm3: part.volume_cm3 ? Math.round(part.volume_cm3 * 100) / 100 : null, hi: report.counts.hi, mid: report.counts.mid, uc: result.undercuts.length, blockers: blockerSummary(listBlockers({ result, report })) });
  }, [result, report]); // eslint-disable-line react-hooks/exhaustive-deps

  // 수정본 재검토 결과를 그 버전에 남긴다 (항목별 판정 · 통과 여부)
  useEffect(() => {
    if (!result || !report || ed.unsaved || !ed.activeV) return;
    const review = { hi: report.counts.hi, mid: report.counts.mid, uc: result.undercuts.length, passed: ev.passed, settings, items: blockers.map((b) => ({ key: b.key, label: b.label, status: b.status })) };
    if (JSON.stringify(review) !== JSON.stringify(ed.activeV.review)) ed.patchVersion(ed.activeNo, { review, reviewed_at: new Date().toISOString() });
  }, [result, report, blockers, ev.passed]); // eslint-disable-line react-hooks/exhaustive-deps

  const canDecide = canApprove(user);
  const approvalEntry = (b) => ({ key: b.key, label: b.label, part_key: partKey, version: ed.activeNo, evidence: b.evidence });
  const requestApproval = (b, reason) => {
    set((cur) => ({ approvals: [...(cur.approvals || []), { ...approvalEntry(b), status: 'requested', reason, requested_by: actorName(user), requested_at: new Date().toISOString() }] }));
    toast({ title: '전문가 승인을 요청했습니다', description: '대표 · 팀 관리자가 승인하면 다음 단계로 넘어갈 수 있습니다' });
  };
  const decideApproval = (b, status, note) => {
    if (!canApprove(user)) return;
    const prev = approvals[b.key];
    set((cur) => ({ approvals: [...(cur.approvals || []), { ...approvalEntry(b), status, reason: prev?.reason || note, requested_by: prev?.requested_by || actorName(user), requested_at: prev?.requested_at || new Date().toISOString(), decision_note: note, decided_by: actorName(user), decided_at: new Date().toISOString() }] }));
    toast({ title: status === 'approved' ? '승인했습니다' : '반려했습니다' });
  };
  const approvedList = Object.values(approvals).filter((a) => a.status === 'approved');

  // 판정 요약 저장 (저장된 버전을 볼 때만 · 바뀔 때만)
  useEffect(() => {
    if (!result || !report || !part || ed.unsaved) return;
    const summary = {
      file_id: file.id, file_name: file.name, part_name: part.part_name, product_version: ed.activeNo, material: report.material.name, pull_label: result.pull.label,
      size_mm: result.summary.size.map((v) => Math.round(v * 100) / 100), cavity_mm: cavitySize(result.summary.size, shrinkPct), shrink_pct: shrinkPct,
      undercuts: result.undercuts.map((u, i) => ({ depth: Math.round(u.depth * 10) / 10, fix: cfg.uc_plan[i] || '' })),
      high: report.counts.hi, caution: report.counts.mid, stages: Object.fromEntries(ev.stages.map((s) => [s.key, s.ok])), passed: ev.passed,
    };
    if (JSON.stringify(summary) !== JSON.stringify(dev.mold_real?.summary)) set({ file_id: file.id, part_name: part.part_name, summary });
  }, [result, report, shrinkPct, cfg.uc_plan]); // eslint-disable-line react-hooks/exhaustive-deps

  const show = (it) => {
    setMode(MODES.some(([m]) => m === it.mode) ? it.mode : 'all');
    if (it.focus?.position) setFocus({ position: it.focus.position, at: Date.now() });
    else if (it.view) setFocus({ view: it.view, at: Date.now() });
  };
  const copyFix = async () => {
    await navigator.clipboard.writeText(fixRequestText({ fileName: file.name, partName: part.part_name, blockers: ev.blockers, uc: result.undercuts, ucPlan: cfg.uc_plan }));
    toast({ title: '수정 요청 문안(한 · 중)을 복사했습니다', description: '업무 카드 채팅이나 메일에 붙여 넣으세요' });
  };
  const needFix = !!result && (ev.blockers.length > 0 || Object.values(cfg.uc_plan).includes('redesign'));

  const split = cfg.split || null;
  const moldStamp = split ? [split.at, split.mech?.at, split.feed?.at, split.part_edits?.at].filter(Boolean).sort().pop() : null;
  const sim = cfg.sim || null;
  const samePart = !!split && (!split.part_name || (split.part_name === part?.part_name && split.file_name === file?.name));
  const moldDone = samePart && (split.product_version || 0) === ed.activeNo;
  const status = {
    product: ed.unsaved ? 'stale' : ev.passed ? 'done' : 'todo',
    mold: moldDone ? 'done' : split ? 'stale' : 'todo',
    sim: sim && moldDone && sim.mold_stamp === moldStamp ? 'done' : sim ? 'stale' : 'todo',
    export: (cfg.packages || []).some((p) => p.mold_stamp === moldStamp && p.product_version === ed.activeNo) ? 'done' : 'todo',
  };
  const stamp = () => ({ by: actorName(user), at: new Date().toISOString() });
  const savePackage = (p) => {
    const list = cfg.packages || [];
    set({ packages: [...list, { no: list.length + 1, ...p, ...stamp() }] });
    toast({ title: '제품 버전과 금형 설계를 묶어 저장했습니다' });
  };

  if (!files.length) return <div className="rounded-xl border bg-card p-8 text-center text-body text-muted-foreground">업무 카드나 자료함에 STEP(STP)·STL 도면이 없습니다. 실제 도면을 올리면 여기서 금형 설계를 시작합니다.</div>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
        <Factory className="h-4 w-4 text-primary" />
        <span className="text-label font-semibold">금형 설계 (실제 STEP)</span>
        <select value={file?.id} onChange={(e) => set({ file_id: e.target.value, part_name: '', uc_plan: {}, active_version: 0 })} className="h-9 min-w-[200px] flex-1 rounded-md border bg-background px-2 text-label" aria-label="도면 파일">
          {files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        {src.parts?.length > 1 && <div className="min-w-[240px] flex-1"><MoldPartPicker parts={src.parts} value={partIndex} onChange={(i) => { setPartIndex(i); set({ part_name: src.parts[i].part_name, uc_plan: {}, material_key: undefined, shrink_pct: null, active_version: 0 }); }} disabled={!!run} /></div>}
      </div>
      <RealMoldFlowBar tab={tab} setTab={setTab} status={status} />
      {src.loading && <div className="flex items-center gap-3 text-caption text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin text-primary" />실제 STEP 도면을 금형 검토 정밀도로 읽는 중<Progress value={src.percent} className="max-w-xs" /></div>}
      {(src.error || error) && <p className="text-caption text-destructive">{src.error || error}</p>}

      <div className={tab === 'product' ? 'space-y-4' : 'hidden'}>
        <RealMoldReview result={result} report={report} run={run || (ed.pv.busy ? { label: `수정 적용 중: ${ed.pv.busy}`, percent: 50 } : null)} mode={mode} setMode={setMode} focus={focus} show={show} ev={ev} needFix={needFix} copyFix={copyFix} cfg={cfg} set={set} materialKey={materialKey} pctDefault={pctDefault} />
        {part && src.blob && /\.(stp|step)$/i.test(file.name) && <BlockerPanel blockers={blockers} base={ed.base} result={result} report={report} draftMin={cfg.draft_min} ed={ed} approvals={approvals} canDecide={canDecide} onShow={show} onRequest={requestApproval} onDecide={decideApproval} />}
        {part && src.blob && /\.(stp|step)$/i.test(file.name) && <ProductEditTab ed={ed} part={part} result={result} report={report} draftMin={cfg.draft_min} passed={ev.passed} onNext={() => setTab('mold')} />}
      </div>
      <div className={tab === 'mold' ? 'space-y-3' : 'hidden'}>
        {!ed.unsaved && approvedList.length > 0 && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-caption">
            <p className="font-semibold text-primary">전문가 승인으로 진행한 항목 (제품 {ed.activeNo ? `v${ed.activeNo}` : '원본'})</p>
            {approvedList.map((a) => <p key={a.key}>· {a.label}: {a.decision_note} ({a.decided_by} · {a.decided_at?.slice(0, 10)})</p>)}
          </div>
        )}
        {ed.unsaved
          ? <p className="rounded-xl border bg-muted/30 p-3 text-caption text-muted-foreground">①에서 수정본을 새 버전으로 저장하거나 저장된 버전을 고르면 금형을 설계합니다.</p>
          : ev.passed && result && ed.blob
            ? <RealMoldSplit key={`${file.id}|${part.part_name}|${cfg.pull}|v${ed.activeNo}`} file={file} blob={ed.blob} part={active} result={result} shrinkPct={shrinkPct} ucPlan={cfg.uc_plan} materialKey={materialKey} saved={moldDone ? split : null} autoStart={!moldDone} onSaved={(s) => set({ split: s })} productVersion={ed.activeNo} onAssembly={setAsm} />
            : <p className="rounded-xl border bg-muted/30 p-3 text-caption text-muted-foreground">코어 · 캐비티 분할은 ① 형상 검토의 1차 단계를 모두 통과하면 열립니다{result ? '' : ' (검토 중)'}.</p>}
      </div>
      <div className={tab === 'sim' ? '' : 'hidden'}>
        <RealMoldSim asm={asm} cycle={moldDone ? split?.feed?.cycle : null} saved={sim?.mold_stamp === moldStamp ? sim : null}
          stale={sim && sim.mold_stamp !== moldStamp ? '저장된 작동 검토는 이전 금형 기준입니다. 간섭 검사를 다시 하고 저장하세요' : ''}
          onSave={(s) => { set({ sim: { ...s, product_version: ed.activeNo, mold_stamp: moldStamp, ...stamp() } }); toast({ title: '작동 검토 결과를 저장했습니다' }); }} />
      </div>
      <div className={tab === 'export' ? '' : 'hidden'}>
        {part && <RealMoldExport projectTitle={project.title} file={file} partName={part.part_name} version={ed.unsaved ? null : ed.activeV} productBlob={ed.unsaved ? null : ed.pv.out?.blob} split={split} sim={sim} moldStamp={moldStamp} hasMold={!!asm} packages={cfg.packages || []} onPackage={savePackage} />}
      </div>
      <p className="text-micro text-muted-foreground">실제 도면 형상으로 계산한 금형 설계 초안입니다. 원본 STEP 은 바뀌지 않고 수정 내용은 버전별 레시피로 남습니다. 구배 부족 · 두께 문제 같은 높음 항목과 해결 방법이 정해지지 않은 언더컷이 있으면 금형 단계로 넘어가지 않습니다. 최종 금형 설계는 금형 업체 설계자가 확정합니다.</p>
    </div>
  );
}