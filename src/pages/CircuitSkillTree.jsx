import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircuitBoard, CheckCircle2, Circle, Play, ArrowLeft, RotateCcw } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { LAYERS, LEVELS, levelParts, loadProgress, saveProgress, nextLevel } from '@/lib/circuit/skillTree';

/** 단계 진행 링: 층마다 한 조각, 끝낸 비율만큼 진하게 */
function ProgressRing({ done }) {
  const R = 70, W = 16, C = 2 * Math.PI * R, GAP = 4;
  let start = 0;
  const arcs = LAYERS.map((layer) => {
    const lv = LEVELS.filter((l) => l.layer === layer.key);
    const len = (lv.length / LEVELS.length) * C;
    const fin = lv.filter((l) => done.has(l.key)).length / lv.length;
    const a = { layer, start, len: Math.max(len - GAP, 1), fin };
    start += len;
    return a;
  });
  return (
    <svg viewBox="0 0 180 180" className="h-44 w-44" role="img" aria-label={`20단계 중 ${done.size}단계 완료`}>
      <g transform="rotate(-90 90 90)">
        {arcs.map(({ layer, start: s, len, fin }) => (
          <g key={layer.key}>
            <circle cx="90" cy="90" r={R} fill="none" stroke={layer.color} strokeOpacity="0.18" strokeWidth={W} strokeDasharray={`${len} ${C}`} strokeDashoffset={-s} />
            {fin > 0 && <circle cx="90" cy="90" r={R} fill="none" stroke={layer.color} strokeWidth={W} strokeDasharray={`${len * fin} ${C}`} strokeDashoffset={-s} />}
          </g>
        ))}
      </g>
      <text x="90" y="86" textAnchor="middle" className="fill-foreground" style={{ fontSize: 34, fontWeight: 700 }}>{done.size}</text>
      <text x="90" y="110" textAnchor="middle" className="fill-muted-foreground" style={{ fontSize: 13 }}>/ 20 단계</text>
    </svg>
  );
}

export default function CircuitSkillTree() {
  const { user } = useAuth();
  const uid = user?.id || user?.email || '';
  const [done, setDone] = useState(() => loadProgress(uid));
  useEffect(() => { setDone(loadProgress(uid)); }, [uid]);

  const toggle = (key) => {
    const next = new Set(done);
    if (next.has(key)) next.delete(key); else next.add(key);
    setDone(next);
    saveProgress(uid, next);
  };
  const resetAll = () => { if (window.confirm('완료 표시를 모두 지울까요?')) { const e = new Set(); setDone(e); saveProgress(uid, e); } };

  const next = nextLevel(done);
  const parts = useMemo(() => Object.fromEntries(LEVELS.map((l) => [l.key, levelParts(l)])), []);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/circuit-lab" className="inline-flex items-center gap-1 text-caption text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" />회로 시뮬레이터</Link>
          <div className="mt-1 flex items-center gap-2 text-primary"><CircuitBoard className="h-5 w-5" /><h1 className="text-title font-semibold text-foreground">회로설계 스킬 트리</h1></div>
          <p className="mt-1 text-label text-muted-foreground">LED 하나 켜기에서 시작해 스스로 깜빡이는 발진기까지, 20단계를 시뮬레이터에서 직접 돌려 보며 익힙니다.</p>
        </div>
        {next && (
          <Button asChild size="sm"><Link to={`/circuit-lab?example=${next.key}`}><Play className="h-4 w-4" />다음 단계: LV{next.lv} {next.name}</Link></Button>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
        <ol className="relative space-y-6 lg:order-1">
          {LAYERS.map((layer) => {
            const levels = LEVELS.filter((l) => l.layer === layer.key);
            return (
              <li key={layer.key}>
                <div className="mb-2 flex items-baseline gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: layer.color }} />
                  <h2 className="text-label font-semibold">{layer.name}</h2>
                  <span className="text-caption text-muted-foreground">LV{levels[0].lv}{levels.length > 1 ? `–${levels[levels.length - 1].lv}` : ''} · {layer.note}</span>
                </div>
                <ol className="grid gap-3 sm:grid-cols-2">
                  {levels.map((l) => {
                    const fin = done.has(l.key);
                    const isNext = next?.key === l.key;
                    return (
                      <li key={l.key} className={`flex flex-col rounded-xl border bg-card p-3 ${isNext ? 'ring-2 ring-primary' : ''}`}>
                        <div className="flex items-start gap-2">
                          <span className="rounded-md px-1.5 py-0.5 text-caption font-semibold text-white" style={{ background: layer.color }}>LV{l.lv}</span>
                          <div className="min-w-0 flex-1">
                            <p className="text-label font-semibold leading-tight">{l.name}</p>
                            <p className="mt-0.5 text-caption text-muted-foreground">{l.learn}</p>
                          </div>
                          <button type="button" onClick={() => toggle(l.key)} className="shrink-0 text-muted-foreground hover:text-foreground" aria-pressed={fin} aria-label={fin ? `LV${l.lv} 완료 취소` : `LV${l.lv} 완료로 표시`}>
                            {fin ? <CheckCircle2 className="h-5 w-5 text-success" /> : <Circle className="h-5 w-5" />}
                          </button>
                        </div>
                        <dl className="mt-2 space-y-1 text-caption">
                          <div className="flex gap-2"><dt className="w-14 shrink-0 text-muted-foreground">해볼 것</dt><dd>{l.task}</dd></div>
                          <div className="flex gap-2"><dt className="w-14 shrink-0 text-muted-foreground">제품에서</dt><dd>{l.use}</dd></div>
                        </dl>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {parts[l.key].map((p) => <span key={p} className="rounded bg-muted px-1.5 py-0.5 text-caption text-muted-foreground">{p}</span>)}
                        </div>
                        <div className="mt-auto pt-3">
                          <Button asChild variant={isNext ? 'default' : 'outline'} size="sm" className="w-full"><Link to={`/circuit-lab?example=${l.key}`}><Play className="h-4 w-4" />회로 열기</Link></Button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </li>
            );
          })}
        </ol>

        <aside className="space-y-3 lg:sticky lg:top-4 lg:order-2 lg:self-start">
          <div className="flex flex-col items-center rounded-xl border bg-card p-4">
            <ProgressRing done={done} />
            <p className="mt-1 text-label font-semibold">{done.size === LEVELS.length ? '20단계를 모두 마쳤습니다' : next ? `다음: LV${next.lv} ${next.name}` : ''}</p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <p className="mb-2 text-label font-semibold">단계 묶음</p>
            <ul className="space-y-2">
              {LAYERS.map((layer) => {
                const lv = LEVELS.filter((l) => l.layer === layer.key);
                const n = lv.filter((l) => done.has(l.key)).length;
                return (
                  <li key={layer.key} className="flex items-center gap-2 text-caption">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: layer.color }} />
                    <span className="flex-1">{layer.name}</span>
                    <span className="tabular-nums text-muted-foreground">{n}/{lv.length}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-caption text-muted-foreground">완료 표시는 이 브라우저에만 저장됩니다.</p>
            {done.size > 0 && <Button variant="ghost" size="sm" className="mt-1 px-0 text-muted-foreground" onClick={resetAll}><RotateCcw className="h-3.5 w-3.5" />완료 표시 모두 지우기</Button>}
          </div>
        </aside>
      </div>
    </div>
  );
}
