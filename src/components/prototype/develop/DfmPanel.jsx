import React, { useMemo, useRef, useState } from 'react';
import { Factory, FileUp, Sparkles, Loader2, X, Check, PauseCircle, Ban, MapPin, Wand2, Copy, Download, Languages, AlertTriangle } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import { errorText } from '@/lib/prototypeApi';
import { applyEdit } from '@/lib/cad/cadEdit';
import { requestEdit } from '@/lib/cad/editApi';
import { addRound, setItem, setReply, roundStats, replyInput, replyText, roundCsv, DFM_STATUS, DFM_CAT_LABEL, DFM_SEV_LABEL } from '@/lib/cad/dfm';

const MAX_FILES = 5;
const TONE = { good: 'bg-success/15 text-success-text', warn: 'bg-warning/15 text-warning-text', bad: 'bg-destructive/10 text-destructive', muted: 'bg-secondary text-muted-foreground' };
const SEV_TONE = { HIGH: 'bad', MEDIUM: 'warn', LOW: 'muted' };

async function fileToUpload(file) {
  if (file.size > 8 * 1024 * 1024) throw new Error(`${file.name}: 8MB 이하만 올릴 수 있습니다`);
  if (file.type.startsWith('image/')) {
    const { imageInput } = await import('@/lib/quickCad');
    const im = await imageInput(file, 2200);
    return { name: im.name, type: im.type, data: im.data };
  }
  const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(new Error(`${file.name}: 읽지 못했습니다`)); r.readAsDataURL(file); });
  return { name: file.name, type: file.type || 'application/pdf', data };
}

// 공장 DFM 회신 반영: 금형 업체가 보낸 PDF·사진·위챗 메시지 → 항목별 요청 → 적용(말로 고치기)·보류·반영 안 함 → 중국어 회신서
export default function DfmPanel({ md, parts, onApply, capture, user, busy: outerBusy, title, onLocate }) {
  const [files, setFiles] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [roundId, setRoundId] = useState(null);
  const [notes, setNotes] = useState({});
  const fileRef = useRef(null);
  const by = user?.full_name || user?.email || '';
  const rounds = md.dfm || [];
  const round = rounds.find((r) => r.id === roundId) || rounds.at(-1) || null;
  const stats = useMemo(() => roundStats(round), [round]);
  const partName = (id) => parts.find((p) => p.id === id)?.name || id;

  const pick = (list) => setFiles((v) => [...v, ...[...list].filter((f) => /\.(pdf|png|jpe?g|webp)$/i.test(f.name))].slice(0, MAX_FILES));

  const analyze = async () => {
    setBusy('analyze'); setError('');
    try {
      const uploads = await Promise.all(files.map(fileToUpload));
      const res = (await base44.functions.invoke('quickCad', { action: 'dfm', text, uploads, mold_design: { template: md.template, params: md.params, program: md.program }, parts: parts.map((p) => ({ id: p.id, name: p.name, bbox: p.bbox })) })).data.dfm;
      if (!res.items.length) { setError('요청 항목을 찾지 못했습니다. 공장 메시지를 그대로 붙여 넣어 주세요'); setBusy(''); return; }
      const next = addRound(md, { ...res, sources: files.map((f) => f.name) }, { by });
      onApply(next);
      setRoundId(next.dfm.at(-1).id); setFiles([]); setText('');
      toast({ title: `공장 요청 ${res.items.length}건을 정리했습니다`, description: res.summary.slice(0, 120) });
    } catch (e) { setError(errorText(e)); }
    setBusy('');
  };

  // 적용: 말로 고치기로 설계를 바꾸고 수정 기록 번호를 항목에 남긴다
  const applyItem = async (it) => {
    setBusy(`item-${it.no}`); setError('');
    try {
      const pin = it.part_id && it.point ? { id: it.part_id, point: it.point, normal: [0, 0, 1] } : null;
      const res = await requestEdit({ md, instruction: it.instruction || it.proposal, pin, parts, viewImage: capture?.() || null });
      if (res.kind === 'none' && !res.std) throw new Error(res.question || res.error || '자동으로 고칠 수 없는 요청입니다');
      const edited = applyEdit(md, res, { request: `공장 DFM #${it.no}: ${it.title}`, by });
      const v = edited.history.at(-1).n;
      onApply(setItem(edited, round.id, it.no, { status: 'APPLIED', version: v, applied_summary: res.summary || '' }));
      toast({ title: `#${it.no} 반영 → v${v}`, description: res.summary || it.proposal });
    } catch (e) { setError(`#${it.no}: ${errorText(e)}`); }
    setBusy('');
  };
  const mark = (it, status) => onApply(setItem(md, round.id, it.no, { status, note: notes[it.no] ?? it.note ?? '', ...(status !== 'APPLIED' ? { version: it.status === 'APPLIED' ? it.version : null } : {}) }));

  const makeReply = async () => {
    setBusy('reply'); setError('');
    try {
      const res = (await base44.functions.invoke('quickCad', { action: 'dfm_reply', title, items: replyInput(round) })).data.reply;
      onApply(setReply(md, round.id, { ...res, at: new Date().toISOString() }));
    } catch (e) { setError(errorText(e)); }
    setBusy('');
  };
  const download = async (name, body, type) => { const { downloadBlob } = await import('@/lib/devkit/conceptExport'); downloadBlob(new Blob([body], { type }), name); };
  const disabled = !!busy || outerBusy;

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-1.5 text-body font-bold"><Factory className="h-4 w-4 text-primary" />공장 DFM 회신 반영</p>
        <span className="text-caption text-muted-foreground">금형 업체가 보낸 검토서·사진·위챗 메시지를 넣으면 항목별로 정리하고, 적용하면 설계와 수정 기록에 바로 반영합니다</span>
        {rounds.length > 1 && (
          <select value={round?.id || ''} onChange={(e) => setRoundId(e.target.value)} className="ml-auto h-8 rounded-md border bg-background px-2 text-caption" aria-label="회차">
            {rounds.map((r, i) => <option key={r.id} value={r.id}>{i + 1}차 · {String(r.at).slice(5, 10)} · {r.factory || '공장'} · {r.items.length}건</option>)}
          </select>
        )}
      </div>

      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-1.5">
            {files.map((f, i) => <span key={f.name + i} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-micro">{f.name}<button type="button" onClick={() => setFiles((v) => v.filter((_, k) => k !== i))} aria-label={`${f.name} 빼기`}><X className="h-3 w-3" /></button></span>)}
          </div>
          <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={disabled || files.length >= MAX_FILES}><FileUp className="h-4 w-4" />검토서·사진 (PDF·이미지, 최대 5개)</Button>
          <input ref={fileRef} type="file" multiple accept=".pdf,image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
        </div>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4000} placeholder="공장 메시지를 그대로 붙여 넣으세요 (중국어 그대로 괜찮습니다). 예: 上壳螺柱根部壁厚太厚，会缩水，建议改为1.6mm…" aria-label="공장 메시지" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={analyze} disabled={disabled || (!files.length && !text.trim())}>{busy === 'analyze' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{busy === 'analyze' ? 'AI 가 요청을 정리하는 중… (30초~1분)' : '요청 정리하기'}</Button>
        {error && <span className="flex items-center gap-1 text-caption text-destructive"><AlertTriangle className="h-3.5 w-3.5" />{error}</span>}
      </div>

      {round && (
        <div className="space-y-2 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2 text-caption">
            <b>{round.factory || '공장'} 회신</b>
            <span className="text-muted-foreground">{String(round.at).slice(0, 16).replace('T', ' ')}{round.by ? ` · ${round.by}` : ''}{round.sources?.length ? ` · ${round.sources.join(', ')}` : ''}</span>
            <span className={`rounded-full px-2 py-0.5 text-micro font-semibold ${TONE.good}`}>반영 {stats.APPLIED}</span>
            <span className={`rounded-full px-2 py-0.5 text-micro font-semibold ${TONE.warn}`}>보류 {stats.HOLD}</span>
            <span className={`rounded-full px-2 py-0.5 text-micro font-semibold ${TONE.bad}`}>반영 안 함 {stats.REJECTED}</span>
            <span className={`rounded-full px-2 py-0.5 text-micro font-semibold ${TONE.muted}`}>대기 {stats.OPEN}{stats.high ? ` (높음 ${stats.high})` : ''}</span>
          </div>
          {round.summary && <p className="text-caption text-muted-foreground">{round.summary}</p>}
          {round.items.map((it) => {
            const st = DFM_STATUS[it.status];
            return (
              <div key={it.no} className="space-y-1.5 rounded-lg border p-3">
                <div className="flex flex-wrap items-start gap-2">
                  <span className="mt-0.5 rounded bg-secondary px-1.5 font-mono text-micro">#{it.no}</span>
                  <span className={`mt-0.5 rounded px-1.5 py-0.5 text-micro font-bold ${TONE[SEV_TONE[it.severity]]}`}>{DFM_SEV_LABEL[it.severity]}</span>
                  <span className="mt-0.5 rounded border px-1.5 py-0.5 text-micro text-muted-foreground">{DFM_CAT_LABEL[it.category] || it.category}</span>
                  <p className="min-w-0 flex-1 text-label font-semibold">{it.title}</p>
                  <span className={`rounded-full px-2 py-0.5 text-micro font-semibold ${TONE[st.tone]}`}>{st.label}{it.version ? ` · v${it.version}` : ''}</span>
                </div>
                {it.original && <p className="rounded bg-muted px-2 py-1 text-caption text-muted-foreground">공장: {it.original}</p>}
                <p className="text-caption"><b>수정안:</b> {it.proposal || '-'}</p>
                {it.decision_needed && <p className="text-caption text-warning-text">결정할 것: {it.decision_needed}</p>}
                {it.applied_summary && <p className="text-caption text-success-text">반영 내용: {it.applied_summary}</p>}
                <div className="flex flex-wrap items-center gap-1.5">
                  {it.part_id && <Button size="sm" variant="ghost" className="h-7" onClick={() => onLocate?.(it)}><MapPin className="h-3.5 w-3.5" />{partName(it.part_id)}{it.location ? ` · ${it.location}` : ''}</Button>}
                  <span className="ml-auto flex flex-wrap items-center gap-1.5">
                    <Input value={notes[it.no] ?? it.note ?? ''} onChange={(e) => setNotes((m) => ({ ...m, [it.no]: e.target.value }))} placeholder="메모 (회신서에 들어갑니다)" className="h-7 w-52 text-caption" aria-label={`#${it.no} 메모`} />
                    {it.auto && it.status !== 'APPLIED' && <Button size="sm" className="h-7" onClick={() => applyItem(it)} disabled={disabled}>{busy === `item-${it.no}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}적용</Button>}
                    {!it.auto && it.status !== 'APPLIED' && <Button size="sm" variant="outline" className="h-7" onClick={() => mark(it, 'APPLIED')} disabled={disabled} title="설계 밖의 결정(금형비·재질 등)을 받아들였을 때"><Check className="h-3.5 w-3.5" />수락</Button>}
                    <Button size="sm" variant="outline" className="h-7" onClick={() => mark(it, 'HOLD')} disabled={disabled}><PauseCircle className="h-3.5 w-3.5" />보류</Button>
                    <Button size="sm" variant="outline" className="h-7" onClick={() => mark(it, 'REJECTED')} disabled={disabled}><Ban className="h-3.5 w-3.5" />반영 안 함</Button>
                  </span>
                </div>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <Button size="sm" onClick={makeReply} disabled={disabled}>{busy === 'reply' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Languages className="h-4 w-4" />}중국어 회신서 만들기</Button>
            <Button size="sm" variant="outline" onClick={() => download(`${title}-DFM-${String(round.at).slice(0, 10)}.csv`, roundCsv(round), 'text/csv')}><Download className="h-4 w-4" />기록표 (CSV)</Button>
            {stats.OPEN > 0 && <span className="text-micro text-muted-foreground">대기 {stats.OPEN}건은 회신서에 "보류"로 들어갑니다</span>}
          </div>
          {round.reply && (
            <div className="space-y-1.5">
              <Textarea readOnly value={replyText(round, { title })} rows={Math.min(16, 6 + round.items.length * 2)} className="font-mono text-caption" aria-label="중국어 회신서" />
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(replyText(round, { title })); toast({ title: '회신서를 복사했습니다', description: '위챗에 붙여 넣으세요' }); } catch { toast({ title: '복사하지 못했습니다', variant: 'destructive' }); } }}><Copy className="h-4 w-4" />복사 (위챗용)</Button>
                <Button size="sm" variant="outline" onClick={() => download(`${title}-DFM-回复-${String(round.at).slice(0, 10)}.txt`, replyText(round, { title }), 'text/plain;charset=utf-8')}><Download className="h-4 w-4" />텍스트로 받기</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
