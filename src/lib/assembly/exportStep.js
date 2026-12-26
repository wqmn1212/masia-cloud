// 조립 → STEP (워커·Node 검산 공용). R 은 replicad.
// 올린 STEP 은 화면 메시와 같은 범위의 솔리드를 찾아 옮긴다. 원본 파일은 읽기만 한다.
import { buildAssembly } from '../cad/builders.js';
import { STD_PARTS, buildStdParts } from '../cad/stdParts.js';
import { buildPart } from '../cad/partRecipe.js';
import { qToAxisAngle, boxSize } from './math.js';

const boundsOf = (s) => { const [a, b] = s.boundingBox.bounds; return [...a, ...b]; };
const same = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
const within = (a, b, tol) => a[0] >= b[0] - tol && a[1] >= b[1] - tol && a[2] >= b[2] - tol && a[3] <= b[3] + tol && a[4] <= b[4] + tol && a[5] <= b[5] + tol;

export function placeShape(shape, p, q) {
  const { axis, deg } = qToAxisAngle(q);
  let s = shape;
  if (Math.abs(deg) > 1e-4) s = s.rotate(deg, [0, 0, 0], axis);
  return p.some((v) => Math.abs(v) > 1e-6) ? s.translate(p) : s;
}

/**
 * @param data { items: [{ id, name, color, src, p, q, bbox }], files: { [fileId]: ArrayBuffer }, designs, parts }
 * @returns { buffer, count, missing: [이름] }
 */
export async function assemblyStep(R, data, progress = () => {}) {
  const out = [], missing = [], solids = {}, designs = {};
  for (const [fid, buf] of Object.entries(data.files || {})) {
    progress('올린 STEP 읽는 중');
    const shape = await R.importSTEP(new Blob([buf]));
    const list = shape.solids?.length ? shape.solids : [shape];
    solids[fid] = list.map((s) => ({ s, b: boundsOf(s), used: false }));
  }
  for (const [k, d] of Object.entries(data.designs || {})) {
    progress('기본 케이스 만드는 중');
    const asm = buildAssembly(R, d.template, d.params, d.program || null);
    if (d.std?.length) asm.parts.push(...buildStdParts(R, d.std));
    designs[k] = new Map(asm.parts.map((x) => [x.id, x.shape]));
  }
  progress('부품을 자리로 옮기는 중');
  const push = (it, shape) => out.push({ shape: placeShape(shape, it.p, it.q), name: it.name, color: it.color });
  for (const it of data.items) {
    const { src } = it;
    if (src.kind === 'std') { push(it, STD_PARTS[src.std].build(R)); continue; }
    if (src.kind === 'block') {
      const [w, d, h] = src.size;
      push(it, src.shape === 'cyl' ? R.makeCylinder(w / 2, h, [0, 0, 0], [0, 0, 1]) : R.makeBox([-w / 2, -d / 2, 0], [w / 2, d / 2, h]));
      continue;
    }
    if (src.kind === 'design') { const s = designs[src.design]?.get(src.part); if (s) push(it, s.clone()); else missing.push(it.name); continue; }
    if (src.kind === 'part') {
      const s = data.parts?.[`${src.part}@${src.rev}`];
      if (!s) { missing.push(it.name); continue; }
      const { body, pins } = buildPart(R, s.recipe);
      push(it, pins.length ? R.makeCompound([body, ...pins]) : body);
      continue;
    }
    if (src.kind !== 'step') continue;
    const pool = solids[src.file];
    if (!pool || !it.bbox) { missing.push(it.name); continue; }
    // 메시 오차를 감안해 같은 범위의 솔리드를 찾고, 없으면 그 범위 안에 든 솔리드 여러 개를 묶는다
    const tol = Math.max(0.3, Math.max(...boxSize(it.bbox)) * 0.004);
    const one = pool.find((x) => !x.used && same(x.b, it.bbox, tol)) || pool.find((x) => same(x.b, it.bbox, tol));
    if (one) { one.used = true; push(it, one.s.clone()); continue; }
    const many = pool.filter((x) => !x.used && within(x.b, it.bbox, tol));
    if (!many.length) { missing.push(it.name); continue; }
    for (const x of many) x.used = true;
    push(it, many.length === 1 ? many[0].s.clone() : R.makeCompound(many.map((x) => x.s.clone())));
  }
  if (!out.length) throw new Error('내보낼 부품이 없습니다');
  progress('STEP 파일로 묶는 중');
  const buffer = await R.exportSTEP(out, { unit: 'MM' }).arrayBuffer();
  return { buffer, count: out.length, missing };
}
