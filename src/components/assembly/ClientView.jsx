import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { DoorOpen, Files, Maximize, Power, Scissors } from 'lucide-react';
import AssemblyCanvas from '@/components/assembly/AssemblyCanvas';
import { coversOf, openView, viewPress, viewStart, viewStep } from '@/lib/assembly/clientView';
import { boxSize } from '@/lib/assembly/math';
import { createShapeStore } from '@/lib/assembly/shapeStore';

const NONE = new Set(), LV = ['꺼짐', '약', '중', '강'];
const chip = (on) => `flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-label ${on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card'}`;

// 고객 보기 3D: 돌려 보고, 버튼을 눌러 켜 보고, 뚜껑을 여닫는다. 받은 파일에 든 것만 그리고 고치는 기능은 없다.
// 고객 화면(/m/<토큰>)과 설계실의 미리 보기가 같이 쓴다
export default function ClientView({ bytes, className = '' }) {
  const [got, setGot] = useState(null), [error, setError] = useState('');
  const [store, setStore] = useState(null), api = useRef(null), sim = useRef(null), P = useRef({});
  const [sel, setSel] = useState(null), [cut, setCut] = useState(null), [explode, setExplode] = useState(0), [, draw] = useState(0), [seen, setSeen] = useState(false);
  useEffect(() => {
    let s;
    try {
      const v = openView(bytes);
      s = createShapeStore({ sign: () => '' });
      v.meshes.forEach((m, k) => s.put(`step:view:${k}`, m.V, m.F, m.N));
      sim.current = viewStart(); setGot(v); setStore(s); setError(''); setSel(null); setCut(null); setExplode(0); setSeen(false);
    } catch (e) { console.error('ClientView', e); setError(e?.message || '3D 파일을 열지 못했습니다'); }
    return () => s?.close();
  }, [bytes]);
  const version = useSyncExternalStore(store?.subscribe || (() => () => {}), store?.version || (() => 0));
  const press = useMemo(() => new Set((got?.head.acts || []).flatMap((a) => a.hit.map((k) => `v${k}`))), [got]);
  const covers = useMemo(() => (got?.head.deep || got?.head.moves.length ? coversOf(got) : NONE), [got]);
  P.current = { got, explode };

  useEffect(() => {
    if (!got) return undefined;
    let raf = 0, last = performance.now(), sig = '', scene = null;
    const tick = (t) => {
      raf = requestAnimationFrame(tick);
      const dt = (t - last) / 1000;
      if (dt < 0.03) return;
      last = t;
      const live = viewStep(got, sim.current, Math.min(dt, 0.1)), now = JSON.stringify([[...live.pose], [...live.glow], [...live.near]]);
      if (now === sig && scene === api.current) return;
      sig = now; scene = api.current; scene?.setLive(live);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [got]);

  const push = useCallback((k, down) => { const { got: v } = P.current; if (k < 0 || !v) return; if (down) { setExplode(0); setSel(null); } viewPress(v.head, sim.current, k, down); draw((n) => n + 1); }, []);
  const open = (k) => { const s = sim.current; setExplode(0); s.want = { ...s.want, [k]: s.want[k] ? 0 : 1 }; const wide = Object.values(s.want).some(Boolean); setTimeout(() => api.current?.look(wide ? 'far' : 'near'), 60); draw((n) => n + 1); }; // 열린 뚜껑까지 화면에 들어오게 조금 물러난다
  const byId = (id) => got.head.acts.findIndex((a) => a.hit.some((k) => `v${k}` === id));
  const pick = (id) => { const k = id ? got.head.moves.findIndex((m) => m.ids.some((i) => `v${i}` === id)) : -1; if (k >= 0) { setSel(null); open(k); } else setSel(id); };
  useEffect(() => { const off = () => got?.head.acts.forEach((_, k) => sim.current.down[k] && push(k, false)); window.addEventListener('pointerup', off); window.addEventListener('blur', off); return () => { window.removeEventListener('pointerup', off); window.removeEventListener('blur', off); }; }, [got, push]);

  if (error) return <div className={`flex items-center justify-center p-8 text-center ${className}`}><p role="alert" className="text-body text-destructive">{error}</p></div>;
  if (!got || !store) return <div className={className} />;
  const { head, items } = got, on = sim.current.on, any = Object.values(on).some(Boolean), name = items.find((i) => i.id === sel)?.name;
  const toggleCut = () => { setExplode(0); setCut((c) => { if (c) return null; const b = api.current?.bounds(), s = b ? boxSize(b) : [1, 1, 1]; return { axis: s[1] > s[0] ? 'x' : 'y', pos: 0.5, flip: false }; }); };
  const tip = head.acts.length ? '화면을 끌어 돌려 보고, 버튼을 눌러 켜 보세요' : '화면을 끌어 돌려 보세요';
  return (
    <div className={`flex min-h-0 flex-col ${className}`} data-client-view="" onPointerDown={() => setSeen(true)}>
      {head.note && <p className="max-h-24 shrink-0 overflow-y-auto whitespace-pre-line border-b bg-card px-4 py-2 text-label">{head.note}</p>}
      <AssemblyCanvas className="flex-1" apiRef={api} version={version} store={store} items={items} selectedId={sel} selection={sel ? new Set([sel]) : NONE} hidden={NONE} ghosts={any && !cut ? covers : NONE} locks={NONE} live={press} section={cut} explode={explode} tool="select" step={1} magnet={false} editable={false} ready nameOf={() => ''}
        onSelect={pick} onPress={(id, down) => push(byId(id), down)}>
        {!seen && <p className="pointer-events-none absolute inset-x-4 top-3 mx-auto w-fit rounded-full bg-foreground px-3 py-1.5 text-center text-caption text-background">{tip}</p>}
        {name && <p role="status" className="pointer-events-none absolute left-3 top-3 rounded-full border bg-card px-3 py-1 text-caption shadow-sm">{name}</p>}
        <button type="button" onClick={() => api.current?.look('iso')} aria-label="처음 자리에서 보기" title="처음 자리에서 보기" className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full border bg-card shadow-sm"><Maximize className="h-4 w-4" /></button>
        {(cut || explode > 0) && (
          <div className="absolute inset-x-3 bottom-3 mx-auto flex max-w-sm items-center gap-2 rounded-full border bg-card px-4 py-2 text-caption shadow-sm">
            {cut ? <>
              <button type="button" onClick={() => setCut({ ...cut, axis: { x: 'y', y: 'z', z: 'x' }[cut.axis] })} className="shrink-0 text-primary">방향</button>
              <input type="range" min={0.01} max={0.99} step={0.005} value={cut.pos} onChange={(e) => setCut({ ...cut, pos: Number(e.target.value) })} aria-label="자르는 자리" className="min-w-0 flex-1 accent-primary" />
              <button type="button" onClick={() => setCut({ ...cut, flip: !cut.flip })} className="shrink-0 text-primary">반대쪽</button>
            </> : <><span className="shrink-0">벌리기</span><input type="range" min={0.05} max={1.5} step={0.01} value={explode} onChange={(e) => setExplode(Number(e.target.value))} aria-label="벌리는 정도" className="min-w-0 flex-1 accent-primary" /></>}
          </div>
        )}
      </AssemblyCanvas>
      {(head.acts.length > 0 || head.moves.length > 0 || head.deep) && (
        <div className="flex shrink-0 flex-wrap justify-center gap-2 border-t bg-card px-3 py-3" role="toolbar" aria-label="제품 보기">
          {head.acts.map((a, k) => (
            <button key={k} type="button" aria-pressed={!!on[k]} className={`${chip(!!on[k])} touch-none select-none`} onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => { if (!e.button) push(k, true); }} onKeyDown={(e) => { if ([' ', 'Enter'].includes(e.key) && !e.repeat) { e.preventDefault(); push(k, true); } }} onKeyUp={(e) => { if ([' ', 'Enter'].includes(e.key)) push(k, false); }}>
              <Power className="h-4 w-4" />{a.n}<span className="text-caption opacity-80">{a.mode === 'hold' ? '누르는 동안' : a.mode === 'steps' ? LV[on[k] || 0] : on[k] ? '켜짐' : '꺼짐'}</span>
            </button>
          ))}
          {head.moves.map((m, k) => <button key={m.item} type="button" aria-pressed={!!sim.current.want[k]} onClick={() => open(k)} className={chip(!!sim.current.want[k])}><DoorOpen className="h-4 w-4" />{m.n} {sim.current.want[k] ? '닫기' : '열기'}</button>)}
          {head.deep && <button type="button" aria-pressed={!!cut} onClick={toggleCut} className={chip(!!cut)}><Scissors className="h-4 w-4" />잘라 보기</button>}
          {head.deep && <button type="button" aria-pressed={explode > 0} onClick={() => { setCut(null); setExplode((v) => (v ? 0 : 1)); setTimeout(() => api.current?.look(explode ? 'near' : 'far'), 60); }} className={chip(explode > 0)}><Files className="h-4 w-4" />펼쳐 보기</button>}
        </div>
      )}
    </div>
  );
}
