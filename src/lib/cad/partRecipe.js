// 확인한 치수 → 부품 모양. 형상 엔진(워커)과 Node 검산이 같이 쓴다. R 은 replicad.
// AI 가 모양을 자유롭게 그리지 않는다: 본체(상자·원통·기판) + 윗부분 + 턱 + 핀 + 구멍을 치수로만 만든다.
// 좌표: 놓이는 면이 z=0, 위가 +Z, 가로(긴 쪽)가 X. 핀은 z=0 아래로 내려간다.
import { DIMS, PART_KINDS, SHAPES } from '../../../base44/shared/datasheet.ts';

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const LIMIT = { count: [1, 200], signed: [-1000, 1000], size: [0.02, 1000] };

/** 저장된 모양 정리: 모르는 항목·범위 밖 숫자는 뺀다 */
export function cleanRecipe(raw) {
  const dims = {}, tol = {};
  for (const d of DIMS) {
    const v = raw?.dims?.[d.key];
    if (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) continue;
    const [lo, hi] = d.count ? LIMIT.count : d.signed ? LIMIT.signed : LIMIT.size, n = d.count ? Math.round(Number(v)) : r4(Number(v));
    if (n < lo || n > hi) continue;
    dims[d.key] = n;
    const t = Number(raw?.tol?.[d.key]);
    if (Number.isFinite(t) && t > 0 && t < 50) tol[d.key] = r4(t);
  }
  return {
    shape: SHAPES[raw?.shape] ? raw.shape : 'box', kind: PART_KINDS[raw?.kind] ? raw.kind : 'other', dims,
    ...(Object.keys(tol).length ? { tol } : {}), ...(raw?.dome ? { dome: true } : {}), ...(raw?.grow ? { grow: true } : {}), ...(raw?.pin_turn ? { pin_turn: true } : {}), ...(raw?.fl_at === 'top' ? { fl_at: 'top' } : {}),
    ...(/^#[0-9a-f]{6}$/i.test(raw?.color || '') ? { color: raw.color } : {}),
  };
}
export const recipeColor = (r) => r?.color || PART_KINDS[r?.kind]?.color || PART_KINDS.other.color;

const GROW = ['l', 'w', 'd', 'h', 'total_h', 'top_d', 'top_l', 'top_w', 'fl_d', 'fl_l', 'fl_w', 'fl_t', 'comp_bot'];
/** 모양을 만들 때 쓰는 치수. grow 면 겉 치수에 + 공차를 더한 가장 큰 크기 */
export function sizesOf(recipe) {
  const d = { ...recipe.dims };
  if (recipe.grow) for (const k of GROW) if (d[k] && recipe.tol?.[k]) d[k] = r4(d[k] + recipe.tol[k]);
  return d;
}

/** 모양을 만들 수 없는 까닭 [{ keys, text }]. 비어 있으면 만들 수 있다 */
export function recipeProblems(recipe) {
  const d = sizesOf(recipe), out = [], miss = (keys, text) => out.push({ keys, text }), has = (...k) => k.every((x) => d[x] !== undefined), any = (...k) => k.some((x) => d[x] !== undefined);
  const need = SHAPES[recipe.shape].need.filter((k) => !has(k)), name = (k) => DIMS.find((x) => x.key === k).label;
  if (need.length) miss(need, `${need.map(name).join(', ')}가 필요합니다`.replace(/([가-힣])가 필요/, (m, c) => `${c}${(c.charCodeAt(0) - 0xac00) % 28 ? '이' : '가'} 필요`));
  const board = recipe.shape === 'board', rise = has('h', 'total_h') ? r4(d.total_h - d.h - (board ? d.comp_bot || 0 : 0)) : 0;
  if (rise < 0) miss(['total_h', 'h'], '전체 높이가 본체 높이보다 작습니다');
  if (!board && rise > 0 && !has('top_d') && !has('top_l', 'top_w')) miss(['top_d', 'top_l', 'top_w'], '전체 높이가 본체보다 높습니다. 윗부분의 지름이나 가로·세로가 필요합니다');
  if (any('top_d', 'top_l', 'top_w') && !(rise > 0)) miss(['total_h'], '윗부분을 만들려면 전체 높이가 필요합니다');
  if (any('fl_d', 'fl_l', 'fl_w', 'fl_t')) {
    if (!has('fl_t') || !(has('fl_d') || has('fl_l', 'fl_w'))) miss(['fl_t', 'fl_d', 'fl_l', 'fl_w'], '턱을 만들려면 턱 두께와 지름(또는 가로·세로)이 필요합니다');
    else if (has('h') && d.fl_t > d.h) miss(['fl_t'], '턱 두께가 본체 높이보다 큽니다');
  }
  if (any('pin_n', 'pin_rows', 'pin_pitch', 'pin_gap', 'pin_d', 'pin_len')) {
    const k = ['pin_n', 'pin_rows', 'pin_d', 'pin_len'].filter((x) => !has(x)), per = has('pin_n', 'pin_rows') ? d.pin_n / d.pin_rows : 1;
    if (per > 1 && !has('pin_pitch')) k.push('pin_pitch');
    if ((d.pin_rows || 1) > 1 && !has('pin_gap')) k.push('pin_gap');
    if (k.length) miss(k, `핀을 만들려면 ${k.map(name).join(', ')} 값이 더 필요합니다`);
    else if (!Number.isInteger(per)) miss(['pin_n', 'pin_rows'], '핀 개수가 줄 수로 나누어떨어지지 않습니다');
    else if (per > 1 && d.pin_pitch <= d.pin_d) miss(['pin_pitch', 'pin_d'], '핀 간격이 핀 굵기보다 커야 합니다');
  }
  if (any('hole_n', 'hole_d', 'hole_dx', 'hole_dy')) {
    if (!has('hole_n', 'hole_d')) miss(['hole_n', 'hole_d'].filter((x) => !has(x)), '나사 구멍을 뚫으려면 구멍 수와 지름이 필요합니다');
    else if (![1, 2, 4].includes(d.hole_n)) miss(['hole_n'], '나사 구멍은 1개, 2개, 4개만 만들 수 있습니다');
    else if (d.hole_n === 2 && !any('hole_dx', 'hole_dy')) miss(['hole_dx', 'hole_dy'], '구멍 사이 간격이 필요합니다');
    else if (d.hole_n === 4 && !has('hole_dx', 'hole_dy')) miss(['hole_dx', 'hole_dy'].filter((x) => !has(x)), '구멍 4개의 가로·세로 간격이 필요합니다');
    else if (!need.length) {
      const [W, D] = outer(recipe, d), x = (d.hole_n > 1 ? d.hole_dx || 0 : 0) / 2 + d.hole_d / 2, y = (d.hole_n > 1 ? d.hole_dy || 0 : 0) / 2 + d.hole_d / 2;
      if (x >= W / 2 || y >= D / 2) miss(['hole_dx', 'hole_dy', 'hole_d'], '나사 구멍이 부품 밖으로 나갑니다');
    }
  }
  if (any('comp_bot') && !board) miss(['comp_bot'], '아랫면 부품 높이는 기판 모양에서만 씁니다');
  return out;
}
/** 위에서 본 겉 크기 [가로, 세로] */
function outer(recipe, d) {
  const w = recipe.shape === 'cyl' ? [d.d, d.d] : [d.l, d.w];
  return [Math.max(w[0], d.fl_d || 0, d.fl_l || 0), Math.max(w[1], d.fl_d || 0, d.fl_w || 0)];
}
/** 핀을 뺀 겉 크기 [가로, 세로, 높이] */
export function recipeSize(recipe) {
  const d = sizesOf(recipe);
  return [...outer(recipe, d), Math.max(d.total_h || 0, (d.h || 0) + (d.comp_bot || 0))].map(r4);
}
/** 핀 자리 [x, y] 목록 */
export function pinSpots(recipe) {
  const d = sizesOf(recipe), per = d.pin_n / d.pin_rows, out = [];
  if (!d.pin_n || !Number.isInteger(per)) return out;
  for (let r = 0; r < d.pin_rows; r++) for (let i = 0; i < per; i++) {
    const a = per > 1 ? (i - (per - 1) / 2) * d.pin_pitch : 0, b = d.pin_rows > 1 ? (r - (d.pin_rows - 1) / 2) * d.pin_gap : 0;
    out.push(recipe.pin_turn ? [b, a] : [a, b]);
  }
  return out;
}

/** @returns { body, pins }  body 핀을 뺀 솔리드, pins 핀 솔리드 목록 */
export function buildPart(R, raw) {
  const recipe = cleanRecipe(raw), bad = recipeProblems(recipe);
  if (bad.length) throw new Error(bad[0].text);
  const d = sizesOf(recipe), board = recipe.shape === 'board', z0 = board ? d.comp_bot || 0 : 0;
  const box = (l, w, z, h, x = 0, y = 0) => R.makeBox([x - l / 2, y - w / 2, z], [x + l / 2, y + w / 2, z + h]);
  const rod = (dia, z, h, x = 0, y = 0) => R.makeCylinder(dia / 2, h, [x, y, z], [0, 0, 1]);
  /** 위가 둥근 렌즈: 반지름까지만 둥글린다 */
  const dome = (dia, z, h, x = 0, y = 0) => { const r = Math.min(dia / 2, h) * 0.97; return rod(dia, z, h, x, y).fillet(r, (e) => e.inPlane('XY', z + h)); };
  const round = (dia, z, h, x, y) => (recipe.dome ? dome : rod)(dia, z, h, x, y);
  const topH = d.total_h ? r4(d.total_h - z0 - d.h) : 0, x = d.top_x || 0, y = d.top_y || 0;
  const hasTop = topH > 0 && (d.top_d || d.top_l);
  let body = recipe.shape === 'cyl' ? (recipe.dome && !hasTop ? dome(d.d, 0, d.h) : rod(d.d, 0, d.h)) : box(d.l, d.w, z0, d.h);
  if (d.fl_t) { const z = recipe.fl_at === 'top' ? z0 + d.h - d.fl_t : z0; body = body.fuse(d.fl_d ? rod(d.fl_d, z, d.fl_t) : box(d.fl_l, d.fl_w, z, d.fl_t)); }
  const spots = !d.hole_n ? [] : d.hole_n === 1 ? [[0, 0]] : d.hole_n === 2 ? [[-1, -1], [1, 1]].map(([a, b]) => [(a * (d.hole_dx || 0)) / 2, (b * (d.hole_dy || 0)) / 2]) : [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [(a * d.hole_dx) / 2, (b * d.hole_dy) / 2]);
  const pins = pinSpots(recipe), lap = 0.05; // 붙는 면이 정확히 겹치지 않게 살짝 묻는다
  /** 기판 위 부품 자리: 어디에 무엇이 있는지 모르므로 가장 높은 부품 높이로 판 전체를 채우고, 나사 자리만 비운다 */
  const zone = (z, h, forPins) => {
    const edge = Math.min(d.l, d.w) > 6 ? 0.5 : 0.1;
    let s = box(d.l - edge * 2, d.w - edge * 2, z, h);
    for (const [a, b] of spots) s = s.cut(rod(d.hole_d + 2.4, z - 1, h + 2, a, b));
    if (forPins) for (const [a, b] of pins) s = s.cut(box(d.pin_d + 0.6, d.pin_d + 0.6, z - 1, h + 2, a, b));
    return s;
  };
  if (hasTop) body = body.fuse(d.top_d ? round(d.top_d, z0 + d.h - lap, topH + lap, x, y) : box(d.top_l, d.top_w, z0 + d.h - lap, topH + lap, x, y));
  else if (board && topH > 0) body = body.fuse(zone(z0 + d.h - lap, topH + lap));
  if (z0 > 0) body = body.fuse(zone(0, z0 + lap, true));
  for (const [a, b] of spots) body = body.cut(rod(d.hole_d, -1, recipeSize(recipe)[2] + 2, a, b));
  return { body, pins: pins.map(([a, b]) => box(d.pin_d, d.pin_d, -d.pin_len, d.pin_len + z0, a, b)) };
}

const meshOf = (s, tol) => { const m = s.mesh({ tolerance: tol, angularTolerance: 0.25 }); return [m.vertices, m.triangles, m.normals]; };
/** 화면 메시: 본체가 앞, 핀이 뒤. nv·nf 는 본체만의 길이 (면에 붙일 때는 본체만 본다) */
export function partMesh(R, raw) {
  const { body, pins } = buildPart(R, raw), size = recipeSize(cleanRecipe(raw)), tol = Math.min(0.06, Math.max(0.008, Math.max(...size) / 300));
  const V = [], F = [], N = [];
  let nv = 0, nf = 0;
  const put = (s) => { const [v, f, n] = meshOf(s, tol), at = V.length / 3; for (const k of v) V.push(k); for (const k of n) N.push(k); for (const k of f) F.push(k + at); };
  put(body); nv = V.length; nf = F.length;
  pins.forEach(put);
  let volume = 0;
  try { volume = R.measureVolume(body); } catch { volume = 0; }
  for (const s of [body, ...pins]) s.delete?.();
  return { V: Float32Array.from(V), F: Uint32Array.from(F), N: Float32Array.from(N), nv, nf, volume };
}
