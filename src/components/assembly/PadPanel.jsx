import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Crosshair, Eye, EyeOff, List, Lock, MessageCircle, Plus, Redo2, RotateCw, SlidersHorizontal, Trash2, Undo2, X } from 'lucide-react';
import { createDrive, newHits, stickAim, STEPS } from '@/lib/assembly/pad';
import { issuesOf } from '@/components/assembly/CheckPanel';

const key = 'flex select-none items-center justify-center gap-1.5 rounded-lg border bg-background text-caption font-medium active:bg-secondary disabled:opacity-40';
const KNOB = 26; // 조이스틱 손잡이 반지름(px)

export function useMedia(q) {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q), f = () => setOn(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]);
  return on;
}

/** 고른 부품이 다른 부품과 겹치는지 움직이는 동안 바로 본다. 겹치면 3D 에서 빨갛게 칠하고, 새로 겹친 순간 짧게 떤다 */
export function useTouching({ on, id, items, moving, check, api, nameOf }) {
  const [hit, setHit] = useState(null), run = useRef({ busy: false, again: false, want: null }), was = useRef({ id: null, keys: [] });
  useEffect(() => {
    const r = run.current;
    r.want = on ? { id, items, moving } : null;
    if (!on) { was.current = { id: null, keys: [] }; api.current?.warn([]); setHit(null); return; }
    const go = () => {
      const w = r.want;
      if (!w) return;
      if (r.busy) { r.again = true; return; }
      r.busy = true; r.again = false;
      check(w.items, [...w.moving]).then((got) => {
        r.busy = false;
        if (r.want?.id === w.id) {
          const list = issuesOf(got, nameOf).filter((i) => i.kind === 'overlap'), keys = list.map((i) => i.key);
          if (was.current.id === w.id && newHits(was.current.keys, keys).length) navigator.vibrate?.(40);
          was.current = { id: w.id, keys };
          api.current?.warn(list.flatMap((i) => i.ids));
          setHit({ id: w.id, list: list.map((i) => ({ who: nameOf(i.ids.find((x) => !w.moving.has(x))), text: i.text })) });
        }
        if (r.again) go();
      }).catch(() => { r.busy = false; });
    };
    go();
  }, [on, id, items, moving, check, api, nameOf]);
  useEffect(() => () => { run.current.want = null; }, []);
  return hit?.id === id ? hit : null;
}

/** 누르고 있는 동안 옮긴다. 두 손으로 함께 눌러도 손을 다 뗄 때까지는 되돌리기 한 번으로 묶는다 */
function useDrive(onMove, press) {
  const cb = useRef(onMove), s = useRef(null);
  cb.current = onMove;
  const tick = () => { const d = s.current, n = d ? d.run(d.aim, performance.now()) : 0; if (n) cb.current(d.aim, n, press.current.tag); };
  const stop = () => { if (!s.current) return; clearInterval(s.current.timer); s.current = null; press.current.hands -= 1; };
  useEffect(() => stop, []);
  const aim = (a) => {
    if (!s.current) {
      if (!press.current.hands) press.current.tag = `pad${Date.now()}`;
      press.current.hands += 1;
      s.current = { run: createDrive(), timer: setInterval(tick, 40), aim: a };
    }
    s.current.aim = a; tick();
  };
  return { aim, stop };
}

/** 조이스틱: 톡 밀면 한 칸, 밀고 있으면 계속, 많이 밀수록 빨리 */
function Stick({ rim, onMove, press, disabled, red }) {
  const [at, setAt] = useState(null), now = useRef(null), hand = useRef(null), drive = useDrive(onMove, press);
  const read = (e) => {
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / rim, y = -(e.clientY - r.top - r.height / 2) / rim, far = Math.max(1, Math.hypot(x, y));
    const aim = stickAim(x, y, now.current);
    now.current = aim; setAt({ x: x / far, y: y / far, aim }); drive.aim(aim);
  };
  const end = (e) => { if (e && e.pointerId !== hand.current) return; drive.stop(); now.current = hand.current = null; setAt(null); };
  useEffect(() => { if (disabled) end(); }, [disabled]);
  const arrow = (dx, dy, Icon, pos) => <Icon aria-hidden="true" className={`absolute h-5 w-5 ${pos} ${at?.aim?.dx === dx && at?.aim?.dy === dy ? 'text-primary' : 'text-muted-foreground/70'}`} />;
  return (
    <div role="group" aria-label="옮기기 조이스틱. 앞뒤, 좌우로 밉니다" data-pad-stick="" onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => { if (disabled || e.button || hand.current !== null) return; e.preventDefault(); hand.current = e.pointerId; e.currentTarget.setPointerCapture?.(e.pointerId); read(e); }} onPointerMove={(e) => { if (e.pointerId === hand.current) read(e); }} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
      style={{ width: rim * 2 + 8, height: rim * 2 + 8 }} className={`relative shrink-0 touch-none select-none rounded-full border-2 bg-secondary/70 ${red ? 'border-destructive' : at ? 'border-primary' : 'border-border'} ${disabled ? 'opacity-40' : ''}`}>
      {arrow(0, 1, ChevronUp, 'left-1/2 top-1 -translate-x-1/2')}{arrow(0, -1, ChevronDown, 'bottom-1 left-1/2 -translate-x-1/2')}{arrow(-1, 0, ChevronLeft, 'left-1 top-1/2 -translate-y-1/2')}{arrow(1, 0, ChevronRight, 'right-1 top-1/2 -translate-y-1/2')}
      <span aria-hidden="true" className={`absolute left-1/2 top-1/2 rounded-full border shadow-md ${red ? 'bg-destructive' : at ? 'bg-primary' : 'bg-card'}`} style={{ width: KNOB * 2, height: KNOB * 2, marginLeft: -KNOB, marginTop: -KNOB, transform: at ? `translate(${at.x * (rim - KNOB)}px, ${-at.y * (rim - KNOB)}px)` : 'none', transition: at ? 'none' : 'transform 120ms' }} />
    </div>
  );
}

/** 높이 단추: 누르고 있으면 이어서 간다 */
function Lift({ dz, label, Icon, onMove, press, disabled }) {
  const drive = useDrive(onMove, press);
  useEffect(() => { if (disabled) drive.stop(); }, [disabled]);
  return (
    <button type="button" disabled={disabled} aria-label={`${label}로 옮기기`} onContextMenu={(e) => e.preventDefault()} className={`${key} w-14 flex-1 min-[350px]:w-[68px] touch-none flex-col gap-0 active:border-primary`}
      onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture?.(e.pointerId); drive.aim({ dx: 0, dy: 0, dz, power: 0.55 }); }} onPointerUp={drive.stop} onPointerCancel={drive.stop} onLostPointerCapture={drive.stop}
      onClick={(e) => { if (!e.detail) onMove({ dx: 0, dy: 0, dz }, 1, ''); }}>
      <Icon className="h-6 w-6" />{label}
    </button>
  );
}

const Act = ({ icon: Icon, label, onClick, disabled, danger, main }) => <button type="button" disabled={disabled} onClick={onClick} className={`flex min-w-0 flex-1 select-none flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-micro active:bg-secondary disabled:opacity-40 ${danger ? 'text-destructive' : main ? 'font-semibold text-primary' : ''}`} style={{ minHeight: 44 }}><Icon className="h-5 w-5" /><span className="max-w-full truncate">{label}</span></button>;

// 휴대폰 조작판: 부품을 고르면 아래에서 올라온다. 화면을 끄는 손가락은 돌려 보기에만 쓰고, 부품은 여기서만 옮긴다
export default function PadPanel({ item, hit, step, onStep, onMove, onTurn, onSocket, onUndo, canUndo, onHide, onCopy, onRemove, onInfo, onChat, onClose }) {
  const low = useMedia('(max-height: 520px)'), small = useMedia('(max-width: 349px)'), press = useRef({ hands: 0, tag: '' }), still = !!item.locked, bad = hit?.list[0];
  const head = (
    <div className="flex items-center gap-1">
      <div className="min-w-0 flex-1" role="status">
        <p className="truncate text-label font-semibold">{item.name}</p>
        {bad ? <p className="flex items-center gap-1 text-caption font-semibold text-destructive"><AlertTriangle className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{bad.text}{hit.list.length > 1 ? ` 외 ${hit.list.length - 1}곳` : ''} · {bad.who}</span></p>
          : still ? <p className="flex items-center gap-1 text-caption text-muted-foreground"><Lock className="h-3.5 w-3.5" />고정한 부품입니다. 자세히에서 풀 수 있습니다</p>
            : <p className="flex items-center gap-1 text-caption text-success-text">{hit ? <><Check className="h-3.5 w-3.5" />겹침 없음</> : <span className="text-muted-foreground">겹침 보는 중</span>}</p>}
      </div>
      <button type="button" onClick={onChat} aria-label="이 부품을 채팅으로 고치기" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-primary active:bg-secondary"><MessageCircle className="h-5 w-5" /></button>
      <button type="button" onClick={onInfo} className="flex h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-caption active:bg-secondary"><SlidersHorizontal className="h-4 w-4" />자세히</button>
      <button type="button" onClick={onClose} aria-label="조작판 닫기" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg active:bg-secondary"><X className="h-5 w-5" /></button>
    </div>
  );
  const acts = (
    <div className="flex gap-1">
      <Act icon={Undo2} label="되돌리기" onClick={onUndo} disabled={!canUndo} />
      {onSocket && <Act icon={Crosshair} label="구멍 맞추기" onClick={onSocket} disabled={still} main />}
      <Act icon={item.hidden ? Eye : EyeOff} label={item.hidden ? '보이기' : '숨기기'} onClick={onHide} />
      <Act icon={Copy} label="복사" onClick={onCopy} />
      <Act icon={Trash2} label="빼기" onClick={onRemove} danger />
    </div>
  );
  return (
    <section aria-label="조작판" data-studio-panel="" data-pad="" className={`shrink-0 select-none overscroll-none border-t bg-card px-3 pb-1.5 pt-1 ${bad ? 'border-destructive' : ''}`} style={{ WebkitTouchCallout: 'none' }}>
      {!low && head}
      <div className={`flex items-stretch gap-2 min-[350px]:gap-3 ${low ? '' : 'py-1.5'}`}>
        <Stick rim={small ? 52 : 62} onMove={onMove} press={press} disabled={still} red={!!bad} />
        <div className={`flex min-w-0 flex-1 flex-col ${low ? 'justify-between' : 'justify-center gap-2'}`}>
          {low && head}
          <div className={low ? 'flex gap-2' : 'space-y-2'}>
            <div className="grid flex-1 grid-cols-2 gap-1.5">
              <button type="button" disabled={still} onClick={() => onTurn('flat')} aria-label="옆으로 90도 돌리기" className={`${key} h-11 min-w-0 flex-col gap-0 text-micro`}><RotateCw className="h-4 w-4" />돌리기</button>
              <button type="button" disabled={still} onClick={() => onTurn('tip')} aria-label="앞으로 90도 눕히기" className={`${key} h-11 min-w-0 flex-col gap-0 text-micro`}><RotateCw className="h-4 w-4 -scale-x-100 rotate-90" />눕히기</button>
            </div>
            <div role="radiogroup" aria-label="한 번에 옮기는 간격" className={`grid flex-1 gap-1.5 ${low ? 'grid-cols-4' : 'grid-cols-2'}`}>
              {STEPS.map((v) => <button key={v} type="button" role="radio" aria-checked={step === v} onClick={() => onStep(v)} className={`whitespace-nowrap rounded-lg border text-caption tabular-nums ${low ? 'h-11' : 'h-9'} ${step === v ? 'border-primary bg-primary font-semibold text-primary-foreground' : 'bg-background'}`}>{v} mm</button>)}
            </div>
          </div>
          {low && acts}
        </div>
        <div className="flex shrink-0 flex-col gap-1.5"><Lift dz={1} label="위" Icon={ChevronUp} onMove={onMove} press={press} disabled={still} /><Lift dz={-1} label="아래" Icon={ChevronDown} onMove={onMove} press={press} disabled={still} /></div>
      </div>
      {!low && acts}
    </section>
  );
}

/** 고른 부품이 없을 때 아래에 있는 줄 */
export function PadBar({ onAdd, onChat, onList, count, onUndo, onRedo, canUndo, canRedo, busy }) {
  return (
    <nav aria-label="조립 단추" data-studio-panel="" className="flex shrink-0 select-none items-center gap-1 border-t bg-card px-2 py-1.5 min-[360px]:px-3">
      <button type="button" disabled={busy} onClick={onAdd} className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-primary px-2 text-label font-semibold text-primary-foreground disabled:opacity-50"><Plus className="h-5 w-5 shrink-0" />부품 넣기</button>
      <button type="button" disabled={!onChat} onClick={onChat} aria-label="채팅" className={`${key} h-11 shrink-0 whitespace-nowrap border-primary px-2.5 text-primary`}><MessageCircle className="h-5 w-5 shrink-0" /><span className="hidden min-[350px]:inline">채팅</span></button>
      <button type="button" disabled={!count} onClick={onList} className={`${key} h-11 shrink-0 whitespace-nowrap px-2.5`}><List className="h-4 w-4 shrink-0" />목록 {count || ''}</button>
      <button type="button" disabled={!canUndo} onClick={onUndo} aria-label="되돌리기" className={`${key} h-11 w-10 shrink-0 min-[360px]:w-11`}><Undo2 className="h-5 w-5" /></button>
      <button type="button" disabled={!canRedo} onClick={onRedo} aria-label="다시 하기" className={`${key} h-11 w-10 shrink-0 min-[360px]:w-11`}><Redo2 className="h-5 w-5" /></button>
    </nav>
  );
}
