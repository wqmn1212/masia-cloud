// 조립 → STEP (워커·Node 검산 공용). R 은 replicad.
// 올린 STEP 은 화면 메시와 같은 범위의 솔리드를 찾아 옮긴다. 원본 파일은 읽기만 한다.
import { buildAssembly } from '../cad/builders.js';
import { STD_PARTS, buildStdParts } from '../cad/stdParts.js';
import { buildPart } from '../cad/partRecipe.js';
import { applyFeats } from '../sketch/feature.js';
import { qToAxisAngle, boxSize } from './math.js';
import { pinPoints, projectViews } from './project.js';

const boundsOf = (s) => { const [a, b] = s.boundingBox.bounds; return [...a, ...b]; };
const same = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
const within = (a, b, tol) => a[0] >= b[0] - tol && a[1] >= b[1] - tol && a[2] >= b[2] - tol && a[3] <= b[3] + tol && a[4] <= b[4] + tol && a[5] <= b[5] + tol;

export function placeShape(shape, p, q) {
  const { axis, deg } = qToAxisAngle(q);
  let s = shape;
  if (Math.abs(deg) > 1e-4) s = s.rotate(deg, [0, 0, 0], axis);
  return p.some((v) => Math.abs(v) > 1e-6) ? s.translate(p) : s;
}

/** STEP 파일의 솔리드 목록 */
export async function stepSolids(R, buf) {
  const shape = await R.importSTEP(new Blob([buf])), list = shape.solids?.length ? shape.solids : [shape];
  return list.map((s) => ({ s, b: boundsOf(s), used: false }));
}
/** 화면 부품과 같은 범위의 솔리드 찾기. 없으면 그 범위 안에 든 솔리드 여러 개를 묶는다 (메시 오차를 감안) */
export function pickSolid(R, pool, bbox) {
  if (!pool || !bbox) return null;
  const tol = Math.max(0.3, Math.max(...boxSize(bbox)) * 0.004);
  const one = pool.find((x) => !x.used && same(x.b, bbox, tol)) || pool.find((x) => same(x.b, bbox, tol));
  if (one) { one.used = true; return one.s.clone(); }
  const many = pool.filter((x) => !x.used && within(x.b, bbox, tol));
  if (!many.length) return null;
  for (const x of many) x.used = true;
  return many.length === 1 ? many[0].s.clone() : R.makeCompound(many.map((x) => x.s.clone()));
}
export function blockSolid(R, src) {
  const [w, d, h] = src.size;
  return src.shape === 'cyl' ? R.makeCylinder(w / 2, h, [0, 0, 0], [0, 0, 1]) : R.makeBox([-w / 2, -d / 2, 0], [w / 2, d / 2, h]);
}

/** 조립 부품들을 솔리드로 만들어 지금 자리에 놓는다. bbox 는 그려서 고치기 전 형상의 범위 */
export async function assemblySolids(R, data, progress = () => {}) {
  const out = [], missing = [], solids = {}, designs = {};
  for (const [fid, buf] of Object.entries(data.files || {})) { progress('올린 STEP 읽는 중'); solids[fid] = await stepSolids(R, buf); }
  for (const [k, d] of Object.entries(data.designs || {})) {
    progress('기본 케이스 만드는 중');
    const asm = buildAssembly(R, d.template, d.params, d.program || null);
    if (d.std?.length) asm.parts.push(...buildStdParts(R, d.std));
    designs[k] = new Map(asm.parts.map((x) => [x.id, x.shape]));
  }
  progress('부품을 자리로 옮기는 중');
  const solidOf = (it) => {
    const { src } = it;
    if (src.kind === 'std') return STD_PARTS[src.std].build(R);
    if (src.kind === 'block') return blockSolid(R, src);
    if (src.kind === 'design') return designs[src.design]?.get(src.part)?.clone() || null;
    if (src.kind === 'step') return pickSolid(R, solids[src.file], it.bbox);
    if (src.kind !== 'part') return null;
    const s = data.parts?.[`${src.part}@${src.rev}`];
    if (!s) return null;
    const { body, pins } = buildPart(R, s.recipe);
    return pins.length ? R.makeCompound([body, ...pins]) : body;
  };
  for (const it of data.items) {
    let s = solidOf(it);
    if (it.src.feats?.length && (s || it.src.kind === 'draw')) s = applyFeats(R, s, it.src.feats).shape;
    if (!s) { missing.push(it.name); continue; }
    out.push({ id: it.id, shape: placeShape(s, it.p, it.q), name: it.name, color: it.color });
  }
  return { out, missing };
}

/**
 * @param data { items: [{ id, name, color, src, p, q, bbox }], files: { [fileId]: ArrayBuffer }, designs, parts }
 * @returns { buffer, count, missing: [이름] }
 */
export async function assemblyStep(R, data, progress = () => {}) {
  const { out, missing } = await assemblySolids(R, data, progress);
  if (!out.length) throw new Error('내보낼 부품이 없습니다');
  progress('STEP 파일로 묶는 중');
  const buffer = await R.exportSTEP(out.map(({ shape, name, color }) => ({ shape, name, color })), { unit: 'MM' }).arrayBuffer();
  return { buffer, count: out.length, missing };
}

/**
 * 도면에 쓸 투영 선. want: [{ key, name, ids: [부품], views: [보기], pins?: [번호를 붙일 부품] }]
 * @returns { views: { [key]: { views, pins: { iso, front } } | null }, missing }
 */
export async function drawViews(R, data, progress = () => {}) {
  const { out, missing } = await assemblySolids(R, data, progress), by = new Map(out.map((x) => [x.id, x.shape])), views = {};
  for (const w of data.want) {
    const shapes = w.ids.map((id) => by.get(id)).filter(Boolean);
    if (!shapes.length) { views[w.key] = null; continue; }
    const geo = projectViews(R, shapes, w.views, (l) => progress(`${w.name} · ${l}`)), pins = {};
    if (w.pins) for (const v of ['iso', 'front']) { progress(`${w.name} · 부품 번호 자리 찾는 중`); const list = w.pins.filter((id) => by.has(id)), at = pinPoints(R, list.map((id) => by.get(id)), geo[v], v); pins[v] = Object.fromEntries(list.map((id, i) => [id, at[i]])); }
    views[w.key] = { views: geo, pins };
  }
  return { views, missing };
}
