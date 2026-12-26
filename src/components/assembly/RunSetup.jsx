import React, { useEffect, useState } from 'react';
import { Num } from '@/components/assembly/ItemPanel';
import { alikeParts, capOf, elecLabel, FROM_TEXT, LIGHTS, LOADS, ROLES } from '@/lib/assembly/elec';
import { ACTS, HOWS } from '@/lib/assembly/live';
import { HINGES, KINDS, SLIDES } from '@/lib/assembly/motion';
import { moveToOut, withElec, withMove, withOut, withRun } from '@/lib/assembly/liveEdit';

export const Row = ({ title, right, children }) => <section className="space-y-2 border-b px-3 py-3"><div className="flex items-center justify-between gap-2"><h3 className="text-caption font-semibold">{title}</h3>{right}</div>{children}</section>;
export const Pick = ({ label, value, onChange, children }) => <label className="block min-w-0 flex-1 text-micro text-muted-foreground">{label}<select value={value} onChange={(e) => onChange(e.target.value)} className="mt-0.5 h-8 w-full rounded-md border bg-background px-1.5 text-caption text-foreground">{children}</select></label>;
const chip = (on) => `rounded-md border px-1.5 py-1.5 text-caption ${on ? 'border-primary bg-primary/10 font-semibold text-primary' : 'hover:bg-secondary'}`;
export const Seg = ({ label, value, options, onChange }) => <div role="group" aria-label={label} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>{options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={chip(value === v)}>{l}</button>)}</div>;

/** 전기값 칸: 비우면 데이터시트나 흔한 값으로 돌아간다 */
function ValueField({ k, val, need, onChange }) {
  const d = elecLabel(k), shown = val ? String(Math.round(val.v * 1000) / 1000) : '', [v, setV] = useState(shown);
  useEffect(() => { setV(shown); }, [shown]);
  const done = () => { if (v === shown) return; const n = Number(v); if (v === '') onChange(null); else if (Number.isFinite(n) && (n > 0 || d.signed)) onChange(n); else setV(shown); };
  return (
    <label className="min-w-0 text-micro text-muted-foreground">{d.label} ({d.unit})
      <input type="number" step="any" value={v} placeholder={need ? '값 필요' : '모름'} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={`mt-0.5 h-8 w-full rounded-md border bg-background px-2 text-caption tabular-nums text-foreground ${need && !val ? 'border-destructive' : ''}`} />
      <span className={`block truncate ${val && !val.ok ? 'text-warning-text' : ''}`}>{val ? `${FROM_TEXT[val.from]}${val.ok ? '' : ' · 확인 전'}` : need ? '' : '\u00a0'}</span>
    </label>
  );
}

/** 고른 부품: 무엇을 하는 부품인지, 전기값, 버튼과 모터의 짝, 움직임 */
export function ItemSetup({ asm, plan, item, apply, around, sweep, onSweep, open, onOpen }) {
  const e = plan.info.get(item.id), alike = alikeParts(asm.items, item), [together, setTogether] = useState(true);
  const ids = (together ? alike : [item]).map((i) => i.id), out = plan.outs.find((o) => o.items.includes(item.id)), hand = asm.run?.elec?.[item.id] || {};
  const setElec = (patch, only) => apply((a) => withElec(a, only || ids, patch), ''), others = asm.items.filter((i) => i.id !== item.id && i.src.kind !== 'group' && plan.info.get(i.id).role === 'none');
  const move = (asm.run?.moves || []).find((m) => m.item === item.id), box = around([item.id]), setMove = (opt) => apply((a) => withMove(a, item, box, opt));
  const fields = ROLES[e.role].fields, main = fields.filter((k) => ROLES[e.role].need.includes(k) || e.vals[k]), more = fields.filter((k) => !main.includes(k));
  if (item.src.kind === 'group') return <Row title={item.name}><p className="text-caption text-muted-foreground">묶음입니다. 안에 든 부품을 눌러 고르세요.</p></Row>;
  return (
    <>
      <Row title={item.name}>
        <Pick label="무엇을 하는 부품인가요?" value={e.role} onChange={(role) => setElec({ role })}>{Object.entries(ROLES).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}</Pick>
        {alike.length > 1 && <label className="flex items-center gap-2 text-micro text-muted-foreground"><input type="checkbox" checked={together} onChange={(x) => setTogether(x.target.checked)} />같은 부품 {alike.length}개를 함께 바꾸기</label>}
        {e.role === 'led' && <Pick label="빛깔" value={e.light} onChange={(light) => setElec({ light })}>{Object.entries(LIGHTS).map(([k, l]) => <option key={k} value={k}>{l.label}</option>)}</Pick>}
        {!!fields.length && <div className="grid grid-cols-2 gap-x-2 gap-y-1">{main.map((k) => <ValueField key={`${item.id}${k}`} k={k} val={e.vals[k]} need={ROLES[e.role].need.includes(k)} onChange={(v) => setElec({ v: { [k]: v } })} />)}</div>}
        {!!more.length && <details><summary className="cursor-pointer text-micro text-muted-foreground">다른 전기값 {more.length}개</summary><div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1">{more.map((k) => <ValueField key={`${item.id}${k}`} k={k} val={e.vals[k]} onChange={(v) => setElec({ v: { [k]: v } })} />)}</div></details>}
        {e.role === 'switch' && <>
          <label className="flex items-center gap-2 text-caption"><input type="checkbox" checked={e.latch} onChange={(x) => setElec({ latch: x.target.checked || null }, [item.id])} />한 번 누르면 눌린 채로 있는 스위치</label>
          <Pick label="겉에서 누르는 부품 (버튼 머리)" value={hand.cap || ''} onChange={(v) => setElec({ cap: v || null }, [item.id])}><option value="">{capOf(item, asm.items) ? '자동' : '없음 (스위치를 바로 누름)'}</option>{others.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Pick>
        </>}
        {e.role === 'motor' && <div className="flex gap-2">
          <Pick label="돌리는 부품" value={hand.turns ? hand.turns[0] || 'none' : ''} onChange={(v) => setElec({ turns: v === '' ? null : v === 'none' ? [] : [v] }, [item.id])}><option value="">모터에 붙은 것</option><option value="none">없음</option>{others.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Pick>
          <Pick label="도는 축" value={hand.axis || ''} onChange={(v) => setElec({ axis: v || null }, [item.id])}><option value="">자동</option><option value="x">부품의 가로</option><option value="y">부품의 앞뒤</option><option value="z">부품의 위아래</option></Pick>
        </div>}
        {out && out.n > 0 && (out.n > 1 || plan.outs.some((o) => o !== out && o.role === out.role)) && <Pick label="함께 켜지는 묶음" value={out.id} onChange={(v) => apply((a) => moveToOut(a, plan, item.id, v === 'own' ? null : v))}>{plan.outs.filter((o) => o.role === out.role).map((o) => <option key={o.id} value={o.id}>{o.name}{o === out ? ' (지금)' : ''}</option>)}{out.n > 1 && <option value="own">이 부품만 따로 켜기</option>}</Pick>}
      </Row>
      {!LOADS.includes(e.role) && !['battery', 'supply', 'board'].includes(e.role) && box && (
        <Row title="움직임">
          <Pick label="여닫거나 미는 부품인가요?" value={move?.kind || ''} onChange={(kind) => setMove(kind ? { kind } : null)}><option value="">움직이지 않음</option>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Pick>
          {move && <>
            <div className="flex gap-2">
              <Pick label={move.kind === 'swing' ? '경첩이 있는 쪽' : '미는 쪽'} value={move.side} onChange={(side) => setMove({ ...move, side })}>{Object.entries(move.kind === 'swing' ? HINGES : SLIDES).map(([k, l]) => <option key={k} value={k}>{l[0]}</option>)}</Pick>
              {move.kind === 'swing' && <Pick label="경첩 높이" value={move.high ? 'high' : 'low'} onChange={(v) => setMove({ ...move, high: v === 'high' })}><option value="low">아래</option><option value="high">위</option></Pick>}
              <Num label={move.kind === 'swing' ? '각도' : '거리'} unit={move.kind === 'swing' ? '°' : 'mm'} step={1} value={move.to} onChange={(to) => setMove({ ...move, to })} />
            </div>
            <label className="flex items-center gap-2 text-micro text-muted-foreground">{move.kind === 'swing' ? '여닫기' : '밀기'}<input type="range" min={0} max={1} step={0.02} value={open[move.id] || 0} onChange={(x) => onOpen(move.id, Number(x.target.value), true)} className="min-w-0 flex-1 accent-primary" /></label>
            <button type="button" disabled={sweep?.busy} onClick={() => onSweep(move)} className={`${chip(false)} w-full disabled:opacity-60`}>{sweep?.busy ? '움직여 보며 검사 중' : '움직이는 동안 걸리는 곳 찾기'}</button>
            {sweep?.item === item.id && !sweep.busy && (sweep.error ? <p role="alert" className="text-caption text-destructive">{sweep.error}</p> : sweep.hits.length ? <ul className="space-y-1" role="status">{sweep.hits.slice(0, 8).map((h) => <li key={h.key} className="text-caption text-destructive">{h.text}</li>)}</ul> : <p role="status" className="text-caption text-success-text">다 움직이는 동안 새로 걸리는 곳이 없습니다.</p>)}
          </>}
        </Row>
      )}
    </>
  );
}

/** 작동 묶음 하나: 무엇이 켜고, 어떻게 켜고, 얼마나 세게 */
export function OutSetup({ plan, out: o, apply }) {
  const set = (patch) => apply((a) => withOut(a, plan, o.id, patch)), sw = plan.sws.find((s) => s.id === o.sw), auto = !('sw' in ((plan.asm.run?.outs || []).find((x) => x.id === o.id) || {}));
  return (
    <div className="space-y-2 border-t px-2.5 py-2">
      <Pick label="켜는 버튼" value={auto ? 'auto' : o.sw || ''} onChange={(v) => set({ sw: v || null })}><option value="auto">자동 ({sw?.name || '늘 켜짐'})</option>{plan.sws.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="">늘 켜짐</option></Pick>
      {sw && plan.via === 'board' && !sw.latch && <Pick label="누르면" value={o.act} onChange={(act) => set({ act })}>{Object.entries(ACTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Pick>}
      {o.role === 'led' && o.ready && <>
        <Pick label="전류를 맞추는 방법" value={o.how} onChange={(how) => set({ how })}>{Object.entries(HOWS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Pick>
        <div className="flex gap-2">
          {o.how === 'r' && <Num label={o.r === o.rAuto ? '저항 (자동)' : '저항'} unit="Ω" step={1} value={o.r} onChange={(r) => set({ r: r > 0 ? r : null })} />}
          {o.how === 'cc' && <Num label="LED 하나의 전류" unit="mA" step={1} value={o.aim * 1000} onChange={(ma) => set({ ma: ma > 0 ? ma : null })} />}
          {o.n > 1 && <Num label="한 줄에 잇는 개수" unit="개" step={1} min={1} max={o.n} value={o.ser} onChange={(ser) => set({ ser })} />}
        </div>
      </>}
      {o.role !== 'module' && <label className="flex items-center gap-2 text-micro text-muted-foreground">세기<input type="range" min={5} max={100} step={5} value={Math.round(o.duty * 100)} onChange={(e) => apply((a) => withOut(a, plan, o.id, { duty: Number(e.target.value) }), `duty${o.id}`)} className="min-w-0 flex-1 accent-primary" /><span className="w-9 text-right tabular-nums">{Math.round(o.duty * 100)}%</span></label>}
    </div>
  );
}

/** 전원과 쓰는 방식 */
export function PowerSetup({ asm, plan, apply }) {
  const set = (patch, tag) => apply((a) => withRun(a, patch), tag), run = asm.run || {}, src = plan.src;
  return (
    <details className="border-b px-3 py-3" open={!src || undefined}>
      <summary className="cursor-pointer text-caption font-semibold">전원과 쓰는 방식 <span className="font-normal text-muted-foreground">{src?.name || '없음'}</span></summary>
      <div className="mt-2 space-y-2">
        <Pick label="전원" value={src?.kind === 'adapter' ? 'adapter' : src?.id || ''} onChange={(v) => set(v === 'adapter' ? { src: v, dc_v: run.dc_v || 5, dc_a: run.dc_a || 1 } : { src: v })}>{!src && <option value="">고르세요</option>}{plan.srcs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="adapter">어댑터 (직접 정하기)</option></Pick>
        {src?.kind === 'adapter' && <div className="flex gap-2"><Num label="전압" unit="V" step={0.5} value={src.v} onChange={(v) => set({ dc_v: v })} /><Num label="최대 전류" unit="A" step={0.1} value={src.imax} onChange={(v) => set({ dc_a: v })} /></div>}
        <Pick label="버튼과 부품을 잇는 방법" value={plan.via} onChange={(via) => set({ via })}><option value="board">기판이 켜고 끔</option><option value="wire">버튼이 전기를 바로 이음</option></Pick>
        <div className="flex gap-2"><Num label="하루에 켜는 시간" unit="분" step={5} value={plan.use} onChange={(use) => set({ use })} /><Num label="꺼 둘 때 전류" unit="mA" step={0.01} value={plan.idle * 1000} onChange={(idle) => set({ idle })} /></div>
        <div className="flex gap-2"><Num label="주변 온도" unit="°C" step={1} value={plan.amb} onChange={(amb) => set({ amb })} /><Pick label="케이스" value={plan.shut === undefined ? '' : plan.shut ? 'shut' : 'open'} onChange={(v) => set({ shut: v === '' ? null : v === 'shut' })}><option value="">자동으로 봄</option><option value="shut">닫혀 있음</option><option value="open">열려 있음</option></Pick></div>
      </div>
    </details>
  );
}
