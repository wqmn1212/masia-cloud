// 형상 프로그램 → STEP. 만든 파일을 다시 읽어 원본과 비교할 값까지 돌려준다 (비교는 threeViewStep.js 의 verifyStep)
import { buildAssembly } from './builders.js';
import { stepName } from './catalog.js';

const solidsOf = (s) => (s.solids?.length ? s.solids.length : 1);
const boxOf = (shapes) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const s of shapes) { const [a, b] = s.boundingBox.bounds; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a[k]); hi[k] = Math.max(hi[k], b[k]); } }
  return { lo, hi };
};
const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);

/** @returns {{ buffer: ArrayBuffer, notes: string[], parts, made, read }} made·read = { solids, volume, lo, hi } */
export async function programToStep(R, program, params) {
  const asm = buildAssembly(R, 'program', params, program);
  let back = null;
  try {
    const shapes = asm.parts.map((p) => p.shape);
    const buffer = await R.exportSTEP(asm.parts.map((p) => ({ shape: p.shape, name: stepName(p), color: p.color })), { unit: 'MM' }).arrayBuffer();
    back = await R.importSTEP(new Blob([buffer]));
    return {
      buffer, notes: asm.notes,
      parts: asm.parts.map((p) => ({ id: p.id, name: p.name, volume: R.measureVolume(p.shape), ...boxOf([p.shape]) })),
      made: { solids: sum(shapes, solidsOf), volume: sum(shapes, (s) => R.measureVolume(s)), ...boxOf(shapes) },
      read: { solids: solidsOf(back), volume: R.measureVolume(back), ...boxOf([back]) },
    };
  } finally {
    for (const s of [back, ...asm.parts.map((p) => p.shape)]) { try { s?.delete?.(); } catch { /* 이미 해제 */ } }
  }
}
