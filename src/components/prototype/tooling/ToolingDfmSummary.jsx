import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useProtoReviews } from '@/lib/prototypeApi';
import { fmtDate, REVIEW_VERDICT } from '@/lib/prototype';
import { DFM_SEV_LABEL, DFM_STATUS } from '@/lib/cad/dfm';

function Items({ items, empty }) {
  if (!items.length) return <p className="text-caption text-muted-foreground">{empty}</p>;
  const list = rows => <ul className="list-disc space-y-1 pl-5 text-label">{rows.map(({ id, text }) => <li key={id} className="whitespace-pre-wrap break-words">{text}</li>)}</ul>;
  return <>{list(items.slice(0, 4))}{items.length > 4 && <details className="text-label"><summary className="cursor-pointer text-primary">나머지 {items.length - 4}건 보기</summary>{list(items.slice(4))}</details>}</>;
}

export default function ToolingDfmSummary({ project, spec }) {
  const query = useProtoReviews(project.id);
  const relevant = (query.data || []).filter(r => r.areas?.includes('MOLD'));
  const version = spec?.drawing?.version_no;
  const review = (version ? relevant.find(r => r.version_no === version) : relevant.find(r => project.current_version_id && r.version_id === project.current_version_id)) || relevant[0];
  const stale = review && (version ? review.version_no !== version : project.current_version_id && review.version_id !== project.current_version_id);
  const findings = (review?.findings || []).filter(f => ['MOLD', 'CROSS'].includes(f.area) && (f.status === 'OPEN' || !f.status));
  const rounds = project.dev?.mold_design?.dfm || [];
  const dfmItems = [...rounds].reverse().flatMap((round, index) => (round.items || []).filter(i => ['OPEN','HOLD'].includes(i.status)).map(i => ({ id: `${round.id}-${i.no}`, text: `${rounds.length - index}차 · ${DFM_STATUS[i.status].label}${i.severity ? ` · ${DFM_SEV_LABEL[i.severity] || i.severity}` : ''} · ${i.title}${i.decision_needed ? ` — ${i.decision_needed}` : ''}` })));
  const unverified = [...new Set(review?.unverified || [])].filter(Boolean).map((text, id) => ({ id, text }));
  const geometry = project.dev?.mold_real?.summary;
  const root = `/prototypes/${project.id}`;
  const pending = query.isPending;
  const failed = query.isError;
  return <div className="grid gap-3 border-t pt-4 lg:grid-cols-2">
    <section className="space-y-2 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-label font-bold">DFM 검토 결과</h4><Link className="text-caption text-primary underline-offset-2 hover:underline" to={`${root}/review`}>설계 검토 열기</Link></div>
      {spec?.dfm && <div className="rounded-md bg-muted/50 p-2 text-label"><p className="font-semibold">제작 사양에 기록된 DFM 판정 · {spec.drawing?.name}{version ? ` · v${version}` : ''}</p><p className="whitespace-pre-wrap break-words">{spec.dfm}</p></div>}
      {pending ? <p role="status" className="text-caption">설계 검토 불러오는 중…</p> : failed ? <Button size="sm" variant="outline" onClick={() => query.refetch()}>검토 조회 실패 · 다시 시도</Button> : review ? <><div className="flex flex-wrap items-center gap-2 text-caption"><span className={`rounded-full px-2 py-0.5 font-semibold ${REVIEW_VERDICT[review.verdict]?.className || 'bg-muted'}`}>{REVIEW_VERDICT[review.verdict]?.label || '판정 미기록'}</span><span className="text-muted-foreground">설계 검토 참고 · {fmtDate(review.created_date)} · {review.version_no ? `v${review.version_no}` : '버전 미지정'}</span></div>{stale && <p className="text-caption text-warning-text">기준 설계와 다른 버전의 검토입니다. 현재 버전의 재검토가 필요합니다.</p>}<p className="whitespace-pre-wrap break-words text-label">{review.summary}</p></> : <p className="text-caption text-muted-foreground">저장된 사출·금형 설계 검토를 찾지 못했습니다.</p>}
      {geometry && <p className="text-caption text-muted-foreground"><Link className="text-primary underline-offset-2 hover:underline" to={`${root}/develop?step=cad&cad=realmold`}>저장된 STEP 형상 검토</Link> · {geometry.part_name} · 높음 {geometry.high ?? '—'} / 주의 {geometry.caution ?? '—'} · 실제 성형 검증 아님</p>}
      <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="text-label font-semibold">공장 DFM 대기·보류 ({dfmItems.length})</h5><Link className="text-caption text-primary underline-offset-2 hover:underline" to={`${root}/develop?step=cad&cad=mold`}>공장 회신 열기</Link></div>
      {rounds.at(-1)?.summary && <p className="whitespace-pre-wrap break-words text-caption text-muted-foreground">최근 회신: {rounds.at(-1).summary}</p>}
      <Items items={dfmItems} empty={rounds.length ? '저장된 회신에 대기·보류 항목이 없습니다.' : '저장된 공장 DFM 회신이 없습니다.'} />
    </section>
    <section className="space-y-2 rounded-lg border bg-card p-3">
      <h4 className="text-label font-bold">미검증·미해결 항목</h4>
      {pending || failed ? <p className="text-caption text-muted-foreground">{failed ? '설계 검토를 불러오지 못해 집계할 수 없습니다.' : '설계 검토 불러오는 중…'}</p> : !review ? <p className="text-caption text-warning-text">사출·금형 설계 검토가 없어 확인할 수 없습니다.</p> : <><h5 className="text-caption font-semibold text-warning-text">설계 검토에서 확인하지 못한 항목 ({unverified.length})</h5><Items items={unverified} empty="이 검토에 기록된 미검증 항목이 없습니다." /><h5 className="text-caption font-semibold text-warning-text">사출·금형 및 교차 검토 미해결 ({findings.length})</h5><Items items={findings.map((f, id) => ({ id, text: [f.title, f.location, f.detail].filter(Boolean).join(' · ') }))} empty="이 검토에 기록된 미해결 지적이 없습니다." /></>}
    </section>
  </div>;
}