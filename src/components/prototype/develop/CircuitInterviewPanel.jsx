import React, { useEffect, useState } from 'react';
import { MessagesSquare, Loader2, Sparkles, Check, RotateCcw, AlertTriangle, ChevronDown, ChevronUp, Rocket, CircuitBoard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { Card } from '@/components/prototype/develop/DevBits';
import { FEATURE_KINDS, MCUS } from '@/lib/devkit/features';
import { interviewContext, toQa, specPatch, specCounts, powerLabel } from '@/lib/devkit/circuitSpec';
import { circuitInterview, errorText } from '@/lib/prototypeApi';
import { offboardParts, mergeOffboard } from '@/lib/devkit/partPricing';
import { CostCard } from '@/components/prototype/develop/ProductionPanels';

const EXAMPLE = '얼굴 피부 관리용 핸디형 뷰티 디바이스. 버튼으로 전원·모드를 바꾸고, LED 로 모드를 표시하고, 진동 모터와 온열 기능이 있으며 충전식 배터리로 동작합니다.';

// 회로 질의 설계: 용도 → AI 질문 → 답 → 사양(기능·전원·MCU·기판 크기) → 기능 목록에 적용
// 질의 내용은 dev.interview 에 남겨 다시 열어도 이어서 볼 수 있다 (설정 저장 시 함께 저장)
export default function CircuitInterviewPanel({ project, concept, dev, change, user, onGo }) {
  const saved = dev.interview || {};
  const [open, setOpen] = useState(!(dev.features || []).length || !!saved.purpose);
  const [busy, setBusy] = useState('');
  const [purpose, setPurpose] = useState(saved.purpose || '');
  const questions = saved.questions || [];
  const answers = saved.answers || {};
  const spec = saved.spec || null;
  const setIv = (patch) => change((d) => ({ interview: { ...(d.interview || {}), ...patch } }));
  const setAnswer = (id, v) => setIv({ answers: { ...answers, [id]: v } });

  const ask = async () => {
    if (purpose.trim().length < 5) { toast({ title: '제품 용도를 한두 문장 이상 적어 주세요.' }); return; }
    setBusy('questions');
    try {
      const r = await circuitInterview({ action: 'questions', project_id: project.id, purpose: purpose.trim(), context: interviewContext(concept, dev) });
      setIv({ purpose: purpose.trim(), understanding: r.understanding, questions: r.questions, answers: {}, spec: null, applied_at: null });
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };
  const makeSpec = async () => {
    const qa = toQa(questions, answers);
    if (!qa.some((x) => x.answer)) { toast({ title: '질문에 하나 이상 답해 주세요. 모르는 것은 비워 두면 AI 가 가정합니다.' }); return; }
    setBusy('spec');
    try {
      const r = await circuitInterview({ action: 'spec', project_id: project.id, purpose: saved.purpose || purpose.trim(), qa, context: interviewContext(concept, dev) });
      setIv({ spec: r.spec, applied_at: null });
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };
  const apply = (mode) => {
    if (mode === 'replace' && (dev.features || []).length && !window.confirm(`지금 기능 ${dev.features.length}개를 질의 결과 ${spec.features.length}개로 바꿀까요?`)) return;
    change((d) => ({ ...specPatch(spec, d, mode), interview: { ...(d.interview || {}), applied_at: new Date().toISOString() } }));
    toast({ title: `기능 ${spec.features.length}개를 ${mode === 'replace' ? '목록에 넣었습니다' : '목록에 더했습니다'}`, description: '설정 저장을 누르면 회로도·부품표·아트웍에 반영됩니다.' });
  };
  // 전부 만들기: 기능 적용 → 회로·부품표·기판 만들기 → 기판 밖 부품을 추가 부품에 넣기 → 원가 (AI 부품 제안은 확인 후 넣는다)
  const [building, setBuilding] = useState(false);
  const buildAll = async () => {
    if ((dev.features || []).length && !window.confirm(`지금 기능 ${dev.features.length}개를 질의 결과 ${spec.features.length}개로 바꾸고 회로·부품표·원가를 새로 만들까요?`)) return;
    setBuilding(true);
    try {
      const [lib, ex] = await Promise.all([import('@/lib/hw/kicadLib.data.js'), import('@/lib/hw/exportHw.js')]);
      change((d) => {
        const patch = specPatch(spec, d, 'replace');
        const next = { ...d, ...patch };
        const pkg = ex.buildHwPackage(next, lib, { title: project.title, seed: project.id });
        return { ...patch, extra_parts: mergeOffboard(d.extra_parts || [], offboardParts(pkg.hw, patch.features)), interview: { ...(d.interview || {}), applied_at: new Date().toISOString(), built_at: new Date().toISOString() } };
      });
      toast({ title: '회로·부품표·원가를 만들었습니다', description: '설정 저장을 누르면 남습니다. 아래에서 추가 부품과 단가를 확인하세요.' });
    } catch (e) { toast({ title: `만들지 못했습니다: ${e.message || e}`, variant: 'destructive' }); }
    setBuilding(false);
  };
  const reset = () => { if (window.confirm('질의 내용을 지우고 처음부터 할까요? (기능 목록은 그대로입니다)')) { change({ interview: null }); setPurpose(''); } };
  const answeredN = questions.filter((q) => { const a = answers[q.id]; return Array.isArray(a) ? a.length : a != null && String(a).trim(); }).length;
  const counts = spec ? specCounts(spec) : null;

  return (
    <Card title="질의로 회로 설계하기" icon={MessagesSquare} tag={spec ? '사양 정리됨' : questions.length ? `답 ${answeredN}/${questions.length}` : 'AI'}
      actions={<>
        {(saved.purpose || spec) && <Button size="sm" variant="ghost" onClick={reset}><RotateCcw className="w-4 h-4" />처음부터</Button>}
        <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-label={open ? '접기' : '펼치기'}>{open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}</Button>
      </>}>
      {!open ? <p className="text-caption text-muted-foreground">제품 용도를 적으면 AI 가 회로 설계에 필요한 것을 묻고, 답을 기능 목록·전원·MCU·기판 크기로 정리합니다.</p> : (
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-label font-medium">① 어떤 제품인가요?</p>
            <Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} rows={3} maxLength={2000} placeholder={EXAMPLE} aria-label="제품 용도" />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={ask} disabled={!!busy}>{busy === 'questions' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}{questions.length ? '질문 다시 받기' : '질문 받기'}</Button>
              {!purpose && <Button size="sm" variant="outline" onClick={() => setPurpose(EXAMPLE)}>예시 넣기</Button>}
              <span className="text-micro text-muted-foreground">AI 는 앱이 검증한 회로 블록 안에서만 고르고, 만들 수 없는 요구는 따로 알려 줍니다.</span>
            </div>
          </div>

          {questions.length > 0 && (
            <div className="space-y-3">
              <p className="text-label font-medium">② 질문에 답해 주세요 <span className="font-normal text-muted-foreground">— 모르면 비워 두거나 '모름'을 고르세요</span></p>
              {saved.understanding && <p className="rounded-lg bg-secondary px-3 py-2 text-caption">{saved.understanding}</p>}
              <ol className="space-y-3">
                {questions.map((q, i) => (
                  <li key={q.id} className="rounded-lg border p-3 space-y-2">
                    <p className="text-label font-medium">{i + 1}. {q.question}</p>
                    {q.why && <p className="text-micro text-muted-foreground">{q.why}</p>}
                    <AnswerInput q={q} value={answers[q.id]} onChange={(v) => setAnswer(q.id, v)} />
                  </li>
                ))}
              </ol>
              <Button size="sm" onClick={makeSpec} disabled={!!busy}>{busy === 'spec' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}{spec ? '사양 다시 정리' : '사양 정리하기'}</Button>
            </div>
          )}

          {spec && (
            <div className="space-y-3 rounded-lg border p-4">
              <p className="text-label font-medium">③ 정리된 사양</p>
              {spec.summary && <p className="text-caption">{spec.summary}</p>}
              <dl className="grid gap-2 text-caption sm:grid-cols-2">
                <Row k="장치 이름" v={spec.device_name} />
                <Row k="전원" v={`${powerLabel(spec.power)}${spec.power.note ? ` — ${spec.power.note}` : ''}`} />
                <Row k="MCU" v={MCUS[spec.mcu]?.label || spec.mcu} />
                <Row k="기판 크기" v={spec.board_mm ? `${spec.board_mm[0]} × ${spec.board_mm[1]} mm` : '정하지 않음 (부품 면적에 맞춘 사각)'} />
              </dl>
              <div className="space-y-1">
                <p className="text-caption font-medium">회로로 만들 기능 {counts.features}개</p>
                <ul className="space-y-1">
                  {spec.features.map((f, i) => (
                    <li key={i} className="flex flex-wrap items-baseline gap-2 text-caption">
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-micro font-semibold text-primary">{FEATURE_KINDS[f.kind]?.label || f.kind}</span>
                      <span className="font-medium">{f.name}{f.power_w ? ` · ${f.power_w} W` : ''}</span>
                      {f.reason && <span className="text-muted-foreground">{f.reason}</span>}
                    </li>
                  ))}
                </ul>
              </div>
              {spec.unsupported.length > 0 && (
                <div className="space-y-1 rounded-lg border border-warning/40 bg-warning/10 p-3">
                  <p className="flex items-center gap-1 text-caption font-medium"><AlertTriangle className="w-4 h-4 text-warning" />자동으로 만들 수 없는 요구 {counts.unsupported}개 — 설계자가 따로 붙여야 합니다</p>
                  <ul className="space-y-1 text-caption">
                    {spec.unsupported.map((u, i) => <li key={i}><span className="font-medium">{u.need}</span>{u.reason ? ` — ${u.reason}` : ''}{u.suggestion && <span className="block text-muted-foreground">→ {u.suggestion}</span>}</li>)}
                  </ul>
                </div>
              )}
              {spec.assumptions.length > 0 && <Notes title="가정한 것" items={spec.assumptions} />}
              {spec.checks.length > 0 && <Notes title="꼭 확인할 것" items={spec.checks} />}
              <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                <Button size="sm" onClick={buildAll} disabled={building}>{building ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}전부 만들기 (회로·부품표·원가)</Button>
                <Button size="sm" variant="outline" onClick={() => apply('replace')}><Check className="w-4 h-4" />기능 목록에만 적용</Button>
                {(dev.features || []).length > 0 && <Button size="sm" variant="outline" onClick={() => apply('append')}>지금 목록에 더하기</Button>}
                {saved.applied_at && <span className="text-micro text-muted-foreground">적용함 · 설정 저장 후 회로도·아트웍 단계에서 확인하세요</span>}
              </div>
            </div>
          )}
          {saved.built_at && <BuildResult project={project} dev={dev} change={change} user={user} onGo={onGo} />}
        </div>
      )}
    </Card>
  );
}

// 전부 만들기 결과: 회로 요약 + 원가(부품 단가·추가 부품 포함)
function BuildResult({ project, dev, change, user, onGo }) {
  const [pkg, setPkg] = useState(null);
  useEffect(() => {
    let alive = true;
    Promise.all([import('@/lib/hw/kicadLib.data.js'), import('@/lib/hw/exportHw.js')]).then(([lib, ex]) => { if (alive) setPkg(ex.buildHwPackage(dev, lib, { title: project.title, seed: project.id })); }).catch(() => {});
    return () => { alive = false; };
  }, [JSON.stringify([dev.features, dev.mcu, dev.supply_v, dev.hw, dev.mold_design?.template])]);
  if (!pkg) return <p className="text-caption text-muted-foreground"><Loader2 className="inline w-4 h-4 animate-spin" /> 회로를 만드는 중…</p>;
  const b = pkg.boards[0];
  return (
    <div className="space-y-3" data-testid="build-result">
      <div className="rounded-lg border p-4 space-y-2">
        <p className="flex items-center gap-1.5 text-label font-medium"><CircuitBoard className="w-4 h-4 text-primary" />④ 만든 회로</p>
        <dl className="grid gap-2 text-caption sm:grid-cols-4">
          <Row k="회로 블록" v={`${pkg.hw.blocks.length}개`} />
          <Row k="부품" v={`${pkg.hw.comps.length}개 · 부품표 ${pkg.bom.length}줄`} />
          <Row k="기판" v={`${pkg.boards.map((x) => x.layout.size.join(' × ')).join(', ')} mm`} />
          <Row k="배치" v={`${Math.round(b.pcb.place.density * 100)} %${b.pcb.place.outside.length ? ` · 못 넣음 ${b.pcb.place.outside.length}` : ''}`} />
        </dl>
        <p className="text-micro text-muted-foreground">{pkg.hw.blocks.map((x) => x.name).join(' · ')}</p>
        {pkg.hw.notes.length > 0 && <ul className="list-disc pl-5 text-micro text-warning-text">{pkg.hw.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {onGo && <Button size="sm" variant="outline" onClick={() => onGo('circuit')}>회로도·아트웍 보기 (회로 단계)</Button>}
      </div>
      <CostCard project={project} dev={dev} change={change} user={user} />
    </div>
  );
}

function AnswerInput({ q, value, onChange }) {
  if (q.kind === 'choice') return (
    <div className="flex flex-wrap gap-2">
      {q.options.map((o) => <Button key={o} type="button" size="sm" variant={value === o ? 'default' : 'outline'} onClick={() => onChange(value === o ? '' : o)} aria-pressed={value === o}>{o}</Button>)}
    </div>
  );
  if (q.kind === 'multi') {
    const set = Array.isArray(value) ? value : [];
    return (
      <div className="flex flex-wrap gap-2">
        {q.options.map((o) => { const on = set.includes(o); return <Button key={o} type="button" size="sm" variant={on ? 'default' : 'outline'} onClick={() => onChange(on ? set.filter((x) => x !== o) : [...set, o])} aria-pressed={on}>{on && <Check className="w-3.5 h-3.5" />}{o}</Button>; })}
      </div>
    );
  }
  if (q.kind === 'number') return (
    <div className="flex items-center gap-2">
      <Input value={value || ''} onChange={(e) => onChange(e.target.value)} className="h-9 w-40 tabular-nums" inputMode="decimal" aria-label={q.question} />
      {q.unit && <span className="text-caption text-muted-foreground">{q.unit}</span>}
    </div>
  );
  return <Input value={value || ''} onChange={(e) => onChange(e.target.value)} maxLength={400} className="h-9" aria-label={q.question} />;
}

const Row = ({ k, v }) => (
  <div className="flex gap-2"><dt className="w-20 shrink-0 text-muted-foreground">{k}</dt><dd className="min-w-0 font-medium">{v}</dd></div>
);
const Notes = ({ title, items }) => (
  <div className="space-y-1">
    <p className="text-caption font-medium">{title}</p>
    <ul className="list-disc space-y-0.5 pl-5 text-caption text-muted-foreground">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
  </div>
);
