// 조립 부품의 형상 모으기: 표준 부품(CAD 엔진) · 블록(바로) · 올린 STEP/STL(파일 읽기) · 기본 케이스(CAD 엔진)
// 형상마다 { V, F, N, bbox, pick } 를 한 번만 만들고, 바뀔 때 알려 준다. pick 은 면·구멍 정보로 워커가 뒤에서 채운다.
import { cadCall } from '@/lib/cad/cadClient';
import { fetchModelBlob, parseStepFile } from '@/lib/stepParser';
import { parseStl } from '@/lib/moldReview/stl';
import { STD_KEYS } from '../cad/stdParts.js';
import { openFit } from './fitClient.js';
import { blockMesh } from './shapes.js';
import { baseKey, isEdited, partKey, shapeKey } from './model.js';
import { meshBox } from './math.js';
import { seatFeats } from '../sketch/feature.js';

const isStl = (n) => /\.stl$/i.test(n || '');
const messageOf = (e) => (/abort/i.test(e?.name || '') ? '취소했습니다' : e?.message || '파일을 열지 못했습니다');

/** STEP·STL 파일 내용 → 부품 메시 목록 */
export async function readModel(buffer, name) {
  const parts = isStl(name) ? [{ part_name: name.replace(/\.stl$/i, ''), mesh: parseStl(buffer, 1) }] : (await parseStepFile(buffer)).parts;
  if (!parts?.length) throw new Error('이 파일에서 3D 형상을 찾지 못했습니다. 솔리드가 들어 있는 STEP·STL 인지 확인해 주세요.');
  return parts;
}

export function createShapeStore({ sign }) {
  const fit = openFit();
  const shapes = new Map(); // 열쇠 → 형상
  const files = new Map(); // 파일 id → { state, error, count, buffer }
  const designs = new Map(); // 설계 id → { sig, state, error }
  const parts = new Map(); // 팀 부품 열쇠 → { state, error, pins }
  const edits = new Map(); // 그려서 고친 형상 열쇠 → { sig, state, error, info, volume }
  const shown = new Map(); // 첫 피처 번호 → 마지막으로 만든 열쇠. 다시 계산하는 동안 그것을 보여 준다
  const listeners = new Set();
  let version = 0, std = null, timer = 0, closed = false;
  const changed = () => { if (timer || closed) return; timer = setTimeout(() => { timer = 0; version++; listeners.forEach((f) => f()); }, 30); };

  /** body: 면·구멍을 찾을 때 볼 부분만 (핀이 있는 부품은 본체만 면에 붙는다) */
  function put(key, V, F, N, body = null) {
    const bbox = meshBox(V), rec = { key, V, F, N: N?.length === V.length ? N : null, bbox, pick: null };
    shapes.set(key, rec);
    if (body) fit.call('add', { key, V, F }).catch(() => {});
    fit.call('shape', body ? { key: `${key}#b`, ...body } : { key, V, F }).then((pick) => { if (shapes.get(key) === rec) { rec.pick = pick; changed(); } }).catch(() => {});
    changed();
    return rec;
  }
  const replace = async (key, V, F, N) => { await fit.call('drop', { key }); return put(key, V, F, N); };

  /** 표준 부품 26종을 한꺼번에 만든다 (부품함 그림에도 쓴다) */
  const loadStd = () => {
    std ||= cadCall('stdMesh', { keys: STD_KEYS }).then((r) => { for (const [k, m] of Object.entries(r)) put(`std:${k}`, m.V, m.F, m.N); }).catch((e) => { std = null; throw e; });
    return std;
  };
  /** 읽어 둔 파일 부품을 넣는다 */
  function setFile(fid, name, buffer, parts) {
    parts.forEach((p, i) => put(`step:${fid}:${i}`, Float32Array.from(p.mesh.positions), Uint32Array.from(p.mesh.indices)));
    files.set(fid, { state: 'ready', buffer, name, parts: parts.map(({ part_name, color }) => ({ part_name, color })) });
    changed();
  }
  async function loadFile(fid, name) {
    const cur = files.get(fid);
    if (cur?.state === 'ready') return;
    if (cur?.state === 'loading') { await cur.job; return; }
    const rec = { state: 'loading', name };
    files.set(fid, rec); changed();
    rec.job = readFile(fid, name);
    await rec.job;
  }
  async function readFile(fid, name) {
    try {
      const buffer = await (await fetchModelBlob(await sign(fid))).arrayBuffer();
      const parts = await readModel(buffer.slice(0), name);
      if (!closed) setFile(fid, name, buffer, parts);
    } catch (e) { files.set(fid, { state: 'error', error: messageOf(e), name }); changed(); }
  }
  async function loadDesign(did, d) {
    const sig = JSON.stringify([d.template, d.params, d.program || null, d.std || null]), cur = designs.get(did);
    if (cur?.sig === sig && cur.state !== 'error') return cur.job;
    const rec = { sig, state: 'loading', parts: cur?.parts || null };
    designs.set(did, rec); changed();
    rec.job = cadCall('build', { template: d.template, params: d.params, ...(d.program ? { program: d.program } : {}), std: d.std || [] }).then(async (res) => {
      if (designs.get(did) !== rec) return null;
      for (const p of res.parts) await replace(`design:${did}:${p.id}`, p.mesh.V, p.mesh.F, p.mesh.N);
      rec.state = 'ready'; rec.parts = res.parts.map(({ id, name, color, material, weight }) => ({ id, name, color, material, weight, bbox: shapes.get(`design:${did}:${id}`)?.bbox }));
      changed();
      return rec.parts;
    }).catch((e) => { rec.state = 'error'; rec.error = messageOf(e); changed(); throw e; });
    return rec.job;
  }

  /** 팀 부품: 확인한 치수로 모양을 만든다. 판(rev)마다 바뀌지 않으므로 한 번만 만든다 */
  function loadPart(key, recipe) {
    const cur = parts.get(key);
    if (cur && cur.state !== 'error') return cur.job;
    const rec = { state: 'loading', pins: !!recipe?.dims?.pin_n };
    parts.set(key, rec); changed();
    rec.job = cadCall('partMesh', { recipe }).then((m) => {
      const pinned = m.nf < m.F.length;
      put(`part:${key}`, m.V, m.F, m.N, pinned ? { V: m.V.slice(0, m.nv), F: m.F.slice(0, m.nf) } : null);
      rec.state = 'ready'; rec.pins = pinned; changed();
    }).catch((e) => { rec.state = 'error'; rec.error = messageOf(e); changed(); throw e; });
    return rec.job;
  }

  /** 그려서 고친 부품: 원본 형상이 준비되면 3D 엔진에 피처를 차례로 더하고 빼게 한다 */
  function loadEdit(src, asm, projectFiles) {
    const key = shapeKey(src), d = src.kind === 'design' ? asm.designs[src.design] : null, sig = d ? JSON.stringify([d.template, d.params, d.program || null, d.std || null]) : '', cur = edits.get(key);
    if (cur?.sig === sig && cur.state !== 'error') return cur.job;
    const rec = { sig, state: 'loading', info: cur?.info || {} };
    edits.set(key, rec); changed();
    rec.job = (async () => {
      const own = baseKey(src), { feats, ...bare } = src, base = { ...bare };
      let buffer = null;
      if (src.kind === 'step') {
        const f = projectFiles.find((x) => x.id === src.file);
        if (f) await loadFile(f.id, f.name);
        const file = files.get(src.file);
        if (file?.state !== 'ready') throw new Error(file?.error || '원본 STEP 을 열지 못했습니다');
        if (isStl(file.name)) throw new Error('STL 은 그려서 고칠 수 없습니다. STEP 으로 받아 주세요.');
        base.bbox = shapes.get(own)?.bbox; buffer = file.buffer;
      }
      let list = feats;
      if (d) { await loadDesign(src.design, d); list = seatFeats(feats, shapes.get(own)?.bbox); base.d = d; base.sig = sig; }
      const data = { key: `${own}${sig}`, base, feats: list };
      let r = await cadCall('editMesh', data);
      if (r.need) r = await cadCall('editMesh', { ...data, buffer });
      if (edits.get(key) !== rec) return;
      if (shapes.has(key)) await replace(key, r.mesh.V, r.mesh.F, r.mesh.N); else put(key, r.mesh.V, r.mesh.F, r.mesh.N);
      rec.state = 'ready'; rec.info = r.info; rec.volume = r.volume; shown.set(feats[0].id, key); changed();
    })().catch((e) => { rec.state = 'error'; rec.error = messageOf(e); changed(); throw e; });
    return rec.job;
  }
  /** 다시 계산하는 동안에는 바로 앞 모양을, 그것도 없으면 원본을 보여 준다 */
  const standIn = (src) => (isEdited(src) ? shapes.get(shown.get(src.feats[0].id)) || shapes.get(baseKey(src)) || null : null);

  /** 조립에 필요한 형상 가운데 없는 것을 불러온다 */
  function ensure(asm, projectFiles = []) {
    const need = new Set();
    for (const it of asm.items) {
      const key = baseKey(it.src);
      if (isEdited(it.src)) loadEdit(it.src, asm, projectFiles).catch(() => {});
      if (!key || shapes.has(key)) continue;
      if (it.src.kind === 'block') { const m = blockMesh(it.src.shape, it.src.size); put(key, m.V, m.F); } else if (it.src.kind === 'std') need.add('std');
      else if (it.src.kind === 'step') need.add(`f:${it.src.file}`);
      else if (it.src.kind === 'part') { const k = partKey(it.src), s = asm.parts?.[k]; if (s && !parts.has(k)) loadPart(k, s.recipe).catch(() => {}); }
    }
    if (need.has('std')) loadStd().catch(() => {});
    for (const k of need) {
      if (!k.startsWith('f:')) continue;
      const f = projectFiles.find((x) => x.id === k.slice(2));
      if (f) loadFile(f.id, f.name); else if (!files.has(k.slice(2))) { files.set(k.slice(2), { state: 'error', error: '시제품 자료함에서 이 STEP 파일을 찾을 수 없습니다', name: '없는 파일' }); changed(); }
    }
    for (const [did, d] of Object.entries(asm.designs)) loadDesign(did, d).catch(() => {});
  }

  return {
    get: (key) => shapes.get(key) || null,
    of: (src) => shapes.get(shapeKey(src)) || standIn(src),
    base: (src) => shapes.get(baseKey(src)) || null,
    editOf: (src) => (isEdited(src) ? edits.get(shapeKey(src)) || null : null),
    files, designs, parts, hasPins: (src) => !!parts.get(partKey(src))?.pins, put, loadPart, loadStd, setFile, loadFile, loadDesign, ensure,
    retry: (fid, name) => { files.delete(fid); for (const [k, e] of edits) if (e.state === 'error') edits.delete(k); return loadFile(fid, name); },
    check: (list, opt, onProgress) => fit.call('check', { list, ...opt }, onProgress),
    near: (list, moving) => fit.call('near', { list, moving }),
    free: (list, item, poses, ms) => fit.call('free', { list, item, poses, ms }),
    subscribe: (f) => { listeners.add(f); return () => listeners.delete(f); },
    version: () => version,
    close: () => { closed = true; clearTimeout(timer); fit.close(); },
  };
}
