import React, { useMemo, useState } from 'react';
import { FlaskConical, Play, Loader2, CheckCircle2, AlertTriangle, XCircle, MinusCircle, Eye, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, Field } from '@/components/prototype/develop/DevBits';
import { testContext, planTests, runAll, compactRun, TEST_KINDS, TARGET_DEFAULTS } from '@/lib/devkit/testRun';

const ICON = { pass: [CheckCircle2, 'text-success-text', '합격'], warn: [AlertTriangle, 'text-warning-text', '주의'], fail: [XCircle, 'text-destructive', '불합격'], skip: [MinusCircle, 'text-muted-foreground', '해당 없음'] };
const ORDER = { fail: 0, warn: 1, pass: 2, skip: 3 };
const when = (iso) => { try { return new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

/**
 * 시험 작동: 관절 움직임·넘어짐·버튼·안전 조건·연속 동작·배터리·약한 전원을 한 번에 돌려 합격·불합격을 낸다.
 * onShow({pose, marks}): 결과를 3D 로 보기, onFix(joint_id, patch): 고치기 제안 적용, onSave(run): 결과 저장 (보기 전용이면 없음)
 */
export default function TestRunPanel({ dev, parts, joints, simParams, mass, targets, onTargets, lastRun, onSave, onShow, onFix }) {
  const ctx = useMemo(() => testContext({ dev, parts, joints, simParams, mass, targets }), [dev, parts, joints, simParams, mass, targets]);
  const plan = useMemo(() => planTests(ctx), [ctx]);
  const [run, setRun] = useState(null);
  const [busy, setBusy] = useState(null); // {i, total}
  // 시험한 뒤 설계(기능·규칙·전원·관절·부품)를 바꾸면 '다시 시험' 안내
  const designKey = useMemo(() => JSON.stringify([ctx.dev.features, ctx.rules, ctx.power, joints, parts.length, mass, targets]), [ctx, joints, parts.length, mass, targets]);
  const [ranKey, setRanKey] = useState('');
  const stale = !!run && ranKey !== designKey;

  const start = async () => {
    setBusy({ i: 0, total: plan.length });
    setRun(null);
    const r = await runAll(ctx, { onProgress: (i, total) => setBusy({ i, total }), yieldMs: 30 });
    setRun(r); setBusy(null); setRanKey(designKey);
    onSave?.(compactRun(r));
  };
  const shown = run?.results || lastRun?.results || [];
  const summary = run?.summary || lastRun?.summary;
  const sorted = [...shown].sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9));

  return (
    <Card title="시험 작동" icon={FlaskConical} tag={summary ? (summary.fail ? `불합격 ${summary.fail}` : summary.warn ? `주의 ${summary.warn}` : '모두 합격') : `${plan.length}개 항목`}
      actions={<Button size="sm" onClick={start} disabled={!!busy || !plan.length}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}{busy ? `시험 중 ${busy.i}/${busy.total}` : run || lastRun ? '다시 시험' : '시험 작동 시작'}</Button>}>
      <p className="text-caption text-muted-foreground">3D 관절·기능·동작 규칙·전원으로 시험 항목을 자동으로 만들어 돌립니다. 기구(움직임 간섭·넘어짐)와 동작(버튼·안전 조건·1시간 연속·배터리·약한 전원)을 한 번에 확인합니다.</p>
      {!shown.length && !busy && (
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {plan.map((t) => <li key={t.id} className="rounded-lg bg-secondary px-3 py-2 text-caption"><span className="text-micro font-semibold text-primary">{TEST_KINDS[t.kind]?.label}</span><p className="truncate" title={t.name}>{t.name}</p></li>)}
          {!plan.length && <li className="text-caption text-muted-foreground">기능이나 3D 부품이 아직 없어 시험할 항목이 없습니다.</li>}
        </ul>
      )}
      {busy && <div className="h-1.5 rounded-full bg-muted" role="progressbar" aria-valuenow={busy.i} aria-valuemax={busy.total}><div className="h-1.5 rounded-full bg-primary transition-all" style={{ width: `${(busy.i / Math.max(1, busy.total)) * 100}%` }} /></div>}
      {summary && (
        <div className="flex flex-wrap items-center gap-2 text-caption">
          {['pass', 'warn', 'fail', 'skip'].filter((k) => summary[k]).map((k) => { const [Icon, cls, label] = ICON[k]; return <span key={k} className={`inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 font-medium ${cls}`}><Icon className="w-3.5 h-3.5" />{label} {summary[k]}</span>; })}
          {!run && lastRun?.at && <span className="text-micro text-muted-foreground">지난 시험 {when(lastRun.at)}{lastRun.by ? ` · ${lastRun.by}` : ''}</span>}
          {run && onSave && <span className="flex items-center gap-1 text-micro text-muted-foreground"><Save className="w-3 h-3" />결과를 저장했습니다</span>}
          {stale && <span className="text-micro text-warning-text">설계를 바꿨습니다 — 다시 시험하세요</span>}
        </div>
      )}
      {sorted.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {sorted.map((r) => {
            const [Icon, cls, label] = ICON[r.status] || ICON.skip;
            const canShow = onShow && (r.pose || r.joint || r.parts?.length);
            return (
              <li key={r.id} className="space-y-1 px-3 py-2.5">
                <div className="flex items-start gap-2">
                  <Icon className={`mt-0.5 w-4 h-4 shrink-0 ${cls}`} aria-label={label} />
                  <div className="min-w-0 flex-1">
                    <p className="text-micro font-semibold text-muted-foreground">{TEST_KINDS[r.kind]?.label}</p>
                    <p className="text-label font-medium">{r.name}</p>
                    <p className={`text-caption ${r.status === 'fail' ? 'text-destructive' : r.status === 'warn' ? 'text-warning-text' : 'text-muted-foreground'}`}>{r.value}</p>
                    {r.detail && <p className="text-micro text-muted-foreground">{r.detail}</p>}
                    {r.note && <p className="text-micro text-muted-foreground">{r.note}</p>}
                  </div>
                  {canShow && <Button size="sm" variant="ghost" onClick={() => onShow({ pose: r.pose || (r.joint && r.at != null ? { [r.joint]: r.at } : null), marks: r.parts || [] })} title="이 결과를 3D 로 보기"><Eye className="w-4 h-4" />3D</Button>}
                </div>
                {r.fixes?.length > 0 && onFix && (
                  <ul className="ml-6 space-y-1">
                    {r.fixes.map((f) => (
                      <li key={f.text} className="flex flex-wrap items-center gap-2 rounded-md bg-warning/10 px-2.5 py-1.5 text-caption text-warning-text">
                        <span className="flex-1 min-w-[10rem]">{f.text}</span>
                        {f.patch && <Button size="sm" variant="outline" onClick={() => onFix(r.joint, f.patch)}>적용</Button>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {onTargets && (
        <div className="grid gap-2 border-t pt-3 sm:grid-cols-3">
          <Field label="배터리 목표 (시간)"><Input type="number" min={0.1} step="0.5" value={targets?.battery_h ?? TARGET_DEFAULTS.battery_h} onChange={(e) => onTargets({ battery_h: Math.max(0.1, Number(e.target.value) || TARGET_DEFAULTS.battery_h) })} className="h-9 tabular-nums" /></Field>
          <Field label="연속 동작 (분)"><Input type="number" min={1} max={600} step="10" value={targets?.endurance_min ?? TARGET_DEFAULTS.endurance_min} onChange={(e) => onTargets({ endurance_min: Math.max(1, Math.min(600, Number(e.target.value) || TARGET_DEFAULTS.endurance_min)) })} className="h-9 tabular-nums" /></Field>
          <Field label="넘어짐 기준 (°)" hint="가전 안전 기준 10°"><Input type="number" min={1} max={45} step="1" value={targets?.tip_deg ?? TARGET_DEFAULTS.tip_deg} onChange={(e) => onTargets({ tip_deg: Math.max(1, Math.min(45, Number(e.target.value) || TARGET_DEFAULTS.tip_deg)) })} className="h-9 tabular-nums" /></Field>
        </div>
      )}
      <p className="text-micro text-muted-foreground">컨셉 부품(기본 도형)과 데이터시트 수준 근사로 계산한 설계 초기 점검입니다. 실물 시험·인증 시험을 대신하지 않습니다.</p>
    </Card>
  );
}
