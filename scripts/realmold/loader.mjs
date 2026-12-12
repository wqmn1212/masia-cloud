import { fileURLToPath } from 'node:url';
const WASM = fileURLToPath(new URL('../../node_modules/replicad-opencascadejs/dist/replicad_single.wasm', import.meta.url));
export async function resolve(spec, ctx, next) {
  if (spec === 'replicad-opencascadejs/wasm?url') return { url: `data:text/javascript,export default ${encodeURIComponent(JSON.stringify(WASM))}`, shortCircuit: true };
  return next(spec, ctx);
}
