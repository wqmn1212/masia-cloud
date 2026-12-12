// 실제 STEP 금형 설계(realMold) 검산: 코어 · 캐비티 나누기 → 슬라이드 · 핀 → 게이트 · 냉각 → 형개 · 이젝트 시험
// 실행: npm run check:real-mold  (OpenCascade WASM 을 Node 에서 띄운다, 1~2분)
// 휜 셸 · 끝단 아치처럼 평면 파팅으로는 캐비티가 제품에 걸리는 모양을 만들어, 테두리 계단 파팅이 걸림 없이 빠르게 나누는지 본다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const msgs = {};
globalThis.self = { postMessage: (m) => { (msgs[m.id] ||= []).push(m); } };
await import('../src/lib/realMold/split.worker.js');
const R = await import('replicad');
const ocInit = (await import(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.js'))).default;
R.setOC(await ocInit({ wasmBinary: fs.readFileSync(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.wasm')) }));
const { analyzeMold } = await import('../src/lib/moldReview/analyzeCore.js');
const { DEFAULT_ANALYSIS_OPTIONS } = await import('../src/lib/moldReview/options.js');
const { axisKey, partingHeight, defaultMargin } = await import('../src/lib/realMold/splitPlan.js');
const { undercutBoxes } = await import('../src/lib/realMold/undercutBoxes.js');
const { getMaterial } = await import('../src/lib/moldReview/materials.js');

let pass = 0;
const fails = [];
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`✓ ${name}${detail ? `  → ${detail}` : ''}`); } else { fails.push(name); console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};
let seq = 0;
const call = async (cmd, d) => {
  const id = ++seq; const t0 = Date.now();
  await self.onmessage({ data: { id, cmd, ...d } });
  const last = msgs[id].at(-1);
  if (last.error) throw new Error(last.error);
  return { r: last.result, ms: Date.now() - t0 };
};

// 시험 형상은 워커가 OpenCascade 를 따로 띄우기 전에 STEP · 메시로 굳혀 둔다 (워커가 replicad 의 OC 를 바꿔 끼운다)
async function freeze(shape) {
  const buffer = new Uint8Array(await shape.blobSTEP().arrayBuffer()).buffer;
  const m = shape.mesh({ tolerance: 0.05, angularTolerance: 0.1 });
  return { buffer, V: Float32Array.from(m.vertices), F: Uint32Array.from(m.triangles), bounds: shape.boundingBox.bounds };
}
async function runPart(name, { buffer, V, F, bounds }, opt = {}) {
  const result = analyzeMold(V, F, { ...DEFAULT_ANALYSIS_OPTIONS, pull: 'auto' });
  const [mn, mx] = bounds;
  const axis = axisKey(result.pull.dir);
  check(`${name}: 빼기 방향`, axis === (opt.axis || 'z+') || axis === (opt.axis || 'z-'), `${result.pull.label} (${axis})`);
  const sp = await call('split', { buffer, target: [mn, mx], axis, shrinkPct: 0.5, partingH: opt.partingAtRim ? mn[2] : partingHeight(result), offset: 0, margin: defaultMargin(result.summary.size, result.pull.dir) });
  check(`${name}: 코어 · 캐비티 나누기 ${opt.maxMs / 1000}초 안`, sp.ms < opt.maxMs, `${(sp.ms / 1000).toFixed(1)}초 · 파팅 높이 ${sp.r.parting_z.toFixed(2)} · 테두리 계단 ${sp.r.raised}곳`);
  if (opt.minSteps) check(`${name}: 테두리 계단이 생긴다`, sp.r.raised >= opt.minSteps, `${sp.r.raised}곳`);
  const { core, cavity, product } = sp.r.vol;
  const block = sp.r.block_mm.reduce((a, b) => a * b, 1);
  check(`${name}: 코어 + 캐비티 + 제품 = 블록 (±0.5%)`, Math.abs(core + cavity + product - block) / block < 0.005, `${Math.round(core + cavity + product)} / ${Math.round(block)}`);
  const boxes = undercutBoxes(result);
  const undercuts = result.undercuts.map((u, k) => ({ box: boxes[k], release: u.release, depth: u.depth, kind: 'slide' }));
  const me = await call('mech', { undercuts, minWall: 0.8 });
  const mat = getMaterial('ABS');
  await call('feed', { gate: 'auto', wall: result.summary.nominal, material: { name: mat.name, density: mat.density, gateN: mat.gateN, lt: mat.lt, rubber: false } });
  const mo = await call('motion', { ejectStroke: me.r.eject_stroke });
  for (const c of mo.r.checks) check(`${name}: ${c.label}`, c.ok, `${c.overlap_mm3}mm³`);
}

const W = 1.5;
// ① 손잡이 반쪽: 밑이 열린 셸 + 한쪽 끝벽에 아치 구멍 (평면 파팅이면 아치 속 강재가 캐비티로 가서 형개 때 끝벽에 걸린다)
const outer = R.makeBox([-20, -14, 0], [20, 14, 14]);
const inner = R.makeBox([-20 + W, -14 + W, -1], [20 - W, 14 - W, 14 - W]);
const arch = R.makeCylinder(6, 4, [0, -16, 0], [0, 1, 0]);
const shell = await freeze(outer.cut(inner).cut(arch));
// ② 평판 커버 + 리브 (평면 파팅 기본형)
const cover = await freeze(R.makeBox([-25, -15, 0], [25, 15, 2]).fuse(R.makeBox([-20, -1, 2], [20, 1, 8])));

await runPart('아치 셸 (자동 파팅)', shell, { maxMs: 90000 });
// Lazeon 손잡이처럼 파팅을 열린 테두리(밑면)에 두면, 아치 위 끝벽 밑까지 코어가 올라가야 한다 (테두리 계단)
await runPart('아치 셸 (테두리 파팅)', shell, { maxMs: 90000, minSteps: 1, partingAtRim: true });
await runPart('리브 커버', cover, { maxMs: 60000 });

console.log(`\n${pass}개 통과${fails.length ? `, ${fails.length}개 실패: ${fails.join(' / ')}` : ''}`);
process.exit(fails.length ? 1 : 0);
