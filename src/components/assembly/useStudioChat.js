import { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { issuesOf } from '@/components/assembly/CheckPanel';
import { pickPages } from '@/lib/assembly/datasheet';
import { fileKind, guessPdf, sheetRows, sizeIn } from '@/lib/assembly/chatFiles';
import { fitList, hiddenIds, isEdited, partKey, shapeKey } from '@/lib/assembly/model';
import { snapshotOf } from '@/lib/assembly/partData';
import { boltAxis } from '@/lib/assembly/seat';
import { openSheet } from '@/lib/assembly/sheetFile';
import { readSheet } from '@/lib/assembly/teamParts';
import { errorText } from '@/lib/prototypeApi';

// 자리와 모양 계산은 쓸 때만 받는다
const load = () => import('@/lib/assembly/chat');
const PAGES = 5, MAX_BYTES = 60 * 1024 * 1024;
let count = 0;

/**
 * 채팅으로 조립 고치기. 화면을 닫아도 대화가 남도록 설계실이 들고 있는다
 * p: { project, store, now, apply, undo, canUndo, files, team, sel, issues, nameOf, keepFile, takeFiles, wide, onView, onSel, onDrawing }
 * 메시지: { id, who: 'me'|'ai', text, file?, done[], failed[], ask[], bump[], rows[], choices[], before }  before 는 이 일을 하기 전의 조립 (바로 앞에 한 일일 때만 되돌리기 단추를 보인다)
 */
export default function useStudioChat(p) {
  const [list, setList] = useState([]), [busy, setBusy] = useState(''), live = useRef(p), turn = useRef(0), gone = useRef(false), wait = useRef(null), msgs = useRef(list);
  live.current = p; msgs.current = list;
  useEffect(() => { gone.current = false; return () => { gone.current = true; turn.current++; }; }, []);
  const push = useCallback((m) => { const id = ++count; setList((l) => [...l.slice(-79), { id, ...m }]); return id; }, []);
  const patch = useCallback((id, f) => setList((l) => l.map((m) => (m.id === id ? { ...m, ...(typeof f === 'function' ? f(m) : f) } : m))), []);

  /** 계산에 넘길 손발: 형상 기다리기, 겹치지 않는 자리 찾기, 케이스 만들기 */
  const env = () => {
    const { store, team } = live.current, pins = { pins: store.hasPins };
    const fail = (src) => (isEdited(src) && store.editOf(src)?.state === 'error' ? store.editOf(src).error : '') || (src.kind === 'part' && store.parts.get(partKey(src))?.error) || (src.kind === 'step' && store.files.get(src.file)?.error) || (src.kind === 'design' && store.designs.get(src.design)?.state === 'error' && store.designs.get(src.design).error) || '';
    const done = ({ src }) => { const k = shapeKey(src); if (!k || fail(src)) return true; if (isEdited(src) && store.editOf(src)?.state !== 'ready') return false; if (src.kind === 'design' && store.designs.get(src.design)?.state !== 'ready') return false; return !!store.get(k)?.pick; };
    return {
      team: new Map(team.map((r) => [r.id, { name: r.name, rev: r.rev || 1, part: snapshotOf(r) }])), fail,
      of: (src) => (fail(src) ? null : store.get(shapeKey(src))?.pick || null), base: (src) => store.base(src)?.bbox, info: (src) => store.editOf(src)?.info || {},
      build: async (did, d) => { const parts = await store.loadDesign(did, d); if (!parts) throw new Error('다시 시도해 주세요'); return parts; },
      free: (asm, item, poses) => store.free(fitList(asm.items, pins, boltAxis), fitList([item], pins, boltAxis)[0], poses, 3500),
      load: async (asm) => {
        store.ensure(asm, live.current.files);
        if (asm.items.some((i) => i.src.kind === 'std')) await store.loadStd();
        for (const end = Date.now() + 90_000; !asm.items.every(done);) {
          if (gone.current) throw new Error('화면을 닫았습니다');
          if (Date.now() > end) throw new Error('3D 형상을 만드는 데 너무 오래 걸려 멈췄습니다. 잠시 뒤 다시 해 주세요.');
          await new Promise((ok) => { let t; const off = store.subscribe(() => { off(); clearTimeout(t); ok(); }); t = setTimeout(() => { off(); ok(); }, 300); });
        }
      },
    };
  };
  /** 지금 조립에 계산을 돌려 한 번에 적용한다. 계산하는 동안 사람이 다른 것을 고쳤으면 그 위에서 다시 한다 */
  const change = async (work) => {
    const { now, apply, store } = live.current, my = turn.current;
    try {
      for (let k = 0; ; k++) {
        const base = now.current, out = await work(base);
        if (gone.current || my !== turn.current) return null; // 멈추기를 눌렀으면 적용하지 않는다
        if (now.current !== base && k < 3) continue;
        if (out.asm !== base) apply(() => out.asm);
        return { ...out, before: base, changed: out.asm !== base };
      }
    } finally { for (const [did, d] of Object.entries(now.current.designs)) store.loadDesign(did, d)?.catch?.(() => {}); } // 시험 삼아 만든 케이스 형상을 지금 치수로 되돌린다
  };
  /** 바뀐 부품이 겹치는지 보고 답에 붙인다 */
  const look = async (id, ids) => {
    const { store, now, nameOf } = live.current;
    if (!ids.length) return;
    try {
      const r = await store.near(fitList(now.current.items, { pins: store.hasPins }, boltAxis), ids.slice(0, 80));
      patch(id, { bump: issuesOf(r, nameOf).filter((i) => i.kind === 'overlap' && !i.base).map((i) => ({ ids: i.ids, at: i.at, text: `${i.title}: ${i.text}` })), seen: true });
    } catch (e) { console.error('chat near', e); }
  };
  const work = async (label, fn) => {
    const my = ++turn.current; setBusy(label);
    const say = (t) => { if (my === turn.current) setBusy(t); }, stop = () => my !== turn.current;
    try { await fn(say, stop); } catch (e) { if (!stop()) { console.error('studio chat', e); push({ who: 'ai', bad: true, text: errorText(e) }); } }
    if (!stop()) setBusy('');
  };
  const info = (C, e) => { const { now, sel } = live.current; return C.describe(now.current, e.of, { sel, hidden: hiddenIds(now.current.items) }); };
  const call = async (body) => { const { data } = await base44.functions.invoke('studioChat', { project_id: live.current.project.id, ...body }); if (!data || data.error) throw new Error(data?.error || 'AI 가 답하지 못했습니다. 다시 보내 주세요.'); return data; };

  const undoText = () => { const { undo, canUndo } = live.current; if (canUndo) undo(); push({ who: 'ai', text: canUndo ? '바로 앞에 한 일을 되돌렸습니다.' : '되돌릴 일이 없습니다.' }); };
  const send = (raw) => {
    const text = String(raw || '').trim();
    if (!text || busy) return;
    const recent = msgs.current.slice(-8).map((m) => ({ who: m.who, text: [m.file, m.text, ...(m.done || []), ...(m.failed || [])].filter(Boolean).join(' / ').slice(0, 400) }));
    push({ who: 'me', text });
    work('생각하는 중', async (say, stop) => {
      const C = await load();
      if (C.wantsUndo(text)) { undoText(); return; }
      const size = wait.current && sizeIn(text);
      if (size) { const w = wait.current; wait.current = null; await seatSheet(C, { ...w, size }); return; }
      const e = env(); await e.load(live.current.now.current);
      const { ids, ...now } = info(C, e), plan = await call({ action: 'plan', text, ...now, issues: live.current.issues.filter((i) => i.kind === 'overlap' && !i.base).slice(0, 10).map((i) => `${i.title}: ${i.text}`), team: C.describeTeam(e.team), recent });
      if (stop()) return;
      if (!plan.ops.length) { push(plan.dropped ? { who: 'ai', text: '말씀하신 대로 바꾸지 못했습니다.', ask: plan.questions.length ? plan.questions : ['부품 이름과 크기, 방향을 조금 더 자세히 적어 주세요.'] } : { who: 'ai', text: plan.say, ask: plan.questions }); return; } // 할 수 있는 일이 하나도 없으면 '했습니다'라는 말을 옮기지 않는다
      say('3D 에 적용하는 중');
      const out = await change((asm) => C.runOps(asm, plan.ops, env(), ids));
      if (!out || stop()) return;
      if (out.undo) { undoText(); return; }
      // 못 한 것이 있으면 AI 가 미리 적은 '했습니다'라는 말을 그대로 옮기지 않는다
      const miss = out.failed.length + plan.dropped > 0, id = push({ who: 'ai', text: !miss ? plan.say : out.done.length ? '말씀하신 것 가운데 일부만 했습니다.' : '말씀하신 대로 바꾸지 못했습니다.', done: out.done, failed: [...out.failed, ...(plan.dropped ? [`${plan.dropped}가지는 알아듣지 못해 하지 않았습니다`] : [])], ask: plan.questions, ids: out.ids, ...(out.changed ? { before: out.before } : {}) });
      if (out.ids.length === 1) live.current.onSel(out.ids[0]);
      live.current.onView(out.view, out.changed && plan.ops.some((o) => ['add', 'case', 'copy'].includes(o.do)), out.changed && !out.view.section ? out.ids : []);
      await look(id, out.ids);
    });
  };

  // ── 파일
  /** 자료함에도 남긴다. 저장에 실패해도 도면에 넣는 일은 계속한다 */
  const keep = async (file, category, note) => { try { return await live.current.keepFile(file, category, note); } catch (e) { console.error('chat keep', e); push({ who: 'ai', bad: true, text: `${file.name}: 시제품 자료함에 저장하지 못했습니다 (${errorText(e)})` }); return null; } };
  const placeBom = async (C, file, read, say, stop) => {
    if (!read.parts.length) { push({ who: 'ai', text: '이 파일에서 부품 줄을 찾지 못했습니다. 이름과 수량이 있는 표인지 확인해 주세요.' }); return; }
    const saved = keep(file, 'BOM_FILE', '채팅으로 넣은 부품표');
    say('부품을 놓는 중');
    const out = await change((asm) => C.placeParts(asm, { name: file.name, parts: read.parts }, env(), say)); await saved;
    if (!out || stop()) return;
    const kinds = out.rows.filter((r) => r.placed).length, rest = out.rows.length - kinds;
    const id = push({ who: 'ai', text: out.made ? `부품표에서 ${kinds}종 ${out.made - (out.board ? 1 : 0)}개를 도면에 넣었습니다.${rest ? ` ${rest}줄은 넣지 않았습니다.` : ''}${out.board ? ` 기판이 없어서 '${out.board}'을 만들어 그 위에 놓았습니다. 실제 기판 크기로 바꿔 주세요.` : ''}` : '새로 넣을 부품이 없었습니다.', rows: out.rows, note: read.notes, ids: out.ids, ...(out.changed ? { before: out.before } : {}) });
    live.current.onView({}, true, out.ids);
    await look(id, out.ids);
  };
  /** 데이터시트 읽기 → 바로 부품으로. model: 여러 모델 가운데 고른 것, at: 다시 읽을 때 바꿀 부품 */
  const readPart = async (C, file, doc, texts, { model = '', at = null, saved = null }, say, stop) => {
    say('치수가 있는 쪽을 찾는 중');
    const use = doc.kind === 'image' ? [1] : pickPages(texts, { query: model, max: PAGES }).pages;
    const shots = await Promise.all(use.map(async (n) => ({ n, image: await doc.jpegOf(n), text: (texts[n - 1] || '').slice(0, 4000) })));
    say(`데이터시트 읽는 중 (${use.join(', ')}쪽)`);
    const [read, meta] = await Promise.all([readSheet({ projectId: live.current.project.id, pages: shots, query: model }), saved || keep(file, 'REFERENCE', '데이터시트')]);
    if (stop()) return;
    say('부품 모양 만드는 중');
    await seatSheet(C, { file, read, model, at, meta, source: meta ? { file_id: meta.id, name: meta.name, project_id: live.current.project.id } : null, picked: {} });
  };
  /** 한 파일에 든 다른 모델들 */
  const others = (s) => (s.read.models || []).filter((m) => m !== (s.model || s.read.model));
  const seatSheet = async (C, s) => {
    let got = C.partFromRead(s.read, s.source, s.picked);
    if (s.size) got = C.partFromRead({ ...s.read, shape: s.size.round ? 'cyl' : s.read.shape === 'board' ? 'board' : 'box', dims: {}, name: s.read.name || s.file.name.replace(/\.[^.]+$/, '') }, s.source, {});
    if (s.size) { const { x, y, z, round } = s.size, part = C.localPart({ name: s.read.name || s.read.model || s.file.name.replace(/\.[^.]+$/, ''), maker: s.read.maker, part_no: s.read.model, kind: s.read.kind, shape: round ? 'cyl' : s.read.shape === 'board' ? 'board' : 'box', dims: round ? { d: x, h: z } : { l: x, w: y, h: z }, elec: Object.entries(s.read.elec).map(([key, m]) => ({ key, v: m.options[0].v, ok: false, page: m.options[0].page })), source: s.source }); got = { part: part?.part || null, choices: [], left: [], missing: part ? [] : ['겉 크기'] }; }
    if (!got.part) { wait.current = { ...s, size: undefined }; push({ who: 'ai', text: `${s.read.name || s.read.model || s.file.name}: ${got.missing.join(', ')} 값을 찾지 못해 아직 넣지 않았습니다.`, ask: ['겉 크기를 가로 × 세로 × 높이로 적어 주세요 (예: 20 × 15 × 4). 둥근 부품은 지름 12 높이 8 처럼 적으면 됩니다.'], models: others(s), sheet: s }); return; }
    const old = s.at && live.current.now.current.items.find((i) => i.id === s.at);
    const out = await change(async (asm) => { const it = old && asm.items.find((i) => i.id === s.at); if (!it || it.src.kind !== 'part') return C.placeSheet(asm, got.part, env()); const next = C.retype(asm, it.src, got.part); await env().load(next); return { asm: next, ids: next.items.filter((i) => i.src.part === it.src.part).map((i) => i.id), where: '', same: 1 }; });
    if (!out) return;
    const size = C.partSize(got.part), id = push({
      who: 'ai', text: `${got.part.name}${got.part.part_no ? ` (${got.part.part_no})` : ''} ${C.sizeText(size)} mm ${out.same ? '크기로 바꿨습니다.' : `부품을 ${out.where}에 놓았습니다.`}`, failed: got.left.length ? [`${got.left.join(', ')} 치수가 모자라 그 부분은 빼고 만들었습니다`] : [],
      sheet: { ...s, size: undefined, at: out.ids[0] }, choices: got.choices, models: others(s), tip: '데이터시트에서 읽은 크기입니다. 원본과 맞는지 부품 정보에서 확인해 주세요.', ids: out.ids, before: out.before,
    });
    live.current.onSel(out.ids[0]); live.current.onView({}, !out.same, out.ids);
    await look(id, out.ids);
  };
  /** 읽은 값이 두 가지였던 치수를 고른다 */
  const choose = (m, key, v) => { if (busy) return; const s = { ...m.sheet, picked: { ...m.sheet.picked, [key]: v } }; patch(m.id, { choices: m.choices.filter((c) => c.key !== key) }); push({ who: 'me', text: `${m.choices.find((c) => c.key === key).label} ${v}` }); work('모양 고치는 중', async () => seatSheet(await load(), s)); };
  const chooseModel = (m, model) => { if (busy) return; patch(m.id, { models: [] }); push({ who: 'me', text: `${model} 모델로` }); work('데이터시트 여는 중', (say, stop) => withDoc(m.sheet.file, async (doc, texts) => readPart(await load(), m.sheet.file, doc, texts, { model, at: m.sheet.at, saved: Promise.resolve(m.sheet.meta) }, say, stop))); };
  const withDoc = async (file, fn) => {
    const url = URL.createObjectURL(file); let doc = null;
    try { doc = await openSheet(url, file.name); const texts = []; for (let i = 1; i <= Math.min(doc.count, 400); i++) texts.push(await doc.textOf(i)); return await fn(doc, texts); } finally { doc?.close(); URL.revokeObjectURL(url); }
  };
  const readFile = async (file, as, say, stop) => {
    const kind = fileKind(file.name), C = await load();
    if (!kind) throw new Error(`${file.name}: 넣을 수 없는 형식입니다. 부품표는 엑셀이나 CSV, 데이터시트는 PDF 나 사진으로 올려 주세요.`);
    if (kind === 'old') throw new Error('옛 엑셀(.xls) 파일은 읽지 못합니다. 엑셀에서 .xlsx 로 다시 저장해 올려 주세요.');
    if (file.size > MAX_BYTES) throw new Error('파일이 너무 큽니다. 60 MB 보다 작은 파일로 올려 주세요.');
    if (kind === 'model' || kind === 'plan') { const before = live.current.now.current, { wide } = live.current, id = await live.current.takeFiles([file], !wide); if (kind === 'plan') { if (id) push({ who: 'ai', text: wide ? '도면을 자료함에 넣고 화면에 열었습니다.' : '도면을 자료함에 넣었습니다. 위쪽 도면 단추로 볼 수 있습니다.' }); } else if (live.current.now.current !== before) push({ who: 'ai', text: '3D 파일을 파일에 적힌 자리에 넣었습니다.', before }); return; }
    const ask = async (body) => { const e = env(); await e.load(live.current.now.current); const { items } = info(C, e); say('부품표 읽는 중'); return call({ action: 'file', name: file.name, items, team: C.describeTeam(e.team), ...(as ? { note: `The user says this is a ${as}.` } : {}), ...body }); };
    if (kind === 'sheet') {
      const { text, count: n } = await sheetRows(new Uint8Array(await file.arrayBuffer()), file.name);
      if (!n) throw new Error(`${file.name}: 내용이 없습니다.`);
      const read = await ask({ rows: text }); if (stop()) return;
      if (read.kind === 'bom' || read.parts.length) { await placeBom(C, file, read, say, stop); return; }
      push({ who: 'ai', text: `${file.name}: 부품표로 보이지 않아 도면에 넣지 않았습니다.`, retry: { file, as: ['bom'] } }); return;
    }
    await withDoc(file, async (doc, texts) => {
      const known = as || (kind === 'pdf' ? guessPdf(texts, file.name) : null);
      if (known === 'datasheet') { await readPart(C, file, doc, texts, {}, say, stop); return; }
      const use = Array.from({ length: Math.min(doc.count, PAGES) }, (_, i) => i + 1), read = await ask({ pages: await Promise.all(use.map(async (n) => ({ n, image: await doc.jpegOf(n), text: (texts[n - 1] || '').slice(0, 12000) }))) });
      if (stop()) return;
      if (read.kind === 'bom') { if (doc.count > PAGES) read.notes = `${read.notes} 앞의 ${PAGES}쪽까지만 읽었습니다.`.trim(); await placeBom(C, file, read, say, stop); return; }
      if (read.kind === 'datasheet') { await readPart(C, file, doc, texts, {}, say, stop); return; }
      if (read.kind === 'drawing') { const meta = await keep(file, 'DRAWING', ''); if (meta && live.current.wide) live.current.onDrawing(meta.id); push({ who: 'ai', text: `제품 도면으로 보여 ${live.current.wide ? '도면 칸에 열었습니다' : '자료함에 넣었습니다. 위쪽 도면 단추로 볼 수 있습니다'}. 부품으로 넣어야 하는 파일이면 아래에서 골라 주세요.`, retry: { file, as: ['bom', 'datasheet'] } }); return; }
      push({ who: 'ai', text: '부품표나 데이터시트로 보이지 않아 도면에 넣지 않았습니다. 맞는 파일이면 아래에서 골라 주세요.', retry: { file, as: ['bom', 'datasheet'] } });
    });
  };
  const take = (list2, as = null) => {
    const all = [...list2]; if (!all.length || busy) return;
    push({ who: 'me', file: all.map((f) => f.name).join(', '), text: as ? { bom: '부품표로 읽기', datasheet: '데이터시트로 읽기' }[as] : '' });
    work('파일 여는 중', async (say, stop) => { for (const file of all) { if (stop()) return; try { await readFile(file, as, say, stop); } catch (e) { if (!stop()) { console.error('chat file', e); push({ who: 'ai', bad: true, text: errorText(e) }); } } } });
  };
  const cancel = () => { turn.current++; setBusy(''); push({ who: 'ai', text: '멈췄습니다.' }); };
  return { list, busy, send, take, choose, chooseModel, cancel };
}
