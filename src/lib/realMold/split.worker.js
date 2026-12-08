// 실제 STEP 금형 2차: 제품 솔리드를 빼기 방향이 +Z 가 되게 돌리고, 수축률만큼 키운 뒤
// 금형 블록에서 빼서(제품 자리) 파팅 평면 위·아래로 캐비티(고정측) · 코어(가동측)를 나눈다. OpenCascade(replicad) B-rep 연산
import opencascade from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import * as R from 'replicad';

let ready = null;
let current = null; // { cavity, core, product }
const init = () => {
  if (!ready) { ready = opencascade({ locateFile: () => wasmUrl }).then((oc) => R.setOC(oc)); ready.catch(() => { ready = null; }); }
  return ready;
};
const post = (msg, transfer) => self.postMessage(msg, transfer || []);
// 빼기 방향을 +Z 로 돌리는 회전 (각도°, 축)
const ROT = { 'z+': null, 'z-': [180, [1, 0, 0]], 'x+': [-90, [0, 1, 0]], 'x-': [90, [0, 1, 0]], 'y+': [90, [1, 0, 0]], 'y-': [-90, [1, 0, 0]] };

function pickSolid(shape, target) {
  const solids = shape.solids?.length ? shape.solids : [shape];
  const score = (s) => {
    const [a, b] = s.boundingBox.bounds;
    return [0, 1, 2].reduce((t, k) => t + Math.abs(a[k] - target[0][k]) + Math.abs(b[k] - target[1][k]), 0);
  };
  return solids.reduce((best, s) => (score(s) < score(best) ? s : best));
}
function meshOf(shape) {
  const m = shape.mesh({ tolerance: 0.05, angularTolerance: 0.15 });
  return { positions: Float32Array.from(m.vertices), indices: Uint32Array.from(m.triangles) };
}
const vol = (s) => { try { return R.measureVolume(s); } catch { return 0; } };

self.onmessage = async (event) => {
  const { id, cmd, ...d } = event.data || {};
  try {
    if (cmd === 'split') {
      post({ id, progress: 'CAD 엔진 불러오는 중' });
      await init();
      post({ id, progress: '실제 STEP 솔리드 읽는 중' });
      const shape = await R.importSTEP(new Blob([d.buffer]));
      let solid = pickSolid(shape, d.target);
      if (!solid) throw new Error('도면에서 이 부품의 솔리드를 찾지 못했습니다');
      const rot = ROT[d.axis];
      if (rot) solid = solid.rotate(rot[0], [0, 0, 0], rot[1]);
      const [mn0, mx0] = solid.boundingBox.bounds;
      const c = [0, 1, 2].map((k) => (mn0[k] + mx0[k]) / 2);
      const f = 1 + d.shrinkPct / 100;
      post({ id, progress: `수축률 ${d.shrinkPct}% 만큼 키우는 중` });
      const product = solid.scale(f, c);
      const [mn, mx] = product.boundingBox.bounds;
      const pz = Math.min(mx[2] - 0.05, Math.max(mn[2] + 0.05, c[2] + (d.partingH - c[2]) * f + (d.offset || 0)));
      const { side, top, bottom } = d.margin;
      const b0 = [mn[0] - side, mn[1] - side, mn[2] - bottom];
      const b1 = [mx[0] + side, mx[1] + side, mx[2] + top];
      post({ id, progress: '금형 블록에서 제품 자리 빼는 중' });
      const hollow = R.makeBox(b0, b1).cut(product.clone());
      post({ id, progress: '파팅면으로 코어 · 캐비티 나누는 중' });
      const cavity = hollow.clone().intersect(R.makeBox([b0[0], b0[1], pz], b1));
      const core = hollow.intersect(R.makeBox(b0, [b1[0], b1[1], pz]));
      current = { cavity, core, product };
      post({ id, progress: '화면용 형상 만드는 중' });
      const meshes = { cavity: meshOf(cavity), core: meshOf(core), product: meshOf(product) };
      const result = {
        meshes, parting_z: pz, block: [b0, b1],
        block_mm: [0, 1, 2].map((k) => Math.round((b1[k] - b0[k]) * 10) / 10),
        cavity_h: Math.round((b1[2] - pz) * 10) / 10, core_h: Math.round((pz - b0[2]) * 10) / 10,
        vol: { cavity: vol(cavity), core: vol(core), product: vol(product) },
        product_mm: [0, 1, 2].map((k) => Math.round((mx[k] - mn[k]) * 100) / 100),
      };
      post({ id, done: true, result }, Object.values(meshes).flatMap((m) => [m.positions.buffer, m.indices.buffer]));
      return;
    }
    if (cmd === 'step') {
      if (!current) throw new Error('먼저 코어 · 캐비티를 만들어 주세요');
      const list = [
        { shape: current.cavity, name: 'CAVITY_fixed', color: '#d97a3a' },
        { shape: current.core, name: 'CORE_moving', color: '#3a7ad9' },
        { shape: current.product, name: 'PRODUCT_shrink_scaled', color: '#cccccc' },
      ];
      const buf = await R.exportSTEP(list, { unit: 'MM' }).arrayBuffer();
      post({ id, done: true, result: buf }, [buf]);
      return;
    }
    throw new Error(`알 수 없는 명령: ${cmd}`);
  } catch (error) {
    post({ id, error: typeof error === 'number' || !error?.message ? '솔리드 연산이 실패했습니다 (여유 두께나 파팅 높이를 조금 바꿔 다시 해 보세요)' : error.message });
  }
};