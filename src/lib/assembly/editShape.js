// 그려서 고친 부품의 형상 만들기 (워커·Node 검산 공용). 원본 솔리드와 중간 단계를 기억해 두어, 마지막 것만 바꾸면 그 부분만 다시 계산한다.
import { buildAssembly } from '../cad/builders.js';
import { buildStdParts } from '../cad/stdParts.js';
import { featsKey, applyFeats } from '../sketch/feature.js';
import { blockSolid, pickSolid, stepSolids } from './exportStep.js';

const KEEP = 60; // 기억해 둘 중간 형상 수

export function createEditor(R) {
  const files = new Map(), designs = new Map(), stages = new Map();
  const drop = (s) => { try { s?.delete?.(); } catch { /* 이미 해제 */ } };
  const keep = (k, shape, info) => { stages.set(k, { shape, info }); while (stages.size > KEEP) { const [old, v] = stages.entries().next().value; stages.delete(old); drop(v.shape); } };

  async function baseOf(b, buffer) {
    if (b.kind === 'draw') return null;
    if (b.kind === 'block') return blockSolid(R, b);
    if (b.kind === 'design') {
      if (designs.get(b.design)?.sig !== b.sig) {
        for (const p of designs.get(b.design)?.parts.values() || []) drop(p);
        const asm = buildAssembly(R, b.d.template, b.d.params, b.d.program || null);
        if (b.d.std?.length) asm.parts.push(...buildStdParts(R, b.d.std));
        designs.set(b.design, { sig: b.sig, parts: new Map(asm.parts.map((x) => [x.id, x.shape])) });
      }
      return designs.get(b.design).parts.get(b.part)?.clone() || null;
    }
    if (!files.has(b.file)) { if (!buffer) return 'file'; files.set(b.file, await stepSolids(R, buffer)); }
    const pool = files.get(b.file);
    for (const x of pool) x.used = false;
    return pickSolid(R, pool, b.bbox);
  }

  /**
   * @param d { key: 원본 열쇠(치수까지), base, feats, buffer? }
   * @returns {{ need: 'file' } | { mesh, info, volume }} need: 이 STEP 파일을 아직 모른다. 파일을 붙여 다시 부른다
   */
  async function build(d) {
    const live = d.feats.filter((f) => !f.off), at = (n) => `${d.key}|${featsKey(live.slice(0, n))}`;
    let n = live.length;
    while (n > 0 && !stages.has(at(n))) n--;
    let cur = n > 0 ? stages.get(at(n)) : null;
    if (cur) { stages.delete(at(n)); stages.set(at(n), cur); } else {
      const shape = await baseOf(d.base, d.buffer);
      if (shape === 'file') return { need: 'file' };
      if (!shape && d.base.kind !== 'draw') throw new Error('이 부품의 솔리드를 찾지 못했습니다. STEP 을 다시 내보내 달라고 해 주세요.');
      cur = { shape, info: {} };
    }
    for (; n < live.length; n++) {
      const r = applyFeats(R, cur.shape, [live[n]]);
      cur = { shape: r.shape === cur.shape ? r.shape?.clone() ?? null : r.shape, info: { ...cur.info, ...r.info } };
      keep(at(n + 1), cur.shape, cur.info);
    }
    if (!cur.shape) throw new Error(Object.values(cur.info)[0]?.error || '만들어진 살이 없습니다');
    const m = cur.shape.mesh({ tolerance: 0.05, angularTolerance: 0.1 });
    let volume = 0;
    try { volume = R.measureVolume(cur.shape); } catch { volume = 0; }
    return { mesh: { V: Float32Array.from(m.vertices), F: Uint32Array.from(m.triangles), N: Float32Array.from(m.normals) }, info: cur.info, volume };
  }
  return { build };
}
