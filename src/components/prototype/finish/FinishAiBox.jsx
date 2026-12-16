import React, { useState } from 'react';
import { Sparkles, Loader2, AlertTriangle, HelpCircle, ListOrdered, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { errorText } from '@/lib/prototypeApi';
import { finishPlan } from '@/lib/finish/finishApi';

const EXAMPLES = [
  '손잡이 뒤 케이스는 무광 검정 소프트필, 앞 케이스는 유광 화이트로',
  '버튼만 로즈골드 진공증착으로 바꿔 줘',
  '선택한 부품을 반투명 유백으로, 앞면에 흰색 실크인쇄로 "R10" 로고 6mm',
  '외장 전체를 펄 화이트 도장으로 하고 뒤쪽에 레이저 각인 "MADE IN KOREA" 3mm',
];

// 말로 지시 → AI 가 부품별 변경으로 바꿔 바로 3D 에 입힌다
export default function FinishAiBox({ projectId, info, selected, recent, onPlan }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [last, setLast] = useState(null);

  const run = async () => {
    if (text.trim().length < 2) return;
    setBusy(true); setError('');
    try {
      const plan = await finishPlan({ project_id: projectId, text: text.trim(), parts: info, selected, recent });
      const changes = onPlan(text.trim(), plan);
      setLast({ ...plan, changes });
      setText('');
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  const name = (i) => info[i]?.name || `부품 ${i + 1}`;
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-primary" />
        <p className="text-label font-semibold">AI 에게 말로 바꾸기</p>
      </div>
      {selected.length > 0 && <p className="text-caption text-muted-foreground">고른 부품: {selected.map(name).join(', ')} — "이거·선택한 부품"이라고 하면 이 부품입니다</p>}
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="어느 부품을 어떤 후처리·색·인쇄로 바꿀지 적어 주세요" onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) run(); }} />
      <div className="flex flex-wrap gap-1">
        {EXAMPLES.map((x) => <button key={x} type="button" onClick={() => setText(x)} className="rounded-full border px-2 py-0.5 text-micro text-muted-foreground hover:bg-secondary">{x}</button>)}
      </div>
      <Button size="sm" onClick={run} disabled={busy || text.trim().length < 2}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}바로 적용</Button>
      {error && <p className="text-caption text-destructive">{error}</p>}
      {last && (
        <div className="space-y-2 rounded-lg bg-secondary/60 p-3 text-caption">
          {last.understanding && <p className="font-medium">{last.understanding}</p>}
          {last.changes.length > 0 ? (
            <ul className="space-y-1">{last.changes.map((c, k) => <li key={k} className="flex gap-1"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" /><span><b>{name(c.i)}</b> — {c.text}</span></li>)}</ul>
          ) : <p className="text-muted-foreground">바뀐 것이 없습니다.</p>}
          {last.process.length > 0 && (
            <div className="space-y-1">
              <p className="flex items-center gap-1 font-medium"><ListOrdered className="h-3.5 w-3.5" />공정 순서</p>
              <ol className="list-decimal space-y-0.5 pl-5">{last.process.map((p, k) => <li key={k}>{p.step}{p.parts?.length ? ` (${p.parts.map(name).join(', ')})` : ''}{p.note ? ` — ${p.note}` : ''}</li>)}</ol>
            </div>
          )}
          {last.warnings.map((w, k) => <p key={k} className="flex gap-1 text-warning"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</p>)}
          {last.questions.map((q, k) => <p key={k} className="flex gap-1 text-primary"><HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{q}</p>)}
        </div>
      )}
    </div>
  );
}
