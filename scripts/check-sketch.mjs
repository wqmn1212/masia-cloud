// 통합 설계실 직접 그리기 검산: 치수·구속 계산 · 닫힌 칸 찾기 · 두께 주기·파내기 부피 · 따라 그리기 · 크기를 바꿀 때 따라가기 · 도면(3면도) 짜기와 DXF
// 실행: npm run check:sketch  (OpenCascade WASM 을 Node 에서 띄운다)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanSketch, edit, emptySketch } from '../src/lib/sketch/model.js';
import { addCon, analyse, measure, setDim, solve } from '../src/lib/sketch/solve.js';
import { findRegions, profileOf, regionAt } from '../src/lib/sketch/regions.js';
import { applyFeats, cleanFeat, featsKey, holdEdge, planeOfFace, seatFeats, sizeFeats, sketchProblem, toPlane, yOf } from '../src/lib/sketch/feature.js';
import { addArc, addCircle, addFillet, addFixed, addLine, addRect, addSlot, applyOption, conOptions, dimFrom, dragTo } from '../src/lib/sketch/tools.js';
import { calibrate, dxfGeo, level, shift, underFrom, underTo } from '../src/lib/sketch/under.js';
import { makeRefs } from '../src/lib/sketch/refs.js';
import { analyzeMesh } from '../src/lib/assembly/features.js';
import { flatFace } from '../src/lib/assembly/flat.js';
import { createEditor } from '../src/lib/assembly/editShape.js';
import { assemblyStep, drawViews } from '../src/lib/assembly/exportStep.js';
import { syncDesign } from '../src/lib/assembly/importers.js';
import { boxSize, dot } from '../src/lib/assembly/math.js';
import { cleanAssembly, copyItems, fitList, shapeKey } from '../src/lib/assembly/model.js';
import { projectViews } from '../src/lib/assembly/project.js';
import { boundsOfGeo, cleanSheet, handMark, liveDims, makeSheet, marksOf } from '../src/lib/assembly/sheet.js';
import { sheetDxf, sheetSvg } from '../src/lib/assembly/sheetOut.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const near = (a, b, t = 0.01, m = '') => (Array.isArray(a) ? (assert.equal(a.length, b.length, m), a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= t, `${m} ${a} ≠ ${b}`))) : assert.ok(Math.abs(a - b) <= t, `${m} ${a} ≠ ${b}`));
const at = (x, y, o = {}) => ({ p: [x, y], guides: [], ...o }), P = Math.PI, Q = [0, 0, 0, 1];
const rect = (e, x, y, w, h) => { const p = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map((q) => e.pt(q)); return [e.line(p[0], p[1]), e.line(p[1], p[2]), e.line(p[2], p[3]), e.line(p[3], p[0])]; };
const slot = (e, x, y, l, r) => { const c = e.pt([x, y]), d = e.pt([x + l, y]), p = [[x, y - r], [x + l, y - r], [x + l, y + r], [x, y + r]].map((q) => e.pt(q)); e.line(p[0], p[1]); e.arc(d, p[1], p[2], r); e.line(p[2], p[3]); e.arc(c, p[3], p[0], r); };
/** 칸 넓이. 둥근 곳은 잘게 나눈 선으로 재므로 조금 작다 */
const areaOf = (sk) => profileOf(findRegions(sk).regions).reduce((s, x) => s + x.area, 0);

// ── 1. 치수와 구속
{
  const e = edit(emptySketch()), [a, b, c, d] = [[1, 2], [31, 1], [30, 18], [2, 20]].map((p) => e.pt(p)), L = [e.line(a, b), e.line(b, c), e.line(c, d), e.line(d, a)]; let sk = e.sk;
  for (const con of [{ k: 'h', e: [L[0]] }, { k: 'v', e: [L[1]] }, { k: 'h', e: [L[2]] }, { k: 'v', e: [L[3]] }]) { const r = addCon(sk, con); assert.ok(r.ok, con.k); sk = r.sk; }
  assert.equal(analyse(sk).dof, 4, '사각형은 가로·세로·자리 넷이 남는다');
  sk = addCon(sk, { k: 'd', p: [a, b], v: 40 }).sk; assert.deepEqual([addCon(sk, { k: 'd', p: [c, d], v: 41 }).ok, addCon(sk, { k: 'd', p: [c, d], v: 41 }).reason], [false, 'conflict'], '마주 보는 변에 다른 치수');
  assert.equal(addCon(sk, { k: 'd', p: [c, d], v: 40 }).reason, 'extra', '이미 정해진 치수는 참고로 알린다');
  sk = addCon(sk, { k: 'd', p: [b, c], v: 20 }).sk; near(areaOf(sk), 800, 0.01); assert.equal(analyse(sk).dof, 2);
  const w = setDim(sk, sk.cons.find((x) => x.k === 'd').id, 4); assert.ok(w.ok); near(areaOf(w.sk), 80, 0.01, '치수를 바꾸면 모양이 따라온다'); near(measure(w.sk, { k: 'd', p: [c, d] }), 4);
}
{
  let sk = addRect(emptySketch(), at(0, 0), at(30, 20), { w: 40, h: 25 }).sk; near(areaOf(sk), 1000);
  const p = Object.keys(sk.pts).find((k) => Math.hypot(sk.pts[k][0] - 40, sk.pts[k][1] - 25) < 0.01), f = addFillet(sk, p, 5); assert.ok(f.sk, f.error); near(areaOf(f.sk), 1000 - 25 + (P * 25) / 4, 0.1, '모서리 둥글게');
  const moved = dragTo(sk, { type: 'pt', id: p }, [40, 25], [50, 33]); near(areaOf(moved), 1000, 0.01, '치수가 정해졌으면 끌어도 크기는 그대로');
  sk = addCircle(sk, at(10, 10), at(13, 10), { dia: 6 }).sk; near(areaOf(sk), 1000 - P * 9, 0.3);
  near(areaOf(addSlot(emptySketch(), at(0, 0), at(20, 0, { hv: 'h' }), 3, { w: 6, len: 20 }).sk), 120 + P * 9, 0.3, '긴 구멍');
  const arc = addArc(emptySketch(), at(-10, 0), at(10, 0), at(0, 10)), half = addLine(arc.sk, at(10, 0, { pid: arc.last }), at(-10, 0, { pid: Object.keys(arc.sk.pts).find((k) => arc.sk.pts[k][0] === -10) })); near(areaOf(half.sk), P * 50, 0.6, '호와 선으로 닫은 반달');
  const l1 = addLine(emptySketch(), at(0, 0), at(18, 3)), l2 = addLine(l1.sk, at(18, 3, { pid: l1.last }), at(24, 14)), o = conOptions(l2.sk, [l1.ent, l2.ent]).find((x) => x.k === 'perp'), sq = applyOption(l2.sk, o); assert.ok(sq.ok);
  near(measure(sq.sk, { k: 'ang', e: [l1.ent, l2.ent] }), 90, 0.01, '직각'); const dim = dimFrom(sq.sk, [{ type: 'line', id: l1.ent }], [9, -20]); assert.equal(dim.con.k, 'dx', '아래에 놓으면 가로 치수');
}
{ // 둥근 사각형 6개에 구속을 모두 걸어도 풀리고, 끌기가 느리지 않다
  const e = edit(emptySketch()); let first = null;
  for (let i = 0; i < 6; i++) { const x = i * 30, p = [[x + 3, 0], [x + 17, 0.3], [x + 20, 3], [x + 20.2, 12], [x + 17, 15], [x + 3, 15], [x, 12], [x, 3]].map((q) => e.pt(q)), c = [[x + 17, 3], [x + 17, 12], [x + 3, 12], [x + 3, 3]].map((q) => e.pt(q)); first ||= p[4];
    const l = [0, 2, 4, 6].map((k) => e.line(p[k], p[k + 1])), a = [e.arc(c[0], p[1], p[2], 3), e.arc(c[1], p[3], p[4], 3), e.arc(c[2], p[5], p[6], 3), e.arc(c[3], p[7], p[0], 3)];
    e.con({ k: 'h', e: [l[0]] }); e.con({ k: 'v', e: [l[1]] }); e.con({ k: 'h', e: [l[2]] }); e.con({ k: 'v', e: [l[3]] }); for (let k = 0; k < 4; k++) { e.con({ k: 'tan', e: [l[k], a[k]] }); e.con({ k: 'tan', e: [l[(k + 1) % 4], a[k]] }); if (k) e.con({ k: 'eq', e: [a[0], a[k]] }); } e.con({ k: 'r', e: [a[0]], v: 2.5 }); }
  const r = solve(e.sk); assert.ok(r.ok, `오차 ${r.err}`); assert.equal(analyse(r.sk).dof, 24, '하나마다 가로·세로·자리 넷'); const t = performance.now(), g = solve(r.sk, { drag: { pts: { [first]: [24, 18] } } }); assert.ok(g.ok && performance.now() - t < 1500);
}
assert.deepEqual(cleanSketch({ pts: { a: [0, 0], b: ['x', 1] }, ents: { l: { k: 'line', a: 'a', b: 'b' }, z: { k: '모름' } }, cons: [{ id: 'c', k: 'd', p: ['a', 'b'], v: 3 }] }).ents, {}, '깨진 그림은 걷어 낸다');
console.log('✓ 치수와 구속: 사각형·원·긴 구멍·호·둥근 모서리, 치수를 바꾸면 따라오기, 어긋난 치수 막기, 끌기');

// ── 2. 닫힌 칸
const T = (name, draw, want) => { const e = edit(emptySketch()); draw(e); const r = findRegions(e.sk), pr = profileOf(r.regions); near([r.regions.length, pr.length, pr.reduce((s, x) => s + x.holes.length, 0)], want.slice(0, 3), 0, name); near(pr.reduce((s, x) => s + x.area, 0), want[3], 0.5, name); return { r, sk: e.sk }; };
T('구멍 두 개', (e) => { rect(e, 0, 0, 40, 20); e.circle(e.pt([10, 10]), 3); e.circle(e.pt([30, 10]), 3); }, [3, 1, 2, 800 - 18 * P]);
T('구멍 속 섬', (e) => { rect(e, 0, 0, 40, 40); rect(e, 10, 10, 20, 20); rect(e, 15, 15, 5, 5); }, [3, 2, 1, 1225]);
T('겹친 사각형은 하나로', (e) => { rect(e, 0, 0, 10, 10); rect(e, 5, 5, 10, 10); }, [3, 1, 0, 175]);
T('가운데 선은 살을 나누지 않는다', (e) => { rect(e, 0, 0, 10, 10); e.line(e.pt([5, 0]), e.pt([5, 10])); }, [2, 1, 0, 100]);
T('다리로 이은 고리', (e) => { rect(e, 0, 0, 20, 20); rect(e, 5, 5, 10, 10); e.line(e.pt([0, 0]), e.pt([5, 5])); }, [2, 1, 1, 300]);
T('겹친 원', (e) => { e.circle(e.pt([0, 0]), 5); e.circle(e.pt([5, 0]), 5); }, [3, 1, 0, 50 * P - 30.71]);
T('접한 원', (e) => { e.circle(e.pt([0, 0]), 5); e.circle(e.pt([10, 0]), 5); }, [2, 2, 0, 50 * P]);
const half = T('원이 선에 걸침', (e) => { rect(e, 0, 0, 20, 10); e.circle(e.pt([10, 10]), 4); }, [3, 1, 0, 200 + 8 * P]); half.sk.flip = [regionAt(half.r.regions, [10, 12]).key]; near(areaOf(half.sk), 200, 0.2, '칸을 끄면 그 칸만 빠진다');
{ const e = edit(emptySketch()), p = [[0, 0], [10, 0], [10, 10]].map((q) => e.pt(q)); e.line(p[0], p[1]); e.line(p[1], p[2]); assert.equal(findRegions(e.sk).regions.length, 0); assert.match(sketchProblem(e.sk), /끊긴 곳/); assert.ok(sketchProblem(emptySketch())); }
console.log('✓ 닫힌 칸: 구멍·섬·겹침·접함·끊긴 선, 칸 끄기');

// ── 3. 두께 주기·파내기
const ocInit = (await import(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.js'))).default, R = await import(path.join(root, 'node_modules/replicad/dist/replicad.js'));
R.setOC(await ocInit({ wasmBinary: fs.readFileSync(path.join(root, 'node_modules/replicad-opencascadejs/dist/replicad_single.wasm')) }));
const box = () => R.makeBox([0, 0, 0], [40, 30, 10]), top = { o: [0, 0, 10], x: [1, 0, 0], n: [0, 0, 1] }; let fid = 0;
const F = (op, ext, draw, more = {}) => { const e = edit(emptySketch()); draw(e); return cleanFeat({ id: `f${++fid}`, op, ext, pl: top, sk: e.sk, ...more }); };
const V = (name, base, feats, want, t = 0.02) => { const r = applyFeats(R, base, feats); near(R.measureVolume(r.shape), want, Math.max(t, want * 1e-5), name); return r; };
const cone = (a, b, h) => ((P * h) / 3) * (a * a + a * b + b * b), tan = (d) => Math.tan((d * P) / 180);
V('파내기', box(), [F('cut', { t: 'd', d: 3 }, (e) => rect(e, 5, 5, 10, 10))], 11700);
V('끝까지 뚫기', box(), [F('cut', { t: 'all' }, (e) => e.circle(e.pt([20, 15]), 4))], 12000 - 160 * P);
V('구멍 난 기둥', box(), [F('add', { t: 'd', d: 5 }, (e) => { e.circle(e.pt([20, 15]), 3); e.circle(e.pt([20, 15]), 1); })], 12000 + 40 * P);
V('양쪽으로', box(), [F('cut', { t: 'mid', d: 4 }, (e) => rect(e, 5, 5, 10, 10))], 11800);
V('구배 기둥은 위가 가늘다', box(), [F('add', { t: 'd', d: 5, deg: 2 }, (e) => e.circle(e.pt([20, 15]), 3))], 12000 + cone(3, 3 - 5 * tan(2), 5));
V('구배 고리는 구멍이 넓어진다', box(), [F('add', { t: 'd', d: 5, deg: 2 }, (e) => { e.circle(e.pt([20, 15]), 4); e.circle(e.pt([20, 15]), 2); })], 12000 + cone(4, 4 - 5 * tan(2), 5) - cone(2, 2 + 5 * tan(2), 5));
V('구멍 24개 반복', box(), [F('cut', { t: 'all' }, (e) => e.circle(e.pt([5, 5]), 1), { rep: { nx: 6, dx: 5, ny: 4, dy: 5 } })], 12000 - 240 * P);
V('겹치는 반복', box(), [F('cut', { t: 'all' }, (e) => rect(e, 5, 5, 4, 4), { rep: { nx: 3, dx: 2, ny: 1, dy: 0 } })], 12000 - 320);
V('긴 구멍', box(), [F('cut', { t: 'd', d: 2 }, (e) => slot(e, 10, 15, 15, 3))], 12000 - 2 * (90 + 9 * P));
V('빈 부품에서 시작', null, [F('add', { t: 'd', d: 3 }, (e) => rect(e, 0, 0, 10, 10)), F('cut', { t: 'all', rev: true }, (e) => e.circle(e.pt([5, 5]), 2))], 300 - 12 * P);
V('꺼 둔 모양은 빼고 만든다', box(), [F('cut', { t: 'd', d: 3 }, (e) => rect(e, 5, 5, 10, 10), { off: true })], 12000);
{ const f = F('cut', { t: 'd', d: 3, rev: true }, (e) => rect(e, 5, 5, 10, 10)), r = V('파낼 살이 없음', box(), [f], 12000); assert.match(r.info[f.id].error || r.info[f.id].note, /살이 없습니다/); }
{ const f = F('add', { t: 'd', d: 3 }, (e) => rect(e, 50, 5, 10, 10)), r = V('떨어진 살', box(), [f], 12300); assert.ok(r.info[f.id].note, '떨어져 있으면 알린다'); }
console.log('✓ 두께 주기·파내기: 부피가 계산값과 같음 (구배·반복·양쪽으로·끝까지), 살이 없거나 떨어지면 알림');

// ── 4. 면 위의 기준선과 따라 그리기
{
  const solid = R.drawRoundedRectangle(60, 40, 6).cut(R.drawCircle(4).translate(10, 5)).sketchOnPlane('XY').extrude(8), m = solid.mesh({ tolerance: 0.05, angularTolerance: 0.2 }), s = analyzeMesh(Float32Array.from(m.vertices), Uint32Array.from(m.triangles)), fi = s.faces.findIndex((f) => f.n[2] > 0.99), pl = planeOfFace(s.faces[fi]);
  assert.ok(flatFace(s, fi), '평평한 윗면에는 그릴 수 있다'); const c = R.makeCylinder(5, 30).mesh({ tolerance: 0.05, angularTolerance: 0.2 }), cs = analyzeMesh(Float32Array.from(c.vertices), Uint32Array.from(c.triangles)); assert.ok(cs.faces.every((f, i) => Math.abs(f.n[2]) > 0.9 || !flatFace(cs, i)), '둥근 옆면에는 그리지 않는다');
  const refs = makeRefs({ shape: s, faces: [fi], name: '판', to: (p) => toPlane(pl, p), turn: (d) => [dot(d, pl.x), dot(d, yOf(pl)), dot(d, pl.n)] }, []).geo, hole = refs.find((g) => g.k === 'circle'); near([hole.c[0] ** 2 + hole.c[1] ** 2, hole.r], [125, 4], 0.05); assert.equal(refs.filter((g) => g.k === 'arc' && Math.abs(g.r - 6) < 0.05).length, 4, '둥근 모서리 넷');
}
{
  let u = { file: 'a', page: 1, s: 0.5, rot: 0, at: [3, 4], op: 0.8 }; near(underFrom(u, underTo(u, [12, 7])), [12, 7], 1e-9);
  const a = underTo(u, [0, 0]), b = underTo(u, [100, 0]); u = calibrate(u, a, b, 80); near(Math.hypot(...underTo(u, [100, 0]).map((v, i) => v - underTo(u, [0, 0])[i])), 80, 1e-6, '두 점과 실제 길이로 크기 맞추기'); near(underTo(u, [0, 0]), a, 1e-6, '첫 점은 제자리');
  const t = level({ ...u, rot: 7 }, underTo({ ...u, rot: 7 }, [0, 0]), underTo({ ...u, rot: 7 }, [100, 0])), l = [[0, 0], [100, 0]].map((p) => underTo(t, p)); near(l[0][1], l[1][1], 1e-6, '기울기 맞추기'); near(underTo(shift(u, [0, 0], [5, 6]), [0, 0]), [a[0] + 5, a[1] + 6], 1e-6);
  const L = (...p) => `0\nLINE\n8\n0\n10\n${p[0]}\n20\n${p[1]}\n11\n${p[2]}\n21\n${p[3]}\n`, dxf = `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${L(0, 0, 34, 0)}${L(34, 0, 34, 116)}${L(34, 116, 0, 116)}${L(0, 116, 0, 0)}0\nCIRCLE\n8\n0\n10\n5\n20\n5\n40\n1.6\n0\nENDSEC\n0\nEOF\n`;
  const g = dxfGeo(new TextEncoder().encode(dxf)); assert.equal(g.geo.length, 5); near(areaOf(addFixed(emptySketch(), g.geo).sk), 34 * 116 - P * 2.56, 0.05, '도면 선을 그대로 가져와 닫힌 판이 된다');
}
console.log('✓ 기준선과 따라 그리기: 면 테두리·구멍·둥근 모서리에 맞춤, 도면 크기·기울기 맞추기, DXF 선 가져오기');

// ── 5. 크기를 바꾸면 그린 곳이 따라가고, 원본은 그대로
const win = F('cut', { t: 'd', d: 3 }, (e) => rect(e, -5, -5, 10, 10), { pl: { o: [0, 0, 8], x: [1, 0, 0], n: [0, 0, 1] } }), blk = { kind: 'block', shape: 'box', size: [50, 30, 8], feats: [win] };
assert.equal(sizeFeats([win], [50, 30, 8], [50, 30, 14])[0].pl.o[2], 14);
{
  const pl = holdEdge(win.pl, [-50, -35, 14, 50, 35, 35]), low = holdEdge({ ...win.pl, o: [0, 0, 16] }, [-50, -35, 14, 50, 35, 35]); assert.deepEqual([pl.edge, low.edge], [[2, -1, -6], [2, -1, 2]]); const up = holdEdge({ ...win.pl, o: [0, 0, 35] }, [-50, -35, 14, 50, 35, 35]), f = cleanFeat({ ...win, pl: up }); assert.deepEqual(f.pl.edge, [2, 1, 0], '저장해도 남는다');
  assert.equal(seatFeats([f], [-60, -35, 18, 60, 35, 45])[0].pl.o[2], 45); const same = [f]; assert.equal(seatFeats(same, [-60, -35, 14, 60, 35, 35]), same, '바뀐 것이 없으면 그대로'); assert.equal(seatFeats([win], [0, 0, 0, 1, 1, 1])[0], win, '따라갈 끝을 적지 않은 것은 두지 않는다');
  const asm = { items: [{ id: 'u', name: '위', src: { kind: 'design', design: 'd1', part: 'up', feats: [f] }, p: [0, 0, 0], q: Q, parent: null }] }, next = syncDesign(asm, 'd1', [{ id: 'up', name: '위', bbox: [-60, -35, 18, 60, 35, 45] }]); assert.equal(next.items[0].src.feats[0].pl.o[2], 45); assert.equal(asm.items[0].src.feats[0].pl.o[2], 35); assert.equal(syncDesign(next, 'd1', [{ id: 'up', name: '위', bbox: [-60, -35, 18, 60, 35, 45] }]), next, '두 번 맞춰도 같다');
}
{
  const item = (id, src) => ({ id, name: id, src, p: [0, 0, 0], q: Q, parent: null }), a = cleanAssembly({ items: [item('a', blk), item('b', { ...blk, feats: undefined }), item('g', { kind: 'draw', feats: [F('add', { t: 'd', d: 2 }, (e) => rect(e, 0, 0, 5, 5))] }), item('none', { kind: 'draw', feats: [] })], sheets: { all: { scale: 1, dims: [{ id: 'm', v: 'top', k: 'd', a: [0, 0], b: [1, 0], at: [0, 5] }, { id: 'x', v: '모름', k: 'd' }] }, a: { name: '판' }, ghost: { name: '없는 부품' } } });
  assert.deepEqual(a.items.map((i) => i.id), ['a', 'b', 'g'], '그림이 없는 그린 부품은 뺀다'); assert.deepEqual([Object.keys(a.sheets), a.sheets.all.dims.length, a.sheets.a.name], [['all', 'a'], 1, '판']); assert.deepEqual(cleanAssembly(JSON.parse(JSON.stringify(a))), a, '저장했다 열어도 같다');
  const [ka, kb] = a.items.map((i) => shapeKey(i.src)); assert.notEqual(ka, kb); assert.equal(featsKey([{ ...win, name: '다른 이름' }]), featsKey([win]), '이름만 바꾸면 다시 만들지 않는다'); assert.notEqual(featsKey([{ ...win, ext: { t: 'd', d: 4 } }]), featsKey([win])); assert.equal(featsKey([{ ...win, off: true }]), '');
  const cp = copyItems(a, 'a', [60, 0, 0]), dup = cp.asm.items.find((i) => i.id === cp.ids[0]); assert.equal(shapeKey(dup.src), ka, '복사해도 그린 모양이 남는다');
  const st = (feats) => fitList([{ ...item('s', { kind: 'step', file: 'f', index: 0, ...(feats ? { feats } : {}) }) }])[0].base; assert.ok(st()); assert.equal(st([win]), st(), '파내기만 했으면 원본 안의 짝은 다시 묻지 않는다'); assert.equal(st([{ ...win, op: 'add' }]), undefined, '살을 더했으면 새로 본다');
}
{
  const ed = createEditor(R), r = await ed.build({ key: 'k', base: { kind: 'block', shape: 'box', size: [50, 30, 14] }, feats: sizeFeats([win], [50, 30, 8], [50, 30, 14]) }); near(r.volume, 50 * 30 * 14 - 300, 0.1);
  const src = await R.exportSTEP([{ shape: box(), name: 'BODY' }], { unit: 'MM' }).arrayBuffer(), before = Buffer.from(src).toString('base64'), hole = F('cut', { t: 'all' }, (e) => e.circle(e.pt([20, 15]), 4)), draw = F('add', { t: 'd', d: 2 }, (e) => rect(e, 0, 0, 5, 5));
  const data = { items: [{ id: 'a', name: '몸통', src: { kind: 'step', file: 't', index: 0, feats: [hole] }, p: [0, 0, 0], q: Q, bbox: [0, 0, 0, 40, 30, 10] }, { id: 'b', name: '그린 판', src: { kind: 'draw', feats: [draw] }, p: [100, 0, 0], q: Q }], files: { t: src }, designs: {} };
  const out = await assemblyStep(R, data), back = (await R.importSTEP(new Blob([out.buffer]))).solids; near(back.map((s) => R.measureVolume(s)), [12000 - 160 * P, 50], 0.05, '내보낸 STEP 에 구멍이 있다'); assert.equal(Buffer.from(src).toString('base64'), before, '올린 원본은 바뀌지 않는다');
  const d = await drawViews(R, { ...data, want: [{ key: 'all', name: '전체', ids: ['a', 'b'], views: ['front', 'iso'], pins: ['a', 'b'] }, { key: 'z', name: '없음', ids: ['z'], views: ['top'] }] }); assert.ok(d.views.all.pins.iso.a && d.views.all.pins.iso.b); assert.equal(d.views.z, null);
}
console.log('✓ 따라가기와 저장: 부품·기본 케이스 크기를 바꾸면 창이 면을 따라감, 올린 STEP 원본은 그대로, 내보낸 STEP 에는 고친 모양');

// ── 6. 도면
{
  const plate = R.drawRoundedRectangle(60, 40, 6).cut(R.drawCircle(4).translate(10, 5)).cut(R.drawRectangle(12, 5).translate(-12, 0)).sketchOnPlane('XY').extrude(8), views = projectViews(R, [plate], ['front', 'top', 'right', 'iso']);
  for (const [k, w] of [['front', [60, 8]], ['top', [60, 40]], ['right', [40, 8]]]) { const b = boundsOfGeo(views[k].vis); near([b[2] - b[0], b[3] - b[1]], w, 0.01, k); } near(boxSize(plate.boundingBox.bounds.flat()), [60, 40, 8], 0.01, '뽑고 나서도 형상이 살아 있다');
  const round = views.top.vis.filter((g) => g.k === 'circle'); assert.equal(round.length, 1); near(round[0].r, 4, 1e-6); assert.equal(views.top.vis.filter((g) => g.k === 'arc').length, 4); assert.ok(views.front.hid.length >= 4, '구멍은 숨은 선으로');
  const cfg = cleanSheet({ mat: 'ABS', note: '버 없을 것' }), make = (o = {}) => makeSheet({ views, scale: 0, hidden: true, soft: true, show: cfg.show, marks: {}, hide: [], list: null, pins: null, info: { ...cfg, name: '시험 판', date: '2026-01-01', sheet: '1 / 1' }, notes: [], ...o }), texts = (s) => s.prims.filter((x) => x.t === 'text').map((x) => x.s);
  const s = make(), t = texts(s); assert.equal(s.small, false); assert.ok(['시험 판', 'ABS'].every((x) => t.includes(x))); for (const w of [/^60/, /^40/, /^8( |$)/, /Ø8/, /12×5/, /4-R6/, /버 없을 것/]) assert.ok(t.some((x) => w.test(x)), `${w} 가 도면에 있다: ${t.join(' | ')}`);
  assert.ok(s.prims.every((x) => [x.a, x.b, x.c, x.at, ...(x.pts || [])].filter(Array.isArray).every((p) => p.every(Number.isFinite) && p[0] >= 0 && p[0] <= 420 && p[1] >= 0 && p[1] <= 297)), '종이 밖으로 나간 선이 없다');
  assert.ok(s.at.top.o[1] > s.at.front.o[1] && s.at.right.o[0] > s.at.front.o[0], '3각법: 평면도는 위, 우측면도는 오른쪽'); assert.equal(make({ scale: 10 }).small, true, '종이를 넘으면 알린다');
  const id = s.prims.find((x) => x.t === 'text' && /Ø8/.test(x.s)).id; assert.ok(id && !texts(make({ hide: [id] })).some((x) => /Ø8/.test(x)), '자동 치수를 지울 수 있다');
  const a = views.top.vis.find((g) => g.k === 'circle').c, dims = [{ id: 'm1', v: 'top', k: 'dia', a, r: 4, at: [a[0] + 20, a[1]] }, { id: 'm2', v: 'top', k: 'dx', a, b: views.top.vis.find((g) => g.k === 'line').a, at: [0, 40] }, { id: 'm3', v: 'top', k: 'd', a: [999, 0], b: [0, 0], at: [0, 0] }]; assert.deepEqual(liveDims(dims, views).map((d) => d.id), ['m1', 'm2'], '모양과 안 맞는 손 치수는 뺀다');
  assert.ok(make({ show: { ...cfg.show, hole: false }, marks: { top: [handMark(dims[0])] } }).prims.some((x) => x.id === 'm1' && x.t === 'text' && /8/.test(x.s)));
  const sk = addRect(emptySketch(), at(0, 0), at(9, 9), { w: 12.5, h: 7.5 }).sk, it = { p: [0, 0, 0], q: Q, src: { kind: 'draw', feats: [cleanFeat({ id: 's', op: 'add', pl: top, ext: { t: 'd', d: 2 }, sk })] } }; assert.deepEqual(marksOf(it, ['front', 'top'], cfg.show, {}).top.map((m) => m.c.v).sort(), [12.5, 7.5], '그림에서 정한 치수가 그 면이 보이는 도면에 붙는다');
  { // 원에 가까운 구멍은 지름으로, 창 크기와 겹치는 치수와 다른 부품까지의 거리는 넣지 않는다
    const g = projectViews(R, [box().cut(R.drawRoundedRectangle(10.17, 10.17, 4.97).translate(30, 20).sketchOnPlane('XY').extrude(10)).cut(R.drawRectangle(12, 6).translate(12, 9).sketchOnPlane('XY').extrude(10))], ['top']), x = makeSheet({ views: g, scale: 0, hidden: true, soft: true, show: cfg.show, marks: {}, hide: [], list: null, pins: null, info: { ...cfg, name: 'x', date: '', sheet: '' }, notes: [] }), t = texts(x); assert.ok(t.includes('Ø10.17') && t.includes('12×6'), t.join(' | '));
    const e = edit(emptySketch()), l = rect(e, 6, 6, 12, 6), own = e.refLine([0, 0], [0, 30]), far = e.refLine([33, -5], [33, 35]), en = e.sk.ents; e.con({ k: 'd', p: [en[l[0]].a, en[l[0]].b], v: 12, at: [12, 3] }); e.con({ k: 'pl', p: [en[l[0]].a], e: [own], v: 6, at: [3, 2] }); e.con({ k: 'pl', p: [en[l[0]].b], e: [far], v: 15, at: [25, 2] });
    const it2 = { p: [0, 0, 0], q: Q, src: { kind: 'block', shape: 'box', size: [40, 30, 10], feats: [cleanFeat({ id: 'w', op: 'cut', pl: top, ext: { t: 'all' }, sk: e.sk })] } }, vals = (show) => (marksOf(it2, ['top'], show, {}, g).top || []).map((m) => m.c.v); assert.deepEqual([vals(cfg.show), vals({ ...cfg.show, hole: false })], [[6], [12, 6]]);
  }
  const dxf = sheetDxf(s.prims, s.k), rows = dxf.split(/\r?\n/), pair = []; for (let i = 0; i + 1 < rows.length; i += 2) pair.push([rows[i].trim(), rows[i + 1]]); assert.ok(pair.every(([c]) => /^\d+$/.test(c)), 'DXF 는 번호와 값이 짝을 이룬다'); assert.match(dxf, /AC1015/); assert.doesNotMatch(dxf, /NaN|undefined|Infinity/); assert.ok([...dxf].every((c) => c.charCodeAt(0) < 128), '한글은 \\U+ 로 적는다'); assert.equal(pair.at(-1)[1].trim() || pair.at(-2)[1].trim(), 'EOF');
  const ents = []; for (const [c, v] of pair) { if (c === '0') ents.push({ t: v.trim() }); else if (ents.length) ents.at(-1)[c] ??= v.trim(); } const lines = ents.filter((e) => e.t === 'LINE' && e[8] === 'OUTL').map((e) => Math.hypot(e[10] - e[11], e[20] - e[21])); assert.ok([48, 28].every((w) => lines.some((l) => Math.abs(l - w) < 0.01)), `실제 치수 1:1 (${lines.map((l) => l.toFixed(2))})`); assert.ok(ents.some((e) => e.t === 'CIRCLE' && e[8] === 'OUTL' && Math.abs(e[40] - 4) < 1e-6));
  assert.match(sheetSvg(s.prims), /^<svg[^>]*viewBox="0 0 420 297"/); assert.doesNotMatch(sheetSvg(make({ info: { ...cfg, name: '<b>&"', date: '', sheet: '' } }).prims), /<b>/, '글자는 풀어서 넣는다');
}
const room = read('src/components/assembly/DrawingRoom.jsx'); assert.doesNotMatch(room, /project\./, '시제품 이름(고객 이름이 들어 있을 수 있음)을 도면에 저절로 넣지 않는다'); assert.match(room, /고객 이름이 없는지 확인/);
assert.match(read('src/components/assembly/StudioRoom.jsx'), /도면 만들기 \(PDF·DXF\)/);
console.log('✓ 도면: 3각법 배치, 전체·구멍·창·모서리 치수, 손 치수와 지우기, 실제 크기 DXF');
