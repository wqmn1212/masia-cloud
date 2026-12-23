// 3면도 치수표(brief) → 3D 설계의 형상 프로그램. 치수를 다시 입력하지 않고 STEP·금형 점검으로 넘긴다.
// 좌표: 3면도는 왼쪽·앞·바닥 모서리가 0, 형상 프로그램은 바닥 한가운데가 0 (앞 = −Y). 위치 기준(왼쪽·앞·바닥에서 잰 거리)은 그대로 지킨다.
// 값은 새로 만들지 않는다. 옮기지 못하거나 바꿔 옮긴 것은 notes 에 모두 적어 화면에 보여 준다.
import { cleanBrief, copiesOf, faceInfo, FACE_LABEL, PART_TYPE_LABEL } from '../../../base44/shared/threeView.ts';
import { cleanProgram, cleanProgramParams } from './program.js';

const MAX_PARAMS = 24;   // program.js 와 같은 한도
const MAX_PARTS = 12;
const MAX_COPIES = 24;   // 형상 프로그램의 배열 하나에 넣을 수 있는 개수
const OUTSIDE = 0.6;     // 파내는 도형을 면 밖으로 내미는 길이 (얇은 막이 남지 않게)
const COLOR = { button: '#f08c4a', touch: '#22b8cf', led: '#ffe066', port: '#343a40', hole: '#343a40', window: '#10161d', foot: '#343a40', mark: '#495057', other: '#f08c4a' };
// 부품 종류 → 재질과 사출 여부 (LED·단자는 사는 부품)
const MAKE = { button: ['ABS', true], touch: ['ABS', true], led: ['부품', false], port: ['부품', false], hole: ['ABS', true], window: ['PC', true], foot: ['실리콘', true], mark: ['ABS', false], other: ['ABS', true] };
// 면 바깥을 +Z 로 보고 만든 도형을 그 면으로 돌리는 각도
const TURN = { top: null, bottom: ['x', 180], front: ['x', 90], back: ['x', -90], right: ['y', 90], left: ['y', -90] };
const ORIGIN = { x: 'width/2', y: 'depth/2', z: '' };
const FACE_AT = { top: 'height', bottom: '0', front: '-depth/2', back: 'depth/2', left: '-width/2', right: 'width/2' };
const r3 = (n) => Math.round(n * 1000) / 1000;
const add = (a, b) => (!b || b === '0' ? a : !a || a === '0' ? b : `${a}+${b}`);

/**
 * @param raw 3면도 brief (검사를 통과한 것)
 * @param opts.exact true = 3D 화면에 보이는 그대로 (STEP 바로 내려받기용). 금형 보강을 더하지 않고, 바닥을 열거나 벽을 두껍게 바꾸지 않는다
 * @returns {{ program, params, title, notes: string[], carried: string[] }}  실패하면 Error
 */
export function programFromThreeView(raw, { exact = false } = {}) {
  const b = cleanBrief(raw);
  const cyl = b.shape === 'cylinder';
  const notes = [], params = [];
  const param = (key, label, def, group, min, max) => { params.push({ key, label, def, min: r3(min), max: r3(max), unit: 'mm', group }); return key; };
  const scale = (v) => [exact ? v * 0.3 : Math.max(0.1, v * 0.3), v * 3];

  // ── 몸통
  const least = Math.min(b.width, b.depth);
  param('width', cyl ? '지름' : '폭 (X)', b.width, '몸통', ...scale(b.width));
  if (!cyl) param('depth', '깊이 (Y)', b.depth, '몸통', ...scale(b.depth));
  param('height', '높이 (Z)', b.height, '몸통', ...scale(b.height));
  if (!cyl) param('corner_r', '모서리 R', b.corner_r, '몸통', 0, Math.max(b.corner_r, least / 2));
  if (b.split_z > 0) param('split', '상·하판 나누는 높이', b.split_z, '몸통', exact ? 0 : 0.5, b.height);
  if (b.wall > 0) param('wall', '벽 두께', b.wall, '몸통', exact ? 0 : 0.6, Math.max(b.wall, least / 4));
  // 원통은 깊이 = 지름
  const dim = (s) => (cyl ? s.replace(/depth/g, 'width') : s);

  const bodySolid = () => (cyl ? { op: 'cylinder', d: 'width', h: 'height', at: [0, 0, 0] } : { op: 'box', w: 'width', d: 'depth', h: 'height', ...(b.corner_r > 0 ? { r: 'corner_r' } : {}), at: [0, 0, 0] });
  const rim = b.edge_type === 'chamfer' ? 'chamfer' : 'fillet';
  // 모따기가 모서리 R 보다 크면 둥근 모서리 위에서 바로 깎을 수 없다 → 각진 상자를 깎은 뒤 둥근 기둥으로 다듬는다
  const steep = !cyl && rim === 'chamfer' && b.corner_r > 0 && Math.max(b.edge_top, b.edge_bottom) > b.corner_r - 0.1;
  const rounded = bodySolid();
  let shape = steep ? { ...rounded, r: 0 } : rounded;
  for (const [k, edges, label] of [['edge_top', 'top', '윗 테두리'], ['edge_bottom', 'bottom', '아래 테두리']]) {
    if (!(b[k] > 0)) continue;
    param(k, `${label} ${rim === 'chamfer' ? '모따기' : 'R'}`, b[k], '몸통', 0, Math.max(b[k], least / 4));
    shape = { op: rim, r: k, edges, of: shape };
  }
  if (steep) shape = { op: 'intersect', of: [shape, rounded] };
  const body = { id: 'body', name: b.split_z > 0 ? '케이스' : '몸통', material: 'ABS', mold: true, ...(b.color ? { color: b.color } : {}), shape };
  if (b.split_z > 0) body.split = { at: 'split', lower: '하판', upper: '상판' };
  if (b.wall > 0) {
    // 안쪽 빈 공간: 3면도 3D 와 같은 규칙 (벽만큼 줄이고, 모서리·테두리도 벽만큼 작게). 통짜면 바닥까지 연다 (exact 는 화면처럼 막힌 채로)
    const open = !exact && !(b.split_z > 0), h = open ? 'height-wall+1' : 'height-2*wall', at = [0, 0, open ? -1 : 'wall'];
    let inner = cyl ? { op: 'cylinder', d: 'width-2*wall', h, at } : { op: 'box', w: 'width-2*wall', d: 'depth-2*wall', h, ...(b.corner_r > 0 ? { r: 'max(0,corner_r-wall)' } : {}), at };
    const core = inner;
    if (steep) inner = { ...core, r: 0 };
    for (const [k, edges] of [['edge_top', 'top'], ['edge_bottom', 'bottom']]) if (b[k] > 0 && !(open && edges === 'bottom')) inner = { op: rim, r: `max(0,${k}-wall)`, edges, of: inner };
    if (steep) inner = { op: 'intersect', of: [inner, core] };
    const rimIn = (e) => Math.max(0, e - b.wall);
    if (exact) {
      // 화면과 같은 조건에서만 속을 비운다
      if (b.height - b.wall * 2 > rimIn(b.edge_top) + rimIn(b.edge_bottom) && least > b.wall * 2 + 0.1) {
        body.shape = { op: 'cut', from: shape, tools: [inner] };
        if (!(b.split_z > 0)) notes.push('나누는 높이가 없는 통짜 몸통이라, 속 빈 공간이 화면처럼 막힌 채로 들어갑니다.');
      } else notes.push('벽이 두꺼워 속 빈 공간이 없습니다. 화면처럼 속이 찬 덩어리로 들어갑니다.');
    } else body.hollow = { wall: 'wall', open: 'bottom', inner };
    if (exact) { /* 위에서 알렸다 */ } else if (!(b.split_z > 0)) notes.push('나누는 높이가 없는 통짜 몸통이라 바닥을 열어 속을 비웠습니다. 상판·하판으로 만들려면 3면도에서 나누는 높이를 넣고 다시 넘기세요.');
    else notes.push('나사 보스 4개와 맞물림 턱 1.2 mm 는 3면도에 없던 값으로, 3D 설계가 금형용으로 더했습니다. 치수 칸의 ‘금형 보강’에서 0 으로 두면 빠집니다.');
    if (!exact && b.wall < 0.6) notes.push(`벽 두께 ${b.wall} mm 는 사출 하한보다 얇아 0.6 mm 로 만듭니다.`);
  } else if (exact) notes.push('벽 두께가 없어 속이 찬 덩어리로 들어갑니다.');
  else notes.push('벽 두께가 없어 속이 찬 덩어리로 넘어갑니다. 케이스로 만들려면 3면도에서 벽 두께를 넣고 다시 넘기세요.');
  if (!exact && b.finish === 'metal') notes.push('몸통 마감이 금속이지만 재질은 ABS 로 넘어갑니다. ‘말로 고치기’에서 재질을 바꾸세요.');

  // ── 부품: 크기·돌출은 치수 칸으로(자리가 있는 만큼), 나머지는 값으로
  const solid = b.features.filter((f) => f.protrude !== 0);
  for (const f of b.features) {
    if (f.protrude === 0) notes.push(`${f.name} (${FACE_LABEL[f.face]}): 튀어나오거나 파인 깊이가 0 이라 ${exact ? 'STEP 에 들어가지 않습니다' : '형상이 없습니다'}. ${f.type === 'hole' || f.type === 'port' ? '구멍을 내려면 3면도에서 깊이를 음수로 넣으세요.' : '위치는 3면도에 남아 있습니다.'}`);
    if (f.type === 'led' && f.kind === 'round' && f.protrude > 0) notes.push(`${f.name}: 3면도의 둥근 렌즈 모양은 표시용이라, 원기둥으로 ${exact ? '들어갑니다' : '넘어갑니다'}.`);
  }
  const budget = MAX_PARAMS - params.length;
  const need = (f) => (f.kind === 'round' ? 2 : 3);
  let used = 0;
  const vals = new Map(solid.map((f, i) => {
    const key = `f${i + 1}`; const g = f.name.slice(0, 20); const deep = Math.abs(f.protrude);
    if (used + need(f) > budget) return [f.id, { d: f.d, w: f.w, h: f.h, p: deep }];
    used += need(f);
    const size = (k, label, v) => param(`${key}_${k}`, `${g} ${label}`, v, g, ...scale(v));
    return [f.id, { ...(f.kind === 'round' ? { d: size('d', '지름', f.d) } : { w: size('w', '가로', f.w), h: size('h', '세로', f.h) }), p: size('p', f.protrude > 0 ? '돌출' : '깊이', deep) }];
  }));
  const fixed = solid.filter((f) => typeof vals.get(f.id).p === 'number');
  if (!exact && fixed.length) notes.push(`치수 칸이 ${MAX_PARAMS}개까지라 ${fixed.map((f) => f.name).join(', ')} 의 크기는 고정값으로 넘어갑니다. 바꾸려면 3면도에서 고쳐 다시 넘기거나 ‘말로 고치기’를 쓰세요.`);

  const node = (f) => {
    const fi = faceInfo(b, f.face), v = vals.get(f.id), side = fi.n === 'x', cutIn = f.protrude < 0;
    // 원통 옆면에 붙는 부품은 곡면까지 안으로 늘린 뒤 몸통만큼 깎아 틈 없이 붙인다
    const curved = !cutIn && cyl && fi.n !== 'z';
    const halfU = f.kind === 'round' ? f.d / 2 : f.w / 2;
    const sag = curved ? r3(b.width / 2 - Math.sqrt(Math.max(0, (b.width / 2) ** 2 - halfU ** 2)) + 0.5) : 0;
    const len = cutIn ? add(String(v.p), String(OUTSIDE)) : curved ? add(String(v.p), String(sag)) : v.p;
    const z0 = cutIn ? `-${v.p}` : curved ? -sag : 0;
    let n = f.kind === 'round' ? { op: 'cylinder', d: v.d, h: len, at: [0, 0, z0] }
      : { op: 'box', ...(side ? { w: v.h, d: v.w } : { w: v.w, d: v.h }), h: len, ...(f.r > 0 ? { r: f.r } : {}), at: [0, 0, z0] };
    if (!cutIn && f.edge > 0) n = { op: 'fillet', r: f.edge, edges: 'top', of: n };
    if (TURN[f.face]) n = { op: 'rotate', axis: TURN[f.face][0], deg: TURN[f.face][1], of: n };
    // 배열: 첫 낱개 자리에서 시작해 가로 → 세로로 늘어놓는다
    const start = { x: 0, y: 0, z: 0 };
    for (const [ax, count, pitch] of [[fi.u, f.nu, f.pu], [fi.v, f.nv, f.pv]]) {
      if (!(count > 1)) continue;
      start[ax] = -((count - 1) * pitch) / 2;
      const by = (d) => ['x', 'y', 'z'].map((a) => (a === ax ? r3(d) : 0));
      if (count <= MAX_COPIES) n = { op: 'array', count, step: by(pitch), of: n };
      else {
        const one = n, list = [];
        for (let i = 0; i < count; i += MAX_COPIES) {
          const k = Math.min(MAX_COPIES, count - i); const part = k > 1 ? { op: 'array', count: k, step: by(pitch), of: one } : one;
          list.push(i ? { op: 'move', by: by(i * pitch), of: part } : part);
        }
        n = { op: 'union', of: list };
      }
    }
    const at = Object.fromEntries(['x', 'y', 'z'].map((a) => {
      if (a === fi.n) return [a, dim(FACE_AT[f.face])];
      const p = r3(f[a] + start[a]);
      return [a, ORIGIN[a] ? dim(`${p}-${ORIGIN[a]}`) : p];
    }));
    n = { op: 'move', by: [at.x, at.y, at.z], of: n };
    return curved ? { op: 'cut', from: n, tools: [bodySolid()] } : n;
  };

  const cuts = solid.filter((f) => f.protrude < 0), out = solid.filter((f) => f.protrude > 0);
  if (cuts.length) body.cuts = cuts.map(node);
  const parts = [body];
  const colorOf = (f) => f.color || COLOR[f.type] || COLOR.other;
  const [rows, merged] = out.length <= MAX_PARTS - 1 ? [out.map((f) => [f]), false]
    : [[...out.reduce((m, f) => m.set(f.type, [...(m.get(f.type) || []), f]), new Map()).values()], true];
  if (merged) notes.push(`부품이 ${MAX_PARTS}개까지라 튀어나온 부품 ${out.length}개를 종류별로 한 덩어리씩 묶었습니다.`);
  for (const list of rows) {
    const f = list[0]; const [material, mold] = MAKE[f.type] || MAKE.other;
    parts.push({ id: `p${parts.length}`, name: list.length > 1 ? `${PART_TYPE_LABEL[f.type]} ${list.length}종` : f.name, material: f.finish === 'rubber' ? '실리콘' : f.finish === 'clear' ? 'PC' : material, mold, color: colorOf(f), shape: list.length > 1 ? { op: 'union', of: list.map(node) } : node(f) });
  }
  if (out.length) notes.push(`버튼처럼 튀어나온 부품은 케이스 바깥면에 얹힌 별도 부품입니다. 케이스를 뚫는 구멍과 눌리는 구조는 ${exact ? '들어 있지 않습니다' : '아직 없습니다'}.`);

  const { program, errors } = cleanProgram({ params, parts });
  if (errors.length) throw new Error(`3D 설계로 바꾸지 못했습니다: ${errors.slice(0, 2).join(' / ')}`);
  const carried = [
    cyl ? `몸통 Ø${b.width} × ${b.height}` : `몸통 ${b.width} × ${b.depth} × ${b.height}${b.corner_r > 0 ? `, R${b.corner_r}` : ''}`,
    ...(b.split_z > 0 ? [`상·하판 나눔 ${b.split_z}`] : []), ...(b.wall > 0 ? [`벽 두께 ${b.wall}`] : []),
    ...[['edge_top', '윗 테두리'], ['edge_bottom', '아래 테두리']].filter(([k]) => b[k] > 0).map(([k, l]) => `${l} ${rim === 'chamfer' ? 'C' : 'R'}${b[k]}`),
    ...solid.map((f) => `${f.name}${copiesOf(f) > 1 ? ` ×${copiesOf(f)}` : ''}`),
  ];
  return { program, params: cleanProgramParams(program, {}), title: b.title, notes, carried };
}
