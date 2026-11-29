import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Mic, MicOff, Wand2, Loader2, Undo2, History, Package, Plus, Trash2, AlertTriangle, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { errorText } from '@/lib/prototypeApi';
import { applyEdit, restoreVersion, diffVersions, dirFromNormal } from '@/lib/cad/cadEdit';
import { STD_PARTS, STD_KEYS, STD_DIRS, cleanStd, stdSummary } from '@/lib/cad/stdParts';

const DIR_LABEL = { '-z': '위에서 아래로', z: '아래에서 위로', '-x': '오른쪽에서 왼쪽으로', x: '왼쪽에서 오른쪽으로', '-y': '뒤에서 앞으로', y: '앞에서 뒤로' };
const EXAMPLES = ['여기 구멍을 지름 12 로 키워 줘', '여기에 M3 나사 자리 4개 넣어 줘', '두께를 3 mm 줄이고 모서리를 더 둥글게', '바닥에 자석 Ø10 2개'];
const Speech = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
const STD_GROUPS = [...new Set(STD_KEYS.map((k) => STD_PARTS[k].group))];

// 말로 고치기: 3D 에 위치를 찍고(선택) 말·글로 요청 → AI 수정안을 바로 적용 · 기록 · 되돌리기 / 표준 부품 넣기
// seed: 다른 곳(금형 점검 '고치기')에서 넘겨 준 요청 문장 { text, t }
export default function CadEditPanel({ md, parts, pin, pinMode, setPinMode, clearPin, onApply, capture, user, busy: outerBusy, seed }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(null);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [showHist, setShowHist] = useState(false);
  const [stdKey, setStdKey] = useState('screw_m3x8');
  const [stdDir, setStdDir] = useState('-z');
  const rec = useRef(null);
  const by = user?.full_name || user?.email || '';
  const pinPart = pin ? parts.find((p) => p.id === pin.id) : null;
  useEffect(() => { if (pin?.normal) setStdDir(dirFromNormal(pin.normal)); }, [pin]);
  useEffect(() => () => rec.current?.abort?.(), []);
  const boxRef = useRef(null);
  useEffect(() => { if (seed?.text) { setText(seed.text); setError(''); boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, [seed]);

  const listen = () => {
    if (listening) { rec.current?.stop(); return; }
    const r = new Speech();
    r.lang = 'ko-KR'; r.interimResults = true; r.continuous = false;
    const base = text ? `${text.trim()} ` : '';
    r.onresult = (e) => setText(base + [...e.results].map((x) => x[0].transcript).join(''));
    r.onend = () => setListening(false);
    r.onerror = (e) => { setListening(false); if (e.error !== 'aborted') toast({ title: e.error === 'not-allowed' ? '마이크 사용을 허락해 주세요' : '음성을 알아듣지 못했습니다', variant: 'destructive' }); };
    rec.current = r; r.start(); setListening(true);
  };

  const ask = async () => {
    setBusy(true); setError(''); setLast(null);
    try {
      const view = capture?.() || null;
      const res = (await base44.functions.invoke('quickCad', {
        action: 'edit', instruction: text, view_image: view,
        mold_design: { template: md.template, params: md.params, program: md.program, std: md.std || [] },
        pin: pin ? { part_id: pin.id, part_name: pinPart?.name || pin.id, point: pin.point, normal: pin.normal } : null,
        parts: parts.map((p) => ({ id: p.id, name: p.name, bbox: p.bbox })),
      })).data.edit;
      if (res.kind === 'none' && !res.std) { setError(res.question || res.error || '바꿀 내용을 찾지 못했습니다'); setBusy(false); return; }
      const next = applyEdit(md, res, { request: text, by });
      onApply(next);
      setLast({ summary: res.summary, notes: res.notes, n: next.history.at(-1).n });
      setText('');
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  const undo = (n) => {
    const prev = (md.history || []).filter((h) => h.n < n).at(-1);
    if (!prev) return;
    onApply(restoreVersion(md, prev.n, { by }));
    setLast(null);
    toast({ title: `v${prev.n} 으로 되돌렸습니다` });
  };

  const std = useMemo(() => stdSummary(md.std || []), [md.std]);
  const addStd = () => {
    const at = pin?.point || [0, 0, 0];
    const list = cleanStd(md.std || []);
    const same = list.find((s) => s.std === stdKey && s.dir === stdDir);
    const nextList = same ? list.map((s) => (s === same ? { ...s, at: [...s.at, at] } : s)) : [...list, { id: `std_${Date.now().toString(36)}`, std: stdKey, at: [at], dir: stdDir }];
    try {
      onApply(applyEdit(md, { kind: 'none', std: nextList, summary: `${STD_PARTS[stdKey].label} 넣기` }, { request: `${STD_PARTS[stdKey].label} ${pin ? '찍은 곳에' : '원점에'} 넣기`, by }));
      if (!pin) toast({ title: '위치를 찍지 않아 원점(바닥 가운데)에 넣었습니다', description: '"위치 찍기"로 면을 누른 뒤 넣으면 그 자리에 들어갑니다' });
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
  };
  const removeStd = (id) => {
    const s = std.find((x) => x.id === id);
    onApply(applyEdit(md, { kind: 'none', std: cleanStd(md.std || []).filter((x) => x.id !== id), summary: `${s?.label || id} 빼기` }, { request: `${s?.label || id} 빼기`, by }));
  };

  const hist = [...(md.history || [])].reverse();
  const disabled = busy || outerBusy;
  return (
    <div ref={boxRef} className="space-y-3 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-1.5 text-label font-semibold"><Wand2 className="h-4 w-4 text-primary" />말로 고치기</p>
        <Button size="sm" variant={pinMode ? 'default' : 'outline'} onClick={() => setPinMode(!pinMode)} aria-pressed={pinMode}><MapPin className="h-4 w-4" />{pinMode ? '3D 에서 면을 누르세요' : '위치 찍기'}</Button>
        {pin && <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-micro text-primary">{pinPart?.name || pin.id} ({pin.point.map((v) => Math.round(v)).join(', ')}){<button type="button" onClick={clearPin} aria-label="찍은 위치 지우기"><X className="h-3 w-3" /></button>}</span>}
        {(md.history || []).length > 0 && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setShowHist((v) => !v)}><History className="h-4 w-4" />수정 기록 {md.history.length - 1}</Button>}
      </div>
      <div className="flex gap-2">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={800} placeholder={`예: ${EXAMPLES[0]}`} aria-label="고칠 내용" className="min-h-[60px]"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && text.trim() && !disabled) ask(); }} />
        <div className="flex shrink-0 flex-col gap-1.5">
          {Speech && <Button size="sm" variant={listening ? 'destructive' : 'outline'} onClick={listen} disabled={disabled} aria-label={listening ? '듣기 멈추기' : '말로 입력'}>{listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}</Button>}
          <Button size="sm" onClick={ask} disabled={disabled || !text.trim()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}고치기</Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">{EXAMPLES.map((ex) => <button key={ex} type="button" onClick={() => setText(ex)} className="rounded-full border px-2.5 py-0.5 text-micro text-muted-foreground hover:border-primary/50 hover:text-foreground">{ex}</button>)}</div>
      {busy && <p className="flex items-center gap-1.5 text-caption text-primary"><Loader2 className="h-3.5 w-3.5 animate-spin" />AI 가 지금 3D 화면{pin ? '과 찍은 위치' : ''}를 보고 고치는 중… (20~40초)</p>}
      {error && <p className="flex items-start gap-1.5 rounded-lg bg-destructive/5 px-3 py-2 text-caption text-destructive"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{error}</p>}
      {last && (
        <div className="space-y-1 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-caption">
          <div className="flex items-start gap-2"><p className="flex-1"><b>v{last.n} 적용:</b> {last.summary || '수정했습니다'}</p><Button size="sm" variant="ghost" className="h-7" onClick={() => undo(last.n)}><Undo2 className="h-3.5 w-3.5" />되돌리기</Button></div>
          {last.notes?.map((n) => <p key={n} className="text-warning-text">· {n}</p>)}
        </div>
      )}

      {showHist && (
        <div className="space-y-1.5 rounded-lg border p-2">
          <p className="text-micro text-muted-foreground">위가 최근입니다. 각 줄은 바로 앞 버전과 달라진 점입니다.</p>
          {hist.map((h, i) => {
            const prev = hist[i + 1];
            const d = prev ? diffVersions(prev, h) : [];
            return (
              <div key={h.n} className="flex items-start gap-2 rounded-md px-2 py-1.5 text-caption hover:bg-muted/50">
                <span className="mt-0.5 rounded bg-secondary px-1.5 font-mono text-micro">v{h.n}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{h.request || '-'}<span className="ml-1.5 text-micro font-normal text-muted-foreground">{String(h.at || '').slice(5, 16).replace('T', ' ')}{h.by ? ` · ${h.by}` : ''}</span></p>
                  {h.summary && <p className="text-muted-foreground">{h.summary}</p>}
                  {d.length > 0 && <p className="text-micro text-muted-foreground">{d.slice(0, 6).map((x) => x.text).join(' · ')}{d.length > 6 ? ` 외 ${d.length - 6}` : ''}</p>}
                </div>
                {i > 0 && <Button size="sm" variant="ghost" className="h-7 shrink-0" disabled={disabled} onClick={() => { onApply(restoreVersion(md, h.n, { by })); toast({ title: `v${h.n} 으로 되돌렸습니다` }); }}>이 버전으로</Button>}
              </div>
            );
          })}
        </div>
      )}

      <div className="space-y-2 border-t pt-3">
        <p className="flex items-center gap-1.5 text-label font-semibold"><Package className="h-4 w-4" />표준 부품 <span className="font-normal text-micro text-muted-foreground">나사·인서트·자석·베어링·USB-C·스위치·LED·전지 — 간섭 검사와 부품표에 같이 들어갑니다</span></p>
        <div className="flex flex-wrap items-center gap-2">
          <select value={stdKey} onChange={(e) => setStdKey(e.target.value)} className="h-8 min-w-[220px] rounded-md border bg-background px-2 text-caption" aria-label="표준 부품">
            {STD_GROUPS.map((g) => <optgroup key={g} label={g}>{STD_KEYS.filter((k) => STD_PARTS[k].group === g).map((k) => <option key={k} value={k}>{STD_PARTS[k].label}</option>)}</optgroup>)}
          </select>
          <select value={stdDir} onChange={(e) => setStdDir(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-caption" aria-label="끼우는 방향">
            {STD_DIRS.map((d) => <option key={d} value={d}>{DIR_LABEL[d]}</option>)}
          </select>
          <Button size="sm" variant="outline" onClick={addStd} disabled={disabled}><Plus className="h-4 w-4" />{pin ? '찍은 곳에 넣기' : '넣기'}</Button>
        </div>
        {std.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {std.map((s) => <span key={s.id} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-micro">{s.name} ×{s.count}<button type="button" onClick={() => removeStd(s.id)} disabled={disabled} aria-label={`${s.name} 빼기`}><Trash2 className="h-3 w-3 text-muted-foreground" /></button></span>)}
          </div>
        )}
      </div>
    </div>
  );
}
