import React, { useEffect, useRef, useState } from 'react';
import { createRun, tick, press, setSwitch, setValue, setClock, display } from '@/lib/behavior/engine';
import BehaviorOutputs from '@/components/prototype/behavior/BehaviorOutputs';
import BehaviorInputs from '@/components/prototype/behavior/BehaviorInputs';
import BehaviorTimeBar from '@/components/prototype/behavior/BehaviorTimeBar';
import BehaviorScenarios from '@/components/prototype/behavior/BehaviorScenarios';

const LOG_TONE = { input: 'text-primary', none: 'text-warning-text', rule: '' };

// spec 하나를 돌리는 화면: 무대 + 상태 + 입력 + 시간 + 시나리오 + 동작 기록
export default function BehaviorRunner({ spec }) {
  const runRef = useRef(null);
  if (!runRef.current) runRef.current = createRun(spec);
  const run = runRef.current;
  const [, setFrame] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeedState] = useState(1);
  const speedRef = useRef(1);
  const scRef = useRef(null);
  const setSpeed = (x) => { speedRef.current = x; setSpeedState(x); };
  const redraw = () => setFrame((f) => f + 1);

  // 루프·타이머 콜백은 예전 화면의 값을 붙잡으므로 항상 지금 실행(runRef.current)을 쓴다
  const execStep = (st) => {
    const r = runRef.current;
    if (st.action === 'input') { const i = spec.inputs.find((x) => x.id === st.input); if (i) press(r, i, st.gesture); }
    else if (st.action === 'set') setValue(r, st.var, st.value);
    else if (st.action === 'clock') setClock(r, st.time);
  };
  // 시나리오가 있으면 대기 시간을 나눠 단계를 실행하며 진행한다
  const advance = (sec) => {
    let left = sec;
    const sc = scRef.current;
    const r = runRef.current;
    while (sc && !sc.done && left > 0) {
      if (sc.wait > left) { tick(r, left); sc.wait -= left; return; }
      tick(r, sc.wait); left -= sc.wait;
      const st = sc.steps[sc.idx];
      execStep(st);
      sc.caption = st.caption;
      if (st.speed) setSpeed(st.speed);
      sc.idx += 1;
      if (sc.idx >= sc.steps.length) sc.done = true; else sc.wait = sc.steps[sc.idx].wait_sec;
    }
    if (left > 0) tick(r, left);
  };

  useEffect(() => {
    let raf; let last = performance.now(); let drawn = 0;
    const loop = (now) => {
      const dt = Math.min((now - last) / 1000, 0.25);
      last = now;
      if (playing) advance(dt * speedRef.current);
      if (now - drawn > 66) { drawn = now; redraw(); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const reset = (start) => { runRef.current = createRun(spec, start ? { start } : {}); scRef.current = null; redraw(); };
  const startScenario = (s) => {
    runRef.current = createRun(spec, s.start_time ? { start: s.start_time } : {});
    scRef.current = { ...s, idx: 0, wait: s.steps[0].wait_sec, caption: '', done: false };
    setPlaying(true); redraw();
  };
  const shown = spec.vars.filter((v) => v.show);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-3 min-w-0">
          <BehaviorOutputs run={run} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {shown.map((v) => (
              <div key={v.id} className="rounded-lg border bg-card px-3 py-2">
                <p className="text-micro text-muted-foreground">{v.label}</p>
                <p className="text-label font-semibold tabular-nums">{display(run, v.id)}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-4 min-w-0">
          <BehaviorInputs spec={spec} run={run} onPress={(i, g) => { press(runRef.current, i, g); redraw(); }} onSwitch={(i, v) => { setSwitch(runRef.current, i, v); redraw(); }} />
          <BehaviorScenarios scenarios={spec.scenarios} active={scRef.current} onStart={startScenario} onStop={() => { scRef.current = null; redraw(); }} />
        </div>
      </div>
      <BehaviorTimeBar run={run} speed={speed} setSpeed={setSpeed} playing={playing} setPlaying={setPlaying}
        onSkip={(sec) => { advance(sec); redraw(); }} onSetClock={(t, d) => { setClock(run, t, d); redraw(); }} onReset={() => reset()} />
      <div className="h-40 overflow-auto rounded-lg bg-muted/50 px-3 py-2 text-caption">
        {run.log.length ? run.log.map((l, i) => (
          <p key={run.log.length - i} className={LOG_TONE[l.kind]}><span className="mr-2 text-muted-foreground tabular-nums">{l.clock || `${Math.floor(l.t)}초`}</span>{l.text}</p>
        )) : <p className="text-muted-foreground">버튼을 누르거나 시나리오를 실행하면 동작 기록이 쌓입니다.</p>}
      </div>
    </div>
  );
}