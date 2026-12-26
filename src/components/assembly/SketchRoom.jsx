import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Circle, Eraser, Focus, Magnet, Minus, MousePointer2, PaintBucket, Redo2, Ruler, Slash, Spline, Square, SquareDot, Squircle, Undo2 } from 'lucide-react';
import { toast } from '@/components/ui/use-toast';
import SketchLayer from '@/components/assembly/SketchLayer';
import SketchPanel from '@/components/assembly/SketchPanel';
import useUnder from '@/components/assembly/useUnder';
import { apply as move, boxSize, dot, qRot } from '@/lib/assembly/math';
import { cleanFeat, fromPlane, repsOf, sketchProblem, spanOf, toPlane, yOf } from '@/lib/sketch/feature';
import { dist2, emptySketch, geoOf, MAX_ENTS, mergePts, prune, removeIds } from '@/lib/sketch/model';
import { facesOn, makeRefs } from '@/lib/sketch/refs';
import { findRegions, profileOf, regionAt } from '@/lib/sketch/regions';
import { addCon, analyse, measure, refresh, setDim, solve } from '@/lib/sketch/solve';
import { addArc, addCircle, addFillet, addFixed, addLine, addRect, addSlot, applyOption, dimFrom, dimShape, dragTo, pickAt, snapAt, toggleAux } from '@/lib/sketch/tools';
import { calibrate, level, shift, underGeo } from '@/lib/sketch/under';

const TOOLS = [
  ['pick', '고르기', MousePointer2, 'V', '선과 점을 누르거나 끌어서 고칩니다. Shift 로 여러 개, 빈 곳에서 끌면 네모 안을 모두 고릅니다'],
  ['line', '선', Minus, 'L', '점을 차례로 누르세요. 첫 점을 다시 누르면 닫히고, Esc 로 끝냅니다'],
  ['rect', '사각형', Square, 'R', '한 모서리와 맞은편 모서리를 누르세요'],
  ['rect2', '가운데 사각형', SquareDot, 'G', '가운데와 한 모서리를 누르세요', '가운데부터'],
  ['circle', '원', Circle, 'C', '가운데를 누르고 크기를 정하세요'],
  ['arc', '호', Spline, 'A', '두 끝을 누르고 지나갈 자리를 누르세요'],
  ['slot', '긴 구멍', Slash, 'O', '두 끝의 가운데를 누르고 폭을 정하세요'],
  ['fillet', '모서리 둥글게', Squircle, 'F', '두 선이 만나는 모서리를 누르세요', '둥글게'],
  ['dim', '치수', Ruler, 'D', '선이나 원, 또는 두 곳을 누른 다음 글자를 놓을 자리를 누르세요'],
  ['fill', '칸 고르기', PaintBucket, 'B', '두께를 줄 칸을 눌러 켜고 끕니다'],
  ['erase', '지우기', Eraser, 'E', '지울 선을 누르세요'],
];
const HINT = { 'u-scale': '도면에서 치수를 아는 두 점을 누르세요', 'u-move': '도면의 한 점을 누르고, 옮겨 놓을 자리를 누르세요', 'u-level': '도면에서 똑바로여야 할 선의 두 끝을 누르세요', 'u-take': '가져올 선을 네모로 감싸듯 끌어 고르세요' };
const FIELDS = { line: ['길이'], rect: ['가로', '세로'], rect2: ['가로', '세로'], circle: ['지름'], arc: ['반지름'], slot: ['길이', '폭'] };
const bare = (s) => ({ p: s.p, hv: s.hv, guides: [] });
const num = (v) => { const n = Number(v); return v !== '' && Number.isFinite(n) && n > 0 ? n : undefined; };
const NAMES = { add: '더한 살', cut: '파낸 곳' };
const btn = (on) => `flex h-8 items-center gap-1 rounded-md px-2 text-caption ${on ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'}`;

/** 도구가 지금까지 찍은 점과 커서로 만드는 그림. base 가 빈 그림이면 미리 보기 */
function build(tool, base, st, s, v) {
  if (tool === 'line') return addLine(base, st[0], s, { len: num(v[0]) });
  if (tool === 'rect' || tool === 'rect2') return addRect(base, st[0], s, { w: num(v[0]), h: num(v[1]), center: tool === 'rect2' });
  if (tool === 'circle') return addCircle(base, st[0], s, { dia: num(v[0]) });
  if (tool === 'arc') return st.length > 1 ? addArc(base, st[0], st[1], s, { r: num(v[0]) }) : addLine(base, st[0], s);
  if (tool === 'slot') { const [a, b] = st; if (!b) return addSlot(base, a, s, Math.max(0.2, dist2(a.p, s.p) * 0.2), { len: num(v[0]) }); const u = [b.p[0] - a.p[0], b.p[1] - a.p[1]], l = Math.hypot(...u) || 1; return addSlot(base, a, b, Math.abs((u[0] * (s.p[1] - a.p[1]) - u[1] * (s.p[0] - a.p[0])) / l), { w: num(v[1]), len: num(v[0]) }); }
  return null;
}
/** 커서 옆에 보여 줄 지금 크기 */
function sizes(tool, st, s, pv) {
  if (tool === 'line') return [dist2(st[0].p, s.p)];
  if (tool === 'rect' || tool === 'rect2') { const k = tool === 'rect2' ? 2 : 1; return [Math.abs(s.p[0] - st[0].p[0]) * k, Math.abs(s.p[1] - st[0].p[1]) * k]; }
  if (tool === 'circle') return [dist2(st[0].p, s.p) * 2];
  const arc = pv && Object.values(pv.ents).find((e) => e.k === 'arc');
  if (tool === 'arc') return [st.length > 1 && arc ? arc.r : 0];
  return [st[1] ? dist2(st[0].p, st[1].p) : dist2(st[0].p, s.p), st[1] && arc ? arc.r * 2 : 0];
}

/**
 * 면 위에 그리는 화면. 3D 화면 위에 겹쳐 놓고, 오른쪽 칸(panel)에 상태와 치수를 보여 준다
 * @param draw { host: 부품|null, p, q, pl, feat: 고치는 피처|null, phase, canHost }
 * @param hooks { event, view } 3D 화면이 부르는 자리
 */
export default function SketchRoom({ api, store, version, items, hidden, draw, projectId, drawings, panel, hooks, onPhase, onDone, onCancel, onUpload }) {
  const { host, p, q, pl } = draw, body = host && (items.find((i) => i.id === host.id) || host); // body: 고치는 그림을 넣기 전의 모양. 기준선은 여기서 뽑는다
  const plW = useMemo(() => ({ o: move(p, q, pl.o), x: qRot(q, pl.x), n: qRot(q, pl.n) }), [p, q, pl]);
  const [sk, setSk] = useState(() => draw.feat?.sk || emptySketch()), [phase, setPhase] = useState(draw.phase || 'draw');
  const [tool, setTool0] = useState(draw.feat ? 'pick' : 'line'), [steps, setSteps] = useState([]), [vals, setVals] = useState(['', '']), [field, setField] = useState(0);
  const [snap, setSnap] = useState(null), [sel, setSel] = useState([]), [hot, setHot] = useState(null), [picks, setPicks] = useState([]), [dimAt, setDimAt] = useState(null), [ask, setAsk] = useState(null), [marquee, setMarquee] = useState(null);
  const [grid, setGrid] = useState(0.5), [magnet, setMagnet] = useState(true), [showCons, setShowCons] = useState(false), [fillet, setFillet] = useState(2);
  const [M, setM] = useState({ t: '', k: 0, px: () => [0, 0] });
  const [under, setUnder] = useState(draw.feat?.under || null), [target, setTarget] = useState(draw.canHost ? 'host' : 'new');
  const [feat, setFeat] = useState(() => (draw.feat ? { op: draw.feat.op, ext: draw.feat.ext, rep: draw.feat.rep } : { op: 'add', ext: { t: 'd', d: 2 } })), [name, setName] = useState(draw.feat?.name || '');
  const hist = useRef({ past: [], future: [] }), hold = useRef(null), last = useRef(null), chain = useRef(null), sameArc = useRef(null), first = useRef(sk), now = useRef(null);
  const underFile = drawings.find((f) => f.id === under?.file) || null, sheetState = useUnder(projectId, underFile, under?.page || 1), { sheet } = sheetState;

  // ── 기준선: 고른 면의 테두리와 다른 부품의 윤곽
  const refs = useMemo(() => {
    const side = (it) => { const P = it.p || [0, 0, 0], Q = it.q, y = yOf(plW); return { to: (v) => toPlane(plW, move(P, Q, v)), turn: (d) => { const w = qRot(Q, d); return [dot(w, plW.x), dot(w, y), dot(w, plW.n)]; } }; };
    const shape = body && store.of(body.src)?.pick, own = shape ? { name: host.name, shape, faces: facesOn(shape, pl), ...side({ p, q }) } : null;
    let near = own?.faces.length ? own.faces.map((i) => shape.faces[i]).flatMap((f) => [[f.box[0], f.box[1]], [f.box[2], f.box[3]]].map((c) => toPlane(pl, [0, 1, 2].map((k) => f.x[k] * c[0] + f.y[k] * c[1] + f.n[k] * f.d)))) : null;
    if (near) { const x = near.map((c) => c[0]), y = near.map((c) => c[1]), m = 10; near = [Math.min(...x) - m, Math.min(...y) - m, Math.max(...x) + m, Math.max(...y) + m]; }
    const others = [];
    for (const it of items) {
      const s = it.id !== host?.id && !hidden.has(it.id) && it.src.kind !== 'group' && store.of(it.src)?.pick;
      if (!s || others.length >= 60) continue;
      const o = { name: it.name, shape: s, ...side(it) }, b = s.bbox, c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => o.to([b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]]));
      if (near && (Math.max(...c.map((v) => v[0])) < near[0] || Math.min(...c.map((v) => v[0])) > near[2] || Math.max(...c.map((v) => v[1])) < near[1] || Math.min(...c.map((v) => v[1])) > near[3])) continue;
      others.push(o);
    }
    const out = makeRefs(own, others);
    if (!own) out.pts.push({ p: [0, 0], t: '원점' });
    return out;
  }, [store, version, items, hidden, host, body, p, q, pl, plW]);

  // ── 닫힌 칸, 남은 자유도
  const { regions, open } = useMemo(() => findRegions(sk), [sk]);
  const lastInfo = useRef({ dof: 0, free: new Set() });
  const info = useMemo(() => { if (!hold.current?.live) lastInfo.current = analyse(sk); return lastInfo.current; }, [sk]);
  const problem = useMemo(() => sketchProblem(sk), [sk]);

  // ── 시점
  const area = useMemo(() => {
    const own = refs.geo.filter((g) => g.own && !g.deep), list = [...(own.length ? own : []), ...Object.values(first.current.ents).map((e) => geoOf(first.current, e))], b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const g of list) for (const [x, y, r] of g.k === 'circle' ? [[...g.c, g.r]] : [[...g.a, 0], [...g.b, 0]]) { b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], y - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], y + r); }
    if (list.length) return { c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], r: Math.max(4, Math.hypot(b[2] - b[0], b[3] - b[1]) / 2) };
    const w = api.current?.bounds?.(), s = w ? Math.hypot(...boxSize(w)) / 2 : 40;
    return { c: w ? toPlane(plW, [(w[0] + w[3]) / 2, (w[1] + w[4]) / 2, (w[2] + w[5]) / 2]) : [0, 0], r: Math.max(20, s) };
  }, [refs, plW]);
  // 도면을 깔았으면 도면까지 다 보이게
  const wide = (u, sh) => { const r = u?.s && sh ? (Math.hypot(sh.w, sh.h) * u.s) / 2 : 0; return r > area.r ? { c: u.at, r } : area; };
  // 두께를 볼 때는 그린 것까지 다 보이게
  const drawn = () => { const l = profileOf(regions).flatMap((r) => r.poly); if (!l.length) return area; const x = l.map((v) => v[0]), y = l.map((v) => v[1]), b = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)], c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], r = Math.hypot(b[2] - b[0], b[3] - b[1]) / 2; return host && dist2(c, area.c) + r <= area.r * 1.05 ? area : { c, r: Math.max(r, 4) }; };
  const areaNow = useRef(area); areaNow.current = phase === 'draw' ? wide(under, sheet) : drawn();
  const look = useCallback((ph) => { const a = areaNow.current; api.current?.[ph === 'depth' ? 'tiltPlane' : 'facePlane'](plW, fromPlane(plW, a.c), a.r); }, [plW]);
  const track = useCallback(() => {
    const s = api.current;
    if (!s) return;
    const L = 100, o = s.toLocal(fromPlane(plW, [0, 0])), u = s.toLocal(fromPlane(plW, [L, 0])), v = s.toLocal(fromPlane(plW, [0, L])), m = [(u[0] - o[0]) / L, (u[1] - o[1]) / L, (v[0] - o[0]) / L, (v[1] - o[1]) / L, o[0], o[1]];
    if (!m.every(Number.isFinite)) return;
    setM((old) => { const t = `matrix(${m.join(' ')})`; return old.t === t ? old : { t, k: Math.hypot(m[0], m[1]), px: ([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] }; });
  }, [plW]);
  useLayoutEffect(() => { hooks.view = track; look(phase); onPhase(phase); track(); }, [phase, track]);
  useEffect(() => () => { hooks.view = null; hooks.event = null; api.current?.leavePlane(); }, []);

  // ── 두께 미리 보기
  const draft = useMemo(() => cleanFeat({ id: draw.feat?.id || 'x', pl, sk: refresh(sk), ...feat, name, under }), [sk, feat, name, under, pl]);
  useEffect(() => {
    if (phase !== 'depth') { api.current?.setGhost(null); return; }
    const b = body && store.of(body.src)?.bbox, side = draft.ext.rev ? 1 : -1; // 끝까지: 부품의 반대편 끝을 조금 지나는 데까지 보여 준다
    const reach = b ? Math.max(1, ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => side * dot([b[i & 1 ? 3 : 0] - pl.o[0], b[i & 2 ? 4 : 1] - pl.o[1], b[i & 4 ? 5 : 2] - pl.o[2]], pl.n))) + 2 : 100;
    api.current?.setGhost({ pl: plW, list: profileOf(findRegions(draft.sk).regions), span: spanOf(draft, reach), reps: repsOf(draft), op: draft.op });
  }, [phase, draft, plW, version]);

  // ── 바꾸기와 되돌리기
  const commit = (next, from = sk) => { if (!next || next === from) return; hist.current.past.push(from); if (hist.current.past.length > 200) hist.current.past.shift(); hist.current.future = []; setSk(next); };
  const reset = () => { setSteps([]); setVals(['', '']); setField(0); setPicks([]); setDimAt(null); chain.current = null; };
  const back = (a, b) => { const h = hist.current; if (!h[a].length) return; h[b].push(sk); setSk(h[a].pop()); setSel([]); setAsk(null); reset(); };
  const setTool = (t) => { reset(); setAsk(null); setTool0(t); setSel([]); setHot(null); sameArc.current = null; };
  const say = (title, description, bad = true) => toast({ title, description, ...(bad ? { variant: 'destructive' } : {}) });
  const option = (o) => { const r = applyOption(sk, o); if (r.ok) commit(r.sk); else say(r.reason === 'extra' ? '이미 그렇게 되어 있습니다' : '다른 치수와 맞지 않아 걸지 못했습니다', r.reason === 'extra' ? '' : '먼저 걸린 치수나 조건을 풀고 다시 해 보세요.', r.reason !== 'extra'); };
  const changeDim = (id, v) => { const r = setDim(sk, id, v); if (r.ok) commit(refresh(r.sk)); else say(r.reason === 'driven' ? '참고 치수라 바꿀 수 없습니다' : '이 값으로는 만들 수 없습니다', r.reason === 'driven' ? '다른 치수로 이미 정해진 값입니다.' : '다른 치수와 맞지 않습니다. 다른 치수를 풀거나 값을 바꾸세요.'); return r.ok; };
  const remove = (ids) => { const own = ids.filter((i) => !sk.ents[i]?.ref); if (own.length) commit(refresh(removeIds(sk, own))); setSel([]); setHot(null); };

  // ── 도구
  function put(s, typed = vals) {
    const st = [...steps];
    if (!st.length) { setSteps([s]); chain.current = s.pid || null; return; }
    if (tool === 'arc' && st.length < 2) { setSteps([...st, s]); return; }
    if (tool === 'slot' && st.length < 2) { const len = num(typed[0]), v = [s.p[0] - st[0].p[0], s.p[1] - st[0].p[1]], l = Math.hypot(...v); if (l < 0.02) return; setSteps([st[0], len ? { p: [st[0].p[0] + (v[0] / l) * len, st[0].p[1] + (v[1] / l) * len], hv: s.hv, guides: [] } : s]); setField(1); return; }
    const r = build(tool, sk, st, s, typed);
    if (!r) { if (tool === 'arc') say('이 반지름으로는 두 점을 이을 수 없습니다', '두 점 사이 거리의 절반보다 크게 넣으세요.'); return; }
    if (Object.keys(r.sk.ents).length > MAX_ENTS) { say('그림이 너무 큽니다', '한 그림에는 선을 2,500개까지 그릴 수 있습니다.'); return; }
    if (r.bad) say(r.bad, '', false);
    commit(refresh(r.sk)); setVals(['', '']); setField(0);
    if (tool === 'line') {
      const closed = s.pid && !num(typed[0]);
      if (!chain.current) chain.current = r.sk.ents[r.ent].a;
      setSteps(closed ? [] : [{ p: r.sk.pts[r.last], pid: r.last, guides: [] }]);
      if (closed) chain.current = null;
    } else setSteps([]);
  }
  const nearTol = () => 9 / (M.k || 1);
  const snapNow = (at, e, more = {}) => snapAt(sk, refs, at, { tol: nearTol(), grid: e?.altKey ? 0 : grid, magnet: magnet && !e?.altKey, from: steps.length ? steps[steps.length - 1].p : null, ...more });
  const pickNow = (at, withRefs) => { const h = pickAt(sk, at, nearTol(), withRefs ? refs : null); return h && !withRefs && h.id && sk.ents[h.id]?.ref ? null : h; };
  /** 치수를 걸 것. 하나를 고른 뒤에는 글자를 놓으려는 자리와 헷갈리지 않게 더 가까이 가야 잡힌다 */
  const dimPick = (at) => pickAt(sk, at, nearTol() * (picks.length ? 0.55 : 1), refs);
  const same = (a, b) => (a.id || JSON.stringify(a.ref)) === (b.id || JSON.stringify(b.ref));
  /** 치수 넣기: 지금 값으로 걸고 바로 고칠 수 있게 칸을 연다 */
  function placeDim(list, at) {
    const d = dimFrom(sk, list, at);
    setPicks([]); setDimAt(null);
    if (!d) return;
    const v = Math.round(measure(d.sk, d.con) * 1e4) / 1e4, r = addCon(d.sk, { ...d.con, v });
    if (!r.ok) { say('여기에는 치수를 걸 수 없습니다', ''); return; }
    commit(refresh(r.sk));
    if (r.reason === 'extra') say('참고 치수로 넣었습니다', '다른 치수로 이미 정해진 값이라 보여 주기만 합니다.', false);
    else setAsk({ id: r.id, v: String(Math.round(v * 100) / 100), kind: 'dim' });
  }
  function underClick(s) {
    if (!steps.length) { setSteps([s]); return; }
    const [a] = steps; setSteps([]);
    if (dist2(a.p, s.p) < 1e-3) return;
    if (tool === 'u-move') { setUnder((u) => shift(u, a.p, s.p)); return; }
    if (tool === 'u-level') { setUnder((u) => level(u, a.p, s.p)); return; }
    setAsk({ kind: 'scale', a: a.p, b: s.p, v: '', at: [(a.p[0] + s.p[0]) / 2, (a.p[1] + s.p[1]) / 2] });
  }
  const takeLines = (test) => {
    const list = underGeo(under, sheet.geo).filter(test), r = addFixed(sk, list, MAX_ENTS - Object.keys(sk.ents).length);
    if (!r.count) { say('가져올 선이 없습니다', '선을 완전히 감싸도록 끌어 주세요.'); return; }
    commit(r.sk); setTool('fill');
    toast({ title: `선 ${r.count}개를 가져왔습니다`, description: r.left ? `한 번에 넣을 수 있는 수를 넘어 ${r.left}개는 뺐습니다.` : '가져온 선은 도면 자리 그대로 고정됩니다. 두께를 줄 칸만 켜 두세요.' });
  };

  now.current = (type, e, over) => {
    if (phase !== 'draw' || !api.current) return;
    const at = api.current.planeAt(e, plW), h = hold.current;
    if (!at) return;
    if (type === 'down') {
      if (ask) { finishAsk(); }
      const s = snapNow(at, e);
      hold.current = { x: e.clientX, y: e.clientY, at, s };
      if (tool === 'pick') {
        const x = pickNow(at);
        hold.current.pick = x; hold.current.from = sk;
        if (x) { if (!sel.includes(x.id)) setSel(e.shiftKey ? [...sel, x.id] : [x.id]); else hold.current.again = true; }
      } else if (tool === 'u-take') hold.current.box = true;
      else if (tool.startsWith('u-')) underClick({ p: at, guides: [] });
      else if (tool === 'erase') { const x = pickNow(at); if (x) remove([x.id]); } else if (tool === 'fill') {
        const r = regionAt(regions, at);
        if (r) commit({ ...sk, flip: sk.flip.includes(r.key) ? sk.flip.filter((k) => k !== r.key) : [...sk.flip, r.key] });
      } else if (tool === 'fillet') {
        const x = pickNow(at);
        if (x?.type !== 'pt') { say('모서리를 누르세요', '두 선이 만나는 점을 눌러야 합니다.'); return; }
        const r = addFillet(sk, x.id, fillet, sameArc.current?.r === fillet && sk.ents[sameArc.current.id] ? sameArc.current.id : null);
        if (r.error) say(r.error, ''); else { commit(refresh(r.sk)); if (!sameArc.current || sameArc.current.r !== fillet) sameArc.current = { id: r.ent, r: fillet }; }
      } else if (tool === 'dim') {
        const x = dimPick(at), dup = x && picks.some((y) => same(x, y));
        if (picks.length === 2 || (picks.length && (!x || dup))) { if (picks.length === 2 || picks[0].type !== 'pt') placeDim(picks, at); } else if (x) { setPicks([...picks, x]); setDimAt(at); }
      } else put(s);
      return;
    }
    if (type === 'move') {
      last.current = { at, e };
      if (h?.label) { if (!h.moved && Math.hypot(e.clientX - h.x, e.clientY - h.y) < 4) return; setSk({ ...h.from, cons: h.from.cons.map((c) => (c.id === h.label ? { ...c, at } : c)) }); h.moved = true; return; }
      const far = h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 4;
      if (far && (tool === 'pick' || h.box)) {
        if (h.pick && !h.box) {
          const x = h.pick, own = x.type === 'pt' ? new Set([x.id, ...Object.entries(sk.ents).filter(([, z]) => [z.a, z.b, z.c].includes(x.id)).map(([k]) => k)]) : new Set([x.id]);
          h.live = true; h.moved = true;
          const s = x.type === 'pt' ? snapNow(at, e, { skip: own, from: null }) : { p: [h.at[0] + Math.round((at[0] - h.at[0]) / (grid || 0.01)) * (grid || 0.01), h.at[1] + Math.round((at[1] - h.at[1]) / (grid || 0.01)) * (grid || 0.01)] };
          h.to = s; setSnap(x.type === 'pt' ? s : null);
          const r = dragTo(h.from, x, h.at, s.p);
          if (r) setSk(refresh(r));
        } else setMarquee([h.at, at]);
        return;
      }
      if (!over && !h) { setSnap(null); setHot(null); return; }
      if (tool === 'pick' || tool === 'erase') { const x = pickNow(at); setHot(x ? { id: x.id } : null); setSnap(null); api.current.cursor(x ? 'pointer' : ''); return; }
      if (tool === 'fill') { setHot({ region: regionAt(regions, at)?.key }); setSnap(null); return; }
      if (tool === 'fillet') { const x = pickNow(at); setHot(x?.type === 'pt' ? { id: x.id } : null); setSnap(null); return; }
      if (tool === 'dim') { const x = picks.length < 2 ? dimPick(at) : null; setHot(x ? (x.id ? { id: x.id } : { g: x.ref.g }) : null); setSnap(x?.ref?.p ? { p: x.ref.p, t: x.t } : null); setDimAt(at); return; }
      if (tool.startsWith('u-')) { setSnap({ p: at, t: '', guides: [] }); return; }
      setSnap(snapNow(at, e)); api.current.cursor('crosshair');
      return;
    }
    // up
    hold.current = null; setMarquee(null);
    if (!h) return;
    if (h.label) { // 치수 글자: 끌면 자리를 옮기고, 누르기만 하면 값을 고친다
      const { from } = h, c = from.cons.find((x) => x.id === h.label);
      if (h.moved) { setSk(from); commit({ ...from, cons: from.cons.map((x) => (x === c ? { ...x, at } : x)) }, from); } else if (c && !c.drv) setAsk({ id: c.id, v: String(Math.round(c.v * 100) / 100), kind: 'dim' });
      return;
    }
    const far = Math.hypot(e.clientX - h.x, e.clientY - h.y) > 6, box = [Math.min(h.at[0], at[0]), Math.min(h.at[1], at[1]), Math.max(h.at[0], at[0]), Math.max(h.at[1], at[1])], within = (c) => c[0] >= box[0] && c[0] <= box[2] && c[1] >= box[1] && c[1] <= box[3], all = (g) => (g.k === 'circle' ? within([g.c[0] - g.r, g.c[1] - g.r]) && within([g.c[0] + g.r, g.c[1] + g.r]) : within(g.a) && within(g.b));
    if (h.box) { if (far) takeLines(all); return; }
    if (tool === 'pick') {
      if (h.moved && h.pick) {
        let next = sk;
        if (h.pick.type === 'pt' && h.to?.pid) { const m = mergePts(h.from, h.to.pid, h.pick.id), r = m && solve(m); if (r?.ok) next = refresh(prune(r.sk)); }
        setSnap(null); setSk(h.from); commit(next === h.from ? null : next, h.from);
        if (next === h.from) say('치수로 정해진 선이라 움직이지 않습니다', '치수를 바꾸거나 조건을 풀면 움직입니다.', false);
        return;
      }
      if (far && !h.pick) { const ids = Object.entries(sk.ents).filter(([, x]) => !x.ref && all(geoOf(sk, x))).map(([k]) => k); setSel(e.shiftKey ? [...new Set([...sel, ...ids])] : ids); return; }
      if (!h.pick && !e.shiftKey) setSel([]);
      if (h.again) setSel(e.shiftKey ? sel.filter((i) => i !== h.pick.id) : [h.pick.id]);
      return;
    }
    // 누른 채 끌어서 그리기 (사각형·원·선)
    if (far && steps.length === 1 && ['rect', 'rect2', 'circle', 'line', 'slot'].includes(tool) && h.s && dist2(h.s.p, steps[0].p) < 1e-9) put(snapNow(at, e));
  };
  useEffect(() => { hooks.event = (...a) => now.current(...a); }, []);
  const dimDown = (e, c) => { if (e.button !== 0) return; e.stopPropagation(); setAsk(null); setSel([c.id]); hold.current = { x: e.clientX, y: e.clientY, label: c.id, from: sk }; };

  // ── 값 넣는 칸
  function finishAsk() {
    if (!ask) return;
    const v = Number(ask.v);
    if (ask.kind === 'dim') { const c = sk.cons.find((x) => x.id === ask.id); if (ask.v === '' || !Number.isFinite(v) || !c || Math.abs(v - Math.round(c.v * 100) / 100) < 1e-9 || changeDim(ask.id, v)) setAsk(null); return; }
    if (v > 0) { setUnder((u) => calibrate(u, ask.a, ask.b, v)); toast({ title: '도면 크기를 맞췄습니다', description: `두 점 사이를 ${v} mm 로 했습니다.` }); setTool('u-move'); }
    setAsk(null);
  }
  const goDepth = () => { reset(); setAsk(null); setSel([]); setHot(null); setSnap(null); if (!name || Object.values(NAMES).includes(name)) setName(NAMES[feat.op]); setPhase('depth'); };
  const cancel = () => { if (sk !== first.current && Object.keys(sk.ents).length && !window.confirm('그린 것을 저장하지 않고 나갈까요?')) return; onCancel(); };
  const done = () => onDone({ ...draft, name: name.trim() || NAMES[feat.op] }, draw.canHost && (feat.op === 'cut' || target === 'host' || draw.feat) ? 'host' : 'new');

  // ── 단축키
  const keys = useRef(null);
  keys.current = (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName) || document.querySelector('[role="dialog"]')) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, run = (fn) => { e.preventDefault(); fn(); };
    if (phase !== 'draw') { if (k === 'enter' && !problem) run(done); return; }
    if (mod && k === 'z') run(() => (e.shiftKey ? back('future', 'past') : back('past', 'future')));
    else if (mod && k === 'y') run(() => back('future', 'past'));
    else if (mod && k === 'a') run(() => { setTool0('pick'); setSel(Object.entries(sk.ents).filter(([, x]) => !x.ref).map(([i]) => i)); });
    else if (mod || e.altKey) return;
    else if (k === 'escape') { if (steps.length || picks.length) reset(); else if (tool !== 'pick') setTool('pick'); else setSel([]); } else if (steps.length && FIELDS[tool] && /^[0-9.]$/.test(k)) run(() => { const f = tool === 'slot' ? steps.length - 1 : field; setVals(vals.map((v, i) => (i === f ? `${v}${k}`.slice(0, 9) : v))); });
    else if (steps.length && k === 'tab') run(() => setField((field + 1) % (tool === 'slot' ? 1 : FIELDS[tool]?.length || 1)));
    else if (steps.length && k === 'backspace') run(() => { const f = tool === 'slot' ? steps.length - 1 : field; if (vals[f]) setVals(vals.map((v, i) => (i === f ? v.slice(0, -1) : v))); else reset(); });
    else if (k === 'enter') { if (steps.length && vals.some((v) => num(v)) && snap) run(() => put(snap)); else if (steps.length) run(reset); } else if ((k === 'delete' || k === 'backspace') && sel.length) run(() => remove(sel));
    else if (k === 'x' && sel.some((i) => sk.ents[i])) run(() => commit(toggleAux(sk, sel)));
    else if (k === 'h' || k === 'home') run(() => look('draw'));
    else { const t = TOOLS.find((x) => x[3].toLowerCase() === k); if (t) run(() => setTool(t[0])); }
  };
  useEffect(() => { const f = (e) => keys.current(e); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);

  // ── 미리 보기
  const blank = useMemo(emptySketch, []);
  const pv = steps.length && snap && FIELDS[tool] ? build(tool, blank, steps.map(bare), bare(snap), vals)?.sk || null : null;
  const live = steps.length && snap && FIELDS[tool] ? sizes(tool, steps, snap, pv) : null;
  const dimPv = useMemo(() => { if (!picks.length || !dimAt || (picks.length === 1 && picks[0].type === 'pt')) return null; const d = dimFrom(sk, picks, dimAt); return d && { sk: d.sk, con: { ...d.con, id: 'x', v: measure(d.sk, d.con) } }; }, [picks, dimAt, sk]);
  const askAt = ask && (() => { if (ask.at) return M.px(ask.at); const c = sk.cons.find((x) => x.id === ask.id); return c ? M.px(dimShape(sk, c, 26 / (M.k || 1)).at) : null; })();
  const hint = HINT[tool] || TOOLS.find((t) => t[0] === tool)?.[4], hudAt = snap && live && M.px(snap.p);

  const layUnder = (id) => { if (tool.startsWith('u-')) setTool('pick'); setUnder(id ? { file: id, page: 1, s: 0, rot: 0, at: area.c, op: 0.8 } : null); };
  const underProps = {
    drawings, under, sheet: sheet && sheet.file === under?.file && sheet.page === (under?.page || 1) ? sheet : null, state: sheetState, tool, onTool: (t) => setTool(tool === t ? 'pick' : t), onUpload: async (l) => { const id = await onUpload(l); if (id) layUnder(id); }, onFile: layUnder,
    onChange: (c) => setUnder((u) => ({ ...u, ...c })), onImport: () => takeLines(() => true),
  };
  // 처음 깔 때의 크기: 단위를 알면 그대로, 모르면 종이 크기나 면 크기에 맞춘다
  useEffect(() => { if (sheet && under && !under.s && sheet.file === under.file) { const u = { ...under, s: sheet.mm || (area.r * 2) / Math.max(sheet.w, sheet.h) }; setUnder(u); areaNow.current = wide(u, sheet); look('draw'); } }, [sheet, under]);

  return (
    <>
      {phase === 'draw' && <SketchLayer m={M} sk={sk} refs={refs} regions={regions} open={tool === 'line' && steps.length ? [] : open} info={info} sel={sel} hot={hot} under={under?.s ? under : null} sheet={underProps.sheet} preview={pv} snap={snap} dim={dimPv} marquee={marquee} showCons={showCons} extra={steps.length && snap && tool.startsWith('u-') ? [[steps[0].p, snap.p]] : null} onDim={dimDown} onCon={(id, add) => setSel(add ? [...sel, id] : [id])} />}
      {phase === 'draw' && (
        <div className="absolute left-2 top-2 z-20 flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-0.5 rounded-lg border bg-card/95 p-1 shadow-sm" data-studio-panel="" role="toolbar" aria-label="그리기 도구">
          {TOOLS.map(([id, label, Icon, k, , short]) => <button key={id} type="button" aria-pressed={tool === id} aria-label={label} title={`${label} (${k})`} onClick={() => setTool(id)} className={`flex h-11 min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-md px-1 text-micro ${tool === id ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'}`}><Icon className="h-4 w-4" />{short || label}</button>)}
          <span className="mx-1 h-5 w-px bg-border" />
          <button type="button" aria-label="그리기 되돌리기" title="되돌리기 (Ctrl+Z)" disabled={!hist.current.past.length} onClick={() => back('past', 'future')} className={`${btn(false)} disabled:opacity-40`}><Undo2 className="h-4 w-4" /></button>
          <button type="button" aria-label="그리기 다시 하기" title="다시 하기 (Ctrl+Y)" disabled={!hist.current.future.length} onClick={() => back('future', 'past')} className={`${btn(false)} disabled:opacity-40`}><Redo2 className="h-4 w-4" /></button>
          <button type="button" aria-label="정면으로 보기" title="정면으로 보기 (H)" onClick={() => look('draw')} className={btn(false)}><Focus className="h-4 w-4" /></button>
          <button type="button" aria-pressed={magnet} title="점과 선에 달라붙기. Alt 를 누르는 동안은 꺼집니다" onClick={() => setMagnet((v) => !v)} className={`${btn(false)} ${magnet ? 'text-primary' : 'opacity-60'}`}><Magnet className="h-4 w-4" /></button>
          <button type="button" aria-pressed={showCons} aria-label="걸린 조건 모두 보기" title="걸린 조건 모두 보기 (수평·접하게 등)" onClick={() => setShowCons((v) => !v)} className={`${btn(false)} ${showCons ? 'text-primary' : 'opacity-60'}`}>⊥</button>
          <select value={grid} onChange={(e) => setGrid(Number(e.target.value))} aria-label="눈금 간격" title="눈금 간격" className="h-8 rounded-md border bg-background px-1 text-caption">{[[0, '눈금 없음'], [0.1, '0.1 mm'], [0.5, '0.5 mm'], [1, '1 mm'], [5, '5 mm']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          {tool === 'fillet' && <label className="flex items-center gap-1 pl-1 text-caption">반지름<input type="number" value={fillet} min={0.1} step={0.5} onChange={(e) => { const v = Number(e.target.value); if (v > 0) setFillet(v); }} aria-label="모서리 반지름" className="h-8 w-16 rounded-md border bg-background px-1.5 text-caption tabular-nums" />mm</label>}
        </div>
      )}
      {phase === 'draw' && <p className="pointer-events-none absolute bottom-3 left-1/2 z-10 max-w-[90%] -translate-x-1/2 rounded-full bg-foreground/85 px-3 py-1.5 text-center text-caption text-background" data-sketch-hint="">{hint}</p>}
      {phase === 'draw' && hudAt && (
        <div className="pointer-events-none absolute z-20 space-y-0.5 rounded-md border bg-card/95 px-2 py-1 text-caption shadow-sm" style={{ left: hudAt[0] + 16, top: hudAt[1] + 16 }} data-sketch-size="">
          {FIELDS[tool].map((l, i) => ((tool === 'slot' ? i <= steps.length - 1 : tool !== 'arc' || steps.length > 1) ? <p key={l} className={`tabular-nums ${vals[i] ? 'font-semibold text-primary' : ''}`}>{FIELDS[tool].length > 1 && tool !== 'slot' && i === field ? '▸ ' : ''}{l} {vals[i] || (Math.round((live[i] || 0) * 100) / 100)} mm</p> : null))}
          <p className="text-micro text-muted-foreground">숫자를 치고 Enter{FIELDS[tool].length > 1 && tool !== 'slot' ? ', Tab 으로 다음 칸' : ''}</p>
        </div>
      )}
      {phase === 'draw' && askAt && (
        <form className="absolute z-30 flex items-center gap-1 rounded-md border bg-card p-1 shadow-lg" style={{ left: askAt[0] - 52, top: askAt[1] - 18 }} onSubmit={(e) => { e.preventDefault(); finishAsk(); }} data-studio-panel="">
          <input autoFocus type="number" step="any" value={ask.v} placeholder={ask.kind === 'scale' ? '실제 길이' : ''} onFocus={(e) => e.target.select()} onChange={(e) => setAsk({ ...ask, v: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setAsk(null); } }} aria-label={ask.kind === 'scale' ? '두 점 사이 실제 길이' : '치수 값'} className="h-7 w-20 rounded border bg-background px-1.5 text-caption tabular-nums" />
          <button type="submit" className="h-7 rounded bg-primary px-2 text-micro text-primary-foreground">넣기</button>
        </form>
      )}
      {panel && createPortal(
        <SketchPanel phase={phase} host={host} sk={sk} info={info} regions={regions} open={open} sel={sel} problem={problem} editing={!!draw.feat} onOption={option} onRemove={remove} onAux={() => commit(toggleAux(sk, sel))} onDim={changeDim} onPickDim={(id) => setSel([id])} onNext={goDepth} onBack={() => setPhase('draw')} onCancel={cancel} onDone={done} under={underProps}
          feat={feat} onFeat={(f) => { if (f.op !== feat.op && Object.values(NAMES).includes(name)) setName(NAMES[f.op]); setFeat(f); }} target={target} canHost={draw.canHost} onTarget={setTarget} name={name} onName={setName} />, panel)}
    </>
  );
}
