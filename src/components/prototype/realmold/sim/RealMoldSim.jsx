import React, { useEffect, useMemo, useState } from 'react';
import { Clapperboard, Loader2, Save, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { partsBounds } from '@/lib/measure3d';
import { splitCall } from '@/lib/realMold/splitClient';
import { buildPhases, poseAt, offsetFor, needOpen } from '@/lib/realMold/motionPlan';
import { errorText } from '@/lib/prototypeApi';
import { simParts, zRange } from './simParts';
import MoldMotionCanvas from './MoldMotionCanvas';
import SimTimeline from './SimTimeline';
import SimCheckList from './SimCheckList';

const ASSUME = ['슬라이드는 형개 앞 40% 구간에 앵귤러 핀으로 후퇴한다고 봅니다', '이젝트는 핀 · 리프터가 같은 행정으로 함께 움직입니다', '간섭은 실제 솔리드를 옮겨 놓은 자리의 겹친 부피(0.5mm³ 초과)로 판정합니다'];
const UNVERIFIED = ['수지 흐름 · 웰드 · 에어 트랩 (유동 해석 아님)', '냉각 불균일 · 휨 변형', '가이드 핀 · 앵귤러 핀 · 로킹 블록 치수', '실제 사출기 형개 속도 · 이젝터 속도'];

// 3단계: 금형이 열리고 → 슬라이드가 빠지고 → 핀 · 리프터가 제품을 밀어내는 순서를 시간대로 재생하고, 간섭을 실제 솔리드로 검사한다
export default function RealMoldSim({ asm, cycle, saved, stale, onSave }) {
  const parts = useMemo(() => (asm ? simParts(asm) : null), [asm]);
  const plan = useMemo(() => buildPhases(cycle), [cycle]);
  const [pz, ptop] = useMemo(() => (asm ? [asm.parting_z, zRange(asm.meshes.product)[1]] : [0, 0]), [asm]);
  const productH = asm ? asm.product_mm[2] : 0;
  const need = asm ? needOpen({ productTop: ptop, partingZ: pz, productH, ejectStroke: asm.eject_stroke }) : 0;
  const [open, setOpen] = useState(saved?.open_stroke || 0);
  const openStroke = open || need;
  const bounds = useMemo(() => (parts ? partsBounds(parts.map((p) => (p.role.kind === 'cavity' ? { mesh: { positions: p.mesh.positions.map((v, i) => (i % 3 === 2 ? v + openStroke : v)) } } : p))) : null), [parts, openStroke]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [view, setView] = useState({ rotX: 0.2, rotY: 0.75, zoom: 1 });
  const [checks, setChecks] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { setChecks(null); }, [asm]);
  useEffect(() => {
    if (!playing) return undefined;
    let last = performance.now(), raf = 0, acc = 0;
    const step = (now) => {
      acc += ((now - last) / 1000) * speed; last = now;
      if (acc > 0.05) { const d = acc; acc = 0; setT((v) => (v + d >= plan.total ? 0 : v + d)); }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, plan.total]);

  if (!asm) return <div className="rounded-xl border bg-card p-8 text-center text-body text-muted-foreground">2단계에서 코어 · 캐비티와 슬라이드 · 이젝터 배치를 먼저 만들어 주세요. 작동 시뮬레이션은 그 결과로 돌립니다.</div>;

  const pose = poseAt(t, plan, openStroke);
  const ctx = { ejectStroke: asm.eject_stroke, takeDist: asm.block_mm[0] * 0.8 };
  const offsets = parts.map((p) => offsetFor(p.role, pose, ctx));
  const visible = parts.map((p) => !(p.role.kind === 'product' && !pose.product) && !(p.heat && pose.phase.key === 'fill' && pose.fill < 0.02));
  const openCheck = { key: 'open', label: `형개량 ${openStroke}mm (필요 ${need}mm 이상)`, ok: openStroke >= need, overlap_mm3: 0, note: '형개량이 모자라면 제품을 꺼낼 공간이 없습니다' };
  const allChecks = checks ? [openCheck, ...checks] : null;

  const run = async () => {
    setBusy('간섭 검사 준비'); setError('');
    try { setChecks((await splitCall('motion', { ejectStroke: asm.eject_stroke }, setBusy)).checks); } catch (e) { setError(errorText(e)); } finally { setBusy(''); }
  };
  const save = () => onSave({ open_stroke: openStroke, need_open: need, phases: plan.phases.map(({ key, label, dur }) => ({ key, label, dur })), total_s: plan.total, cycle_assumed: plan.assumed, checks: allChecks, passed: allChecks.every((c) => c.ok), assumptions: ASSUME, unverified: UNVERIFIED });

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <p className="flex items-center gap-2 text-label font-semibold"><Clapperboard className="h-4 w-4 text-primary" />금형 작동 시뮬레이션</p>
      {stale && <p className="rounded-lg bg-warning/10 px-3 py-2 text-caption text-warning-text">{stale}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-2">
          <MoldMotionCanvas parts={parts} bounds={bounds} offsets={offsets} visible={visible} heat={pose.heat} view={view} setView={setView} />
          <SimTimeline plan={plan} t={Math.min(t, plan.total)} setT={setT} playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} pose={pose} />
          {plan.assumed && <p className="text-caption text-warning-text">4차 사이클 계산이 없어 단계 시간은 대표값입니다. 2단계에서 게이트 · 냉각까지 만들면 계산값으로 바뀝니다.</p>}
        </div>
        <div className="space-y-3">
          <label className="block space-y-1 text-caption"><span className="font-medium">형개량 (mm) · 비우면 필요값 {need}</span><Input type="number" value={open || ''} placeholder={String(need)} onChange={(e) => setOpen(Number(e.target.value) || 0)} className="h-8" /></label>
          <p className="text-caption text-muted-foreground">이젝터 행정 {asm.eject_stroke}mm · 슬라이드 {asm.mechs.filter((m) => m.kind === 'slide').length}개 · 리프터 {asm.mechs.filter((m) => m.kind === 'lifter').length}개 · 사이클 {plan.total}초</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={run} disabled={!!busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}{busy || '간섭 검사'}</Button>
            {allChecks && <Button variant="outline" onClick={save}><Save className="h-4 w-4" />검토 결과 저장</Button>}
          </div>
          {error && <p className="text-caption text-destructive">{error}</p>}
          <SimCheckList checks={allChecks || saved?.checks} />
          {!allChecks && saved?.checks && <p className="text-micro text-muted-foreground">저장된 결과 ({saved.at?.slice(0, 16).replace('T', ' ')} · {saved.by})</p>}
        </div>
      </div>
      <div className="grid gap-3 text-caption sm:grid-cols-2">
        <div><p className="font-semibold">가정</p>{ASSUME.map((a) => <p key={a} className="text-muted-foreground">· {a}</p>)}</div>
        <div><p className="font-semibold">검증하지 않은 것</p>{UNVERIFIED.map((a) => <p key={a} className="text-muted-foreground">· {a}</p>)}</div>
      </div>
      <p className="text-micro text-muted-foreground">정격값 · 대표 물성으로 계산한 AI 근사 시뮬레이션이며 실제 물리 검증이 아닙니다. 색은 제품 온도 느낌(충전 · 보압 뜨거움 → 냉각)을 나타낼 뿐 유동 · 온도 해석 결과가 아닙니다. 최종 판단은 금형 업체 확인과 시사출로 합니다.</p>
    </section>
  );
}