import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Camera, ChevronDown, Download, FileText, Files, HelpCircle, Layers, Loader2, Magnet, MessageCircle, MousePointer2, Move3d, PackageCheck, PanelLeft, PanelRight, PencilRuler, Power, Redo2, RefreshCw, Rotate3d, Ruler, Scissors, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/use-toast';
import AssemblyCanvas from '@/components/assembly/AssemblyCanvas';
import BottomSheet from '@/components/assembly/BottomSheet';
import CheckPanel, { issuesOf } from '@/components/assembly/CheckPanel';
import DrawingPane, { isDrawing } from '@/components/assembly/DrawingPane';
import ItemPanel from '@/components/assembly/ItemPanel';
import PadPanel, { PadBar, useTouching } from '@/components/assembly/PadPanel';
import PartShelf from '@/components/assembly/PartShelf';
import PartTree from '@/components/assembly/PartTree';
import StartPanel from '@/components/assembly/StartPanel';
import useAssemblyState from '@/components/assembly/useAssemblyState';
import useKeyboard from '@/components/assembly/useKeyboard';
import useStudioChat from '@/components/assembly/useStudioChat';
import { asmKey, SaveConflict, saveAssembly } from '@/lib/assembly/api';
import { forChat } from '@/lib/assembly/chatFiles';
import { snapshotOf } from '@/lib/assembly/partData';
import { partsKey, saveTeamPart, useTeamParts } from '@/lib/assembly/teamParts';
import { recipeColor } from '@/lib/cad/partRecipe';
import { designItems, fillHoles, sameHoles, stdItems, stepItems, syncDesign, turnItem } from '@/lib/assembly/importers';
import { add, boxCenter, boxOf, boxSize, boxUnion, mul, qAxis, qRot } from '@/lib/assembly/math';
import { addItems, cleanAssembly, cleanSize, copyItems, DRAWABLE, fitList, flagIds, freeName, hiddenIds, moveItem, partCounts, partKey, removeItem, setFeats, shapeKey, swapPart, uid, updateItem, withChildren } from '@/lib/assembly/model';
import { stickAxis } from '@/lib/assembly/pad';
import { boltAxis, seatOf } from '@/lib/assembly/seat';
import { createShapeStore, readModel } from '@/lib/assembly/shapeStore';
import { placeOn } from '@/lib/assembly/snap';
import { holdEdge, planeOfFace, sizeFeats } from '@/lib/sketch/feature';
import { cadCall } from '@/lib/cad/cadClient';
import { cleanAnyParams, defaultParams, TEMPLATES, templateOf } from '@/lib/cad/catalog';
import { addProtoFiles, errorText, protoKeys, signProtoFile, uploadProtoFile } from '@/lib/prototypeApi';
import { isModelFile } from '@/lib/protoModel';
import { useLeaveGuard } from '@/lib/useLeaveGuard';

// 데이터시트 값 확인 화면은 쓸 때만 받는다 (PDF 도구가 크다)
const SheetRoom = lazy(() => import('@/components/assembly/SheetRoom'));
const SketchRoom = lazy(() => import('@/components/assembly/SketchRoom'));
const DrawingRoom = lazy(() => import('@/components/assembly/DrawingRoom'));
const RunRoom = lazy(() => import('@/components/assembly/RunRoom'));
const MakeRoom = lazy(() => import('@/components/assembly/MakeRoom'));
const ChatPanel = lazy(() => import('@/components/assembly/ChatPanel'));

const TOOLS = [['select', '고르기', MousePointer2, 'Q'], ['move', '옮기기', Move3d, 'W'], ['rotate', '돌리기', Rotate3d, 'E'], ['measure', '재기', Ruler, 'T']];
const NO_MARKS = [], NO_SEL = new Set();
const VIEWS = [['iso', '비스듬히'], ['front', '앞'], ['back', '뒤'], ['left', '왼쪽'], ['right', '오른쪽'], ['top', '위'], ['bottom', '아래']];
const tbtn = (on) => `flex h-9 items-center gap-1.5 rounded-md px-2 text-caption ${on ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-secondary'}`;
const save2 = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const safe = (s) => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || 'assembly';

function Help({ onClose }) {
  const rows = [['채팅으로 고치기', '위쪽 채팅을 누르고 “위로 2 mm 올려 줘”처럼 말합니다. 부품표(엑셀)나 데이터시트를 넣으면 부품이 바로 3D 에 들어갑니다.'], ['부품 넣기', '왼쪽 부품함의 카드를 끌어 화면의 부품 위에 놓습니다. 카드를 누르기만 하면 커서를 따라다닙니다.'], ['부품 옮기기', '부품을 한 번 눌러 고른 다음 끕니다. 다른 면 위로 가면 그 면에 붙습니다. Shift 를 누르고 있으면 지금 면에서만 움직입니다.'], ['화면 돌리기', '빈 곳이나 고르지 않은 부품을 끕니다. 휠은 확대, 오른쪽 단추로 끌면 화면 이동입니다.'], ['90° 돌리기', '끄는 중이나 고른 뒤에 R'], ['조금씩 옮기기', '화살표 키 (Shift 와 함께 10배), PageUp·PageDown 은 위아래'], ['면에 그리기', '위쪽 그리기(S)를 누르고 평평한 면을 누르면 그 면을 정면으로 봅니다. 선·사각형·원을 그리고 치수를 넣은 다음 두께를 정하면 살이 붙거나 파입니다. 올린 STEP 원본은 바뀌지 않습니다.'], ['작동 보기', '위쪽 작동을 누르면 제품을 켜 볼 수 있습니다. 화면의 버튼을 누르거나 숫자 키를 누르면 LED 가 켜지고 모터가 돕니다. 배터리 시간과 온도는 어림 계산입니다.'], ['도면 만들기', '내보내기에서 도면 만들기를 누르면 조립 전체나 부품 하나를 앞·위·옆에서 본 도면으로 만들어 PDF 와 DXF 로 내려받습니다.'], ['마무리', '조립이 끝나면 위쪽 마무리를 누릅니다. 금형 검사, 부품표와 견적 초안, 고객에게 보낼 3D 링크, 공장에 보낼 묶음을 차례로 만듭니다. 고객 링크와 공장 묶음에는 단가가 들어가지 않습니다.'], ['되돌리기', 'Ctrl+Z, 다시 하기 Ctrl+Y'], ['복사·빼기', 'Ctrl+D, Delete'], ['크게 보기', '부품을 고르고 F, 숨기기 H']];
  return (
    <div className="absolute right-3 top-14 z-20 w-80 rounded-xl border bg-card p-4 shadow-lg" data-studio-panel="">
      <div className="flex items-center justify-between"><h2 className="text-label font-semibold">사용 방법</h2><Button size="sm" variant="ghost" onClick={onClose}>닫기</Button></div>
      <dl className="mt-2 space-y-2">{rows.map(([t, d]) => <div key={t}><dt className="text-caption font-medium">{t}</dt><dd className="text-caption text-muted-foreground">{d}</dd></div>)}</dl>
    </div>
  );
}

// 통합 설계실 한 화면: 부품 목록·부품함 | 3D | 속성·검사. 조립안(row) 하나를 연다
// 휴대폰(wide 아님)에서는 조작판과 채팅으로 고르고, 옮기고, 넣는다. 그리기·데이터시트 값 확인·도면 만들기·마무리는 컴퓨터에서 한다
export default function StudioRoom({ project, user, row: first, rows, onOpen, wide }) {
  const qc = useQueryClient();
  const [row, setRow] = useState(first), [title, setTitle] = useState(first?.title || `조립 ${rows.length + 1}`);
  const { asm, now, apply, quiet, undo, redo, canUndo, canRedo, last } = useAssemblyState(() => cleanAssembly(first?.data));
  const [store, setStore] = useState(null);
  useEffect(() => { const s = createShapeStore({ sign: (fid) => signProtoFile(project.id, fid) }); setStore(s); return () => s.close(); }, [project.id]);
  const [sel, setSel] = useState(null), [tool, setTool] = useState('select'), [magnet, setMagnet] = useState(true), [step, setStep] = useState(0.5);
  const [cut, setCut] = useState(null), [explode, setExplode] = useState(0), [ruler, setRuler] = useState(null), [help, setHelp] = useState(false);
  const [pane, setPane] = useState(null), [left, setLeft] = useState(wide), [right, setRight] = useState(wide);
  const [busy, setBusy] = useState(''), [saving, setSaving] = useState('idle'), [conflict, setConflict] = useState(null), [savedAt, setSavedAt] = useState(first?.updated_date || null);
  const [result, setResult] = useState(null), [checking, setChecking] = useState(false), [withBase, setWithBase] = useState(false), [picked, setPicked] = useState(null);
  const [draw, setDraw] = useState(null), [drawPhase, setDrawPhase] = useState('draw'), [panel, setPanel] = useState(null); // draw: 그리는 중 { host, p, q, pl, feat, phase, canHost }
  const [make, setMake] = useState(false); // 마무리: 금형 검사, 부품표와 견적, 고객 보기, 공장 전달
  const [print, setPrint] = useState(null); // 도면 만들기: 'all' 이나 부품 id
  const [run, setRun] = useState(false), [runView, setRunView] = useState({ press: NO_SEL, ghosts: [] }), runOn = useRef({ press: null, pick: null }); // 작동 보기: 켜 보는 동안에는 자리를 옮기지 않는다
  const sketchOn = useRef({ event: null, view: null });
  const api = useRef(null), saved = useRef(asm), savedTitle = useRef(title), lock = useRef(false), paramTimer = useRef({});
  const [talk, setTalk] = useState(false); // 채팅: 휴대폰은 아래 칸, 컴퓨터는 오른쪽 칸
  const [peek, setPeek] = useState(NO_SEL); // 속에 넣은 부품이 보이게 잠깐 비쳐 보이는 겉 부품. 보기만 바꾸고 조립에는 저장하지 않는다
  const [sheet, setSheet] = useState(null); // 휴대폰에서 아래로 올린 창: add 부품함, list 부품 목록, info 부품 정보
  const version = useSyncExternalStore(store?.subscribe || (() => () => {}), store?.version || (() => 0));
  const files = project.files || [];
  const { data: teamRows = [] } = useTeamParts(project.tenant_id), team = useMemo(() => teamRows.filter((r) => !r.archived && snapshotOf(r)), [teamRows]);
  const [shelf, setShelf] = useState('전체'), [maker, setMaker] = useState(null); // maker: 데이터시트 값 확인 화면 { file, row }

  // ── 형상 불러오기
  const loadShelf = () => store.loadStd().catch((e) => toast({ title: '부품함을 불러오지 못했습니다', description: errorText(e), variant: 'destructive' }));
  useEffect(() => { if (store) { store.ensure(asm, files); if (wide) loadShelf(); } }, [store, wide]);
  useEffect(() => {
    if (!store) return;
    store.ensure(asm, files);
    for (const [did, d] of Object.entries(asm.designs)) store.loadDesign(did, d)?.then((parts) => parts && quiet((a) => syncDesign(a, did, parts))).catch(() => {});
  }, [asm.items, asm.designs, store, files.length]);
  const broken = useMemo(() => (store ? [...store.files.entries()].filter(([fid, f]) => f.state === 'error' && asm.items.some((i) => i.src.file === fid)) : []), [store, version, asm.items]);
  const ready = useMemo(() => !!store && asm.items.every((i) => { const k = shapeKey(i.src); return !k || store.get(k) || store.editOf(i.src)?.state === 'error' || ['error', 'ready'].includes(store.files.get(i.src.file)?.state) || store.designs.get(i.src.design)?.state === 'error' || store.parts.get(partKey(i.src))?.state === 'error'; }), [store, version, asm.items]);
  // 형상을 못 연 부품은 검사에 들어가지 않는다. 겹친 곳이 없다고 말하지 않게 따로 센다
  const lost = useMemo(() => (ready ? asm.items.filter((i) => { const k = shapeKey(i.src); return k && !store.get(k); }).length : 0), [ready, store, version, asm.items]);
  const loading = !ready || [...(store?.designs.values() || [])].some((d) => d.state === 'loading');

  // 그림을 고치는 동안에는 그 그림을 넣기 전의 모양을 보여 준다
  const viewItems = useMemo(() => {
    if (!draw?.feat) return asm.items;
    return asm.items.map((i) => { if (i.id !== draw.host?.id) return i; const { feats = [], ...src } = i.src, cut = feats.slice(0, Math.max(0, feats.findIndex((f) => f.id === draw.feat.id))); return { ...i, src: cut.length ? { ...src, feats: cut } : src }; });
  }, [asm.items, draw]);
  useEffect(() => { if (draw?.feat && store) store.ensure({ ...asm, items: viewItems }, files); }, [viewItems, store]);
  const hidden = useMemo(() => hiddenIds(asm.items), [asm.items]), ghosts = useMemo(() => flagIds(asm.items, 'ghost'), [asm.items]), locks = useMemo(() => flagIds(asm.items, 'locked'), [asm.items]);
  const item = asm.items.find((i) => i.id === sel) || null;
  const selection = useMemo(() => (item ? (item.src.kind === 'group' ? withChildren(asm.items, item.id) : new Set([item.id])) : new Set()), [item, asm.items]);
  const runGhosts = useMemo(() => (run ? new Set([...ghosts, ...runView.ghosts]) : peek.size && !cut && !draw ? new Set([...ghosts, ...peek]) : ghosts), [run, ghosts, runView, peek, cut, draw]);
  const nameOf = useCallback((id) => { const i = now.current.items.find((x) => x.id === id); return i ? `${i.name}${hiddenIds(now.current.items).has(id) ? ' (숨김)' : ''}` : '넣는 부품'; }, [now]);

  // ── 겹침 검사: 놓은 뒤 전체를 본다 (끄는 중에는 nearCheck 가 움직이는 부품만 본다)
  useEffect(() => {
    if (!asm.items.length) { setResult(null); return undefined; }
    if (!store || !ready || loading || draw) return undefined;
    let alive = true;
    const t = setTimeout(() => {
      setChecking(true);
      store.check(fitList(asm.items, { pins: store.hasPins }, boltAxis), { withBase }).then((r) => { if (alive && r) { setResult(r); setChecking(false); } }).catch((e) => { console.error('assembly check', e); if (alive) { setResult(null); setChecking(false); } });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [store, ready, loading, asm.items, version, withBase, draw]);
  const nearCheck = useCallback((items, moving) => store.near(fitList(items, { pins: store.hasPins }, boltAxis), moving), [store]);
  const issues = useMemo(() => issuesOf(result, nameOf).filter((i) => i.ids.every((id) => asm.items.some((x) => x.id === id))), [result, asm.items, nameOf]);
  const bad = useMemo(() => new Set(issues.filter((i) => i.kind === 'overlap' && !i.base).flatMap((i) => i.ids)), [issues]);
  const marks = useMemo(() => issues.filter((i) => i.at).slice(0, 200).map((i) => ({ at: i.at, kind: i.kind, focus: i.key === picked })), [issues, picked]);

  // ── 저장
  const dirty = asm !== saved.current || (!!row && title !== savedTitle.current);
  useLeaveGuard(dirty && saving !== 'saving', { message: '방금 바꾼 조립을 저장하는 중입니다. 떠날까요?' });
  const save = useCallback(async (opt = {}) => {
    if (lock.current) return;
    const cur = now.current;
    if (!opt.row && !row && !cur.items.length) return;
    lock.current = true; setSaving('saving');
    try {
      const sum = result ? { overlaps: result.overlaps.filter((o) => !o.base).length, tight: result.tight.length, bolts: result.bolts.filter((o) => !o.base).length, ...(lost ? { unchecked: lost } : {}), checked_at: new Date().toISOString() } : null;
      const r = await saveAssembly({ row: opt.row === undefined ? row : opt.row, project, title: opt.title || title, asm: cur, summary: sum, user });
      saved.current = cur; savedTitle.current = opt.title || title;
      setRow(r); setSavedAt(new Date().toISOString()); setSaving('idle'); setConflict(null);
      if (opt.title) setTitle(opt.title);
      qc.invalidateQueries({ queryKey: asmKey(project.id) });
    } catch (e) {
      if (e instanceof SaveConflict) { setConflict(e.row); setSaving('idle'); } else { console.error('saveAssembly', e); setSaving('error'); }
    }
    lock.current = false;
  }, [row, title, project, user, result, lost, qc, now]);
  useEffect(() => {
    if (!dirty || conflict || saving === 'saving') return undefined;
    const t = setTimeout(() => save(), saving === 'error' ? 15000 : 2500);
    return () => clearTimeout(t);
  }, [asm, title, dirty, conflict, saving, save]);

  const saveNow = useRef(null);
  saveNow.current = () => { if (dirty && !conflict) save(); };
  useEffect(() => { // 휴대폰에서 다른 앱으로 넘어가면 기다리지 않고 바로 저장한다
    if (wide) return undefined;
    const f = () => { if (document.visibilityState === 'hidden') saveNow.current(); };
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f);
  }, [wide]);

  // ── 부품 넣기·옮기기
  const teamShot = useRef({}); // 부품함에서 잡은 팀 부품의 사본. 놓을 때 조립에 같이 담는다
  const onPlace = (it, at) => { const id = uid(), k = partKey(it.src); apply((a) => addItems(a, [{ ...it, id, name: freeName(a.items, it.name), p: at.p, q: at.q, on: at.on, parent: at.parent }], null, k && !a.parts[k] ? { [k]: teamShot.current[k] } : null)); setSel(id); setTool('select'); };
  const onMove = (id, at) => apply((a) => { const it = a.items.find((i) => i.id === id), keep = !at.parent && a.items.find((i) => i.id === it?.parent)?.src.kind === 'group'; return moveItem(a, id, at.p, at.q, { on: at.on, parent: keep ? it.parent : at.parent }); });
  const grab = (src, name, e, color) => { document.activeElement?.blur?.(); if (src.kind === 'block') store.ensure({ items: [{ src }], designs: {} }); if (api.current) { setExplode(0); setTool('select'); api.current.begin({ id: '__new', name, src, ...(color ? { color } : {}), p: [0, 0, 0], q: [0, 0, 0, 1], parent: null }, { x: e.clientX, y: e.clientY }); } };
  const keyAdd = (src, name, color) => {
    store.ensure({ items: [{ src }], designs: {}, parts: teamShot.current });
    if (!wide) { setSheet(null); setExplode(0); }
    const go = (n = 0) => {
      const rec = store.of(src), failed = store.parts.get(partKey(src))?.state === 'error';
      if (!rec?.pick) { if (!wide && !failed && n === 2) setBusy(`${name} 만드는 중`); if (!failed && n < (wide ? 40 : 300)) setTimeout(() => go(n + 1), 100); else if (!wide) setBusy(''); return; }
      if (!wide) { // 휴대폰: 화면 가운데에 보이는 곳에 놓는다. 자리는 조이스틱으로 맞춘다
        const at = api.current?.middle({ src });
        setBusy('');
        if (at) onPlace({ src, name, ...(color ? { color } : {}) }, at);
        return;
      }
      const b = api.current?.bounds(), at = b ? [b[3] + 15 + (rec.bbox[3] - rec.bbox[0]) / 2, (b[1] + b[4]) / 2, b[2]] : [0, 0, 0];
      onPlace({ src, name, ...(color ? { color } : {}) }, placeOn({ id: null, t: 0, point: at, n: [0, 0, 1], face: null }, { shape: rec.pick, seat: { ...seatOf(src), into: false } }, { step, magnet: false }));
    };
    go();
  };
  /** 팀 부품 잡기: 형상을 먼저 만들게 하고, 넣을 때의 값을 사본으로 남긴다 */
  const takeTeam = (r) => { const src = { kind: 'part', part: r.id, rev: r.rev || 1 }, k = partKey(src), s = snapshotOf(r); teamShot.current = { ...teamShot.current, [k]: s }; store.loadPart(k, s.recipe).catch((e) => toast({ title: '부품 모양을 만들지 못했습니다', description: errorText(e), variant: 'destructive' })); return [src, r.name, recipeColor(s.recipe)]; };
  const grabTeam = (r, e) => { const [src, name, color] = takeTeam(r); grab(src, name, e, color); };
  const keyTeam = (r) => keyAdd(...takeTeam(r));
  const swapTeam = (r) => { const s = snapshotOf(r), k = `${r.id}@${r.rev || 1}`; store.loadPart(k, s.recipe).catch(() => {}); apply((a) => swapPart(a, r.id, r.rev || 1, s)); };
  const copy = () => { if (!item) return; const b = api.current?.boxOf(item.id), d = b ? boxSize(b)[0] + 3 : 10; let ids; apply((a) => { const r = copyItems(a, item.id, [d, 0, 0]); ids = r.ids; return r.asm; }); if (ids) setSel(ids[0]); };
  const remove = () => { if (!item) return; apply((a) => removeItem(a, item.id)); setSel(null); };
  const flag = (id, f) => apply((a) => updateItem(a, id, f), `flag${id}`);
  /** 90° 돌리기. 면에 붙은 부품은 돌린 뒤에도 그 면에 닿게 높이를 맞춘다 */
  const spin = (axis) => {
    const b = item && api.current?.boxOf(item.id);
    if (!b || locks.has(item.id)) return;
    apply((a) => turnItem(a, item.id, qAxis(axis, 90), boxCenter(b), seatOf(item.src).into ? null : store.of(item.src)?.pick?.V || null));
  };
  // ── 휴대폰 조작판
  const talking = talk && !run && !draw, pad = !wide && !!item && !run && !draw && !talking && tool !== 'measure';
  const hit = useTouching({ on: pad && ready && !loading, id: sel, items: asm.items, moving: selection, check: nearCheck, api, nameOf });
  const padMove = (aim, n, tag) => { const s = api.current; if (!s) return; if (explode) setExplode(0); const { right, up } = s.axes(); slide(mul(stickAxis(right, up, aim), step * n), tag); };
  /** 돌리기는 세운 축으로, 눕히기는 보고 있는 방향의 가로축으로 90° */
  const padTurn = (way) => { const s = api.current; if (!s) return; if (explode) setExplode(0); const { right, up } = s.axes(); spin(way === 'flat' ? [0, 0, 1] : stickAxis(right, up, { dx: 1, dy: 0, dz: 0 })); };
  const padSocket = () => { const at = api.current?.socket(item.id); if (at) onMove(item.id, at); else toast({ title: '가까이에 맞는 구멍이 없습니다', description: '조이스틱으로 구멍 가까이 옮긴 다음 다시 눌러 주세요.' }); };
  const openSheet = (k) => { setSheet(k); if (k === 'add') loadShelf(); };

  const slide = (d, tag) => item && !locks.has(item.id) && apply((a) => { const i = a.items.find((x) => x.id === item.id); return moveItem(a, i.id, add(i.p, d), i.q); }, tag);

  // ── 파일 넣기
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: protoKeys.project(project.id) }), qc.invalidateQueries({ queryKey: protoKeys.list })]);
  const addModel = (meta) => {
    const f = store.files.get(meta.id);
    if (f?.state !== 'ready') throw new Error(f?.error || '파일을 열지 못했습니다');
    const list = stepItems(meta, f.parts, now.current.items), first = !now.current.items.length;
    apply((a) => addItems(a, list));
    if (first) { setSel(null); return; }
    setSel(list[0].id); if (!wide) { toast({ title: `${meta.name} 을 넣었습니다`, description: '파일에 적힌 자리 그대로 놓았습니다. 아래 조이스틱으로 옮기세요.' }); return; }
    setTool('move'); // 다른 부품이 이미 있으면 바로 옮길 수 있게 손잡이를 단다
    toast({ title: `${meta.name} 을 넣었습니다`, description: '파일에 적힌 자리 그대로 놓았습니다. 화살표 손잡이를 끌어 옮기세요.' });
  };
  const openStep = async (f) => { setBusy(`${f.name} 여는 중 (큰 파일은 잠시 걸립니다)`); try { await store.loadFile(f.id, f.name); addModel(f); } catch (e) { toast({ title: 'STEP 을 열지 못했습니다', description: errorText(e), variant: 'destructive' }); } setBusy(''); };
  const takeFiles = async (list, quietly) => { // 마지막에 올린 도면의 id 를 돌려준다
    let last = null;
    for (const file of list) {
      const model = isModelFile(file.name);
      if (draw && model) { toast({ title: '그리는 중에는 도면만 넣을 수 있습니다', description: '만들기나 그만두기를 누른 다음 STEP 을 넣으세요.' }); continue; }
      if (!model && !isDrawing(file.name)) { toast({ title: `${file.name} 은 넣을 수 없는 형식입니다`, description: 'STEP, STL, PDF, DXF, DWG, PNG, JPG 를 넣을 수 있습니다.', variant: 'destructive' }); continue; }
      setBusy(`${file.name} ${model ? '여는 중' : '올리는 중'}`);
      try {
        let buffer, parts;
        if (model) { buffer = await file.arrayBuffer(); parts = await readModel(buffer.slice(0), file.name); }
        const meta = await uploadProtoFile(file, user, { category: model ? 'MODEL3D' : 'DRAWING', version_no: null });
        await addProtoFiles(project.id, [meta]);
        if (model) { store.setFile(meta.id, file.name, buffer, parts); addModel(meta); }
        await refresh();
        if (!model) last = meta.id;
        if (!model && !quietly && !draw) setPane({ id: meta.id });
      } catch (e) { toast({ title: `${file.name} 을 넣지 못했습니다`, description: errorText(e), variant: 'destructive' }); }
    }
    setBusy('');
    return last;
  };
  /** 끌어다 놓거나 고른 파일: 부품표와 데이터시트는 채팅이 읽어 바로 넣고, STEP 과 도면은 지금처럼 연다 */
  const takeAny = (list) => {
    const all = [...list], read = all.filter((f) => forChat(f.name)), rest = all.filter((f) => !read.includes(f));
    if (read.length && draw) toast({ title: '그리는 중에는 부품표를 넣을 수 없습니다', description: '만들기나 그만두기를 누른 다음 넣으세요.' }); else if (read.length) { openChat(); chat.take(read); }
    if (rest.length) takeFiles(rest);
  };
  // ── 데이터시트로 부품 만들기
  const openSheetFile = async (file) => {
    setBusy(`${file.name} 올리는 중`);
    try {
      const meta = await uploadProtoFile(file, user, { category: 'REFERENCE', version_no: null, note: '데이터시트' });
      await addProtoFiles(project.id, [meta]); await refresh();
      setMaker({ file: meta });
    } catch (e) { toast({ title: `${file.name} 을 넣지 못했습니다`, description: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };
  const sourceFile = (s) => (s ? { id: s.file_id, name: s.name || '데이터시트.pdf', project_id: s.project_id } : null);
  const editTeam = (r) => setMaker({ row: r, file: sourceFile(r.source) });
  const madePart = async (r, { edited }) => {
    setMaker(null); setShelf('팀 부품');
    qc.setQueryData(partsKey(project.tenant_id), (old = []) => [r, ...old.filter((x) => x.id !== r.id)]);
    if (edited) {
      const n = now.current.items.filter((i) => i.src.kind === 'part' && i.src.part === r.id).length;
      if (n) swapTeam(r);
      toast({ title: `${r.name} 값을 고쳤습니다`, description: n ? `이 조립에 든 ${n}개도 새 값으로 바꿨습니다. 다른 조립은 넣을 때의 값을 그대로 씁니다.` : '이미 만든 다른 조립은 넣을 때의 값을 그대로 씁니다.' });
      return;
    }
    keyTeam(r);
    toast({ title: `${r.name} 을 부품함에 넣었습니다`, description: '화면에도 하나 놓았습니다. 끌어다 붙이세요.' });
  };
  const openDesign = async (design, label, std) => {
    setBusy('케이스 만드는 중 (처음에는 3D 엔진을 불러와 몇 초 걸립니다)');
    try {
      const did = uid('d'), d = { template: design.template, params: cleanAnyParams(design.template, design.params, design.program), ...(design.program ? { program: design.program } : {}), label };
      const parts = await store.loadDesign(did, d);
      const made = designItems(did, label, parts, now.current.items);
      apply((a) => addItems(a, [...made, ...stdItems(std, [...a.items, ...made])], { [did]: d }));
    } catch (e) { toast({ title: '케이스를 만들지 못했습니다', description: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };
  const md = project.dev?.mold_design, hasDesign = !!md && !!templateOf(md);
  const did = item?.src.design || asm.items.find((i) => i.parent === item?.id && i.src.kind === 'design')?.src.design;
  const setParam = (k, v) => {
    const d = asm.designs[did];
    clearTimeout(paramTimer.current[did]);
    paramTimer.current[did] = setTimeout(() => apply((a) => ({ ...a, designs: { ...a.designs, [did]: { ...d, params: cleanAnyParams(d.template, { ...a.designs[did].params, [k]: v }, d.program) } } }), `param${did}`), 150);
  };

  // ── 채팅으로 고치기
  const openChat = () => { setTalk(true); setRight(true); setHelp(false); setSheet(null); if (!wide) { setPane(null); setTool('select'); } };
  /** 다른 부품에 가려 안 보이는 부품이면 감싼 겉 부품을 비쳐 보이게 한다 */
  const uncover = async (ids) => {
    const { coversOf } = await import('@/lib/assembly/room');
    setPeek(new Set(coversOf(now.current, (src) => store.get(shapeKey(src))?.pick, ids, hiddenIds(now.current.items))));
  };
  /** 채팅이 시킨 보기 바꾸기. refit: 새로 넣은 것까지 화면에 들어오게 */
  const showView = (v = {}, refit = false, ids = []) => {
    if (ids.length) uncover(ids);
    if (v.section) { setExplode(0); setCut(v.section === 'off' ? null : { axis: v.section, pos: 0.5, flip: false }); }
    if (v.explode !== undefined) { if (v.explode) setCut(null); setExplode(v.explode ? 1 : 0); }
    if (v.look || v.ids?.length || refit) setTimeout(() => { const s = api.current; if (!s) return; if (v.look) s.look(v.look); if (v.ids?.length) showItems(v.ids); else if (!v.look) s.look('near'); }, 80);
  };
  const showItems = (ids) => { const here = ids.filter((id) => now.current.items.some((i) => i.id === id)), b = around(here); if (!here.length) return; if (run) toggleRun(); uncover(here); setSel(here[0]); if (b) api.current?.focusAt(boxCenter(b), Math.max(40, Math.hypot(...boxSize(b)) * 1.8, (whole ? Math.hypot(...boxSize(whole)) : 0) * 0.6)); };
  const showBump = (b) => { setSel(b.ids.find((id) => now.current.items.some((i) => i.id === id)) || null); if (b.at) api.current?.focusAt(b.at, Math.max(40, (whole ? Math.hypot(...boxSize(whole)) : 100) * 0.5)); };
  // 바로 넣은 부품(부품표·데이터시트·채팅)의 크기를 사람이 고치고, 맞으면 부품함에 남긴다
  const [keeping, setKeeping] = useState(false);
  const sizePart = async (size) => {
    const { resizePart, retype } = await import('@/lib/assembly/chat'), next = resizePart(teamPart, size);
    if (!next) { toast({ title: '이 크기로는 만들 수 없습니다', description: '0.1 mm 보다 크고 실제로 있을 수 있는 값을 적어 주세요.', variant: 'destructive' }); return; }
    apply((a) => (a.parts[partKey(item.src)] ? retype(a, item.src, next) : a));
  };
  const keepPart = async () => {
    setKeeping(true);
    try {
      const [{ retype }, { thumbOf }] = await Promise.all([import('@/lib/assembly/chat'), import('@/components/assembly/thumbs')]), { from: _, ...part } = teamPart, src = item.src, mesh = store.get(shapeKey({ ...src, feats: undefined }));
      const dims = Object.entries(part.recipe.dims).map(([key, v]) => ({ key, v, from: 'hand' }));
      const r = await saveTeamPart({ row: null, tenantId: project.tenant_id, user, thumb: mesh ? thumbOf(mesh, recipeColor(part.recipe)) : '', part: { ...part, kind: part.recipe.kind, dims, unsure: part.elec.filter((e) => !e.ok).length, source: part.source || null } });
      qc.setQueryData(partsKey(project.tenant_id), (old = []) => [r, ...old.filter((x) => x.id !== r.id)]);
      apply((a) => (a.parts[partKey(src)] ? retype(a, src, snapshotOf(r), { ...src, part: r.id, rev: 1 }) : a));
      toast({ title: `${r.name} 을 부품함에 저장했습니다`, description: '다음 제품에서도 부품함의 팀 부품에서 꺼내 쓸 수 있습니다.' });
    } catch (e) { toast({ title: '부품함에 저장하지 못했습니다', description: errorText(e), variant: 'destructive' }); }
    setKeeping(false);
  };

  // ── 면 위에 그리기
  const beginDraw = (d) => { setExplode(0); setCut(null); setHelp(false); setRight(true); setTool('select'); setDrawPhase(d.phase || 'draw'); setDraw(d); };
  const pickFace = (f) => {
    const host = asm.items.find((i) => i.id === f.id), file = store.files.get(host?.src.file);
    if (!host) return;
    if (!f.flat) { toast({ title: '평평한 면을 골라 주세요', description: '둥근 면에는 그릴 수 없습니다. 옆의 평평한 면이나 바닥에 그리세요.' }); return; }
    const canHost = DRAWABLE.includes(host.src.kind) && !/\.stl$/i.test(file?.name || '');
    setSel(host.id); beginDraw({ host, p: host.p, q: host.q, pl: planeOfFace(f.shape.faces[f.face]), feat: null, canHost });
  };
  /** 부품 없이 새로 그리기: 바닥, 앞에서 본 면, 옆에서 본 면 */
  const freePlane = (k) => {
    const b = api.current?.bounds(), c = b ? boxCenter(b) : [0, 0, 0], z = b ? b[2] : 0;
    beginDraw({ host: null, p: [0, 0, 0], q: [0, 0, 0, 1], feat: null, canHost: false, pl: k === 'floor' ? { o: [0, 0, z], x: [1, 0, 0], n: [0, 0, 1] } : k === 'front' ? { o: [0, c[1], 0], x: [1, 0, 0], n: [0, -1, 0] } : { o: [c[0], 0, 0], x: [0, 1, 0], n: [1, 0, 0] } });
  };
  const editFeat = (f, phase) => { if (item) beginDraw({ host: item, p: item.p, q: item.q, pl: f.pl, feat: f, phase, canHost: true }); };
  const doneDraw = (raw, to) => {
    const host = draw.host && now.current.items.find((i) => i.id === draw.host.id), feat = to === 'host' && host?.src.kind === 'design' ? { ...raw, pl: holdEdge(raw.pl, store.base(host.src)?.bbox) } : raw;
    if (to === 'host' && host) {
      const list = host.src.feats || [], id = draw.feat ? feat.id : uid('f'), next = { ...feat, id, ...(draw.feat ? {} : { name: freeName(list, feat.name) }) };
      apply((a) => setFeats(a, host.id, draw.feat ? list.map((f) => (f.id === id ? { ...next, ...(f.off ? { off: true } : {}) } : f)) : [...list, next]));
      tell.current = { id: host.id, feat: id };
    } else {
      const id = uid(), fid = uid('f');
      apply((a) => addItems(a, [{ id, name: freeName(a.items, ['더한 살', '파낸 곳'].includes(feat.name) ? '그린 부품' : feat.name), src: { kind: 'draw', feats: [{ ...feat, id: fid, op: 'add' }] }, p: host ? host.p : [0, 0, 0], q: host ? host.q : [0, 0, 0, 1], on: host ? qRot(host.q, feat.pl.n) : null, parent: host?.id || null }]));
      setSel(id); tell.current = { id, feat: fid };
    }
    setDraw(null);
  };
  const dropFeat = (f) => { const rest = item.src.feats.filter((x) => x.id !== f.id); if (item.src.kind === 'draw' && !rest.length) { remove(); return; } apply((a) => setFeats(a, item.id, rest)); };
  // 만든 뒤 엔진이 알려 준 것을 말한다 (파낼 살이 없음, 부품에 닿지 않음)
  const tell = useRef(null);
  useEffect(() => {
    const t = tell.current, it = t && asm.items.find((i) => i.id === t.id), e = it && store?.editOf(it.src);
    if (!e || e.state === 'loading') return;
    tell.current = null;
    const msg = e.info?.[t.feat], bad = e.state === 'error' ? e.error : msg?.error;
    if (bad || msg?.note) toast({ title: bad || msg.note, description: bad ? '오른쪽 그린 모양 목록에서 두께나 그림을 고칠 수 있습니다.' : '', ...(bad ? { variant: 'destructive' } : {}) });
  }, [version, asm.items, store]);

  // ── STEP·도면 내보내기
  /** 3D 엔진에 넘길 부품과 원본 파일. ids 를 주면 그 부품만 */
  const solidData = (ids) => {
    const items = asm.items.filter((i) => shapeKey(i.src) && (!ids || ids.includes(i.id))), fids = [...new Set(items.filter((i) => i.src.kind === 'step').map((i) => i.src.file))], used = new Set(items.filter((i) => i.src.kind === 'design').map((i) => i.src.design));
    const bufs = Object.fromEntries(fids.map((f) => [f, store.files.get(f)]).filter(([, f]) => f?.buffer && !/\.stl$/i.test(f.name)).map(([k, f]) => [k, f.buffer]));
    return { items: items.map((i) => ({ id: i.id, name: i.name, color: i.color || '#c9ced8', src: i.src, p: i.p, q: i.q, bbox: i.src.kind === 'step' ? store.base(i.src)?.bbox : null })), files: bufs, designs: Object.fromEntries(Object.entries(asm.designs).filter(([k]) => used.has(k))), parts: asm.parts };
  };
  const keepFile = async (file, category, note) => { const meta = await uploadProtoFile(file, user, { category, version_no: null, note }); await addProtoFiles(project.id, [meta]); await refresh(); return meta; };
  const exportStep = async (keep) => {
    setBusy('STEP 만드는 중');
    try {
      const r = await cadCall('assemblyStep', solidData(), setBusy);
      const name = `${safe(project.title)}_${safe(title)}.step`, blob = new Blob([r.buffer], { type: 'application/step' });
      if (keep) await keepFile(new File([blob], name), 'MODEL3D', '통합 설계실 조립'); else save2(blob, name);
      toast({ title: keep ? '시제품 자료함에 저장했습니다' : `STEP 을 내려받았습니다 (부품 ${r.count}개)`, description: r.missing.length ? `솔리드를 찾지 못해 뺀 부품 ${r.missing.length}개: ${r.missing.slice(0, 3).join(', ')}` : '원본 STEP 은 그대로 두고 새 파일로 만들었습니다.' });
    } catch (e) { toast({ title: 'STEP 을 만들지 못했습니다', description: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };

  const toggleRun = () => { if (run) { setRun(false); setRunView({ press: NO_SEL, ghosts: [] }); return; } api.current?.cancel(); setExplode(0); setTool('select'); setHelp(false); setRight(true); setRun(true); if (!wide) setTimeout(() => api.current?.look('iso'), 400); };

  // ── 단축키
  const keys = useRef(null);
  keys.current = (e) => {
    if (draw || print || make) return; // 그리는 동안에는 그리기 화면이, 도면을 만들 때는 도면 화면이 키를 받는다
    const held = api.current?.busy();
    if (!held && (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName) || e.target?.isContentEditable || document.querySelector('[role="dialog"]'))) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, s = api.current;
    const run2 = (fn) => { e.preventDefault(); fn(); };
    if (run) { // 작동을 보는 동안: 되돌리기와 저장, 맞춰 보기만 받는다. 숫자 키는 작동 화면이 받는다
      if (k === 'escape') toggleRun(); else if (k === 'f' && !mod) run2(() => (item ? s?.focusItem(item.id) : s?.look('iso'))); else if (mod && k === 'z') run2(e.shiftKey ? redo : undo); else if (mod && k === 'y') run2(redo); else if (mod && k === 's') run2(() => save());
      return;
    }
    if (k === 'escape') { if (!s?.cancel()) { if (tool !== 'select') { setTool('select'); s?.clearRuler(); } else setSel(null); } return; }
    if (k === 'f' && !mod) { run2(() => (item ? s?.focusItem(item.id) : s?.look('iso'))); return; }
    if (mod && k === 'z') run2(e.shiftKey ? redo : undo);
    else if (mod && k === 'y') run2(redo);
    else if (mod && k === 'd') run2(copy);
    else if (mod && k === 's') run2(() => save());
    else if (mod || e.altKey) return;
    else if (k === 'r') { if (!s?.spin(e.shiftKey ? -1 : 1) && item) run2(() => spin(item.on || [0, 0, 1])); } else if (k === 'delete' || k === 'backspace') { if (item && !s?.busy()) run2(remove); } else if (k === 'h' && item) run2(() => flag(item.id, { hidden: !item.hidden, ghost: false }));
    else if (!wide && /^[mqwest]$/.test(k)) return; // 휴대폰 화면에는 없는 도구
    else if (k === 'm') run2(() => setMagnet((v) => !v));
    else if (k === 's') run2(() => setTool((t) => (t === 'face' ? 'select' : 'face')));
    else if (TOOLS.some((t) => t[3].toLowerCase() === k)) run2(() => setTool(TOOLS.find((t) => t[3].toLowerCase() === k)[0]));
    else if (item && /^(arrow|page)/.test(k)) {
      const by = step * (e.shiftKey ? 10 : 1), n = item.on || [0, 0, 1];
      run2(() => slide(k === 'pageup' ? mul(n, by) : k === 'pagedown' ? mul(n, -by) : mul(s.nudge(k === 'arrowright' ? 1 : k === 'arrowleft' ? -1 : 0, k === 'arrowup' ? 1 : k === 'arrowdown' ? -1 : 0, n), by), `nudge${item.id}`));
    }
  };
  useEffect(() => { const f = (e) => keys.current(e); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);
  useEffect(() => { requestAnimationFrame(() => api.current?.look(explode ? 'far' : 'near')); }, [!explode, !pane]);
  useEffect(() => { if (tool !== 'measure') { api.current?.clearRuler(); setRuler(null); } if (tool !== 'face') api.current?.clearFace(); }, [tool]);

  const toggleCut = () => { setExplode(0); setCut((c) => { if (c) return null; const b = api.current?.bounds(), s = b ? boxSize(b) : [1, 1, 1]; return { axis: s[1] > s[0] ? 'x' : 'y', pos: 0.5, flip: false }; }); };
  const boxes = useMemo(() => {
    const out = new Map();
    if (store) for (const i of asm.items) { const rec = store.of(i.src); if (rec) out.set(i.id, boxOf(rec.bbox, i.p, i.q)); }
    return out;
  }, [store, version, asm.items]);
  const around = (ids) => { const l = ids.map((id) => boxes.get(id)).filter(Boolean); return l.length ? boxUnion(l) : null; };
  const box = item && (boxes.get(item.id) || around([...selection])), whole = around(asm.items.filter((i) => !hidden.has(i.id)).map((i) => i.id));
  const holes = useMemo(() => (item && seatOf(item.src).into && store ? sameHoles(asm, item.id, (i) => store.of(i.src)?.pick) : []), [item, asm, store, version]);
  const teamPart = asm.parts[partKey(item?.src)] || null, latest = teamPart ? teamRows.find((r) => r.id === item.src.part) : null;
  const chat = useStudioChat({ project, store, now, apply, undo, canUndo, files, team, sel, issues, nameOf, keepFile, takeFiles, wide, onView: showView, onSel: setSel, onDrawing: (id) => setPane({ id }) });
  const chatBox = (phone) => <Suspense fallback={<p role="status" className="flex flex-1 items-center justify-center gap-2 text-caption text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />채팅 여는 중</p>}><ChatPanel chat={chat} phone={phone} item={item} empty={!asm.items.length} last={canUndo ? last : null} onUndo={undo} onFocus={showItems} onBump={showBump} onClose={() => setTalk(false)} /></Suspense>;
  const keyboard = useKeyboard(!wide && talking);
  const outside = pane?.file && !files.some((f) => f.id === pane.file.id) ? [pane.file] : []; // 다른 시제품에 올린 데이터시트
  const drawings = files.filter((f) => isDrawing(f.name)), models = files.filter((f) => f.uri && isModelFile(f.name));
  const counts = useMemo(() => partCounts(asm.items), [asm.items]), total = counts.reduce((n, c) => n + c.count, 0);
  const min = result?.min && asm.items.some((i) => i.id === result.min.a) && asm.items.some((i) => i.id === result.min.b) ? result.min : null;
  const state = conflict ? '다른 사람이 먼저 저장함' : saving === 'saving' ? '저장 중' : saving === 'error' ? '저장하지 못함' : dirty ? '저장 기다리는 중' : savedAt ? `저장됨 ${new Date(savedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}` : '';
  /** 고른 부품의 정보: 컴퓨터는 오른쪽 칸, 휴대폰은 아래 창 */
  const info = item && (
    <ItemPanel item={item} parentItem={asm.items.find((i) => i.id === item.parent)} box={box} childCount={asm.items.filter((i) => i.parent === item.id).length} design={did ? asm.designs[did] : null} designState={did ? store?.designs.get(did) : null} holes={holes.length} editable
      part={teamPart} latest={latest && (latest.rev || 1) !== item.src.rev ? latest : null} pins={!!teamPart && !!store?.hasPins(item.src)} onEditPart={latest && wide ? () => editTeam(latest) : null} onPartSize={sizePart} onKeepPart={keepPart} keeping={keeping || loading} onSwapPart={() => swapTeam(latest)} onSheet={() => { setSheet(null); const f = sourceFile(teamPart.source); setPane({ id: f.id, page: teamPart.source.page || 0, file: f }); }}
      onName={(v) => apply((a) => updateItem(a, item.id, { name: v.slice(0, 60) }))} onColor={(v) => apply((a) => updateItem(a, item.id, { color: v }), `color${item.id}`)} onFlag={(f) => flag(item.id, f)} onCopy={() => { setSheet(null); copy(); }} onRemove={() => { setSheet(null); remove(); }} onPrint={wide && ready && shapeKey(item.src) ? () => setPrint(item.id) : null} onSpin={spin} onParam={setParam}
      onCenter={(k, d) => slide([0, 1, 2].map((i) => (i === k ? d : 0)), '')} onSize={(v) => apply((a) => { const size = cleanSize(item.src.shape, v); return updateItem(a, item.id, { name: item.name.replace(/ \(어림 크기\)/, ''), src: { ...item.src, size, ...(item.src.feats ? { feats: sizeFeats(item.src.feats, item.src.size, size) } : {}) } }); })}
      feats={wide ? item.src.feats || [] : []} featInfo={store?.editOf(item.src)} onDrawFace={wide && DRAWABLE.includes(item.src.kind) ? () => setTool('face') : null} onFeat={editFeat} onFeatOff={(f) => apply((a) => setFeats(a, item.id, item.src.feats.map((x) => { const { off, ...y } = x; return x.id !== f.id ? x : off ? y : { ...x, off: true }; })))} onFeatDrop={dropFeat}
      onDetach={() => apply((a) => updateItem(a, item.id, { parent: null }))} onFill={() => apply((a) => fillHoles(a, item.id, holes))} />
  );
  const checks = asm.items.length > 0 && (
    <CheckPanel result={result} lost={lost} busy={checking} issues={issues} picked={picked} withBase={withBase} onWithBase={setWithBase} hasBase={asm.items.some((i) => ['step', 'design'].includes(i.src.kind))}
    onPick={(i) => { if (sheet) { setSheet(null); setTool('select'); } setPicked(i.key); setSel(i.ids.find((id) => { const s = asm.items.find((x) => x.id === id)?.src.kind; return s === 'std' || s === 'block' || s === 'part' || s === 'draw'; }) || i.ids[0]); if (i.at) api.current?.focusAt(i.at, Math.max(40, (whole ? Math.hypot(...boxSize(whole)) : 100) * 0.5)); }} />
  );

  return (
    <div className="flex h-full min-h-0 flex-col" onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); }} onDrop={(e) => { if (e.dataTransfer?.files?.length) { e.preventDefault(); if (run) toggleRun(); takeAny(e.dataTransfer.files); } }} style={keyboard ? { height: keyboard.height, transform: `translateY(${keyboard.top}px)` } : undefined}>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-card px-2 md:px-3">
        <Button size="icon" variant="ghost" asChild><Link to={`/prototypes/${project.id}`} aria-label="시제품으로 돌아가기"><ArrowLeft className="h-4 w-4" /></Link></Button>
        <div className="min-w-0 flex-1 md:flex-none">
          <p className="truncate text-label font-semibold md:max-w-[260px]">{project.title}</p>
          {!wide && state && <p role="status" className={`truncate text-micro md:hidden ${conflict || saving === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>{state}</p>}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" className="flex h-8 max-w-[180px] items-center gap-1 rounded-md border px-2 text-caption"><Layers className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{title}</span><ChevronDown className="h-3.5 w-3.5 shrink-0" /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel className="text-caption">이 시제품의 조립안</DropdownMenuLabel>
            {rows.map((r) => <DropdownMenuItem key={r.id} disabled={dirty} onClick={() => r.id !== row?.id && onOpen(r)}><span className="min-w-0 flex-1 truncate">{r.title}</span><span className="text-micro text-muted-foreground">{r.id === row?.id ? '지금 보는 안' : `부품 ${r.part_count || 0}`}</span></DropdownMenuItem>)}
            {!rows.length && <p className="px-2 py-1 text-caption text-muted-foreground">아직 저장한 안이 없습니다.</p>}
            <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!row} onClick={() => { const t = window.prompt('조립안 이름', title); if (t?.trim()) setTitle(t.trim().slice(0, 40)); }}>이름 바꾸기</DropdownMenuItem>
              <DropdownMenuItem disabled={!asm.items.length || saving === 'saving'} onClick={() => save({ row: null, title: `조립 ${rows.length + 1}` })}>지금 것을 새 안으로 복사</DropdownMenuItem>
              <DropdownMenuItem disabled={dirty} onClick={() => onOpen(null)}>빈 화면에서 새 안 시작</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <span role="status" className={`hidden shrink-0 text-micro md:inline ${conflict || saving === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>{state}</span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {wide && <><Button size="icon" variant="ghost" aria-label="되돌리기" title="되돌리기 (Ctrl+Z)" disabled={!canUndo || !!draw} onClick={undo}><Undo2 className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label="다시 하기" title="다시 하기 (Ctrl+Y)" disabled={!canRedo || !!draw} onClick={redo}><Redo2 className="h-4 w-4" /></Button></>}
          {wide && <Button size="sm" variant={talking && right ? 'default' : 'outline'} aria-pressed={talking && right} disabled={!store || !!draw || run} title="말로 고치고 부품표·데이터시트 넣기" onClick={() => (talking && right ? setTalk(false) : openChat())}><MessageCircle className="h-4 w-4" />채팅</Button>}
          <Button size="sm" variant={pane ? 'default' : 'outline'} aria-label="도면 보기" aria-pressed={!!pane} onClick={() => { if (!wide) setTalk(false); setPane((p) => (p ? null : { id: drawings[0]?.id })); }}><FileText className="h-4 w-4" /><span className="hidden sm:inline">도면 {drawings.length || ''}</span></Button>
          {wide && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="sm" variant="outline">다른 작업<ChevronDown className="h-3.5 w-3.5" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="text-caption">지금은 원래 화면에서 엽니다</DropdownMenuLabel>
                {[['3D 설계 · 말로 고치기', `/prototypes/${project.id}/develop?step=cad&cad=mold`], ['회로·블루투스', `/prototypes/${project.id}/develop?step=circuit`], ['금형 검토', `/prototypes/${project.id}/develop?step=cad&cad=realmold`], ['동작 시뮬레이션', `/prototypes/${project.id}/develop?step=sim`], ['3면도에서 3D 만들기', '/quick-cad']].map(([l, to]) => <DropdownMenuItem key={l} asChild><Link to={to}>{l}</Link></DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {wide && <Button size="sm" disabled={!total || !ready || !!busy || !!draw} title="금형 검사, 부품표와 견적, 고객 보기, 공장 전달" onClick={() => { api.current?.cancel(); if (run) toggleRun(); setTool('select'); setMake(true); }}><PackageCheck className="h-4 w-4" />마무리</Button>}
          {wide && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="sm" variant="outline" disabled={!total || !!busy || !!draw}><Download className="h-4 w-4" />내보내기</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => exportStep(false)}>STEP 으로 내려받기</DropdownMenuItem>
                <DropdownMenuItem onClick={() => exportStep(true)}>STEP 을 시제품 자료함에 저장</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!ready} onClick={() => { setTool('select'); setPrint('all'); }}>도면 만들기 (PDF·DXF)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {wide && <Button size="icon" variant="ghost" aria-label="사용 방법" onClick={() => setHelp((v) => !v)}><HelpCircle className="h-4 w-4" /></Button>}
        </div>
      </header>

      {conflict && (
        <div role="alert" className="flex flex-wrap items-center gap-2 border-b bg-warning/10 px-3 py-2 text-caption">
          <span className="min-w-0 flex-1">{conflict.updated_by_name || '다른 사람'}님이 이 조립안을 먼저 저장했습니다. 내 변경은 아직 이 화면에만 있습니다.</span>
          <Button size="sm" onClick={() => save({ row: null, title: `${title} (내 것)`.slice(0, 40) })}>내 것을 새 안으로 저장</Button>
          <Button size="sm" variant="outline" onClick={() => onOpen(conflict)}>먼저 저장한 것 열기</Button>
        </div>
      )}
      {broken.map(([fid, f]) => (
        <div key={fid} role="alert" className="flex items-center gap-2 border-b bg-destructive/10 px-3 py-2 text-caption text-destructive"><span className="min-w-0 flex-1">{f.name}: {f.error}</span><Button size="sm" variant="outline" onClick={() => store.retry(fid, f.name)}><RefreshCw className="h-4 w-4" />다시 열기</Button></div>
      ))}

      <div className="relative flex min-h-0 flex-1">
        {wide && left && (
          <aside className="flex w-[268px] shrink-0 flex-col border-r bg-card" data-studio-panel="">
            <div className="flex items-center gap-2 px-3 pt-2.5"><h2 className="text-caption font-semibold">부품 목록</h2><span className="text-micro text-muted-foreground">{total}개 · {counts.length}종</span></div>
            <div className={`max-h-[38%] min-h-[96px] overflow-y-auto ${draw ? 'pointer-events-none opacity-60' : ''}`}><PartTree items={asm.items} selectedId={sel} onSelect={setSel} onFocus={(id) => api.current?.focusItem(id)} onFlag={flag} hidden={hidden} ghosts={ghosts} bad={bad} /></div>
            <h2 className="border-t px-3 pb-1.5 pt-2.5 text-caption font-semibold">부품함</h2>
            {draw && <p className="px-3 py-2 text-caption text-muted-foreground">그리는 동안에는 부품을 넣을 수 없습니다. 만들기나 그만두기를 누르면 다시 쓸 수 있습니다.</p>}
            {run && <p className="px-3 py-2 text-caption text-muted-foreground">작동을 보는 동안에는 부품을 넣거나 옮기지 않습니다. 그만 보기를 누르면 다시 쓸 수 있습니다.</p>}
            {store && !draw && !run && <PartShelf store={store} version={version} team={team} group={shelf} onGroup={setShelf} onGrab={grab} onKeyAdd={keyAdd} onGrabTeam={grabTeam} onKeyTeam={keyTeam} onEditTeam={editTeam} onSheet={openSheetFile} onFiles={takeAny} uploading={busy} models={models} drawings={drawings} onModel={openStep} onDrawing={(id) => setPane({ id })} />}
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className={`grid min-h-0 flex-1 ${pane ? (wide ? 'grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]' : 'grid-rows-2') : 'grid-cols-1'}`}>
            {store ? (
              <AssemblyCanvas apiRef={api} version={version} store={store} items={viewItems} sketch={draw ? { item: draw.host?.id || null, glass: drawPhase === 'depth' } : null} selectedId={draw ? null : sel} selection={draw ? NO_SEL : selection} hidden={hidden} ghosts={runGhosts} locks={locks} live={run ? runView.press : null} section={cut} explode={explode} tool={tool} step={step} magnet={magnet} editable={wide && !run} ready={ready} nearCheck={nearCheck} marks={draw || run ? NO_MARKS : marks} nameOf={nameOf}
                onPlace={onPlace} onMove={onMove} onTransform={(id, p, q) => apply((a) => moveItem(a, id, p, q))} onSelect={run ? (id) => runOn.current.pick?.(id) : setSel} onPress={(id, down) => runOn.current.press?.(id, down)} onMeasure={setRuler} onFace={pickFace} onSketch={(...a) => sketchOn.current.event?.(...a)} onView={() => sketchOn.current.view?.()}>
                {draw && <Suspense fallback={null}><SketchRoom key={`${draw.host?.id}|${draw.feat?.id}`} api={api} store={store} version={version} items={viewItems} hidden={hidden} draw={draw} projectId={project.id} drawings={drawings} panel={panel} hooks={sketchOn.current} onPhase={setDrawPhase} onDone={doneDraw} onCancel={() => setDraw(null)} onUpload={(l) => takeFiles(l, true)} /></Suspense>}
                {run && <Suspense fallback={null}><RunRoom api={api} asm={asm} store={store} boxes={boxes} around={(ids) => around(ids.flatMap((id) => [...withChildren(asm.items, id)]))} apply={apply} panel={panel} wide={wide} hooks={runOn.current} sel={sel} onSel={setSel} editable={wide} project={project} user={user} onView={setRunView} onClose={toggleRun} /></Suspense>}
                {!draw && !keyboard && (wide || asm.items.length > 0) && <div className="absolute left-2 top-2 z-10 flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-0.5 rounded-lg border bg-card/95 p-1 shadow-sm" data-studio-panel="" role="toolbar" aria-label="도구">
                  {wide && <button type="button" className={tbtn(false)} onClick={() => setLeft((v) => !v)} aria-label="왼쪽 목록 여닫기" aria-pressed={left}><PanelLeft className="h-4 w-4" /></button>}
                  {TOOLS.filter((t) => (run ? ['select', 'measure'].includes(t[0]) && (wide || t[0] === 'measure') : wide || t[0] === 'measure')).map(([id, label, Icon, k]) => <button key={id} type="button" aria-pressed={tool === id} aria-label={label} title={`${label} (${k})`} onClick={() => setTool(tool === id && id === 'measure' ? 'select' : id)} className={tbtn(tool === id)}><Icon className="h-4 w-4" /><span className="hidden xl:inline">{label}</span></button>)}
                  {wide && !run && <button type="button" aria-pressed={tool === 'face'} aria-label="그리기" title="면 위에 그려 살을 더하거나 파내기 (S)" onClick={() => setTool(tool === 'face' ? 'select' : 'face')} className={tbtn(tool === 'face')}><PencilRuler className="h-4 w-4" /><span className="hidden lg:inline">그리기</span></button>}
                  {wide && !run && <button type="button" aria-pressed={magnet} title="면·구멍에 붙이기 (M)" onClick={() => setMagnet((v) => !v)} className={`${tbtn(false)} ${magnet ? 'text-primary' : 'opacity-60'}`}><Magnet className="h-4 w-4" /><span className="hidden xl:inline">붙이기 {magnet ? '켬' : '끔'}</span></button>}
                  {wide && !run && <select value={step} onChange={(e) => setStep(Number(e.target.value))} aria-label="옮기는 간격" title="옮기는 간격" className="h-8 rounded-md border bg-background px-1 text-caption">{[0.1, 0.5, 1, 5].map((v) => <option key={v} value={v}>{v} mm</option>)}</select>}
                  <span className="mx-1 h-5 w-px bg-border" />
                  <button type="button" aria-pressed={run} disabled={!asm.items.length || !ready} aria-label="작동" title="버튼을 눌러 제품을 켜 보기" onClick={toggleRun} className={`${tbtn(run)} disabled:opacity-40`}><Power className="h-4 w-4" /><span className="hidden sm:inline">작동</span></button>
                  <button type="button" aria-pressed={!!cut} aria-label="자르기" title="잘라서 속 보기" onClick={toggleCut} className={tbtn(!!cut)}><Scissors className="h-4 w-4" /><span className="hidden lg:inline">자르기</span></button>
                  <button type="button" aria-pressed={explode > 0} aria-label="분해" title="부품을 벌려 보기" onClick={() => { setCut(null); setExplode((v) => (v ? 0 : 1)); }} className={tbtn(explode > 0)}><Files className="h-4 w-4" /><span className="hidden lg:inline">분해</span></button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><button type="button" className={tbtn(false)}>보기<ChevronDown className="h-3.5 w-3.5" /></button></DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      {VIEWS.map(([v, l]) => <DropdownMenuItem key={v} onClick={() => api.current?.look(v)}>{l}</DropdownMenuItem>)}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => { const a = document.createElement('a'); a.href = api.current.capture(); a.download = `${safe(project.title)}_${safe(title)}.png`; a.click(); }}><Camera className="h-4 w-4" />지금 화면을 그림으로</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {wide && <button type="button" className={tbtn(false)} onClick={() => setRight((v) => !v)} aria-label="오른쪽 정보 여닫기" aria-pressed={right}><PanelRight className="h-4 w-4" /></button>}
                </div>}
                {cut && (
                  <div className="absolute bottom-3 left-1/2 z-10 flex w-[min(420px,calc(100%-1rem))] -translate-x-1/2 items-center gap-2 rounded-full border bg-card/95 px-3 py-1.5 shadow-sm" data-studio-panel="">
                    {[['x', '좌우'], ['y', '앞뒤'], ['z', '위아래']].map(([a, l]) => <button key={a} type="button" aria-pressed={cut.axis === a} onClick={() => setCut({ ...cut, axis: a })} className={`shrink-0 rounded-full px-2 py-0.5 text-caption ${cut.axis === a ? 'bg-foreground text-background' : 'text-muted-foreground'}`}>{l}</button>)}
                    <input type="range" min={0.01} max={0.99} step={0.005} value={cut.pos} onChange={(e) => setCut({ ...cut, pos: Number(e.target.value) })} aria-label="자르는 자리" className="min-w-0 flex-1 accent-primary" />
                    <button type="button" onClick={() => setCut({ ...cut, flip: !cut.flip })} className="shrink-0 text-caption text-primary">반대쪽</button>
                  </div>
                )}
                {peek.size > 0 && !keyboard && !cut && !explode && !run && !draw && <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border bg-card/95 py-1 pl-3 pr-1 text-caption shadow-sm" data-studio-panel=""><span className="text-muted-foreground">속이 보이게 비쳐 보는 중</span><button type="button" onClick={() => { setPeek(NO_SEL); api.current?.look('near'); }} className="rounded-full px-2.5 py-1 font-medium text-primary active:bg-secondary">원래대로</button></div>}
                {explode > 0 && !cut && <div className="absolute bottom-3 left-1/2 z-10 flex w-72 -translate-x-1/2 items-center gap-2 rounded-full border bg-card/95 px-4 py-2 text-caption shadow-sm" data-studio-panel=""><span className="shrink-0">벌리기</span><input type="range" min={0.05} max={1.5} step={0.05} value={explode} onChange={(e) => setExplode(Number(e.target.value))} aria-label="벌리는 정도" className="min-w-0 flex-1 accent-primary" /></div>}
                {tool === 'face' && !draw && (
                  <div className="absolute left-2 top-14 z-10 w-64 space-y-2 rounded-lg border bg-card/95 p-3 text-caption shadow-sm" data-studio-panel="">
                    <p className="text-label font-semibold">어디에 그릴까요?</p>
                    {asm.items.length > 0 && <p>그릴 면을 누르세요. 파랗게 바뀌는 평평한 면에 그릴 수 있습니다.</p>}
                    <p className="text-micro text-muted-foreground">부품 없이 새로 그리려면</p>
                    <div className="grid grid-cols-3 gap-1">{[['floor', '바닥'], ['front', '앞면'], ['side', '옆면']].map(([k, l]) => <button key={k} type="button" onClick={() => freePlane(k)} className="rounded-md border py-1.5 hover:bg-secondary">{l}</button>)}</div>
                  </div>
                )}
                {tool === 'measure' && (
                  <div className="absolute left-2 top-14 z-10 w-60 rounded-lg border bg-card/95 p-3 text-caption shadow-sm" data-studio-panel="">
                    {!ruler ? <p>잴 곳 두 군데를 차례로 누르세요. 구멍 가운데와 모서리 점에 자동으로 맞춥니다.</p> : <>
                      {ruler.picks.map((p, i) => <p key={i} className="text-muted-foreground">{i + 1}. {nameOf(p.id)} · {p.text}</p>)}
                      {ruler.dist !== undefined && <p className="mt-1 text-body font-semibold tabular-nums">{ruler.dist.toFixed(2)} mm <span className="text-micro font-normal text-muted-foreground">{ruler.plane ? '두 면 사이' : '직선'}</span></p>}
                      {ruler.delta && <p className="text-micro tabular-nums text-muted-foreground">X {ruler.delta[0].toFixed(2)} · Y {ruler.delta[1].toFixed(2)} · Z {ruler.delta[2].toFixed(2)}</p>}
                    </>}
                  </div>
                )}
                {help && <Help onClose={() => setHelp(false)} />}
                {(loading || busy || (chat.busy && !(talking && (right || !wide)))) && asm.items.length > 0 && <p role="status" className="absolute right-3 top-3 z-10 flex items-center gap-2 rounded-full bg-foreground px-3 py-1.5 text-caption text-background"><Loader2 className="h-3.5 w-3.5 animate-spin" />{busy || (!(talking && (right || !wide)) && chat.busy) || (ready ? '케이스 다시 만드는 중' : '형상 여는 중')}</p>}
                {!asm.items.length && !draw && tool !== 'face' && !(talking && !wide) && <StartPanel phone={!wide} onDraw={() => freePlane('floor')} stepFiles={models} design={hasDesign} busy={busy} onStep={openStep} onFiles={takeAny} onChat={openChat} onDesign={() => openDesign(md, templateOf(md).label, md.std)} onTemplate={(k) => openDesign({ template: k, params: defaultParams(k) }, TEMPLATES[k].label)} />}
              </AssemblyCanvas>
            ) : <div />}
            {pane && <DrawingPane project={project} files={[...outside, ...drawings]} fileId={pane.id} page={pane.page} onFile={(id) => setPane({ id })} onClose={() => setPane(null)} onMakePart={wide ? (f) => setMaker({ file: f }) : null} />}
          </div>
          {run && !wide && <div ref={setPanel} className="max-h-[46%] shrink-0 overflow-y-auto border-t bg-card" data-studio-panel="" />}
          {pad && <PadPanel key={item.id} item={item} hit={hit} step={step} onStep={setStep} onMove={padMove} onTurn={padTurn} onSocket={seatOf(item.src).into ? padSocket : null} onUndo={undo} canUndo={canUndo} onHide={() => flag(item.id, { hidden: !item.hidden, ghost: false })} onCopy={copy} onRemove={remove} onInfo={() => openSheet('info')} onChat={openChat} onClose={() => setSel(null)} />}
          {!wide && talking && store && <div className={`flex shrink-0 flex-col border-t ${keyboard ? 'h-[58%]' : 'h-[50%]'}`}>{chatBox(true)}</div>}
          {!wide && !pad && !run && !draw && !talking && <PadBar busy={!!busy || !store} onChat={store ? openChat : null} count={total} onAdd={() => { setTool('select'); openSheet('add'); }} onList={() => openSheet('list')} onUndo={undo} onRedo={redo} canUndo={canUndo} canRedo={canRedo} />}
          {!pad && (wide || (asm.items.length > 0 && !talking)) && <footer className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t bg-card px-3 py-1.5 text-micro text-muted-foreground" aria-label="조립 상태">
            <span className={bad.size ? 'font-semibold text-destructive' : lost ? 'font-semibold text-warning-text' : result ? 'font-semibold text-success-text' : ''}>{!result ? (asm.items.length ? '겹침 검사 전' : '') : bad.size ? `고칠 곳 ${issues.filter((i) => i.kind === 'overlap' && !i.base).length}` : lost ? `검사 못 한 부품 ${lost}` : '겹친 곳 없음'}</span>
            {min && (wide || run) && <span className="tabular-nums">가장 좁은 틈 {min.gap.toFixed(2)} mm ({nameOf(min.a)} ↔ {nameOf(min.b)})</span>}
            {whole && <span className="tabular-nums">전체 {boxSize(whole).map((v) => v.toFixed(1)).join(' × ')} mm</span>}
            {checking ? <span className="flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />검사 중</span> : result && wide && <span>검사 {(result.ms / 1000).toFixed(1)}초</span>}
            {!wide && !run && asm.items.length > 0 && <span>부품을 누르면 옮길 수 있습니다</span>}
          </footer>}
        </div>
        {wide && right && (
          <aside className={`flex shrink-0 flex-col border-l bg-card ${talking ? 'w-[300px]' : 'w-[272px]'}`} data-studio-panel="">
            {!draw && !run && <div role="tablist" aria-label="오른쪽 칸" className="flex shrink-0 gap-1 border-b px-2 py-1.5">{[[false, '정보·검사'], [true, '채팅']].map(([k, l]) => <button key={l} type="button" role="tab" aria-selected={talk === k} onClick={() => setTalk(k)} className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md text-caption ${talk === k ? 'bg-primary/10 font-semibold text-primary' : 'text-muted-foreground hover:bg-secondary'}`}>{k && <MessageCircle className="h-4 w-4" />}{l}</button>)}</div>}
            {talking ? chatBox(false) : draw || run ? <div key={draw ? 'draw' : 'run'} ref={setPanel} className="min-h-0 flex-1 overflow-y-auto" data-sketch-panel="" /> : <div className="min-h-0 flex-1 overflow-y-auto">
              {info || (
                <div className="space-y-3 px-3 py-4 text-caption text-muted-foreground">
                  <p className="text-label font-semibold text-foreground">고른 부품이 없습니다</p>
                  <p>화면이나 왼쪽 목록에서 부품을 누르면 크기와 자리, 붙은 곳이 여기에 나옵니다.</p>
                  <p>고른 부품을 끌면 다른 면이나 구멍에 붙습니다. R 을 누르면 90° 돌아갑니다.</p>
                </div>
              )}
            </div>}
            {!draw && !run && !talk && checks}
          </aside>
        )}
      </div>
      {sheet === 'add' && store && !run && <BottomSheet tall title="부품 넣기" note="누르면 화면 가운데에 놓입니다" onClose={() => setSheet(null)}><PartShelf tap store={store} version={version} team={team} group={shelf} onGroup={setShelf} onKeyAdd={keyAdd} onKeyTeam={keyTeam} onFiles={(l) => { setSheet(null); takeAny(l); }} uploading={busy} models={models} drawings={drawings} onModel={(f) => { setSheet(null); openStep(f); }} onDrawing={(id) => { setSheet(null); setPane({ id }); }} /></BottomSheet>}
      {sheet === 'list' && !run && <BottomSheet tall title="부품 목록" note={`${total}개 · ${counts.length}종`} onClose={() => setSheet(null)}><div className="min-h-0 flex-1 overflow-y-auto"><PartTree roomy items={asm.items} selectedId={sel} onSelect={(id) => { setSel(id); setTool('select'); setSheet(null); }} onFocus={() => {}} onFlag={flag} hidden={hidden} ghosts={ghosts} bad={bad} /></div>{checks}</BottomSheet>}
      {sheet === 'info' && info && <BottomSheet title="부품 정보" onClose={() => setSheet(null)}>{info}</BottomSheet>}
      {make && store && <Suspense fallback={null}><MakeRoom asm={asm} store={store} version={version} title={title} project={project} user={user} apply={apply} quiet={quiet} issues={issues} checking={checking || loading} lost={lost} boxes={boxes} solidData={solidData} keepFile={keepFile} onDraw={() => { setMake(false); setTool('select'); setPrint('all'); }} onClose={() => setMake(false)} /></Suspense>}
      {print && store && <Suspense fallback={null}><DrawingRoom asm={asm} store={store} title={title} first={print} data={solidData} onSheet={(k, v) => apply((a) => ({ ...a, sheets: { ...a.sheets, [k]: v } }), `sheet${k}`)} onKeep={(f) => keepFile(f, 'DRAWING', '통합 설계실 도면')} onClose={() => setPrint(null)} /></Suspense>}
      {maker && <Suspense fallback={null}><SheetRoom key={maker.row?.id || maker.file?.id} project={project} user={user} file={maker.file} row={maker.row} onClose={() => setMaker(null)} onSaved={madePart} onHidden={(r) => { setMaker(null); qc.setQueryData(partsKey(project.tenant_id), (old = []) => old.map((x) => (x.id === r.id ? { ...x, archived: true } : x))); toast({ title: `${r.name} 을 부품함에서 숨겼습니다`, description: '조립에 넣은 것은 그대로 있습니다.' }); }} /></Suspense>}
    </div>
  );
}
