// 팀 부품 한 벌의 값: 부품함(TeamPart)에 저장하는 것과, 조립에 담아 두는 사본
// 치수는 직원이 확인한 것만 모양에 쓴다. 확인하지 않은 전기값은 '확인 필요'로 남긴다.
import { DIMS, ELEC, PART_KINDS } from '../../../base44/shared/datasheet.ts';
import { cleanRecipe, recipeProblems } from '../cad/partRecipe.js';

const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const pageOf = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

/** 전기값 목록 정리 [{ key, v, ok, page, cond, bound }] */
export function cleanElec(list) {
  const seen = new Set(), out = [];
  for (const e of Array.isArray(list) ? list : []) {
    const d = ELEC.find((x) => x.key === e?.key), v = num(e?.v);
    if (!d || v === null || seen.has(d.key)) continue;
    seen.add(d.key);
    out.push({ key: d.key, v, ok: e.ok === true, ...(pageOf(e.page) ? { page: pageOf(e.page) } : {}), ...(text(e.cond, 40) ? { cond: text(e.cond, 40) } : {}), ...(['max', 'min'].includes(e.bound) ? { bound: e.bound } : {}) });
  }
  return ELEC.map((d) => out.find((e) => e.key === d.key)).filter(Boolean);
}
const cleanSource = (s) => (s?.file_id && s?.project_id ? { project_id: String(s.project_id), file_id: String(s.file_id), name: text(s.name, 200), ...(pageOf(s.page) ? { page: pageOf(s.page) } : {}) } : null);

/** 사람이 아직 확인하지 않은 크기의 출처. 채팅·부품표·데이터시트로 바로 넣은 부품에만 붙는다. rough: 실제와 다를 수 있어 꼭 봐야 하는 것 */
export const SIZE_FROM = { file: { ko: '파일에 적힌 크기' }, package: { ko: '규격 크기' }, sheet: { ko: '데이터시트에서 읽은 크기', rough: true }, photo: { ko: '사진에서 읽은 크기', rough: true }, guess: { ko: '어림 크기', rough: true } };
/** 부품함에 저장하지 않고 이 조립에만 담은 부품 (채팅·부품표·데이터시트로 바로 넣은 것) */
export const LOCAL = 'x_';
export const isLocal = (src) => src?.kind === 'part' && String(src.part).startsWith(LOCAL);

/** 조립에 담는 사본: 모양을 다시 만들고 옆 칸에 보여 줄 만큼만 */
export function cleanSnapshot(raw) {
  const recipe = raw?.recipe ? cleanRecipe(raw.recipe) : null;
  if (!recipe || recipeProblems(recipe).length) return null;
  const source = cleanSource(raw.source);
  return { name: text(raw.name, 60) || PART_KINDS[recipe.kind].label, maker: text(raw.maker, 60), part_no: text(raw.part_no, 60), recipe, elec: cleanElec(raw.elec), ...(source ? { source } : {}), ...(SIZE_FROM[raw.from] ? { from: raw.from } : {}) };
}
export const snapshotOf = (row) => cleanSnapshot({ name: row.name, maker: row.maker, part_no: row.part_no, recipe: row.recipe, elec: row.elec, source: row.source });

/** 부품에 남은 '확인 필요': 확인하지 않은 전기값, 실제와 다를 수 있는 크기 */
export const unsureOf = (part) => (part?.elec || []).filter((e) => !e.ok).length + (SIZE_FROM[part?.from]?.rough ? 1 : 0);

/**
 * 값 확인 화면의 칸 → 저장할 부품. 확인하지 않은 치수가 하나라도 있으면 저장하지 않는다
 * @param form { name, maker, part_no, kind, shape, dome, grow, pin_turn, fl_at, color, dims: { [key]: { v, ok, tp, tm, page, quote, from } }, elec: 같은 꼴 }
 * @returns { part, problems: [{ keys, text }] }
 */
export function partFromForm(form, { source = null } = {}) {
  const rows = Object.entries(form.dims || {}).filter(([, c]) => num(c?.v) !== null), problems = [];
  const recipe = cleanRecipe({ shape: form.shape, kind: form.kind, dome: form.dome, grow: form.grow, pin_turn: form.pin_turn, fl_at: form.fl_at, color: form.color, dims: Object.fromEntries(rows.map(([k, c]) => [k, c.v])), tol: Object.fromEntries(rows.map(([k, c]) => [k, c.tp])) });
  const lost = rows.filter(([k]) => recipe.dims[k] === undefined).map(([k]) => k);
  if (lost.length) problems.push({ keys: lost, text: `${lost.map((k) => DIMS.find((d) => d.key === k)?.label || k).join(', ')} 값이 만들 수 있는 범위를 벗어났습니다` });
  problems.push(...recipeProblems(recipe));
  const open = [...rows.filter(([, c]) => !c.ok), ...Object.entries(form.dims || {}).filter(([, c]) => c?.state === 'differ' && num(c.v) === null)].map(([k]) => k); // 두 번 읽은 값이 다른데 고르지 않은 것도 남은 일이다
  if (open.length) problems.push({ keys: open, text: `확인할 치수 ${open.length}개가 남았습니다`, open: true });
  if (!text(form.name, 60)) problems.push({ keys: ['name'], text: '부품 이름을 적어 주세요' });
  const elec = cleanElec(Object.entries(form.elec || {}).map(([key, c]) => ({ key, ...c })));
  const evidence = (k, c) => ({ key: k, v: num(c.v), ...(c.tp ? { tp: c.tp } : {}), ...(c.tm ? { tm: c.tm } : {}), page: pageOf(c.page), quote: text(c.quote, 60), from: c.from === 'read' ? 'read' : 'hand', ...(c.state ? { state: c.state } : {}), ...(num(c.ai) !== null ? { ai: num(c.ai) } : {}) });
  const part = {
    name: text(form.name, 60), maker: text(form.maker, 60), part_no: text(form.part_no, 60), kind: recipe.kind, recipe,
    dims: rows.map(([k, c]) => evidence(k, c)), elec: elec.map((e) => ({ ...evidence(e.key, form.elec[e.key]), ...e })),
    source: cleanSource(source), unsure: elec.filter((e) => !e.ok).length,
  };
  return { part, problems };
}

/** 저장된 부품 → 값 확인 화면의 칸 */
export function formFromPart(row) {
  const r = cleanRecipe(row.recipe), ev = new Map((row.dims || []).map((d) => [d.key, d]));
  return {
    name: row.name || '', maker: row.maker || '', part_no: row.part_no || '', kind: r.kind, shape: r.shape, dome: !!r.dome, grow: !!r.grow, pin_turn: !!r.pin_turn, fl_at: r.fl_at || 'bottom', color: r.color || '',
    dims: Object.fromEntries(Object.entries(r.dims).map(([k, v]) => { const e = ev.get(k) || {}; return [k, { v, ok: true, ...(r.tol?.[k] ? { tp: r.tol[k] } : {}), ...(e.tm ? { tm: e.tm } : {}), page: e.page || null, quote: e.quote || '', from: e.from || 'hand', ...(e.state ? { state: e.state } : {}), ...(e.ai !== undefined ? { ai: e.ai } : {}) }]; })),
    elec: Object.fromEntries((row.elec || []).map((e) => [e.key, { ...e }])),
  };
}

/** 읽은 결과(mergeReads) → 값 확인 화면의 칸. 두 값이 다르면 비워 두고 고르게 한다. 확인 표시는 하나도 하지 않는다 */
export function formFromRead(read, prev = {}) {
  const cell = (m) => { const o = m.options[0]; return m.state === 'differ' ? { v: '', ok: false, state: 'differ', options: m.options } : { v: o.v, ok: false, from: 'read', state: m.state, ai: o.v, ...(o.tp ? { tp: o.tp } : {}), ...(o.tm ? { tm: o.tm } : {}), page: o.page, quote: o.quote, ...(o.bound ? { bound: o.bound } : {}), ...(o.cond ? { cond: o.cond } : {}) }; };
  const fill = (got, old = {}) => { const out = {}; for (const [k, c] of Object.entries(old)) if (c.from === 'hand' && c.ok) out[k] = c; for (const [k, m] of Object.entries(got)) if (!out[k]) out[k] = cell(m); return out; };
  // 직접 고친 이름은 두고, 전에 AI 가 적은 이름은 새로 읽은 것으로 바꾼다
  const word = (k) => (prev[k] && prev[k] !== prev.auto?.[k] ? prev[k] : read[k] || prev[k] || '');
  return {
    auto: { name: read.name || '', maker: read.maker || '' }, name: word('name'), maker: word('maker'), part_no: read.model || prev.part_no || '', kind: read.kind, shape: read.shape, dome: read.dome, grow: false, pin_turn: false, fl_at: read.flange_at, color: '',
    dims: fill(read.dims, prev.dims), elec: fill(read.elec, prev.elec),
  };
}
/** 확인을 마친 부품들로 AI 가 얼마나 맞았는지 센다. split: 두 번 읽은 값이 달라 직원이 고른 치수 */
export function accuracyOf(parts) {
  const rows = parts.flatMap((p) => p.dims || []), split = rows.filter((d) => d.state === 'differ').length, read = rows.filter((d) => d.ai !== undefined && d.state !== 'differ');
  return { parts: parts.filter((p) => (p.dims || []).some((d) => d.ai !== undefined || d.state === 'differ')).length, read: read.length, right: read.filter((d) => Math.abs(d.ai - d.v) < 1e-6).length, split };
}
