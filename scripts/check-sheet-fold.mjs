// 판금 접기: 합성 ㄷ자 전개도 DXF 로 굽힘선 읽기·BA·접은 외곽 치수를 확인한다 (고객 도면 아님)
import assert from 'node:assert/strict';
import { flatFromDxf } from '@/lib/sheetmetal/flat';
import { makeFold, bendAllowance, defaultOrder, fractions } from '@/lib/sheetmetal/fold';
import { flatMesh, foldInto, toStl } from '@/lib/sheetmetal/mesh';

const t = 1, R = 1, K = 0.5, BA = bendAllowance(90, R, K, t);
const W = 60, L = 40 + BA + 50 + BA + 30, c1 = 40 + BA / 2, c2 = 40 + BA + 50 + BA / 2;
const ents = [];
const line = (a, b, layer = 'CUT') => ents.push(['LINE', [8, layer], [10, a[0]], [20, a[1]], [11, b[0]], [21, b[1]]]);
const text = (p, s) => ents.push(['TEXT', [8, 'NOTE'], [10, p[0]], [20, p[1]], [40, 2], [1, s]]);
const circle = (p, r) => ents.push(['CIRCLE', [8, 'CUT'], [10, p[0]], [20, p[1]], [40, r]]);
const dxf = rot => {
  const tf = rot ? ([x, y]) => [-y, x] : p => p;
  ents.length = 0;
  const box = [[0, 0], [W, 0], [W, L], [0, L]].map(tf);
  for (let i = 0; i < 4; i++) line(box[i], box[(i + 1) % 4]);
  circle(tf([30, 20]), 3);
  // 양 끝이 둥근 긴 구멍 (닫힌 LWPOLYLINE, 볼록 값)
  const sl = [[20, 60], [40, 60], [40, 63], [20, 63]].map(tf);
  ents.push(['LWPOLYLINE', [8, 'CUT'], [90, 4], [70, 1], ...[[sl[0], 0], [sl[1], 1], [sl[2], 0], [sl[3], 1]].flatMap(([p, bulge]) => [[10, p[0]], [20, p[1]], [42, bulge]])]);
  line(tf([0, c1]), tf([W, c1]), 'BEND_UP');
  line(tf([W, c2]), tf([0, c2]), 'BEND');
  text(tf([W + 2, c2]), 'UP 90°');
  const body = ents.map(([type, ...p]) => `0\n${type}\n${p.map(([k, v]) => `${k}\n${v}`).join('\n')}`).join('\n');
  return new TextEncoder().encode(`0\nSECTION\n2\nENTITIES\n${body}\n0\nENDSEC\n0\nEOF\n`);
};

for (const rot of [false, true]) {
  const flat = flatFromDxf(dxf(rot));
  assert.equal(flat.bends.length, 2);
  assert.ok(Math.abs(flat.width - W) < 1e-6 && Math.abs(flat.length - L) < 1e-6, `전개 크기 ${flat.width}×${flat.length}`);
  assert.equal(flat.holes.length, 2);
  const want = W * L - Math.PI * 9 - (20 * 3 + Math.PI * 1.5 ** 2);
  assert.ok(Math.abs(flat.area - want) < 0.5, `면적 ${flat.area} ≠ ${want}`);
  const bends = rot ? flat.bends : flat.bends;
  const F = makeFold({ bends, length: flat.length, t, R, K });
  assert.equal(F.fixed, 1, '가운데 50mm 판이 바닥');
  const order = defaultOrder(F.zones, F.fixed);
  assert.equal(order.length, 2);
  const mesh = flatMesh(flat, F.zones, t), out = new Float32Array(mesh.tris.length);
  // 윗면 삼각형 넓이 합 = 판 면적 (구멍이 메워지지 않았는지)
  let top = 0;
  for (let i = 0; i < mesh.tris.length; i += 9) {
    const p = mesh.tris.subarray(i, i + 9);
    if (p[2] === t && p[5] === t && p[8] === t) top += ((p[3] - p[0]) * (p[7] - p[1]) - (p[6] - p[0]) * (p[4] - p[1])) / 2;
  }
  assert.ok(Math.abs(top - flat.area) < 0.5, `윗면 넓이 ${top} ≠ ${flat.area}`);
  const bb = foldInto(mesh.tris, out, F.map, fractions(order, 2, 2));
  const size = bb.max.map((v, i) => v - bb.min[i]);
  // 바깥 치수: 폭 60, 깊이 50 + 2(R+t) = 54, 높이 40 + R + t = 42
  [W, 50 + 2 * (R + t), 40 + R + t].forEach((want, i) => assert.ok(Math.abs(size[i] - want) < 0.05, `접은 외곽 ${i}: ${size[i]} ≠ ${want}`));
  const flatBox = foldInto(mesh.tris, out, F.map, [0, 0]);
  assert.ok(Math.abs(flatBox.max[2] - t) < 1e-6, '안 접으면 평판');
  assert.equal(toStl(out).byteLength, 84 + (mesh.tris.length / 9) * 50);
}
// 아래로 접기: 높이가 음수 쪽으로
{
  const flat = flatFromDxf(dxf(false));
  const F = makeFold({ bends: flat.bends.map(b => ({ ...b, dir: -1 })), length: flat.length, t, R, K });
  const mesh = flatMesh(flat, F.zones, t), out = new Float32Array(mesh.tris.length);
  const bb = foldInto(mesh.tris, out, F.map, [1, 1]);
  assert.ok(bb.min[2] < -40 && bb.max[2] <= t + 1e-6, '아래로 접힘');
}
// 겹치는 굽힘·평행하지 않은 굽힘은 알려 준다
assert.throws(() => makeFold({ bends: [{ c: 10, deg: 90, dir: 1 }, { c: 11, deg: 90, dir: 1 }], length: 50, t, R, K }), /겹칩니다/);
{
  const bytes = new TextDecoder().decode(dxf(false)).replace('0\nENDSEC', `0\nLINE\n8\nBEND\n10\n0\n20\n0\n11\n${W}\n21\n30\n0\nENDSEC`);
  assert.throws(() => flatFromDxf(new TextEncoder().encode(bytes)), /평행/);
}
// 굽힘선 없는 도면은 null
{
  const bytes = new TextDecoder().decode(dxf(false)).replace(/BEND_UP|BEND\n/g, m => (m === 'BEND_UP' ? 'CUT2' : 'CUT2\n'));
  assert.equal(flatFromDxf(new TextEncoder().encode(bytes)), null);
}
console.log('sheet-fold ok (5)');
