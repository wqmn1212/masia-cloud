import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, ExternalLink, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { toast } from '@/components/ui/use-toast';
import MoldIssueList from '@/components/moldreview/MoldIssueList';
import { MODES } from '@/components/prototype/realmold/RealMoldReview';
import { PULLS, withRow } from '@/lib/assembly/make';
import { MATERIAL_OPTIONS } from '@/lib/materialGuess';
import { TEXTURE_OPTIONS } from '@/lib/moldReview/materials';
import { fixRequestText } from '@/lib/realMold';

const MoldViewer = lazy(() => import('@/components/moldreview/MoldViewer'));
export const boxCls = 'h-8 w-full min-w-0 rounded-md border bg-background px-2 text-caption text-foreground disabled:opacity-50';

/** 검사 상태 한마디 */
export function MoldState({ row }) {
  const m = row.mold;
  if (!m) return <span className="text-micro text-muted-foreground">검사 전</span>;
  if (m.old) return <span className="text-micro text-warning-text">다시 검사 필요</span>;
  return <span className={`text-micro ${m.hi ? 'text-destructive' : m.mid ? 'text-warning-text' : 'text-success-text'}`}>{m.hi ? `높음 ${m.hi}` : ''}{m.hi && m.mid ? ' · ' : ''}{m.mid ? `주의 ${m.mid}` : ''}{!m.hi && !m.mid ? '걸리는 것 없음' : ''}</span>;
}

// 금형 검사: 사출 부품마다 구배, 언더컷, 살 두께를 본다. 계산은 금형 검토 화면과 같은 엔진을 쓴다
export default function MakeMold({ project, molds, apply, run, pick, onPick, reviewed, review, reviewAll, stop, tex, draft, setCond, setPull, setTab }) {
  const row = molds.find((r) => r.key === pick) || molds[0] || null, hit = row ? reviewed(row) : null, wait = molds.filter((r) => !r.mold || r.mold.old).length;
  const [mode, setMode] = useState('all'), [focus, setFocus] = useState(null);
  useEffect(() => { setFocus(null); }, [row?.key]);
  if (!row) return <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center"><p className="text-body">사출로 만드는 부품이 없습니다.</p><p className="text-caption text-muted-foreground">부품표에서 만드는 방법을 사출로 바꾸면 여기에서 검사할 수 있습니다.</p><Button size="sm" variant="outline" onClick={() => setTab('bom')}>부품표 열기</Button></div>;
  const setRow = (patch) => apply((a) => withRow(a, row.base, patch));
  const show = (it) => { setMode(it.mode || 'all'); setFocus(it.focus ? { ...it.focus } : null); };
  const copy = async () => {
    const blockers = hit.report.items.filter((i) => ['hi', 'mid'].includes(i.level));
    try { await navigator.clipboard.writeText(fixRequestText({ fileName: row.name, partName: row.name, blockers, uc: [], ucPlan: {} })); toast({ title: '수정 요청 문구를 복사했습니다 (한국어, 중국어)' }); } catch { toast({ title: '복사하지 못했습니다', variant: 'destructive' }); }
  };
  const here = run?.key === row.key;
  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-60 shrink-0 flex-col border-r bg-card">
        <div className="space-y-2 border-b p-3">
          <p className="text-caption font-semibold">사출 부품 {molds.length}종</p>
          <Button size="sm" className="w-full" disabled={!!run || !wait} onClick={reviewAll}><ShieldCheck className="h-4 w-4" />{wait ? `남은 ${wait}종 검사` : '모두 검사했습니다'}</Button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {molds.map((r) => (
            <li key={r.key}><button type="button" aria-pressed={r.key === row.key} onClick={() => onPick(r.key)} className={`w-full rounded-md px-2 py-2 text-left ${r.key === row.key ? 'bg-primary/10' : 'hover:bg-secondary'}`}>
              <span className="block truncate text-caption font-medium">{r.name}{r.qty > 1 ? ` ×${r.qty}` : ''}</span>
              <span className="flex items-center justify-between gap-2"><span className="text-micro text-muted-foreground">{r.mat}{r.matOk ? '' : ' (짐작)'}</span>{run?.key === r.key ? <span className="text-micro text-primary">{run.percent}%</span> : <MoldState row={r} />}</span>
            </button></li>
          ))}
        </ul>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col gap-2 p-3" aria-label="3D 판정">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="보기 방식">{MODES.map(([m, l]) => <button key={m} type="button" aria-pressed={mode === m} disabled={!hit} onClick={() => { setMode(m); setFocus(null); }} className={`rounded-full border px-3 py-1 text-caption disabled:opacity-40 ${mode === m && hit ? 'border-foreground bg-foreground text-background' : 'bg-card'}`}>{l}</button>)}</div>
        <div className="relative min-h-0 flex-1">
          {hit && <Suspense fallback={<div className="h-full rounded-xl border bg-secondary" />}><MoldViewer result={hit.result} report={hit.report} mode={mode} focus={focus} className="h-full" /></Suspense>}
          {!hit && !here && (
            <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-8 text-center">
              <p className="text-body font-medium">{row.mold && !row.mold.old ? '지난 검사 결과가 있습니다' : `${row.name} 을 아직 검사하지 않았습니다`}</p>
              {row.mold && <p className="text-caption text-muted-foreground"><MoldState row={row} /> · 빼는 방향 {row.mold.pull}{row.mold.slide + row.mold.lifter ? ` · 슬라이드 ${row.mold.slide + row.mold.lifter}개` : ''}{row.mold.ton ? ` · 사출기 ${row.mold.ton}톤` : ''}</p>}
              <Button disabled={!!run} onClick={() => review(row)}>{row.mold ? '다시 검사하고 3D 로 보기' : '검사 시작'}</Button>
            </div>
          )}
          {here && <div className="absolute inset-0 grid place-items-center rounded-xl bg-background/70"><div className="w-72 space-y-2 rounded-xl border bg-card p-4 text-caption"><p className="flex items-center gap-2 font-semibold"><Loader2 className="h-4 w-4 animate-spin" />{run.label}</p><Progress value={run.percent} /><Button size="sm" variant="ghost" onClick={stop}>그만두기</Button></div></div>}
        </div>
      </section>
      <aside className="w-[340px] shrink-0 space-y-3 overflow-y-auto border-l bg-card p-3" aria-label="조건과 결과">
        <h3 className="truncate text-label font-semibold">{row.name}</h3>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-micro text-muted-foreground">재질<select value={row.mat} onChange={(e) => setRow({ mat: e.target.value })} className={boxCls}>{MATERIAL_OPTIONS.map((m) => <option key={m.material} value={m.material}>{m.material}</option>)}</select></label>
          <label className="text-micro text-muted-foreground">금형에서 빼는 방향<select value={row.pull} disabled={!!run} onChange={(e) => setPull(row, e.target.value)} className={boxCls}>{Object.entries(PULLS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="text-micro text-muted-foreground">최소 구배<select value={draft} onChange={(e) => setCond({ draft: Number(e.target.value) })} className={boxCls}>{[0.5, 1, 1.5, 2, 3].map((v) => <option key={v} value={v}>{v}°</option>)}</select></label>
          <label className="text-micro text-muted-foreground">겉면 부식<select value={tex} onChange={(e) => setCond({ tex: Number(e.target.value) || null })} className={boxCls}>{TEXTURE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
        </div>
        <p className="text-micro text-muted-foreground">구배와 부식은 이 조립의 모든 사출 부품에 같이 씁니다.</p>
        {!row.matOk && <p className="flex items-center gap-2 rounded-lg bg-warning/10 px-2.5 py-2 text-caption"><span className="flex-1">재질 {row.mat} 은 이름으로 짐작한 값입니다.</span><button type="button" onClick={() => setRow({ mat: row.mat })} className="shrink-0 font-medium text-primary">맞음</button></p>}
        {hit && <>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg border p-2.5 text-caption">
            {[['빼는 방향', hit.record.pull_direction], ['기본 살 두께', `${hit.record.summary.nominal_wall_mm} mm`], ['무게', `${hit.record.summary.weight_g} g`], ['사출기', `${hit.record.summary.machine_ton}톤`], ['슬라이드', `${hit.record.summary.slide_count}개`], ['경사 밀핀', `${hit.record.summary.lifter_count}개`]].map(([l, v]) => <div key={l} className="flex justify-between gap-2"><dt className="text-muted-foreground">{l}</dt><dd className="tabular-nums">{v}</dd></div>)}
          </dl>
          <MoldIssueList items={hit.report.items} lang="ko" onShow={show} />
          <Button size="sm" variant="outline" className="w-full" onClick={copy}><Copy className="h-4 w-4" />수정 요청 문구 복사 (한국어, 중국어)</Button>
        </>}
        <Link to={`/prototypes/${project.id}/develop?step=cad&cad=realmold`} className="flex items-center gap-1 text-caption text-primary">금형 도면 초안은 금형 검토 화면에서<ExternalLink className="h-3.5 w-3.5" /></Link>
        <p className="text-micro text-muted-foreground">모양만 보고 하는 사전 검사입니다. 최종 판단은 금형 공장과 확인하세요.</p>
      </aside>
    </div>
  );
}
