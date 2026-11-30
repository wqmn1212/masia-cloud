// 말로 고치기: AI 수정안 적용 · 수정 기록(버전) · 버전 비교 · 되돌리기
// mold_design.history = [{ n, at, by, request, summary, template, params, program, std }] — 각 항목은 "그 수정 뒤" 상태 (최근 20개)
// 첫 수정 때 수정 전 상태를 v0(처음 설계)로 함께 남긴다.
import { cleanParams, templateOf } from './catalog.js';
import { cleanProgram, cleanProgramParams } from './program.js';
import { cleanStd, STD_PARTS } from './stdParts.js';

const MAX_HISTORY = 20;
const snap = (md) => ({ template: md.template, params: md.params || {}, program: md.template === 'program' ? md.program || null : null, std: cleanStd(md.std || []) });

/**
 * AI 수정 결과(edit)를 설계에 적용한다. 고칠 수 없으면 Error.
 * @returns {object} 새 mold_design
 */
export function applyEdit(md, edit, { request = '', by = '', at = new Date().toISOString() } = {}) {
  if (!md?.template) throw new Error('고칠 설계가 없습니다');
  let next = { ...md };
  let changed = false;
  if (edit.kind === 'params' && edit.params && Object.keys(edit.params).length) {
    if (md.template === 'program') throw new Error('형상 프로그램 설계는 치수만 바꿀 수 없습니다');
    next.params = cleanParams(md.template, { ...md.params, ...edit.params });
    changed = true;
  }
  if (edit.kind === 'program' && edit.program) {
    if (md.template !== 'program') throw new Error('템플릿 설계에는 형상 프로그램을 넣을 수 없습니다');
    const { program, errors } = cleanProgram(edit.program);
    if (errors.length) throw new Error(`AI 가 고친 형상에 문제가 있어 적용하지 않았습니다: ${errors.slice(0, 2).join(' / ')}`);
    // 남아 있는 치수 이름은 지금 값을 그대로 쓴다
    const keep = Object.fromEntries(Object.entries(md.params || {}).filter(([k]) => program.params.some((q) => q.key === k)));
    next.program = program;
    next.params = cleanProgramParams(program, { ...Object.fromEntries(program.params.map((q) => [q.key, q.def])), ...keep, ...pickNewDefaults(md.program, program) });
    next.program_params = next.params;
    changed = true;
  }
  if (Array.isArray(edit.std)) { next.std = cleanStd(edit.std); changed = true; }
  if (!changed) throw new Error(edit.error || edit.question || '바꿀 내용이 없습니다');
  const history = [...(md.history || [])];
  if (!history.length) history.push({ n: 0, at: md.updated_at || at, by: '', request: '처음 설계', summary: '', ...snap(md) });
  const n = Math.max(0, ...history.map((h) => h.n || 0)) + 1;
  history.push({ n, at, by, request: String(request).slice(0, 300), summary: String(edit.summary || '').slice(0, 300), ...snap(next) });
  next.history = history.slice(-MAX_HISTORY);
  next.updated_at = at;
  return next;
}

// AI 가 기본값을 바꾼 치수는 새 기본값을 쓴다 (예: 버튼 지름 def 9 → 12)
function pickNewDefaults(oldProg, newProg) {
  const old = new Map((oldProg?.params || []).map((q) => [q.key, q.def]));
  return Object.fromEntries((newProg.params || []).filter((q) => old.has(q.key) && old.get(q.key) !== q.def).map((q) => [q.key, q.def]));
}

/** 기록의 한 버전으로 되돌린다 (되돌리기도 새 기록으로 남는다) */
export function restoreVersion(md, n, { by = '', at = new Date().toISOString() } = {}) {
  const v = (md.history || []).find((h) => h.n === n);
  if (!v) throw new Error('그 버전을 찾을 수 없습니다');
  const next = { ...md, template: v.template, params: v.params, std: v.std || [], ...(v.template === 'program' ? { program: v.program, program_params: v.params } : {}) };
  const m = Math.max(0, ...md.history.map((h) => h.n || 0)) + 1;
  next.history = [...md.history, { n: m, at, by, request: `v${n} 으로 되돌리기`, summary: '', ...snap(next) }].slice(-MAX_HISTORY);
  next.updated_at = at;
  return next;
}

const fmt = (v) => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v ?? '-'));

/** 두 버전 사이에 바뀐 것: 치수·부품(형상 프로그램)·표준 부품 */
export function diffVersions(a, b) {
  const out = [];
  if (!a || !b) return out;
  if (a.template !== b.template) out.push({ kind: 'form', text: `형태 ${templateOf(a)?.label || a.template} → ${templateOf(b)?.label || b.template}` });
  const T = templateOf(b) || templateOf(a);
  const label = (k) => T?.params?.find((p) => p.key === k);
  for (const k of new Set([...Object.keys(a.params || {}), ...Object.keys(b.params || {})])) {
    if (fmt(a.params?.[k]) === fmt(b.params?.[k])) continue;
    const p = label(k);
    out.push({ kind: 'param', key: k, text: `${p?.label || k} ${fmt(a.params?.[k])} → ${fmt(b.params?.[k])}${p?.unit && typeof b.params?.[k] === 'number' ? ` ${p.unit}` : ''}` });
  }
  if (a.template === 'program' && b.template === 'program') {
    const pa = new Map((a.program?.parts || []).map((p) => [p.id, p])), pb = new Map((b.program?.parts || []).map((p) => [p.id, p]));
    for (const [id, p] of pb) if (!pa.has(id)) out.push({ kind: 'part', text: `부품 추가: ${p.name}` });
    for (const [id, p] of pa) if (!pb.has(id)) out.push({ kind: 'part', text: `부품 삭제: ${p.name}` });
    for (const [id, p] of pb) {
      const o = pa.get(id);
      if (!o) continue;
      if (JSON.stringify(o.shape) !== JSON.stringify(p.shape)) out.push({ kind: 'part', text: `형상 바뀜: ${p.name}` });
      if (JSON.stringify(o.cuts || []) !== JSON.stringify(p.cuts || [])) out.push({ kind: 'part', text: `구멍 ${(o.cuts || []).length} → ${(p.cuts || []).length}개: ${p.name}` });
      if (JSON.stringify(o.split || null) !== JSON.stringify(p.split || null) || JSON.stringify(o.hollow || null) !== JSON.stringify(p.hollow || null)) out.push({ kind: 'part', text: `분할·살두께 바뀜: ${p.name}` });
    }
  }
  const sa = new Map((a.std || []).map((s) => [s.id, s])), sb = new Map((b.std || []).map((s) => [s.id, s]));
  const key = (s) => `${s.std}|${s.dir}|${JSON.stringify(s.at)}`;
  for (const s of sb.values()) {
    const o = [...sa.values()].find((x) => x.std === s.std);
    if (!o) out.push({ kind: 'std', text: `표준 부품 추가: ${STD_PARTS[s.std]?.label || s.std} ×${s.at.length}` });
    else if (key(o) !== key(s)) out.push({ kind: 'std', text: `표준 부품 위치·개수 바뀜: ${STD_PARTS[s.std]?.label || s.std} ×${o.at.length} → ×${s.at.length}` });
  }
  for (const s of sa.values()) if (![...sb.values()].some((x) => x.std === s.std)) out.push({ kind: 'std', text: `표준 부품 삭제: ${STD_PARTS[s.std]?.label || s.std}` });
  return out;
}

/** 찍은 면의 법선 → 부품을 끼우는 방향 (면 안쪽으로) */
export function dirFromNormal(normal) {
  const [x, y, z] = normal || [0, 0, 1];
  const ax = [[Math.abs(x), x > 0 ? '-x' : 'x'], [Math.abs(y), y > 0 ? '-y' : 'y'], [Math.abs(z), z > 0 ? '-z' : 'z']].sort((a, b) => b[0] - a[0]);
  return ax[0][1];
}
