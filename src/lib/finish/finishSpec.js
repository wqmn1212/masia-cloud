// 후처리 상태 다루기 (three 없이): 부품 상자·위치 말·AI 변경 적용·되돌리기용 복사·사양표
//
// 상태 state = { parts[{name, finish, color, gloss|null, marks[{id, kind, text, face, color, size_mm, offset_mm[2]}]}],
//               part_names[], axes{front, up}, log[{at, by, text, understanding, changes}] }
import { FINISHES, FINISH_KEYS, MARKS, MARK_KINDS, FACES, AXES, defaultSpec, costMark } from './finishes.js';

const HEX = /^#[0-9A-F]{6}$/i;
let seq = 0;
const markId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

/** 부품마다 최소·최대 좌표, 크기, 중심, 부피(mm³) */
export function partBoxes(parts) {
  return parts.map((p) => {
    const pos = p.mesh.positions; const idx = p.mesh.indices;
    const mn = [Infinity, Infinity, Infinity]; const mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
    let vol = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3; const b = idx[t + 1] * 3; const c = idx[t + 2] * 3;
      vol += (pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) / 6;
    }
    return { min: mn, max: mx, size: mx.map((v, k) => v - mn[k]), center: mx.map((v, k) => (v + mn[k]) / 2), vol: Math.abs(vol) };
  });
}

export const boxesUnion = (boxes) => {
  const min = [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.min[k])));
  const max = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.max[k])));
  return { min, max, size: max.map((v, k) => v - min[k]), center: max.map((v, k) => (v + min[k]) / 2) };
};

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** 앞·위 축으로 여섯 면 방향 벡터 (오른쪽 = 위 × 앞 … 앞에서 볼 때 오른쪽) */
export function faceDirs(axes = {}) {
  const front = AXES[axes.front] || AXES['+Z'];
  let up = AXES[axes.up] || AXES['+Y'];
  if (Math.abs(dot(front, up)) > 0.5) up = Math.abs(front[1]) > 0.5 ? AXES['+Z'] : AXES['+Y'];
  const right = cross(up, front).map((v) => v || 0);
  const neg = (v) => v.map((x) => -x || 0);
  return { front, back: neg(front), top: up, bottom: neg(up), right, left: neg(right) };
}

/** 조립체 안에서 부품이 어디쯤인지 말로 (예: "뒤쪽·위쪽, 가장 큰 부품 2위") */
export function partWhere(box, asm, axes) {
  const d = faceDirs(axes);
  const rel = box.center.map((v, k) => v - asm.center[k]);
  const words = [];
  for (const [pos, label] of [['front', ['앞쪽', '뒤쪽']], ['top', ['위쪽', '아래쪽']], ['right', ['오른쪽', '왼쪽']]]) {
    const axis = d[pos];
    const half = Math.abs(dot(asm.size, axis)) / 2 || 1;
    const t = dot(rel, axis) / half;
    if (t > 0.12) words.push(label[0]); else if (t < -0.12) words.push(label[1]);
  }
  return words.length ? words.join('·') : '가운데';
}

export function emptyState(parts) {
  return { parts: parts.map((p) => defaultSpec(p.part_name)), part_names: parts.map((p) => p.part_name), axes: { front: '+Z', up: '+Y' }, log: [] };
}

/** 저장해 둔 상태가 지금 도면과 맞으면 그대로, 아니면 새로 (부품 수·이름이 같아야 함) */
export function fitState(saved, parts) {
  const names = parts.map((p) => p.part_name);
  if (!saved || !Array.isArray(saved.parts) || saved.parts.length !== parts.length) return emptyState(parts);
  if (Array.isArray(saved.part_names) && saved.part_names.some((n, i) => n !== names[i])) return emptyState(parts);
  return { ...emptyState(parts), ...saved, parts: saved.parts.map((s, i) => ({ ...defaultSpec(names[i]), ...s, marks: Array.isArray(s?.marks) ? s.marks : [] })), part_names: names };
}

/** AI 에 넘길 부품 정보 */
export function partInfo(state, boxes, asm) {
  const rank = boxes.map((b, i) => [b.vol, i]).sort((a, b) => b[0] - a[0]).map(([, i]) => i);
  return state.parts.map((s, i) => ({
    i,
    name: s.name || state.part_names[i] || `부품 ${i + 1}`,
    size: boxes[i].size,
    vol: boxes[i].vol,
    where: `${partWhere(boxes[i], asm, state.axes)}, 부피 ${rank.indexOf(i) + 1}위`,
    finish: s.finish,
    color: s.color,
    marks: s.marks.length,
  }));
}

/** AI 변경(ops)을 상태에 입힌다 → { state, changes[{i, text}] } (원래 state 는 그대로) */
export function applyOps(state, ops = []) {
  const parts = state.parts.map((p) => ({ ...p, marks: [...p.marks] }));
  const changes = [];
  for (const op of ops) {
    for (const i of op.parts || []) {
      const p = parts[i];
      if (!p) continue;
      const said = [];
      if (op.rename && op.rename !== p.name) { said.push(`이름 → ${op.rename}`); p.name = op.rename; }
      if (op.finish && FINISHES[op.finish] && op.finish !== p.finish) {
        p.finish = op.finish; said.push(FINISHES[op.finish].label);
        if (op.gloss == null) p.gloss = null; // 후처리를 바꾸면 그 후처리의 기본 광택
        if (!op.color) p.color = FINISHES[op.finish].color;
      }
      if (op.color && HEX.test(op.color) && op.color.toUpperCase() !== p.color.toUpperCase()) { p.color = op.color.toUpperCase(); said.push(`색 ${p.color}`); }
      if (op.gloss != null && Number.isFinite(op.gloss)) { p.gloss = Math.max(0, Math.min(100, Math.round(op.gloss))); said.push(`광택 ${p.gloss}`); }
      if (op.marks_clear && p.marks.length) { said.push(`인쇄·각인 ${p.marks.length}개 지움`); p.marks = []; }
      for (const m of op.marks_add || []) {
        if (!MARK_KINDS.includes(m.kind) || !m.text) continue;
        p.marks.push({ id: markId(), kind: m.kind, text: String(m.text).slice(0, 40), face: FACES[m.face] ? m.face : 'front', color: HEX.test(m.color || '') ? m.color.toUpperCase() : MARKS[m.kind].color, size_mm: Number(m.size_mm) > 0 ? Number(m.size_mm) : 5, offset_mm: Array.isArray(m.offset_mm) ? [Number(m.offset_mm[0]) || 0, Number(m.offset_mm[1]) || 0] : [0, 0] });
        said.push(`${MARKS[m.kind].label} "${m.text}" (${FACES[m.face] || '앞'})`);
      }
      if (said.length) changes.push({ i, text: said.join(', ') });
    }
  }
  return { state: { ...state, parts }, changes };
}

/** 한 부품만 손으로 고칠 때 */
export const setPart = (state, i, patch) => ({ ...state, parts: state.parts.map((p, k) => (k === i ? { ...p, ...patch } : p)) });

/** 사양표 줄 */
export function specRows(state, boxes = []) {
  return state.parts.map((p, i) => {
    const f = FINISHES[p.finish] || FINISHES.raw_matte;
    const gloss = p.gloss == null ? f.gloss : p.gloss;
    return {
      no: i + 1,
      name: p.name || `부품 ${i + 1}`,
      finish: f.label,
      color: p.color,
      gloss,
      marks: p.marks.map((m) => `${MARKS[m.kind]?.label || m.kind} "${m.text}" ${FACES[m.face] || ''} ${m.size_mm}mm ${m.color}`).join(' / '),
      cost: costMark(f.cost + (p.marks.length ? 1 : 0)),
      days: f.days + (p.marks.length ? 1 : 0),
      size: boxes[i] ? boxes[i].size.map((v) => v.toFixed(1)).join('×') : '',
      note: f.note,
    };
  });
}

const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function specCsv(state, boxes) {
  const head = ['번호', '부품', '크기(mm)', '후처리', '색', '광택(0~100)', '인쇄·각인', '비용 정도', '추가 일수', '주의'];
  const rows = specRows(state, boxes).map((r) => [r.no, r.name, r.size, r.finish, r.color, r.gloss, r.marks, r.cost, r.days, r.note]);
  return `﻿${[head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')}`;
}

export { FINISH_KEYS };
