import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BatteryMedium, CheckCircle2, ChevronDown, CircuitBoard, ExternalLink, Info, Loader2, Plug, RotateCcw, SlidersHorizontal, Thermometer, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { ItemSetup, OutSetup, PowerSetup, Row, Seg } from '@/components/assembly/RunSetup';
import { alikeParts, ROLES } from '@/lib/assembly/elec';
import { fitList, withChildren } from '@/lib/assembly/model';
import { allOn, ampText, createRun, daysOf, glowOf, heatOf, heatRgb, lifeOf, limitOf, liveIssues, planOf, press, shellsOf, solve, spanText, step, tempOf, voltText } from '@/lib/assembly/live';
import { circuitNote, circuitOf } from '@/lib/assembly/liveCircuit';
import { withElec, withOut, withRun } from '@/lib/assembly/liveEdit';
import { ease, newOverlaps, posedItems, posesOf, turnedBy } from '@/lib/assembly/motion';
import { boltAxis } from '@/lib/assembly/seat';
import { mul } from '@/lib/assembly/math';
import { actorName, errorText } from '@/lib/prototypeApi';

const SPEEDS = [[1, '실제 속도'], [60, '1초에 1분'], [600, '1초에 10분']];
const ICON = { bad: ['text-destructive', AlertTriangle], warn: ['text-warning-text', AlertTriangle], info: ['text-muted-foreground', Info] };

/** 누르고 있는 동안 눌리는 단추 (손가락, 마우스, 스페이스) */
function Hold({ label, sub, on, down, onPress, k }) {
  const up = () => onPress(false);
  return (
    <button type="button" aria-pressed={on} onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); onPress(true); }} onPointerUp={up} onPointerCancel={up} onBlur={up} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if ([' ', 'Enter'].includes(e.key)) { e.preventDefault(); if (!e.repeat) onPress(true); } }} onKeyUp={(e) => { if ([' ', 'Enter'].includes(e.key)) up(); }}
      className={`flex min-h-12 min-w-0 touch-none select-none items-center gap-2 rounded-lg border px-3 py-2 text-left ${on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-secondary'} ${down ? 'translate-y-px shadow-inner' : 'shadow-sm'}`}>
      <span className="min-w-0 flex-1"><span className="block truncate text-label font-semibold">{label}</span><span className={`block truncate text-micro ${on ? '' : 'text-muted-foreground'}`}>{sub}</span></span>
      {k && <kbd className={`rounded border px-1 text-micro ${on ? 'border-primary-foreground/50' : 'text-muted-foreground'}`}>{k}</kbd>}
    </button>
  );
}
/** 지금 하는 일을 한 줄로 */
function doing(o, d, off) {
  if (!o.ready) return '값이 있어야 켤 수 있음';
  if (off) return '전압이 모자라 꺼짐';
  if (!d?.on) return '꺼짐';
  if (o.role === 'led') return `밝기 ${Math.round(d.light * 100)}% · 하나에 ${ampText(d.one)}`;
  if (o.role === 'motor') return d.stuck ? '전압이 모자라 돌지 못함' : `빠르기 ${Math.round(d.speed * 100)}%${o.rpm ? ` · ${Math.round((o.rpm * d.speed) / 100) * 100} rpm` : ''} · ${ampText(d.i)}`;
  if (o.role === 'heater') return `열 ${Math.round(d.w * 10) / 10} W · ${ampText(d.i)}`;
  return `켜짐 · ${ampText(d.i)}`;
}

// 작동: 조립한 제품을 켜 본다. 3D 의 버튼이나 오른쪽 단추를 누르면 LED 가 켜지고 모터가 돈다. 조립 자리는 바꾸지 않는다
export default function RunRoom({ api, asm, store, boxes, around, apply, panel, wide, hooks, sel, onSel, editable, project, user, onView, onClose }) {
  const plan = useMemo(() => planOf(asm, boxes), [asm, boxes]), sim = useRef(null), open = useRef({}), want = useRef({}), P = useRef({}), qc = useQueryClient();
  if (!sim.current) sim.current = createRun(plan);
  const [, draw] = useState(0), [fast, setFast] = useState(1), [heat, setHeat] = useState(false), [glass, setGlass] = useState(null), [more, setMore] = useState(null), [sweep, setSweep] = useState(null), [sent, setSent] = useState(null), [asked, setAsked] = useState(false);
  const item = asm.items.find((i) => i.id === sel) || null, shells = useMemo(() => shellsOf(plan, boxes), [plan, boxes]), through = glass ?? shells.length > 0;
  const bboxOf = (i) => store.of(i.src)?.bbox || null;
  P.current = { plan, asm, boxes, fast, heat, bboxOf };

  // 전원을 바꾸면 처음부터 다시 켠다
  const srcKey = JSON.stringify([plan.src?.id, plan.src?.kind, plan.src?.v, plan.src?.cap]), first = useRef(srcKey);
  const restart = (soc = 100) => { sim.current = createRun(P.current.plan, { soc }); draw((n) => n + 1); };
  useEffect(() => { if (first.current !== srcKey) { first.current = srcKey; restart(); } }, [srcKey]);

  // ── 시간 보내기. 보이는 것이 달라질 때만 3D 를 다시 그린다
  useEffect(() => {
    let raf = 0, last = performance.now(), shown = 0, sig = '';
    const tick = (t) => {
      raf = requestAnimationFrame(tick);
      const dt = (t - last) / 1000;
      if (dt < 0.03) return;
      last = t;
      const { plan: p, asm: a, boxes: b, fast: f, heat: h, bboxOf: bb } = P.current, s = sim.current;
      step(p, s, Math.min(dt, 0.1), { fast: f, boxes: b });
      for (const [id, to] of Object.entries(want.current)) { const now = open.current[id] || 0; if (now !== to) open.current[id] = ease(now, to, dt); }
      const glow = new Map(), near = new Set(), sink = {}, turn = {}, warm = new Map();
      for (const o of p.outs) {
        const d = s.sol.outs[o.id];
        if (o.role === 'motor') for (const id of o.items) if (s.w[o.id] > 0.01 && turnedBy(a, id).size) turn[id] = s.turn[o.id];
        if (!d?.on) continue;
        if (o.role === 'led') { if (d.light > 0.01) for (const id of o.items) glow.set(id, { rgb: glowOf(o), k: d.light }); } else if (o.role === 'heater') { for (const id of o.items) glow.set(id, { rgb: [255, 90, 30], k: Math.min(0.5, d.light * 0.4) }); } else if (o.role !== 'module') for (const id of o.items) near.add(id);
      }
      for (const w of p.sws) if (s.press[w.id] || (w.latch && s.latch[w.id])) {
        const it = a.items.find((i) => i.id === (w.cap || w.id)), sw = a.items.find((i) => i.id === w.id);
        near.add(it.id); sink[it.id] = mul(sw.on || [0, 0, 1], -0.5);
      }
      if (h) for (const i of a.items) if (b.get(i.id)) warm.set(i.id, `rgb(${heatRgb(p.info.get(i.id).role === 'none' && !s.rise.items[i.id] ? p.amb + (shellIds.current.has(i.id) ? s.rise.surf : s.rise.air) : tempOf(p, s, i.id)).join()})`);
      const now = JSON.stringify([[...glow].map(([i, g]) => [i, Math.round(g.k * 25), g.rgb]), [...near], sink, turn, open.current, [...warm]]);
      if (now !== sig || api.current !== P.current.scene) { sig = now; P.current.scene = api.current; api.current?.setLive({ pose: posesOf(a, { open: open.current, turn, sink }, bb), glow, near, ...(h ? { heat: warm } : {}) }); }
      if (t - shown > 200) { shown = t; draw((n) => n + 1); }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); api.current?.setLive(null); };
  }, []);
  const shellIds = useRef(new Set()); shellIds.current = new Set(shells);

  // ── 누르기: 3D 의 버튼(또는 버튼 머리), 오른쪽 단추, 숫자 키
  const push = (id, down) => { const w = P.current.plan.sws.find((x) => x.id === id || x.cap === id); if (w) { press(P.current.plan, sim.current, w.id, down); draw((n) => n + 1); } };
  const swing = (id, to, now) => { want.current = { ...want.current, [id]: to }; if (now) open.current = { ...open.current, [id]: to }; draw((n) => n + 1); };
  hooks.press = push;
  hooks.pick = (id) => { onSel(id); const m = id && plan.moves.find((x) => withChildren(asm.items, x.item).has(id)); if (m) swing(m.id, (want.current[m.id] || 0) > 0.5 ? 0 : 1); };
  const pressable = useMemo(() => new Set(plan.sws.flatMap((w) => [w.id, w.cap]).filter(Boolean)), [plan]);
  useEffect(() => { onView({ press: pressable, ghosts: through ? shells : [] }); }, [pressable, through, shells]);
  useEffect(() => {
    const at = (e) => (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName) || e.ctrlKey || e.metaKey || e.altKey ? null : P.current.plan.sws[Number(e.key) - 1]);
    const dn = (e) => { const w = !e.repeat && at(e); if (w) push(w.id, true); }, up = (e) => { const w = at(e); if (w) push(w.id, false); }, off = () => P.current.plan.sws.forEach((w) => push(w.id, false));
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up); window.addEventListener('blur', off);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); window.removeEventListener('blur', off); };
  }, []);

  // ── 켜 보지 않아도 알 수 있는 것
  const issues = useMemo(() => liveIssues(plan, boxes), [plan, boxes]), bad = issues.filter((i) => i.level === 'bad').length;
  const ahead = useMemo(() => {
    if (!plan.src?.ok || !plan.outs.some((o) => o.ready)) return null;
    const on = allOn(plan), sol = solve(plan, { lv: on, soc: 100 }), h = heatOf(plan, sol, boxes);
    return { life: lifeOf(plan, on), days: daysOf(plan), heat: h, hot: Object.entries(h.items).map(([id, t]) => ({ id, at: plan.amb + h.air + t.own + t.base })).sort((a, b) => b.at - a.at).slice(0, 4) };
  }, [plan, boxes]);
  const caps = new Set(plan.sws.map((w) => w.cap)), unsure = asm.items.filter((i) => plan.info.get(i.id).guess && !caps.has(i.id)), nameOf = (id) => asm.items.find((i) => i.id === id)?.name || '';
  const fix = (f) => apply((a) => (f.run ? withRun(a, f.run) : withOut(a, plan, f.out, f.set)));

  /** 움직이는 부품을 조금씩 옮기며 새로 겹치는 곳을 찾는다 */
  const onSweep = async (m) => {
    setSweep({ busy: true, item: m.item });
    try {
      const mine = withChildren(asm.items, m.item), list = (k) => fitList(posedItems(asm, { open: { [m.id]: k } }, bboxOf), { pins: store.hasPins }, boltAxis), rest = await store.check(list(0), {}), hits = new Map();
      for (const k of [0.1, 0.25, 0.5, 0.75, 1]) {
        const now = await store.check(list(k), {});
        if (!now || !rest) throw new Error('다른 검사가 시작되어 멈췄습니다. 다시 눌러 주세요.');
        for (const o of newOverlaps(rest, now)) { const key = [o.a, o.b].sort().join(); if (mine.has(o.a) !== mine.has(o.b) && !hits.has(key)) hits.set(key, { key, text: `${Math.round(k * Math.abs(m.to))}${m.kind === 'swing' ? '° 열 때' : ' mm 밀 때'} ${nameOf(o.a)} ↔ ${nameOf(o.b)} ${o.depth.toFixed(1)} mm 걸림` }); }
      }
      setSweep({ item: m.item, hits: [...hits.values()] });
    } catch (e) { setSweep({ item: m.item, error: errorText(e), hits: [] }); }
  };
  const sendCircuit = async () => {
    setSent({ busy: true });
    try {
      const c = circuitOf(plan), rec = await base44.entities.CircuitDesign.create({
        tenant_id: project.tenant_id || user.tenant_id, title: `${project.title} 작동 회로`.slice(0, 80), project_id: project.id, project_title: project.title, description: circuitNote(plan, c.cut),
        circuit: { version: 1, parts: c.parts, dt: c.dt }, part_count: c.parts.filter((p) => p.type !== 'wire').length, created_by_name: actorName(user), updated_by_name: actorName(user),
      });
      qc.invalidateQueries({ queryKey: ['circuitDesigns'] }); setSent({ id: rec.id });
    } catch (e) { setSent(null); toast({ title: '회로도를 만들지 못했습니다', description: errorText(e), variant: 'destructive' }); }
  };

  const s = sim.current, src = plan.src, batt = src?.kind === 'battery', temps = Object.keys(s.rise.items).map((id) => [id, tempOf(plan, s, id)]).sort((a, b) => b[1] - a[1]), always = plan.outs.filter((o) => !o.sw);
  const body = (
    <div data-run-panel="">
      <div className="flex items-start gap-2 border-b px-3 py-2.5">
        <div className="min-w-0 flex-1"><p className="text-label font-semibold">작동 보기 <span className="rounded-full bg-secondary px-1.5 py-0.5 text-micro font-normal text-muted-foreground">어림 계산</span></p><p className="hidden text-micro text-muted-foreground md:block">실물 시험을 대신하지 않습니다.</p></div>
        <Button size="sm" variant="outline" onClick={onClose}><X className="h-3.5 w-3.5" />그만 보기</Button>
      </div>

      {editable && unsure.length > 0 && !asked && (
        <Row title="이 부품이 맞나요?" right={<button type="button" className="text-micro text-muted-foreground" onClick={() => setAsked(true)}>나중에</button>}>
          <ul className="space-y-1.5">{[...new Map(unsure.map((i) => [alikeParts(unsure, i).map((x) => x.id).join(), i])).entries()].slice(0, 5).map(([ids, i]) => { const n = ids.split(','), g = plan.info.get(i.id).guess; return (
            <li key={i.id} className="flex items-center gap-1.5 text-caption"><button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => onSel(i.id)}>{i.name}{n.length > 1 ? ` 외 ${n.length - 1}개` : ''} → <b>{ROLES[g].label}</b></button>
              <button type="button" className="shrink-0 rounded border px-1.5 py-0.5 text-micro text-primary" onClick={() => { apply((a) => withElec(a, n, { role: g })); onSel(i.id); }}>맞아요</button><button type="button" className="shrink-0 rounded border px-1.5 py-0.5 text-micro" onClick={() => apply((a) => withElec(a, n, { role: 'none' }))}>아니에요</button></li>); })}</ul>
        </Row>
      )}

      {plan.outs.length ? <>
      <Row title="누르기" right={<Button size="sm" variant="ghost" className="h-6 px-1.5 text-micro" onClick={() => restart()}><RotateCcw className="h-3 w-3" />처음부터</Button>}>
        {s.dead && <p role="alert" className="rounded-md bg-destructive/10 px-2 py-1.5 text-caption text-destructive">배터리가 다 닳아 꺼졌습니다. 처음부터를 누르면 다시 가득 채웁니다.</p>}
        <div className="grid gap-1.5">
          {plan.sws.map((w, k) => { const mine = plan.outs.filter((o) => o.sw === w.id); return <Hold key={w.id} k={editable && k < 9 ? k + 1 : null} label={w.name} down={!!s.press[w.id]} on={mine.some((o) => s.sol.outs[o.id]?.on)} sub={mine.length ? mine.map((o) => o.name).join(', ') : '켜는 것이 없음'} onPress={(d) => push(w.id, d)} />; })}
          {!plan.sws.length && <p className="text-caption text-muted-foreground">버튼이 없어 전원을 이으면 모두 켜진 것으로 봅니다.</p>}
        </div>
        <Seg label="시간 빠르기" value={fast} options={SPEEDS} onChange={setFast} />
      </Row>

      <Row title="지금">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[['전압', src?.ok ? voltText(s.sol.v) : '없음'], ['전류', src?.ok ? ampText(s.sol.i) : '없음'], [batt ? '남은 배터리' : '전력', batt ? `${s.soc < 10 ? s.soc.toFixed(1) : Math.round(s.soc)}%` : `${Math.round(s.sol.v * s.sol.i * 100) / 100} W`]].map(([l, v]) => <div key={l} className="rounded-md bg-secondary/60 px-1 py-1.5"><p className="text-micro text-muted-foreground">{l}</p><p className="text-label font-semibold tabular-nums">{v}</p></div>)}
        </div>
        {batt && <div className="h-1.5 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`남은 배터리 ${Math.round(s.soc)}%`}><div className={`h-full ${s.soc < 20 ? 'bg-destructive' : 'bg-success'}`} style={{ width: `${s.soc}%` }} /></div>}
        <p className="text-micro tabular-nums text-muted-foreground">켠 지 {spanText(s.t / 3600)}{s.peak.i > s.sol.i * 1.2 && s.peak.i > 0.001 ? ` · 가장 컸던 전류 ${ampText(s.peak.i)}` : ''}</p>
      </Row>
      </> : (
        <Row title="켜 볼 부품이 아직 없습니다">
          <ol className="list-decimal space-y-1 pl-4 text-caption text-muted-foreground"><li>{wide ? '그만 보기를 누르고 부품함에서 LED, 모터, 배터리, 스위치를 끌어다 놓습니다.' : '그만 보기를 누르고 부품 넣기에서 LED, 모터, 배터리, 스위치를 고릅니다.'}</li><li>{wide ? '올린 STEP 에 이미 들어 있으면, 그 부품을 누르고 무엇을 하는 부품인지 고릅니다.' : '올린 STEP 에 이미 들어 있으면, 컴퓨터에서 그 부품이 무엇을 하는지 먼저 고릅니다.'}</li><li>여기로 돌아와 버튼을 누르면 켜집니다.</li></ol>
          {plan.srcs.length > 0 && <p className="text-caption">전원 {plan.srcs.map((x) => x.name).join(', ')}{plan.sws.length ? ` · 버튼 ${plan.sws.length}개` : ''}는 준비되어 있습니다.</p>}
        </Row>
      )}
      {editable && item && <ItemSetup key={item.id} asm={asm} plan={plan} item={item} apply={apply} around={around} sweep={sweep} onSweep={onSweep} open={open.current} onOpen={swing} />}
      {(plan.outs.length > 0 || plan.moves.length > 0) && <Row title={plan.outs.length ? '켜지는 것' : '움직이는 것'}>
        <ul className="space-y-1.5">{plan.outs.map((o) => { const d = s.sol.outs[o.id], on = !!d?.on; return (
          <li key={o.id} className="rounded-lg border">
            <div className="flex items-center gap-2 px-2.5 py-1.5">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full border ${on ? '' : 'bg-secondary'}`} style={on ? { background: o.role === 'led' ? `rgb(${glowOf(o).join()})` : 'hsl(var(--primary))' } : undefined} />
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onSel(o.items[0])}><span className="block truncate text-caption font-medium">{o.name}</span><span className={`block truncate text-micro tabular-nums ${o.ready ? 'text-muted-foreground' : 'text-destructive'}`}>{doing(o, d, s.off.has(o.id))}{always.includes(o) && on ? ' · 늘 켜짐' : ''}</span></button>
              {editable && <button type="button" aria-label={`${o.name} 켜는 방법`} aria-expanded={more === o.id} onClick={() => setMore(more === o.id ? null : o.id)} className={`flex h-7 w-7 shrink-0 items-center justify-center rounded ${more === o.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary'}`}><SlidersHorizontal className="h-3.5 w-3.5" /></button>}
            </div>
            {editable && more === o.id && <OutSetup plan={plan} out={o} apply={apply} />}
          </li>); })}</ul>
        {plan.moves.map((m) => <div key={m.id} className="flex items-center gap-2 text-caption"><span className="min-w-0 flex-1 truncate">{nameOf(m.item)}</span><button type="button" className="shrink-0 rounded border px-2 py-1 text-micro" onClick={() => swing(m.id, (want.current[m.id] || 0) > 0.5 ? 0 : 1)}>{(want.current[m.id] || 0) > 0.5 ? (m.kind === 'swing' ? '닫기' : '되돌리기') : m.kind === 'swing' ? '열기' : '밀기'}</button></div>)}
      </Row>}

      {editable && !item && <p className="border-b px-3 py-3 text-caption text-muted-foreground">부품을 누르면 전기값과 움직임을 정할 수 있습니다.</p>}
      {editable && plan.outs.length > 0 && <PowerSetup asm={asm} plan={plan} apply={apply} />}

      {ahead && (
        <Row title="배터리와 온도">
          {batt && ahead.life && <dl className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-caption"><dt className="flex items-center gap-1 text-muted-foreground"><BatteryMedium className="h-3.5 w-3.5" />모두 켠 채로</dt><dd className="font-semibold tabular-nums">{spanText(ahead.life.h)}</dd><dt className="pl-[18px] text-muted-foreground">하루 {plan.use}분씩 쓰면</dt><dd className="font-semibold tabular-nums">{spanText(ahead.days.days * 24)}</dd><dt className="pl-[18px] text-muted-foreground">켜지 않고 두면</dt><dd className="font-semibold tabular-nums">{spanText(ahead.days.rest * 24)}</dd></dl>}
          {!batt && <p className="flex items-center gap-1 text-caption text-muted-foreground"><Plug className="h-3.5 w-3.5" />전원을 꽂아 쓰므로 배터리 시간은 없습니다.</p>}
          {!!ahead.hot.length && <table className="w-full text-caption"><thead><tr className="text-micro text-muted-foreground"><th className="text-left font-normal">뜨거운 순서</th><th className="text-right font-normal">지금</th><th className="text-right font-normal">오래 켜면</th></tr></thead>
            <tbody>{ahead.hot.map(({ id, at }) => <tr key={id}><td className="max-w-0 truncate pr-1"><button type="button" className="max-w-full truncate" onClick={() => onSel(id)}>{nameOf(id)}</button></td><td className="whitespace-nowrap text-right tabular-nums">{Math.round(tempOf(plan, s, id))} °C</td><td className={`whitespace-nowrap pl-2 text-right font-semibold tabular-nums ${limitOf(plan, id) && at > limitOf(plan, id) ? 'text-destructive' : ''}`}>{Math.round(at)} °C</td></tr>)}
              {ahead.heat.shut && <tr><td className="text-muted-foreground">케이스 겉</td><td className="text-right tabular-nums">{Math.round(plan.amb + s.rise.surf)} °C</td><td className="pl-2 text-right font-semibold tabular-nums">{Math.round(plan.amb + ahead.heat.surf)} °C</td></tr>}</tbody></table>}
        </Row>
      )}
      {editable && plan.src?.ok && plan.outs.some((o) => o.ready) && <div className="border-b px-3 py-3">{sent?.id ? <a href={`/circuit-lab?id=${sent.id}&project=${project.id}`} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 rounded-md border py-2 text-caption text-primary"><ExternalLink className="h-3.5 w-3.5" />만든 회로도 열기</a> : <Button size="sm" variant="outline" className="w-full" disabled={sent?.busy} onClick={sendCircuit}>{sent?.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CircuitBoard className="h-4 w-4" />}회로도로 만들어 자세히 보기</Button>}</div>}
      {plan.outs.length > 0 && <Issues issues={issues} bad={bad} stick={wide} editable={editable} onSel={onSel} onFix={fix} />}
    </div>
  );
  return (
    <>
      <div className="absolute right-2 top-14 z-10 flex gap-1 md:right-3 md:top-3 rounded-lg border bg-card/95 p-1 shadow-sm" data-studio-panel="" role="toolbar" aria-label="작동 보기 도구">
        <button type="button" aria-pressed={heat} onClick={() => setHeat(!heat)} className={`flex h-8 items-center gap-1 rounded-md px-2 text-caption ${heat ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'}`}><Thermometer className="h-4 w-4" />온도 색</button>
        {shells.length > 0 && <button type="button" aria-pressed={through} onClick={() => setGlass(!through)} className={`h-8 rounded-md px-2 text-caption ${through ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'}`}>속 비쳐 보기</button>}
      </div>
      {heat && <div className="pointer-events-none absolute right-2 top-[6.75rem] z-10 w-44 md:right-3 md:top-14 rounded-lg border bg-card/95 p-2 text-micro shadow-sm" data-run-heat=""><div className="h-2 rounded-full" style={{ background: `linear-gradient(to right, ${[20, 32, 45, 60, 85].map((t) => `rgb(${heatRgb(t).join()}) ${((t - 20) / 65) * 100}%`).join(', ')})` }} /><div className="mt-0.5 flex justify-between tabular-nums text-muted-foreground"><span>20 °C</span><span>85 °C</span></div>{temps[0] && <p className="mt-0.5 truncate">가장 뜨거운 곳 {nameOf(temps[0][0])} {Math.round(temps[0][1])} °C</p>}</div>}
      {panel && createPortal(body, panel)}
    </>
  );
}

function Issues({ issues, bad, stick, editable, onSel, onFix }) {
  const [show, setShow] = useState(true), n = issues.filter((i) => i.level !== 'info').length;
  return (
    <section className={stick ? 'sticky bottom-0 max-h-[38vh] overflow-y-auto border-t bg-card' : 'py-1'} aria-label="작동에서 고칠 곳">
      <button type="button" onClick={() => setShow(!show)} aria-expanded={show} className="sticky top-0 flex w-full items-center gap-2 bg-card px-3 py-2.5 text-left">
        {bad ? <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" /> : n ? <AlertTriangle className="h-4 w-4 shrink-0 text-warning-text" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-success-text" />}
        <span className="min-w-0 flex-1 text-caption font-semibold">{bad ? `고칠 곳 ${bad}` : n ? `살펴볼 곳 ${n}` : '걸리는 문제 없음'}{bad && n > bad ? <span className="font-normal text-warning-text"> · 살펴볼 곳 {n - bad}</span> : null}</span>
        <ChevronDown className={`h-4 w-4 text-muted-foreground ${show ? '' : '-rotate-90'}`} />
      </button>
      {show && <ul className="space-y-2 px-3 pb-3">{issues.map((i) => { const [tone, Icon] = ICON[i.level]; return (
        <li key={i.key} className="flex items-start gap-2"><Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${tone}`} />
          <div className="min-w-0 flex-1"><button type="button" disabled={!i.ids.length} onClick={() => onSel(i.ids[0])} className="block max-w-full truncate text-left text-caption font-medium">{i.title}</button><p className="text-micro text-muted-foreground">{i.text}</p>
            {editable && i.fix && <button type="button" onClick={() => onFix(i.fix)} className="mt-1 rounded border border-primary px-1.5 py-0.5 text-micro text-primary">{i.fix.label}</button>}</div></li>); })}</ul>}
    </section>
  );
}
