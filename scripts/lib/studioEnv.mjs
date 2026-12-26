// Node 검산용: 통합 설계실의 형상 저장소(shapeStore)와 같은 일을 워커 없이 한다. 진짜 3D 엔진으로 만들고 진짜 겹침 검사를 돌린다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAssembly } from '../../src/lib/cad/builders.js';
import { partMesh } from '../../src/lib/cad/partRecipe.js';
import { STD_PARTS } from '../../src/lib/cad/stdParts.js';
import { createEditor } from '../../src/lib/assembly/editShape.js';
import { stepSolids } from '../../src/lib/assembly/exportStep.js';
import { analyzeMesh } from '../../src/lib/assembly/features.js';
import { createFit } from '../../src/lib/assembly/fit.js';
import { baseKey, fitList, isEdited, partKey, shapeKey } from '../../src/lib/assembly/model.js';
import { boltAxis } from '../../src/lib/assembly/seat.js';
import { blockMesh } from '../../src/lib/assembly/shapes.js';
import { seatFeats } from '../../src/lib/sketch/feature.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export async function openCad() {
  const init = (await import(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.js'))).default, R = await import(path.join(root, 'node_modules/replicad/dist/replicad.js'));
  R.setOC(await init({ wasmBinary: fs.readFileSync(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.wasm')) }));
  return R;
}

export function studioEnv(R, team = new Map()) {
  const shapes = new Map(), pinned = new Set(), infos = new Map(), fails = new Map(), designs = new Map(), files = new Map(), fit = createFit(), editor = createEditor(R), pins = (src) => pinned.has(baseKey(src));
  const mesh = (s, t = 0.05, a = 0.15) => { const m = s.mesh({ tolerance: t, angularTolerance: a }); return { V: Float32Array.from(m.vertices), F: Uint32Array.from(m.triangles) }; };
  const put = (key, m, body = null) => { const a = analyzeMesh(m.V, m.F), pick = body ? analyzeMesh(body.V, body.F) : a; fit.drop(key); fit.add(key, m.V, m.F); shapes.set(key, pick); if (body) pinned.add(key); };
  const sigOf = (d) => JSON.stringify([d.template, d.params, d.program || null]);
  async function build(did, d) {
    const sig = sigOf(d);
    if (designs.get(did)?.sig !== sig) {
      const parts = buildAssembly(R, d.template, d.params, d.program || null).parts.map((p) => { put(`design:${did}:${p.id}`, mesh(p.shape)); return { id: p.id, name: p.name, color: p.color, bbox: shapes.get(`design:${did}:${p.id}`).bbox }; });
      designs.set(did, { sig, parts });
    }
    return designs.get(did).parts;
  }
  async function load(asm) {
    for (const [did, d] of Object.entries(asm.designs)) await build(did, d);
    for (const { src } of asm.items) {
      const own = baseKey(src), key = shapeKey(src);
      if (own && !shapes.has(own)) try {
        if (src.kind === 'block') put(own, blockMesh(src.shape, src.size));
        else if (src.kind === 'std') put(own, mesh(STD_PARTS[src.std].build(R), 0.06, 0.25));
        else if (src.kind === 'part') { const m = partMesh(R, asm.parts[partKey(src)].recipe); put(own, m, m.nf < m.F.length ? { V: m.V.slice(0, m.nv), F: m.F.slice(0, m.nf) } : null); }
      } catch (e) { fails.set(own, e.message); }
      const d = src.kind === 'design' ? asm.designs[src.design] : null, sig = d ? sigOf(d) : '';
      if (!isEdited(src) || infos.get(key)?.sig === sig) continue;
      try {
        const { feats, ...base } = src, r = await editor.build({ key: `${own}${sig}`, base: { ...base, ...(d ? { d, sig } : {}), ...(src.kind === 'step' ? { bbox: shapes.get(own).bbox } : {}) }, feats: d ? seatFeats(feats, shapes.get(own)?.bbox) : feats, buffer: files.get(src.file) });
        put(key, r.mesh); infos.set(key, { sig, info: r.info, volume: r.volume }); fails.delete(key);
      } catch (e) { fails.set(key, e.message); }
    }
  }
  return {
    team, build, load, of: (src) => shapes.get(shapeKey(src)) || null, base: (src) => shapes.get(baseKey(src))?.bbox, info: (src) => infos.get(shapeKey(src))?.info || {}, volume: (src) => infos.get(shapeKey(src))?.volume, fail: (src) => fails.get(shapeKey(src)) || fails.get(baseKey(src)),
    /** 솔리드를 STEP 으로 올린 것처럼 */
    async addStep(fid, solids) { const buffer = await R.exportSTEP(solids, { unit: 'MM' }).arrayBuffer(); files.set(fid, buffer); const back = await stepSolids(R, buffer); back.forEach((s, i) => put(`step:${fid}:${i}`, mesh(s.s))); return back.length; },
    free: async (asm, item, poses) => { const [one] = fitList([item], { pins }, boltAxis); return fit.free(fitList(asm.items, { pins }, boltAxis), one, poses); },
    check: (asm, ids = null) => fit.run(fitList(asm.items, { pins }, boltAxis), { gaps: false, ...(ids ? { moving: new Set(ids) } : {}) }),
  };
}
