import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { stages, sign, openFile } from '@/components/prototype/tooling/toolingApi';

const labels={start:'제작 시작',plan:'담당·일정 변경',dfm:'DFM·사양 확정',quote:'견적 등록',select:'공장 선정',approve:'내부 승인 검토',order:'실제 발주 확인',submit:'공장 증빙 제출',review:'공장 제출물 검토',handoff:'양산 인계 확정'};
export function ToolingFile({ file }) {
  const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
  if (!file) return null;
  return <span className="inline-flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" className="max-w-full whitespace-normal" disabled={busy} onClick={async()=>{setError('');setBusy(true);try{await openFile(()=>sign(file.file_uri));}catch{setError('첨부를 열 수 없습니다.');}finally{setBusy(false);}}}>{busy?'여는 중…':file.name}</Button>{error && <span role="alert" className="text-caption text-destructive">{error}</span>}</span>;
}
export default function ToolingHistory({ run }) {
  const history=run.history || [];
  const handoff=run.handoff;
  return <div className="space-y-4">
    {handoff && <section className="rounded-lg border bg-muted/40 p-4 space-y-2"><h4 className="font-semibold">확정된 양산 인계 자료</h4><p className="whitespace-pre-wrap text-body">{handoff.note}</p><ToolingFile file={handoff.file} />{[['금형 가공',handoff.build],['시사출·검사',handoff.trial]].map(([label,id])=>{ const row=history.find(e=>e.id===id); return row && <div key={id}><p className="text-label font-semibold">{label}{row.sample && ` · ${row.sample}`}</p><p className="text-caption whitespace-pre-wrap">{row.test || row.note}</p><ToolingFile file={row.file} /></div>; })}</section>}
    <details className="rounded-lg border p-4"><summary className="cursor-pointer font-semibold">변경·승인 이력 ({history.length})</summary><ol className="mt-2 divide-y">{[...history].reverse().map(e=><li key={e.id} className="space-y-1 py-2 text-label"><p className="font-medium">{stages[e.stage]} · {labels[e.action]}{e.decision && ` · ${e.decision==='pass'?'승인':'수정 요청'}`}</p><p className="text-caption text-muted-foreground">{new Date(e.at).toLocaleString('ko-KR')} · {e.by}</p>{e.note && <p className="whitespace-pre-wrap">{e.note}</p>}{e.sample && <p className="whitespace-pre-wrap">샘플 {e.sample} · {e.test}</p>}<ToolingFile file={e.file} /></li>)}</ol></details>
  </div>;
}