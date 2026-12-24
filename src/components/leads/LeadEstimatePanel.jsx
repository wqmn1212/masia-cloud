import React, { useEffect, useRef, useState } from 'react';
import { Box, Calculator, Copy, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { parseStepFile } from '@/lib/stepParser';
import { isStep, measuredParts, toViewerParts } from '@/lib/stepViewer';
import { storedFileUrl } from '@/lib/storedFile';

// 문의 가견적: 자동 초안을 담당자가 고치고 고객에게 보낼 글을 복사한다. 금액 계산은 서버(inquiryEstimate)가 한다.
// 공장 원가가 보이므로 대표·팀 관리자에게만 열린다 (서버가 403 이면 숨긴다).
const won = (n) => (n >= 10000 ? `${Math.round(n / 10000).toLocaleString('ko-KR')}만원` : `${Math.round(n).toLocaleString('ko-KR')}원`);
const span = (r) => (!r || !r.high ? '-' : r.low === r.high ? won(r.low) : `${won(r.low)} ~ ${won(r.high)}`);
const cny = (v) => (v == null ? '금액 없음' : `¥${v.toLocaleString('ko-KR', { maximumFractionDigits: v < 100 ? 2 : 0 })}`);
const SOURCE = { STEP: '도면에서 잼', AI: '크기 추정', STAFF: '직접 입력' };
const STATUS = { DRAFT: '자동 초안', CHECKED: '확인함' };
const errorOf = (e) => e?.response?.data?.error || e?.data?.error || e.message;
const call = async (body) => (await base44.functions.invoke('inquiryEstimate', body)).data;

export default function LeadEstimatePanel({ lead }) {
  const { toast } = useToast();
  const [state, setState] = useState('loading'); // loading | ready | hidden
  const [record, setRecord] = useState(null);
  const [form, setForm] = useState(null); // { parts, qtys(글), mold_margin, unit_margin }
  const [est, setEst] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const timer = useRef(null);
  const seq = useRef(0);
  const steps = (lead.attachments || []).filter((a) => a.url && isStep(a.name));

  const show = (e) => { setEst(e); setForm({ parts: e.parts, qtys: e.qtys.join(', '), mold_margin: e.mold_margin, unit_margin: e.unit_margin }); };
  const payload = (f) => ({ lead_id: lead.id, parts: f.parts, qtys: String(f.qtys).split(/[,\s/]+/).map(Number), mold_margin: f.mold_margin, unit_margin: f.unit_margin });
  const run = async (name, job) => {
    setBusy(name); setErr('');
    try { return await job(); } catch (e) { setErr(errorOf(e)); return null; } finally { setBusy(''); }
  };

  // 첨부 STEP 을 이 화면에서 읽어 크기와 부피를 잰다 (서버는 STEP 을 읽지 못한다)
  const readSteps = (parts) => run('step', async () => {
    const drawings = [];
    for (const a of steps) {
      const res = await fetch(await storedFileUrl(a.url));
      if (!res.ok) throw new Error(`${a.name} 을 내려받지 못했습니다`);
      const { parts: raw } = await parseStepFile(await res.arrayBuffer(), { deflection: 0.3, angular: 0.4 });
      drawings.push({ name: a.name, measured: measuredParts(toViewerParts(raw)) });
    }
    const d = await call({ action: 'calc', ...payload({ parts, qtys: form?.qtys || String(lead.quantity || '').replace(/[^\d]/g, ''), mold_margin: form?.mold_margin, unit_margin: form?.unit_margin }), drawings });
    show(d.estimate);
  });

  useEffect(() => {
    let live = true;
    call({ action: 'get', lead_id: lead.id }).then((d) => {
      if (!live) return;
      setRecord(d.record); setState('ready');
      if (d.estimate) show(d.estimate);
      if (d.record && d.record.status !== 'CHECKED' && steps.length && !d.record.parts?.some((p) => p.source === 'STEP')) readSteps(d.record.parts || []);
    }).catch((e) => { if (live) { if ((e?.response?.status || e?.status) === 403) setState('hidden'); else { setErr(errorOf(e)); setState('ready'); } } });
    return () => { live = false; clearTimeout(timer.current); };
  }, [lead.id]);

  if (state === 'hidden') return null;
  if (state === 'loading') return <div className="flex items-center gap-2 rounded-xl border p-4 text-caption text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />가견적을 불러오는 중</div>;

  // 값을 고치면 잠시 뒤 서버에서 다시 계산한다. 늦게 온 답은 버린다
  const change = (next) => {
    setForm(next); clearTimeout(timer.current);
    const n = ++seq.current;
    timer.current = setTimeout(() => call({ action: 'calc', ...payload(next) }).then((d) => { if (n === seq.current) { setEst(d.estimate); setErr(''); } }).catch((e) => setErr(errorOf(e))), 500);
  };
  const part = (i, patch) => change({ ...form, parts: form.parts.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
  const size = (i, k, v) => { const s = [...(form.parts[i].size || ['', '', ''])]; s[k] = v; part(i, { size: s, source: 'STAFF' }); };
  const draft = () => run('draft', async () => {
    const d = await call({ action: 'draft', lead_id: lead.id, force: true });
    if (d.skipped) { setErr('제조팀 구독 상담, 견적 검증, 실사·검수 문의는 가견적을 만들지 않습니다. 부품을 직접 넣어 계산할 수 있습니다.'); return; }
    setRecord(d.record); show(d.estimate);
    if (steps.length && !d.record.parts?.some((p) => p.source === 'STEP')) await readSteps(d.record.parts || []);
  });
  const save = () => run('save', async () => { clearTimeout(timer.current); seq.current += 1; const d = await call({ action: 'save', ...payload(form) }); setRecord(d.record); show(d.estimate); toast({ title: '가견적을 저장했습니다' }); });
  const copy = async () => { try { await navigator.clipboard.writeText(est.client_text); toast({ title: '고객에게 보낼 글을 복사했습니다' }); } catch { toast({ title: '복사하지 못했습니다. 아래 글을 직접 선택해 주세요.', variant: 'destructive' }); } };
  const add = () => change({ ...(form || { qtys: '1000, 3000, 5000' }), parts: [...(form?.parts || []), { name: '새 부품', process: 'MOLDED', material: 'ABS', qty: 1, size: null, weight_g: 0, source: 'STAFF' }] });
  const guessed = est?.lines.some((l) => l.source === 'AI' && l.unit_from === 'CALC');

  return (
    <div className="space-y-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Calculator className="h-4 w-4 text-primary" />
        <h3 className="text-body font-semibold">가견적</h3>
        {STATUS[record?.status] && <Badge variant="secondary">{STATUS[record.status]}{record.checked_by_name ? ` · ${record.checked_by_name}` : ''}</Badge>}
        <span className="text-caption text-muted-foreground">고객에게는 자동으로 가지 않습니다</span>
        <Button size="sm" variant="outline" className="ml-auto" disabled={!!busy} onClick={draft}>
          {busy === 'draft' ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" />}{record ? '초안 다시 만들기' : '초안 만들기'}
        </Button>
      </div>
      {busy === 'step' && <p className="flex items-center gap-2 text-caption text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />3D 도면에서 크기와 무게를 재는 중입니다</p>}
      {record && !form?.parts.length && record.reason && <p className="text-caption text-muted-foreground">계산하지 못했습니다. {record.reason}</p>}
      {err && <p className="text-caption text-destructive" role="alert">{err}</p>}

      {est && form?.parts.length > 0 && (
        <>
          <dl className="grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-2">
            <div><dt className="text-caption text-muted-foreground">고객 금형비</dt><dd className="text-body font-semibold">{span(est.client.mold)}</dd></div>
            <div><dt className="text-caption text-muted-foreground">고객 단가 (1개)</dt><dd className="text-body font-semibold">{span(est.client.unit)}</dd></div>
            <div className="text-caption text-muted-foreground sm:col-span-2">공장 원가 어림: 금형 {cny(est.factory.mold_cny)}, 단가 {cny(est.factory.unit_cny)} · 1위안 {est.cny_krw || '-'}원 ({est.rate_date || '환율 없음'})</div>
          </dl>
          {est.missing.length > 0 && <p className="text-caption text-warning-text">합계에 빠진 부품: {est.missing.join(', ')}. 크기와 무게 또는 공장 금액을 넣어 주세요.</p>}
          {guessed && <p className="text-caption text-warning-text">크기를 사진과 글로 어림한 부품이 있어 금액 폭이 넓습니다. 치수를 확인해 고치면 좁아집니다.</p>}

          <ul className="divide-y rounded-lg border">
            {form.parts.map((p, i) => {
              const l = est.lines[i];
              return (
                <li key={i} className="space-y-2 p-3">
                  <div className="flex items-center gap-2">
                    <Input aria-label="부품 이름" value={p.name} onChange={(e) => part(i, { name: e.target.value })} className="h-8 min-w-0 flex-1 text-caption font-medium" />
                    <select aria-label="종류" value={p.process === 'QUOTE' ? 'QUOTE' : p.material} onChange={(e) => part(i, e.target.value === 'QUOTE' ? { process: 'QUOTE', material: '' } : { process: 'MOLDED', material: e.target.value })} className="h-8 rounded-md border bg-background px-2 text-caption">
                      {est.materials.map((m) => <option key={m} value={m}>{m}</option>)}
                      <option value="QUOTE">공장 견적 필요</option>
                    </select>
                    <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={`${p.name} 빼기`} onClick={() => change({ ...form, parts: form.parts.filter((_, k) => k !== i) })}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {p.process !== 'QUOTE' && <Cell label="크기 (mm)" wide><div className="flex gap-1">{[0, 1, 2].map((k) => <Num key={k} label={`${['가로', '세로', '높이'][k]}`} value={p.size?.[k]} onChange={(v) => size(i, k, v)} />)}</div></Cell>}
                    {p.process !== 'QUOTE' && <Cell label="무게 (g)"><Num label="무게" value={p.weight_g} onChange={(v) => part(i, { weight_g: v, source: 'STAFF' })} /></Cell>}
                    <Cell label="제품당 개수"><Num label="제품당 개수" value={p.qty} onChange={(v) => part(i, { qty: v })} /></Cell>
                    {p.process !== 'QUOTE' && <Cell label="캐비티"><Num label="캐비티" value={p.cavity} placeholder="자동" onChange={(v) => part(i, { cavity: v })} /></Cell>}
                    <Cell label="공장 단가 (위안)"><Num label="공장 단가" value={p.unit_cny} placeholder={l?.unit != null ? `계산 ${l.unit.toFixed(2)}` : '넣어 주세요'} onChange={(v) => part(i, { unit_cny: v })} /></Cell>
                    <Cell label="공장 금형비 (위안)" className={p.process === 'QUOTE' ? '' : 'col-span-2 sm:col-span-1'}><Num label="공장 금형비" value={p.mold_cny} placeholder={p.process === 'QUOTE' ? '있으면' : l?.mold != null ? `계산 ${Math.round(l.mold).toLocaleString('ko-KR')}` : '넣어 주세요'} onChange={(v) => part(i, { mold_cny: v })} /></Cell>
                  </div>
                  <p className="text-micro text-muted-foreground">{[p.process !== 'QUOTE' && SOURCE[p.source], l?.shared_mold && '같은 재질 부품과 한 금형으로 계산', p.note !== SOURCE[p.source] && p.note].filter(Boolean).join(' · ')}</p>
                </li>
              );
            })}
          </ul>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Cell label="수량 (쉼표로 나눠 4개까지)" wide><Input aria-label="수량" value={form.qtys} onChange={(e) => change({ ...form, qtys: e.target.value })} className="h-8 text-caption" /></Cell>
            <Cell label="금형 마진 (%)"><Num label="금형 마진" value={form.mold_margin} onChange={(v) => change({ ...form, mold_margin: v })} /></Cell>
            <Cell label="단가 마진 (%)"><Num label="단가 마진" value={form.unit_margin} onChange={(v) => change({ ...form, unit_margin: v })} /></Cell>
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={add}><Plus className="mr-1 h-3.5 w-3.5" />부품 추가</Button>
        {steps.length > 0 && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => readSteps(form?.parts || [])}><Box className="mr-1 h-3.5 w-3.5" />3D 도면으로 다시 재기</Button>}
        {form?.parts.length > 0 && <Button size="sm" disabled={!!busy} onClick={save}>{busy === 'save' ? '저장 중' : '확인하고 저장'}</Button>}
      </div>

      {record?.questions?.length > 0 && <Notes title="고객에게 물어볼 것" items={record.questions} />}
      {record?.assumptions?.length > 0 && <Notes title="어림하며 둔 가정" items={record.assumptions} />}
      {est?.client_text && (
        <div>
          <div className="mb-1.5 flex items-center gap-2"><p className="text-caption font-semibold">고객에게 보낼 글</p><Button size="sm" variant="outline" className="ml-auto h-7" onClick={copy}><Copy className="mr-1 h-3.5 w-3.5" />복사</Button></div>
          <p className="whitespace-pre-wrap rounded-md bg-muted/40 p-3 text-caption leading-relaxed">{est.client_text}</p>
        </div>
      )}
    </div>
  );
}

const Cell = ({ label, wide, className = '', children }) => <div className={wide ? 'col-span-2' : className}><span className="text-micro text-muted-foreground">{label}</span>{children}</div>;
const Num = ({ label, value, onChange, placeholder }) => <Input type="number" inputMode="decimal" min={0} step="any" aria-label={label} placeholder={placeholder} value={value || value === 0 ? value : ''} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} className="h-8 min-w-0 px-2 text-caption" />;
const Notes = ({ title, items }) => <div><p className="text-caption font-semibold">{title}</p><ul className="mt-1 list-disc space-y-0.5 pl-4 text-caption text-muted-foreground">{items.map((q) => <li key={q}>{q}</li>)}</ul></div>;
