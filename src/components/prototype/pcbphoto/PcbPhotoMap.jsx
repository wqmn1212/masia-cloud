import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CircuitBoard, Crosshair, Download, FileSpreadsheet, ImagePlus, Loader2, MousePointer2, Plus, Save, Scan, Search, ZoomIn, ZoomOut } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { actorName, addProtoFiles, errorText, newId, signProtoFile, uploadProtoFile } from '@/lib/prototypeApi';
import { readSheets, writeXlsx } from '@/lib/xlsxLite';
import { KIND_COLOR, boardItems, cleanLayout, emptyLayout, exportSheets, guessPkg, mergeParts, parseBom, pickBomSheet, priceMap, refSortKey, summarize } from '@/lib/pcbPhoto';
import PhotoBoardCanvas from './PhotoBoardCanvas';
import PartInfoPanel from './PartInfoPanel';
import PhotoReadPanel from './PhotoReadPanel';
import KicadExportPanel from './KicadExportPanel';

const won = (v) => `₩${Number(v || 0).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}`;
const fromSaved = (p) => ({ ...emptyLayout(), ...(p || {}) });

// 사진 크기·기판 외곽: 사진이 없으면 mm 크기로 그린 가상 도면 (10px/mm)
function geometry(board, natural) {
  if (natural && board.photo_file_id) {
    const box = board.box || [0, 0, natural.w, natural.h];
    return { W: natural.w, H: natural.h, box };
  }
  const [w, h] = board.size_mm;
  return { W: w * 10 + 40, H: h * 10 + 40, box: [20, 20, 20 + w * 10, 20 + h * 10] };
}

/**
 * 기판 사진 배치도 (시제품 PCB 탭)
 * 실물 기판 사진 위에 BOM 부품 위치를 찍고, 부품마다 단가·공급사를 붙여 보고 엑셀로 내보낸다.
 */
export default function PcbPhotoMap({ project, user, onChanged }) {
  const [layout, setLayout] = useState(() => fromSaved(project.pcb_photo));
  const [dirty, setDirty] = useState(false);
  const [boardId, setBoardId] = useState(() => project.pcb_photo?.boards?.[0]?.id || '');
  const [mode, setMode] = useState('view');
  const [selected, setSelected] = useState(null);
  const [pending, setPending] = useState(null);
  const [extraRef, setExtraRef] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [showPhoto, setShowPhoto] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [horizontal, setHorizontal] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState('');
  const [urls, setUrls] = useState({});
  const [natural, setNatural] = useState({});
  const [newBoard, setNewBoard] = useState(null);
  const [ghosts, setGhosts] = useState([]);
  const [showKicad, setShowKicad] = useState(false);
  const bomInput = useRef(null);
  const priceInput = useRef(null);
  const photoInput = useRef(null);
  const photoTarget = useRef(null);

  useEffect(() => { if (!dirty) setLayout(fromSaved(project.pcb_photo)); }, [project.pcb_photo?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const boards = layout.boards || [];
  const board = boards.find((b) => b.id === boardId) || boards[0] || null;
  useEffect(() => { if (board && board.id !== boardId) setBoardId(board.id); }, [board, boardId]);

  // 사진 서명 주소 + 원본 크기
  useEffect(() => {
    const fid = board?.photo_file_id;
    if (!fid || urls[fid]) return;
    let gone = false;
    signProtoFile(project.id, fid).then((url) => {
      if (gone) return;
      const img = new Image();
      img.onload = () => { if (!gone) { setNatural((n) => ({ ...n, [fid]: { w: img.naturalWidth, h: img.naturalHeight } })); setUrls((u) => ({ ...u, [fid]: url })); } };
      img.onerror = () => toast({ title: '기판 사진을 열지 못했습니다', variant: 'destructive' });
      img.src = url;
    }).catch((e) => toast({ title: errorText(e), variant: 'destructive' }));
    return () => { gone = true; };
  }, [board?.photo_file_id, project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const merged = useMemo(() => mergeParts(layout), [layout]);
  const sum = useMemo(() => summarize(merged, boards), [merged, boards]);
  const byRef = useMemo(() => new Map(merged.map((m) => [m.ref, m])), [merged]);
  const onBoard = useMemo(() => boardItems(layout, merged, board?.id), [layout, merged, board?.id]);
  const sel = selected ? onBoard.find((m) => m.ref === selected) || byRef.get(selected) : null;
  const unplaced = useMemo(() => merged.filter((m) => !m.placed && !m.dnp), [merged]);
  const ql = q.trim().toUpperCase();
  const match = (m) => !ql || m.ref.includes(ql) || m.current.toUpperCase().includes(ql) || (m.supplier || '').toUpperCase().includes(ql);
  const highlight = useMemo(() => (ql ? new Set(onBoard.filter(match).map((m) => m.ref)) : null), [ql, onBoard]); // eslint-disable-line react-hooks/exhaustive-deps
  const geom = board ? geometry(board, natural[board.photo_file_id]) : null;
  const photoUrl = board?.photo_file_id ? urls[board.photo_file_id] : null;

  const change = (fn) => { setLayout((l) => fn(l)); setDirty(true); };
  const patchBoard = (id, patch) => change((l) => ({ ...l, boards: l.boards.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
  // 배치는 (면, 참조) 단위: 지금 면에 있으면 그것을, 없으면 대표 배치를 고친다
  const placementBoard = (ref) => (layout.parts.some((p) => p.ref === ref && p.board_id === board?.id) ? board?.id : byRef.get(ref)?.board_id);
  const patchPart = (ref, patch) => { const bid = placementBoard(ref); change((l) => ({ ...l, parts: l.parts.map((p) => (p.ref === ref && p.board_id === bid ? { ...p, ...patch } : p)) })); };
  const editPrice = (part, patch) => change((l) => ({ ...l, edits: { ...l.edits, [part]: { ...(l.edits?.[part] || {}), ...patch } } }));
  const unplace = (ref) => { const bid = placementBoard(ref); change((l) => ({ ...l, parts: l.parts.filter((p) => !(p.ref === ref && p.board_id === bid)) })); setSelected(null); };

  const place = (mx, my) => {
    if (!board) return;
    const ref = pending || extraRef.trim().toUpperCase();
    if (!ref) { toast({ title: '왼쪽 목록에서 놓을 부품을 먼저 고르세요' }); return; }
    const info = byRef.get(ref);
    if (info?.placed && !info.placements.some((p) => p.board_id === board.id)) toast({ title: `${ref} 는 다른 면에도 놓여 있습니다`, description: '관통 부품처럼 두 면에 함께 표시됩니다. 원가는 한 번만 셉니다. 잘못 놓았다면 다른 면에서 “사진에서 빼기”를 누르세요.' });
    change((l) => ({ ...l, parts: [...l.parts.filter((p) => !(p.ref === ref && p.board_id === board.id)), { ref, board_id: board.id, x: mx, y: my, pkg: info?.pkg || guessPkg('', ref), rot: info?.rot || 0, ...(info ? {} : { part: '' }) }] }));
    setSelected(ref);
    if (pending) {
      const next = unplaced.map((m) => m.ref).filter((r) => r !== ref && (!ql || r.includes(ql)));
      setPending(next[0] || null);
    } else setExtraRef('');
  };

  const readFile = async (file) => readSheets(new Uint8Array(await file.arrayBuffer()), file.name);
  const keepOriginal = async (file, note) => {
    const f = await uploadProtoFile(file, user, { category: 'BOM_FILE', note });
    await addProtoFiles(project.id, [f]);
    return { id: f.id, name: f.name };
  };

  const loadBom = async (file) => {
    setBusy('bom');
    try {
      const sheet = pickBomSheet(await readFile(file));
      if (!sheet) throw new Error('BOM 머리글(Reference · Part 또는 위치 · 품번)을 찾지 못했습니다');
      const lines = parseBom(sheet.rows);
      const refs = lines.reduce((s, l) => s + l.refs.length, 0);
      const saved = await keepOriginal(file, '기판 사진 배치 · BOM');
      change((l) => ({ ...l, lines, files: { ...l.files, bom: saved } }));
      toast({ title: `BOM ${lines.length}줄 · 부품 ${refs}개를 읽었습니다`, description: `${sheet.name} 시트 · 원본 파일은 프로젝트 파일에 보관했습니다. 저장을 눌러야 반영됩니다.` });
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };
  const loadPrice = async (file) => {
    setBusy('price');
    try {
      const sheet = pickBomSheet(await readFile(file));
      if (!sheet) throw new Error('단가표에서 품번 열을 찾지 못했습니다 (Part · 품번 머리글과 단가 열이 필요합니다)');
      const prices = priceMap(parseBom(sheet.rows), file.name.replace(/\.[^.]+$/, '').slice(0, 40));
      const n = Object.keys(prices).length;
      if (!n) throw new Error('단가 · 공급사 열에 값이 있는 줄이 없습니다');
      const saved = await keepOriginal(file, '기판 사진 배치 · 단가표');
      change((l) => ({ ...l, prices, files: { ...l.files, price: saved } }));
      toast({ title: `품번 ${n}개의 단가·공급사를 읽었습니다`, description: '직접 고친 단가·공급사는 그대로 둡니다. 저장을 눌러야 반영됩니다.' });
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };

  const uploadPhoto = async (file, target) => {
    setBusy('photo');
    try {
      if (!/^image\//.test(file.type)) throw new Error('JPG · PNG 사진을 올려 주세요');
      const f = await uploadProtoFile(file, user, { category: 'PHOTO', note: '기판 사진 배치' });
      await addProtoFiles(project.id, [f]);
      const cur = latest.current;
      let next;
      if (target === 'new') {
        const b = { id: newId(), name: newBoard?.name?.trim() || `기판 ${cur.boards.length + 1}`, photo_file_id: f.id, photo_name: f.name, box: null, size_mm: [Number(newBoard?.w) || 50, Number(newBoard?.h) || 50] };
        next = { ...cur, boards: [...cur.boards, b] };
        setBoardId(b.id);
        setNewBoard(null);
        setMode('outline');
        toast({ title: '사진에서 기판의 두 모서리(왼쪽 위 → 오른쪽 아래)를 차례로 누르세요' });
      } else next = { ...cur, boards: cur.boards.map((b) => (b.id === target ? { ...b, photo_file_id: f.id, photo_name: f.name, box: null } : b)) };
      setLayout(next);
      // 사진 파일과 면 정보가 어긋나지 않게 바로 저장
      await persist(true, next);
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };

  const addBoardNoPhoto = () => {
    const b = { id: newId(), name: newBoard?.name?.trim() || `기판 ${boards.length + 1}`, photo_file_id: '', photo_name: '', box: null, size_mm: [Number(newBoard?.w) || 50, Number(newBoard?.h) || 50] };
    change((l) => ({ ...l, boards: [...l.boards, b] }));
    setBoardId(b.id);
    setNewBoard(null);
  };
  const removeBoard = (id) => {
    const n = layout.parts.filter((p) => p.board_id === id).length;
    if (!window.confirm(`이 면을 지우면 이 면에 놓은 부품 ${n}개의 위치도 지워집니다. (BOM · 사진 파일은 남습니다) 지울까요?`)) return;
    change((l) => ({ ...l, boards: l.boards.filter((b) => b.id !== id), parts: l.parts.filter((p) => p.board_id !== id) }));
  };

  const latest = useRef(layout);
  latest.current = layout;
  async function persist(quiet = false, source = null) {
    setBusy((b) => b || 'save');
    try {
      const data = { ...cleanLayout(source || latest.current), updated_at: new Date().toISOString(), updated_by_name: actorName(user) };
      await base44.entities.ProtoProject.update(project.id, { pcb_photo: data });
      setDirty(false);
      onChanged?.();
      if (!quiet) toast({ title: '기판 사진 배치를 저장했습니다' });
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy((b) => (b === 'save' ? '' : b));
  }

  const exportXlsx = () => {
    const bytes = writeXlsx(exportSheets(layout, project.title || '기판'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = `${project.title || 'pcb'}_기판배치_부품표.xlsx`.replace(/[\\/:*?"<>|]/g, '_');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const select = (ref) => {
    setSelected(ref);
    const m = ref && byRef.get(ref);
    if (m?.placed && !m.placements.some((p) => p.board_id === board?.id)) setBoardId(m.board_id);
  };

  const tableRows = merged.filter((m) => match(m) && (filter === 'all' || (filter === 'board' && m.placements?.some((p) => p.board_id === board?.id)) || (filter === 'unplaced' && !m.placed && !m.dnp) || (filter === 'noprice' && !m.dnp && m.price == null) || (filter === 'dnp' && m.dnp) || (filter === 'est' && m.est)));
  const bname = new Map(boards.map((b) => [b.id, b.name]));
  const input = 'h-8 rounded-md border bg-transparent px-2 text-label';
  const tiles = [
    ['BOM 부품', `${sum.total}`, `실장 ${sum.live} · 미실장 ${sum.dnp}`],
    ['사진에 배치', `${sum.placed} / ${sum.live}`, sum.unplaced.length ? `위치 미지정 ${sum.unplaced.length}` : '모두 배치'],
    ['단가 없음', `${sum.noPrice}`, `공급사 미기재 ${sum.noSupplier}`],
    ['1세트 부품비', won(sum.cost), sum.byBoard.filter((b) => b.count).map((b) => `${b.name} ${won(b.cost)}`).join(' · ') || '면별 합계는 배치 후 표시'],
  ];

  return (
    <div className="rounded-xl border bg-card p-5 space-y-4" data-testid="pcb-photo-map">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-title font-semibold">기판 사진 배치도</p>
          <p className="text-caption text-muted-foreground">실물 기판 사진 위에 BOM 부품 위치를 찍어 어디에 무엇이 있는지 바로 보고, 부품마다 단가·공급사를 붙여 엑셀로 내보냅니다.</p>
          {project.pcb_photo?.updated_at ? <p className="text-micro text-muted-foreground">마지막 저장 {new Date(project.pcb_photo.updated_at).toLocaleString('ko-KR')} · {project.pcb_photo.updated_by_name}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={bomInput} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) loadBom(f); }} />
          <input ref={priceInput} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) loadPrice(f); }} />
          <input ref={photoInput} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadPhoto(f, photoTarget.current); }} />
          <Button size="sm" variant="outline" onClick={() => bomInput.current?.click()} disabled={!!busy}>{busy === 'bom' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}BOM 엑셀</Button>
          <Button size="sm" variant="outline" onClick={() => priceInput.current?.click()} disabled={!!busy}>{busy === 'price' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}단가표 엑셀</Button>
          <Button size="sm" variant="outline" onClick={exportXlsx} disabled={!merged.length}><Download className="w-4 h-4" />엑셀 내보내기</Button>
          <Button size="sm" variant="outline" onClick={() => setShowKicad((v) => !v)} disabled={!boards.length}><CircuitBoard className="w-4 h-4" />KiCad 기판</Button>
          <Button size="sm" onClick={() => persist(false)} disabled={!!busy || !dirty}>{busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}{dirty ? '저장' : '저장됨'}</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-micro text-muted-foreground">
        <span>BOM: {layout.files?.bom?.name || '없음'}</span>
        <span>단가표: {layout.files?.price?.name || '없음 (BOM 의 단가 열을 씁니다)'}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map(([l, n, sub]) => (
          <div key={l} className="rounded-lg border p-3"><p className="text-caption text-muted-foreground">{l}</p><p className="mt-0.5 text-xl font-bold tabular-nums">{n}</p><p className="text-micro text-muted-foreground truncate" title={sub}>{sub}</p></div>
        ))}
      </div>

      {showKicad ? <KicadExportPanel project={project} layout={layout} user={user} onClose={() => setShowKicad(false)} /> : null}

      {/* 면(보드) 탭 */}
      <div className="flex flex-wrap items-center gap-2">
        {boards.map((b) => (
          <button key={b.id} type="button" onClick={() => { setBoardId(b.id); setSelected(null); }} className={`rounded-full border px-3 py-1 text-label ${b.id === board?.id ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>
            {b.name} <span className="opacity-70">{layout.parts.filter((p) => p.board_id === b.id).length}</span>
          </button>
        ))}
        <Button size="sm" variant="ghost" onClick={() => setNewBoard(newBoard ? null : { name: '', w: '', h: '' })}><Plus className="w-4 h-4" />면 추가</Button>
      </div>

      {newBoard ? (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed p-3">
          <label className="space-y-1"><span className="block text-caption text-muted-foreground">이름</span><input className={input} style={{ width: 200 }} value={newBoard.name} placeholder="메인보드 앞면" onChange={(e) => setNewBoard({ ...newBoard, name: e.target.value })} /></label>
          <label className="space-y-1"><span className="block text-caption text-muted-foreground">가로(mm)</span><input className={input} style={{ width: 80 }} type="number" value={newBoard.w} placeholder="25" onChange={(e) => setNewBoard({ ...newBoard, w: e.target.value })} /></label>
          <label className="space-y-1"><span className="block text-caption text-muted-foreground">세로(mm)</span><input className={input} style={{ width: 80 }} type="number" value={newBoard.h} placeholder="150" onChange={(e) => setNewBoard({ ...newBoard, h: e.target.value })} /></label>
          <Button size="sm" onClick={() => { photoTarget.current = 'new'; photoInput.current?.click(); }} disabled={!!busy || !(Number(newBoard.w) > 0 && Number(newBoard.h) > 0)}>{busy === 'photo' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}사진 올리고 추가</Button>
          <Button size="sm" variant="outline" onClick={addBoardNoPhoto} disabled={!(Number(newBoard.w) > 0 && Number(newBoard.h) > 0)}>사진 없이 추가</Button>
          <p className="w-full text-micro text-muted-foreground">기판 실제 크기(외곽 mm)를 넣으면 사진 위 위치가 mm 좌표로 바뀝니다. 앞·뒷면은 면을 따로 추가하세요. 사진은 기판을 정면에서 반듯하게 찍은 것이 좋습니다.</p>
        </div>
      ) : null}

      {!board ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-label text-muted-foreground">
          ① BOM 엑셀(과 단가표)을 올리고 ② <b>면 추가</b>로 기판 사진과 크기를 넣은 뒤 ③ 사진 위에 부품을 찍으세요.
          {merged.length ? <p className="mt-1">지금 BOM 부품 {merged.length}개가 읽혀 있습니다.</p> : null}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-label">
            <div className="inline-flex rounded-md border p-0.5">
              {[['view', MousePointer2, '보기·옮기기'], ['place', Crosshair, '부품 놓기'], ['outline', Scan, '외곽 지정']].map(([k, Icon, l]) => (
                <button key={k} type="button" onClick={() => setMode(k)} className={`inline-flex items-center gap-1 rounded px-2 py-1 ${mode === k ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}><Icon className="w-3.5 h-3.5" />{l}</button>
              ))}
            </div>
            <label className="inline-flex items-center gap-1"><input type="checkbox" className="accent-primary" checked={showPhoto} onChange={(e) => setShowPhoto(e.target.checked)} disabled={!photoUrl} />사진</label>
            <label className="inline-flex items-center gap-1"><input type="checkbox" className="accent-primary" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} />참조 이름</label>
            <label className="inline-flex items-center gap-1"><input type="checkbox" className="accent-primary" checked={horizontal} onChange={(e) => setHorizontal(e.target.checked)} />가로로 보기</label>
            <div className="inline-flex items-center gap-1">
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setZoom((z) => Math.max(1, z / 1.5))} aria-label="축소"><ZoomOut className="w-4 h-4" /></Button>
              <span className="tabular-nums w-10 text-center">{Math.round(zoom * 100)}%</span>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setZoom((z) => Math.min(8, z * 1.5))} aria-label="확대"><ZoomIn className="w-4 h-4" /></Button>
            </div>
            <div className="relative">
              <Search className="absolute left-2 top-2 w-4 h-4 text-muted-foreground" />
              <input className={`${input} pl-7`} style={{ width: 180 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="참조·품번·공급사 찾기" />
            </div>
            <span className="ml-auto inline-flex flex-wrap items-center gap-2 text-micro text-muted-foreground">
              <label className="inline-flex items-center gap-1">크기 <input className={`${input} h-7`} style={{ width: 60 }} type="number" value={board.size_mm[0]} onChange={(e) => patchBoard(board.id, { size_mm: [Number(e.target.value) || 1, board.size_mm[1]] })} />×<input className={`${input} h-7`} style={{ width: 60 }} type="number" value={board.size_mm[1]} onChange={(e) => patchBoard(board.id, { size_mm: [board.size_mm[0], Number(e.target.value) || 1] })} />mm</label>
              <input className={`${input} h-7`} style={{ width: 150 }} value={board.name} onChange={(e) => patchBoard(board.id, { name: e.target.value })} aria-label="면 이름" />
              <select className={`${input} h-7`} aria-label="앞·뒷면" value={board.side === 'B' ? board.pair_of || '' : ''}
                onChange={(e) => patchBoard(board.id, e.target.value ? { side: 'B', pair_of: e.target.value, flip: board.flip || 'lr' } : { side: undefined, pair_of: undefined, flip: undefined })}>
                <option value="">앞면(또는 단독 기판)</option>
                {boards.filter((x) => x.id !== board.id && x.side !== 'B').map((x) => <option key={x.id} value={x.id}>{x.name} 의 뒷면</option>)}
              </select>
              {board.side === 'B' ? (
                <select className={`${input} h-7`} aria-label="뒤집은 방향" value={board.flip || 'lr'} onChange={(e) => patchBoard(board.id, { flip: e.target.value })}>
                  <option value="lr">좌우로 뒤집어 찍음</option>
                  <option value="tb">위아래로 뒤집어 찍음</option>
                </select>
              ) : null}
              <button type="button" className="underline" onClick={() => { photoTarget.current = board.id; photoInput.current?.click(); }}>{board.photo_file_id ? '사진 바꾸기' : '사진 올리기'}</button>
              <button type="button" className="underline text-destructive" onClick={() => removeBoard(board.id)}>면 지우기</button>
            </span>
          </div>

          <PhotoReadPanel key={board.id} project={project} board={board} geom={geom} natural={natural[board.photo_file_id]} layout={layout} merged={merged} onBoard={onBoard} user={user}
            onApply={(fn) => change(fn)} onGhosts={setGhosts} onPick={(ref) => setSelected(ref)} />

          {mode === 'outline' ? (
            <p className="rounded-md bg-warning/10 px-3 py-2 text-caption">사진에서 기판의 <b>왼쪽 위 모서리</b>와 <b>오른쪽 아래 모서리</b>를 차례로 누르세요. 이 사각형이 {board.size_mm[0]}×{board.size_mm[1]}mm 로 계산됩니다.
              {board.box ? <button type="button" className="ml-2 underline" onClick={() => patchBoard(board.id, { box: null })}>사진 전체를 기판으로</button> : null}</p>
          ) : null}

          <div className="grid gap-3 lg:grid-cols-[220px_1fr_300px]">
            {/* 놓을 부품 목록 */}
            <div className="rounded-lg border p-2 space-y-2 max-h-[70vh] overflow-y-auto">
              <p className="text-caption font-medium">위치 미지정 {unplaced.length}</p>
              {mode !== 'place' ? <p className="text-micro text-muted-foreground">부품을 누르면 ‘부품 놓기’로 바뀝니다. 사진에서 그 부품 자리를 누르세요.</p> : <p className="text-micro text-muted-foreground">고른 부품: <b>{pending || extraRef || '없음'}</b> — 사진에서 자리를 누르면 다음 부품으로 넘어갑니다.</p>}
              <div className="flex flex-wrap gap-1">
                {unplaced.filter(match).sort((a, b) => refSortKey(a.ref).localeCompare(refSortKey(b.ref))).map((m) => (
                  <button key={m.ref} type="button" title={m.current} onClick={() => { setPending(m.ref); setMode('place'); setSelected(m.ref); }}
                    className={`rounded border px-1.5 py-0.5 text-micro ${pending === m.ref ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`} style={{ borderLeftColor: KIND_COLOR[m.kind], borderLeftWidth: 3 }}>{m.ref}</button>
                ))}
              </div>
              <div className="border-t pt-2 space-y-1">
                <p className="text-micro text-muted-foreground">BOM 에 없는 부품</p>
                <input className={`${input} w-full`} value={extraRef} placeholder="예: TP5, LED9" onChange={(e) => { setExtraRef(e.target.value); setPending(null); if (e.target.value) setMode('place'); }} />
              </div>
            </div>

            {/* 배치도 */}
            <div className="self-start rounded-lg border overflow-auto max-h-[75vh]" style={{ background: '#0b1220' }} data-testid="pcb-photo-canvas">
              {board.photo_file_id && !photoUrl ? <div className="flex h-64 items-center justify-center gap-2 text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin" />사진 불러오는 중</div> : (
                <PhotoBoardCanvas board={board} geom={geom} photoUrl={photoUrl} items={onBoard} selected={selected} highlight={highlight} mode={mode} showPhoto={showPhoto} showLabels={showLabels} horizontal={horizontal} zoom={zoom} ghosts={ghosts}
                  onSelect={select}
                  onMove={(ref, x, y, live) => { if (live) setLayout((l) => ({ ...l, parts: l.parts.map((p) => (p.ref === ref && p.board_id === board.id ? { ...p, x, y } : p)) })); else setDirty(true); }}
                  onOutline={(box) => { patchBoard(board.id, { box }); setMode('view'); toast({ title: '기판 외곽을 정했습니다', description: `${board.size_mm[0]}×${board.size_mm[1]}mm 기준` }); }}
                  onPlace={place} />
              )}
            </div>

            {/* 부품 정보 */}
            <div className="space-y-3">
              {sel ? <PartInfoPanel item={sel} boardName={bname.get(sel.board_id)} onPatch={patchPart} onEdit={editPrice} onUnplace={unplace} onClose={() => setSelected(null)} /> : (
                <div className="rounded-lg border p-3 text-caption text-muted-foreground space-y-2">
                  <p>부품을 누르면 품번·단가·공급사가 보이고 고칠 수 있습니다. 끌어서 위치를 옮길 수 있습니다.</p>
                  <p>점선 = 위치 추정 · X 표시 = 미실장</p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">{Object.entries(KIND_COLOR).filter(([k]) => k !== '커넥터·테스트').map(([k, c]) => <span key={k} className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: c }} />{k}</span>)}</div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* 부품표 */}
      {merged.length ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1 text-label">
            {[['all', '전체'], ['board', '이 면'], ['unplaced', '위치 미지정'], ['noprice', '단가 없음'], ['est', '위치 추정'], ['dnp', '미실장']].map(([k, l]) => (
              <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded-full border px-2.5 py-0.5 ${filter === k ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted'}`}>{l}</button>
            ))}
            <span className="ml-auto text-micro text-muted-foreground">{tableRows.length}개</span>
          </div>
          <div className="overflow-x-auto max-h-[480px] overflow-y-auto rounded-lg border">
            <table className="w-full text-label">
              <thead className="sticky top-0 bg-card">
                <tr className="text-left text-caption text-muted-foreground">{['참조', '면', '품번', '패키지', '단가', '공급사', '상태'].map((h) => <th key={h} className="px-2 py-1.5 font-medium whitespace-nowrap">{h}</th>)}</tr>
              </thead>
              <tbody>
                {tableRows.map((m) => (
                  <tr key={m.ref} onClick={() => select(m.ref)} className={`border-t cursor-pointer hover:bg-muted/50 ${selected === m.ref ? 'bg-primary/10' : ''} ${m.dnp ? 'opacity-50' : ''}`}>
                    <td className="px-2 py-1 font-medium whitespace-nowrap"><i className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: KIND_COLOR[m.kind] }} />{m.ref}</td>
                    <td className="px-2 py-1 whitespace-nowrap text-caption">{m.placements?.length ? m.placements.map((p) => bname.get(p.board_id)).join(' · ') : '-'}</td>
                    <td className="px-2 py-1 min-w-[160px]">{m.current}{m.changed ? <span className="ml-1 text-micro text-warning-text">변경</span> : null}</td>
                    <td className="px-2 py-1 text-caption">{m.pkg}</td>
                    <td className="px-2 py-1 tabular-nums whitespace-nowrap">{m.price == null ? <span className="text-warning-text">없음</span> : won(m.price)}</td>
                    <td className="px-2 py-1 text-caption">{m.supplier || '-'}</td>
                    <td className="px-2 py-1 text-caption whitespace-nowrap">{m.dnp ? '미실장' : !m.placed ? '위치 미지정' : m.est ? '위치 추정' : '배치'}{m.extra ? ' · BOM 없음' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
