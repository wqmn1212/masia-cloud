import React, { useState } from 'react';
import { CheckCircle2, CircleAlert, Download, FileText, Link2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { splitCall } from '@/lib/realMold/splitClient';
import { versionLabel } from '@/lib/realMold/productEdit';
import { moldPackagePdf } from '@/lib/realMold/moldPackagePdf';
import { errorText } from '@/lib/prototypeApi';

const save = (buf, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(buf instanceof Blob ? buf : new Blob([buf], { type: 'application/step' }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
};
const Link = ({ ok, children }) => (
  <p className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-caption ${ok ? 'bg-success/10 text-success-text' : 'bg-warning/10 text-warning-text'}`}>
    {ok ? <CheckCircle2 className="h-4 w-4" /> : <CircleAlert className="h-4 w-4" />}{children}
  </p>
);

// 4단계: 제품 버전 · 금형 설계 · 작동 검토가 같은 기준으로 이어졌는지 보여 주고, STEP · 요약 PDF 를 내보내고 묶어서 저장한다
export default function RealMoldExport({ projectTitle, file, partName, version, productBlob, split, sim, moldStamp, hasMold, packages, onPackage }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const vNo = version?.no || 0;
  const moldOk = !!split && (split.product_version || 0) === vNo;
  const simOk = !!sim && sim.mold_stamp === moldStamp && moldOk;
  const run = async (label, fn) => { setBusy(label); setError(''); try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(''); } };

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <p className="flex items-center gap-2 text-label font-semibold"><Link2 className="h-4 w-4 text-primary" />검토 패키지 내보내기</p>
      <div className="space-y-1.5">
        <Link ok>제품: {file.name} · {partName} · {versionLabel(version)}</Link>
        <Link ok={moldOk}>{!split ? '금형 설계가 아직 없습니다 (2단계)' : moldOk ? `금형 설계: 블록 ${split.block_mm?.join(' × ')}mm · ${split.at?.slice(0, 16).replace('T', ' ')}` : `금형 설계가 다른 제품 버전(v${split.product_version || 0} 기준)으로 만들어졌습니다. 2단계에서 다시 만드세요`}</Link>
        <Link ok={simOk}>{!sim ? '작동 검토 결과가 없습니다 (3단계)' : simOk ? `작동 검토: ${sim.passed ? '간섭 없음' : '간섭 있음'} · 형개량 ${sim.open_stroke}mm · 사이클 ${sim.total_s}초` : '금형이 바뀐 뒤의 작동 검토가 아닙니다. 3단계에서 다시 검사하세요'}</Link>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={!vNo || !productBlob || !!busy} onClick={() => save(productBlob, `${partName}_v${vNo}.step`)}><Download className="h-4 w-4" />수정 제품 STEP</Button>
        <Button variant="outline" disabled={!hasMold || !!busy} onClick={() => run('금형 STEP 만드는 중', async () => save(await splitCall('step'), `${partName}_mold_v${vNo}.step`))}><Download className="h-4 w-4" />금형 STEP (전체 조립)</Button>
        <Button variant="outline" disabled={!!busy} onClick={() => run('PDF 만드는 중', () => moldPackagePdf({ fileName: file.name, partName, version, split: moldOk ? split : null, sim: simOk ? sim : null, projectTitle }))}><FileText className="h-4 w-4" />검토 요약 PDF</Button>
        {busy && <span className="flex items-center gap-1 text-caption text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{busy}</span>}
      </div>
      {!hasMold && split && <p className="text-caption text-muted-foreground">금형 STEP 은 이 화면에서 2단계 코어 · 캐비티를 만든 뒤에 내려받을 수 있습니다 (형상이 브라우저 안에서 계산되므로).</p>}
      {error && <p className="text-caption text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2 border-t pt-3">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="패키지 메모 (예: 고객 1차 제안용)" className="h-9 min-w-[220px] flex-1 rounded-md border bg-background px-2 text-base md:text-label" />
        <Button disabled={!moldOk} onClick={() => { onPackage({ note: note.trim(), product_version: vNo, mold_stamp: moldStamp, sim_ok: simOk, sim_passed: simOk ? sim.passed : null }); setNote(''); }}>제품 버전 + 금형 설계 묶어 저장</Button>
      </div>
      {packages.map((p) => (
        <p key={p.no} className="text-caption text-muted-foreground">패키지 {p.no} · 제품 v{p.product_version} · 금형 {p.mold_stamp?.slice(0, 16).replace('T', ' ')} · {p.sim_ok ? (p.sim_passed ? '간섭 없음' : '간섭 있음') : '작동 검토 없음'}{p.note ? ` · ${p.note}` : ''} · {p.by} {p.at?.slice(0, 10)}</p>
      ))}
    </section>
  );
}