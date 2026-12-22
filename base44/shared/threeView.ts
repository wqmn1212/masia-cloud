// 채팅 도면 (1단계: 제품 외형 3면도) — chatDrawing 함수와 검산(check-three-view)이 같이 쓴다.
//
// 흐름: 채팅 → AI 가 치수표(register)와 형상 값(brief)을 정리하고 빠진 치수 하나를 묻는다 →
//       사람이 값을 확인·수정 → 코드가 3면도 좌표를 만든다(buildViews) → 코드가 검사한다(checkViews) →
//       통과하면 AutoCAD R2000 DXF 로 쓴다(toDxf) → 다시 읽어 전체 비교한다(roundTrip).
// AI 는 좌표를 쓰지 않는다. 좌표는 brief 에서 코드로만 만든다 (같은 brief → 같은 도면).
//
// 좌표계 (mm): 원점 = 제품 외곽 상자의 왼쪽·앞·바닥 모서리. X = 폭(왼→오), Y = 깊이(앞→뒤), Z = 높이(아래→위).
// 면별 위치: top·bottom → x, y / front·back → x, z / left·right → y, z (면 위 부품 중심 좌표).
// 사각 부품의 w 는 면의 첫째 축(top: X, front: X, right: Y), h 는 둘째 축(top: Y, front: Z, right: Z) 길이.
// protrude: + 돌출(버튼·발), 0 = 면에 그린 표시(구멍 테두리·인쇄), − 파인 깊이(구멍·홈).

import { DXF_TEMPLATE, MODEL_SPACE_HANDLE, FIRST_ENTITY_HANDLE } from './dxfTemplate.ts';

export const FACES = ['top', 'bottom', 'front', 'back', 'left', 'right'] as const;
export const FACE_LABEL: Record<string, string> = { top: '윗면', bottom: '바닥면', front: '앞면', back: '뒷면', left: '왼쪽면', right: '오른쪽면' };
export const LAYERS = ['OUTL', 'HIDN', 'CENT'] as const;
export const VIEWS = ['FRONT', 'TOP', 'SIDE'] as const;
export const VIEW_LABEL: Record<string, string> = { FRONT: '정면도', TOP: '평면도', SIDE: '측면도' };
export const MAX_FEATURES = 24;
export const MAX_DIM = 3000;
export const TOL = 0.01;

type Face = typeof FACES[number];
type Axis = 'x' | 'y' | 'z';
// 부품 종류: 모양(kind)과 따로, 무엇인지(type)와 하는 일(note)을 남긴다 — 3D 모양·색과 기록에 쓴다
export const PART_TYPES = ['button', 'touch', 'led', 'port', 'hole', 'window', 'foot', 'mark', 'other'] as const;
export type PartType = typeof PART_TYPES[number];
export const PART_TYPE_LABEL: Record<string, string> = { button: '물리 버튼', touch: '터치 버튼', led: 'LED', port: '포트·단자', hole: '구멍·통풍구', window: '창·디스플레이', foot: '받침', mark: '로고·표시', other: '기타' };
export type Feature = { id: string; name: string; type: PartType; note: string; face: Face; kind: 'round' | 'rect'; x: number; y: number; z: number; d: number; w: number; h: number; protrude: number; r: number; edge: number; nu: number; nv: number; pu: number; pv: number; color: string; finish: Finish };
// 묶음: 여러 부품을 한 덩어리로 (함께 움직이고 함께 분해된다). 도면 선에는 영향 없음
// 마감: 3D 보기의 재질 (도면 선에는 영향 없음)
export const FINISHES = ['matte', 'gloss', 'metal', 'rubber', 'clear'] as const;
export type Finish = typeof FINISHES[number] | '';
export const FINISH_LABEL: Record<string, string> = { matte: '무광 플라스틱', gloss: '유광 플라스틱', metal: '금속', rubber: '고무', clear: '반투명' };
export const MAX_COPIES = 400; // 배열 부품 하나의 최대 개수
// 부품 세부: r 네모 부품 모서리 R · edge 튀어나온 부품 끝 둥글림 · nu×nv 배열 개수(1 = 하나) · pu·pv 배열 간격(중심끼리). 위치는 배열 전체의 가운데
export type Group = { id: string; name: string; members: string[] };
// edge_top·edge_bottom: 위·아래 테두리를 둥글리거나(round) 비스듬히 깎는(chamfer) 크기, 0 = 각진 모서리
// split_z: 상판·하판을 나누는 높이 (0 = 통짜) · wall: 케이스 벽 두께 (0 = 속이 꽉 찬 몸통, 3D·단면에만 보임)
export type Brief = { title: string; shape: 'box' | 'cylinder'; width: number; depth: number; height: number; corner_r: number; split_z: number; wall: number; edge_type: 'round' | 'chamfer'; edge_top: number; edge_bottom: number; color: string; finish: Finish; projection: 'third' | 'first'; features: Feature[]; groups: Group[] };
export type RegItem = { key: string; label: string; value: number | null; status: 'supplied' | 'derived' | 'unknown'; source: string; formula: string };
export type Row = { t: 'L' | 'C' | 'A'; layer: string; view: string; tag: string; p: number[]; share?: string[] };
// share: 다른 부품과 완전히 겹쳐 한 번만 그린 도형이면 그 부품 ID 들 (예: 측면도에서 겹쳐 보이는 같은 줄의 버튼)

const r2 = (v: number) => Math.round(v * 100) / 100;
const numOr = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? r2(v) : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? r2(Number(v)) : d);
const str = (v: unknown, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

// ── 면 정의: 법선 축 · 바깥 방향 · 면 위 두 축
const FACE_DEF: Record<Face, { n: Axis; out: 1 | -1; u: Axis; v: Axis }> = {
  top: { n: 'z', out: 1, u: 'x', v: 'y' }, bottom: { n: 'z', out: -1, u: 'x', v: 'y' },
  front: { n: 'y', out: -1, u: 'x', v: 'z' }, back: { n: 'y', out: 1, u: 'x', v: 'z' },
  left: { n: 'x', out: -1, u: 'y', v: 'z' }, right: { n: 'x', out: 1, u: 'y', v: 'z' },
};
const sizeOf = (b: Brief): Record<Axis, number> => ({ x: b.width, y: b.depth, z: b.height });
const surfaceAt = (b: Brief, f: Face) => (FACE_DEF[f].out > 0 ? sizeOf(b)[FACE_DEF[f].n] : 0);
// 부품의 면 위 축별 반폭
const unitHalf = (f: Feature, axis: Axis) => (f.kind === 'round' ? f.d / 2 : axis === FACE_DEF[f.face].u ? f.w / 2 : f.h / 2);
export const copiesOf = (f: Feature) => Math.max(1, f.nu || 1) * Math.max(1, f.nv || 1);
// 배열이면 전체 범위의 반폭
const half = (f: Feature, axis: Axis) => { const u = axis === FACE_DEF[f.face].u; return unitHalf(f, axis) + ((Math.max(1, (u ? f.nu : f.nv) || 1) - 1) * ((u ? f.pu : f.pv) || 0)) / 2; };
// 배열 낱개들의 중심 (배열이 아니면 하나)
export function copyCentres(f: Feature): Record<Axis, number>[] {
  const d = FACE_DEF[f.face]; const nu = Math.max(1, f.nu || 1), nv = Math.max(1, f.nv || 1); const out: Record<Axis, number>[] = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const c: Record<Axis, number> = { x: f.x, y: f.y, z: f.z }; c[d.u] += (i - (nu - 1) / 2) * (f.pu || 0); c[d.v] += (j - (nv - 1) / 2) * (f.pv || 0); out.push(c); }
  return out;
}
// 원통 윗면·바닥면: 부품이 원(깎은 테두리 안쪽) 밖으로 나간 길이. 원통이 아니거나 옆면이면 0
export function diskOver(b: Brief, f: Feature) {
  if (b.shape !== 'cylinder' || FACE_DEF[f.face].n !== 'z') return 0;
  const R = b.width / 2;
  const reach = Math.max(...copyCentres(f).map((c) => (f.kind === 'round' ? Math.hypot(c.x - R, c.y - R) + f.d / 2 : Math.hypot(Math.abs(c.x - R) + f.w / 2, Math.abs(c.y - R) + f.h / 2))));
  return reach - (R - ((f.face === 'top' ? b.edge_top : b.edge_bottom) || 0));
}
// 원 밖으로 나가면 가운데 쪽으로 당긴다 (가운데서도 안 들어가면 가운데에 둔다)
export function keepInDisk(b: Brief, f: Feature): Feature {
  if (diskOver(b, f) <= TOL) return f;
  const R = b.width / 2; const at = (k: number) => ({ ...f, x: Math.trunc((f.x - R) * k * 10) / 10 + R, y: Math.trunc((f.y - R) * k * 10) / 10 + R });
  let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (diskOver(b, at(m)) <= 0) lo = m; else hi = m; }
  return at(lo);
}
// 부품을 놓을 수 있는 평평한 구간 (둥근 모서리·깎은 테두리·원통 옆면 제외)
export function flatRange(b: Brief, face: Face, ax: Axis): [number, number] {
  const d = FACE_DEF[face]; const size = sizeOf(b)[ax]; let lo = 0, hi = size;
  if (b.shape === 'box' && b.corner_r > 0 && ax !== 'z' && d.n !== 'z') { lo = b.corner_r; hi = size - b.corner_r; }
  if (ax === 'z') { lo = b.edge_bottom || 0; hi = size - (b.edge_top || 0); }
  if (d.n === 'z') { const e = (face === 'top' ? b.edge_top : b.edge_bottom) || 0; lo = e; hi = size - e; }
  return [r2(lo), r2(hi)];
}

// ── 뷰 정의 (3각법·1각법): 3D → 뷰 안 좌표 (u, v), 보는 방향 축, 보이는 면
function viewDefs(b: Brief) {
  const D = b.depth;
  const third = b.projection !== 'first';
  return {
    FRONT: { axis: 'y' as Axis, visible: 'front' as Face, hidden: 'back' as Face, uAxis: 'x' as Axis, vAxis: 'z' as Axis, map: (p: Record<Axis, number>) => [p.x, p.z], flipU: false, flipV: false },
    TOP: { axis: 'z' as Axis, visible: 'top' as Face, hidden: 'bottom' as Face, uAxis: 'x' as Axis, vAxis: 'y' as Axis, map: (p: Record<Axis, number>) => [p.x, third ? p.y : D - p.y], flipU: false, flipV: !third },
    SIDE: third
      ? { axis: 'x' as Axis, visible: 'right' as Face, hidden: 'left' as Face, uAxis: 'y' as Axis, vAxis: 'z' as Axis, map: (p: Record<Axis, number>) => [p.y, p.z], flipU: false, flipV: false }
      : { axis: 'x' as Axis, visible: 'left' as Face, hidden: 'right' as Face, uAxis: 'y' as Axis, vAxis: 'z' as Axis, map: (p: Record<Axis, number>) => [D - p.y, p.z], flipU: true, flipV: false },
  };
}

export function gapOf(b: Brief) {
  const base = Math.max(30, Math.ceil((0.25 * Math.max(b.width, b.depth, b.height)) / 5) * 5);
  const out = Math.max(0, ...b.features.map((f) => f.protrude));
  return base + Math.ceil(out);
}
export function offsets(b: Brief): Record<string, [number, number]> {
  const g = gapOf(b);
  return b.projection === 'first'
    ? { FRONT: [0, 0], TOP: [0, -(g + b.depth)], SIDE: [b.width + g, 0] }
    : { FRONT: [0, 0], TOP: [0, b.height + g], SIDE: [b.width + g, 0] };
}

// ── AI 정리 결과 다듬기 ─────────────────────────────────────────────
const count = (v: unknown) => Math.max(1, Math.min(MAX_COPIES, Math.round(numOr(v, 1)) || 1));
const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : '');
const finishOf = (v: unknown): Finish => ((FINISHES as readonly string[]).includes(v as string) ? v as Finish : '');
export function cleanFeature(f: any, i: number): Feature {
  const face = (FACES as readonly string[]).includes(f?.face) ? f.face : 'top';
  return {
    id: str(f?.id, 30).replace(/[^\w-]/g, '') || `f${i + 1}`, name: str(f?.name, 60) || `부품 ${i + 1}`,
    type: (PART_TYPES as readonly string[]).includes(f?.type) ? f.type : 'other', note: str(f?.note, 300), face,
    kind: f?.kind === 'rect' ? 'rect' : 'round',
    x: numOr(f?.x), y: numOr(f?.y), z: numOr(f?.z), d: numOr(f?.d), w: numOr(f?.w), h: numOr(f?.h), protrude: numOr(f?.protrude),
    r: Math.max(0, numOr(f?.r)), edge: Math.max(0, numOr(f?.edge)), nu: count(f?.nu), nv: count(f?.nv), pu: Math.max(0, numOr(f?.pu)), pv: Math.max(0, numOr(f?.pv)),
    color: hex(f?.color), finish: finishOf(f?.finish),
  };
}
export function cleanBrief(b: any): Brief {
  const shape = b?.shape === 'cylinder' ? 'cylinder' : 'box';
  const width = numOr(b?.width);
  const feats = (Array.isArray(b?.features) ? b.features : []).slice(0, MAX_FEATURES).map(cleanFeature);
  const ids = new Set<string>();
  for (const f of feats) { while (ids.has(f.id)) f.id = `${f.id}_`; ids.add(f.id); }
  return {
    title: str(b?.title, 80) || '제품 외형 3면도', shape, width,
    depth: shape === 'cylinder' ? width : numOr(b?.depth), height: numOr(b?.height),
    corner_r: shape === 'cylinder' ? 0 : Math.max(0, numOr(b?.corner_r)),
    split_z: Math.max(0, numOr(b?.split_z)), wall: Math.max(0, numOr(b?.wall)),
    edge_type: b?.edge_type === 'chamfer' ? 'chamfer' : 'round', edge_top: Math.max(0, numOr(b?.edge_top)), edge_bottom: Math.max(0, numOr(b?.edge_bottom)), color: hex(b?.color), finish: finishOf(b?.finish),
    projection: b?.projection === 'first' ? 'first' : 'third', features: feats, groups: cleanGroups(b?.groups, ids),
  };
}
// 묶음 다듬기: 있는 부품만, 2개 이상, 한 부품은 한 묶음에만
export function cleanGroups(list: any, ids: Set<string>): Group[] {
  const used = new Set<string>();
  const gids = new Set<string>();
  const out: Group[] = [];
  for (const [i, g] of (Array.isArray(list) ? list : []).slice(0, MAX_FEATURES).entries()) {
    const members = [...new Set((Array.isArray(g?.members) ? g.members : []).map((m: any) => str(m, 30)))].filter((m) => ids.has(m) && !used.has(m));
    if (members.length < 2) continue;
    let id = str(g?.id, 30).replace(/[^\w-]/g, '') || `g${i + 1}`;
    while (gids.has(id) || ids.has(id)) id = `${id}_`;
    gids.add(id); members.forEach((m) => used.add(m));
    out.push({ id, name: str(g?.name, 60) || `묶음 ${out.length + 1}`, members });
  }
  return out;
}
export function cleanRegister(list: any): RegItem[] {
  return (Array.isArray(list) ? list : []).slice(0, 120).map((r: any) => ({
    key: str(r?.key, 60), label: str(r?.label, 80), value: r?.value == null || r?.value === '' || !Number.isFinite(Number(r.value)) ? null : r2(Number(r.value)),
    status: ['supplied', 'derived', 'unknown'].includes(r?.status) ? r.status : 'unknown', source: str(r?.source, 160), formula: str(r?.formula, 160),
  })).filter((r: RegItem) => r.key);
}

// 쓰고 있는 세부 값만 (0·1 이면 없는 것)
const detailKeys = (f: Feature) => [...(f.kind === 'rect' && f.r > 0 ? ['r'] : []), ...(f.edge > 0 ? ['edge'] : []), ...(f.nu > 1 ? ['nu', 'pu'] : []), ...(f.nv > 1 ? ['nv', 'pv'] : [])];

// 형상에 꼭 필요한 값 목록 (치수표 키)
export function requiredKeys(b: Brief) {
  const keys = ['width', 'height'];
  if (b.shape === 'box') keys.push('depth', 'corner_r');
  if (b.split_z > 0) keys.push('split_z');
  if (b.wall > 0) keys.push('wall');
  if (b.edge_top > 0) keys.push('edge_top');
  if (b.edge_bottom > 0) keys.push('edge_bottom');
  for (const f of b.features) {
    const d = FACE_DEF[f.face];
    keys.push(`${f.id}.${d.u}`, `${f.id}.${d.v}`, `${f.id}.protrude`, ...(f.kind === 'round' ? [`${f.id}.d`] : [`${f.id}.w`, `${f.id}.h`]));
    for (const k of detailKeys(f)) keys.push(`${f.id}.${k}`);
  }
  return keys;
}

// ── brief 검사: 빠진 값 · 범위 · 면 밖 부품 ─────────────────────────
export function validateBrief(b: Brief, register: RegItem[] = []) {
  const errors: string[] = [];
  const unknown = register.filter((r) => r.status === 'unknown');
  for (const r of unknown) errors.push(`모르는 치수: ${r.label || r.key}`);
  const known = new Set(register.filter((r) => r.status !== 'unknown').map((r) => r.key));
  const missing = requiredKeys(b).filter((k) => !known.has(k));
  for (const k of missing) errors.push(`치수표에 없는 값: ${k}`);
  for (const [k, v] of [['폭', b.width], ['깊이', b.depth], ['높이', b.height]] as const) if (!(v > 0 && v <= MAX_DIM)) errors.push(`${k}는 0보다 크고 ${MAX_DIM} mm 이하여야 합니다`);
  if (b.shape === 'box' && (b.corner_r < 0 || b.corner_r * 2 > Math.min(b.width, b.depth))) errors.push('모서리 R 이 폭·깊이의 절반보다 큽니다');
  if (b.split_z > 0 && !(b.split_z < b.height)) errors.push(`상·하판 나누는 높이 ${b.split_z} 는 0 과 높이 ${b.height} 사이여야 합니다`);
  if (b.wall > 0 && !(b.wall * 2 < Math.min(b.width, b.depth, b.height))) errors.push(`벽 두께 ${b.wall} 가 너무 두껍습니다 (폭·깊이·높이의 절반보다 작아야)`);
  if (b.wall > 0 && b.split_z > 0 && !(b.split_z > b.wall && b.height - b.split_z > b.wall)) errors.push('상·하판 나누는 높이가 바닥·윗면 벽 안쪽에 있어야 합니다');
  const et = b.edge_top || 0, eb = b.edge_bottom || 0;
  if (et + eb > 0) {
    if (Math.max(et, eb) * 2 > Math.min(b.width, b.depth) || et + eb > b.height) errors.push('위·아래 테두리 크기가 몸통보다 큽니다');
    if (b.split_z > 0 && (eb > b.split_z || et > b.height - b.split_z)) errors.push('위·아래 테두리가 상·하판 나누는 선을 넘습니다');
  }
  const size = sizeOf(b);
  for (const f of b.features) {
    const d = FACE_DEF[f.face];
    const tag = `${f.name}(${FACE_LABEL[f.face]})`;
    if (f.kind === 'round' && !(f.d > 0)) errors.push(`${tag}: 지름이 없습니다`);
    if (f.kind === 'rect' && !(f.w > 0 && f.h > 0)) errors.push(`${tag}: 가로·세로가 없습니다`);
    if (Math.abs(f.protrude) > MAX_DIM) errors.push(`${tag}: 돌출·깊이가 너무 큽니다`);
    if (f.protrude < 0 && -f.protrude >= size[d.n]) errors.push(`${tag}: 파인 깊이가 제품 두께 이상입니다`);
    if (f.kind === 'rect' && f.r * 2 > Math.min(f.w, f.h) + TOL) errors.push(`${tag}: 모서리 R ${f.r} 이 가로·세로의 절반보다 큽니다`);
    if (f.edge > 0 && (f.edge > Math.max(0, f.protrude) + TOL || f.edge * 2 > (f.kind === 'round' ? f.d : Math.min(f.w, f.h)) + TOL)) errors.push(`${tag}: 끝 둥글림 ${f.edge} 이 튀어나온 높이나 크기보다 큽니다`);
    if (copiesOf(f) > MAX_COPIES) errors.push(`${tag}: 배열은 ${MAX_COPIES}개까지입니다`);
    if (f.nu > 1 && f.pu <= unitHalf(f, d.u) * 2 + TOL) errors.push(`${tag}: 가로 간격 ${f.pu} 이 부품 크기보다 커야 합니다 (붙거나 겹침)`);
    if (f.nv > 1 && f.pv <= unitHalf(f, d.v) * 2 + TOL) errors.push(`${tag}: 세로 간격 ${f.pv} 이 부품 크기보다 커야 합니다 (붙거나 겹침)`);
    // 면 안에 들어오는지 (둥근 모서리·원통이면 평평한 구간 안)
    for (const ax of [d.u, d.v]) {
      const c = f[ax], h = half(f, ax);
      const [lo, hi] = flatRange(b, f.face, ax);
      if (c - h < lo - TOL || c + h > hi + TOL) errors.push(`${tag}: ${ax.toUpperCase()} ${c}±${h} 가 면 범위 ${lo}~${hi} 밖입니다`);
    }
    if (b.shape === 'cylinder') {
      if (d.n === 'z') {
        if (diskOver(b, f) > TOL) errors.push(`${tag}: 원 밖으로 나갑니다`);
      } else if (Math.abs(f[d.u] - b.width / 2) > TOL) errors.push(`${tag}: 원통 옆면 부품은 ${FACE_LABEL[f.face]} 한가운데(${d.u.toUpperCase()}=${b.width / 2})에만 둘 수 있습니다`);
      else if (f.nu > 1) errors.push(`${tag}: 원통 옆면에서는 가로로 배열할 수 없습니다`);
    }
  }
  const ids = b.features.map((f) => f.id);
  if (new Set(ids).size !== ids.length) errors.push('부품 ID 가 겹칩니다');
  return { ok: errors.length === 0, errors };
}

// ── 3면도 만들기 (뷰 안 좌표) ───────────────────────────────────────
export function buildViews(b: Brief): Row[] {
  const rows: Row[] = [];
  const V = viewDefs(b);
  const L = (view: string, tag: string, layer: string, a: number[], c: number[]) => rows.push({ t: 'L', layer, view, tag, p: [r2(a[0]), r2(a[1]), r2(c[0]), r2(c[1])] });
  const rect = (view: string, tag: string, layer: string, u0: number, v0: number, u1: number, v1: number) => {
    L(view, tag, layer, [u0, v0], [u1, v0]); L(view, tag, layer, [u1, v0], [u1, v1]); L(view, tag, layer, [u1, v1], [u0, v1]); L(view, tag, layer, [u0, v1], [u0, v0]);
  };
  const cross = (view: string, tag: string, u: number, v: number, r: number) => { const e = r + 3; L(view, tag, 'CENT', [u - e, v], [u + e, v]); L(view, tag, 'CENT', [u, v - e], [u, v + e]); };
  const { width: W, depth: D, height: H, corner_r: R } = b;
  const eT = b.edge_top || 0, eB = b.edge_bottom || 0;
  const same = (a: number[], c: number[]) => r2(a[0]) === r2(c[0]) && r2(a[1]) === r2(c[1]);
  const line = (view: string, tag: string, layer: string, a: number[], c: number[]) => { if (!same(a, c)) L(view, tag, layer, a, c); };
  // 90° 호: 중심 c, 양 끝 a·e (방향은 상관없음)
  const quarter = (view: string, tag: string, layer: string, c: number[], a: number[], e: number[]) => {
    const deg = (p: number[]) => (Math.round((Math.atan2(p[1] - c[1], p[0] - c[0]) * 180) / Math.PI) + 360) % 360;
    const da = deg(a), de = deg(e); const from = (de - da + 360) % 360 === 90 ? da : de;
    rows.push({ t: 'A', layer, view, tag, p: [r2(c[0]), r2(c[1]), r2(Math.hypot(a[0] - c[0], a[1] - c[1])), from, from + 90] });
  };
  // 모서리마다 크기가 다른 네모 (아래 rb, 위 rt). bevel 이면 호 대신 빗선
  const softRect = (view: string, tag: string, layer: string, u0: number, v0: number, u1: number, v1: number, rb: number, rt: number, bevel = false) => {
    line(view, tag, layer, [u0 + rb, v0], [u1 - rb, v0]); line(view, tag, layer, [u1, v0 + rb], [u1, v1 - rt]); line(view, tag, layer, [u1 - rt, v1], [u0 + rt, v1]); line(view, tag, layer, [u0, v1 - rt], [u0, v0 + rb]);
    const corner = (r: number, c: number[], a: number[], e: number[]) => { if (r > 0) (bevel ? L(view, tag, layer, a, e) : quarter(view, tag, layer, c, a, e)); };
    corner(rb, [u0 + rb, v0 + rb], [u0, v0 + rb], [u0 + rb, v0]); corner(rb, [u1 - rb, v0 + rb], [u1 - rb, v0], [u1, v0 + rb]);
    corner(rt, [u1 - rt, v1 - rt], [u1, v1 - rt], [u1 - rt, v1]); corner(rt, [u0 + rt, v1 - rt], [u0 + rt, v1], [u0, v1 - rt]);
  };
  const bevel = b.edge_type === 'chamfer';

  // 몸통
  if (b.shape === 'box') {
    softRect('FRONT', 'body', 'OUTL', 0, 0, W, H, eB, eT, bevel);
    softRect('SIDE', 'body', 'OUTL', 0, 0, D, H, eB, eT, bevel);
    if (R > 0) {
      line('TOP', 'body', 'OUTL', [R, 0], [W - R, 0]); line('TOP', 'body', 'OUTL', [W, R], [W, D - R]);
      line('TOP', 'body', 'OUTL', [W - R, D], [R, D]); line('TOP', 'body', 'OUTL', [0, D - R], [0, R]);
      for (const [cu, cv, a] of [[R, R, 180], [W - R, R, 270], [W - R, D - R, 0], [R, D - R, 90]]) rows.push({ t: 'A', layer: 'OUTL', view: 'TOP', tag: 'body', p: [r2(cu), r2(cv), r2(R), a, a + 90] });
      for (const u of [R, W - R]) line('FRONT', 'tan', 'OUTL', [u, eB], [u, H - eT]);
      for (const u of [R, D - R]) line('SIDE', 'tan', 'OUTL', [u, eB], [u, H - eT]);
    } else rect('TOP', 'body', 'OUTL', 0, 0, W, D);
  } else {
    softRect('FRONT', 'body', 'OUTL', 0, 0, W, H, eB, eT, bevel);
    softRect('SIDE', 'body', 'OUTL', 0, 0, D, H, eB, eT, bevel);
    rows.push({ t: 'C', layer: 'OUTL', view: 'TOP', tag: 'body', p: [r2(W / 2), r2(D / 2), r2(W / 2)] });
    cross('TOP', 'axis', W / 2, D / 2, W / 2);
    L('FRONT', 'axis', 'CENT', [W / 2, -5], [W / 2, H + 5]);
    L('SIDE', 'axis', 'CENT', [D / 2, -5], [D / 2, H + 5]);
  }

  // 위·아래 테두리 경계선 (정면도·측면도 가로선, 평면도 안쪽 선)
  for (const [view, len] of [['FRONT', W], ['SIDE', D]] as const) { if (eT > 0) L(view, 'edge', 'OUTL', [0, H - eT], [len, H - eT]); if (eB > 0 && r2(eB) !== r2(H - eT)) L(view, 'edge', 'OUTL', [0, eB], [len, eB]); }
  if (eT > 0) {
    if (b.shape === 'cylinder') { if (W / 2 - eT > TOL) rows.push({ t: 'C', layer: 'OUTL', view: 'TOP', tag: 'edge', p: [r2(W / 2), r2(D / 2), r2(W / 2 - eT)] }); }
    else if (W - eT * 2 > TOL && D - eT * 2 > TOL) { const ri = Math.max(0, R - eT); softRect('TOP', 'edge', 'OUTL', eT, eT, W - eT, D - eT, ri, ri); }
  }

  // 상판·하판 나누는 선 (정면도·측면도에 보이는 맞물림 선)
  if (b.split_z > 0 && b.split_z < H) { L('FRONT', 'split', 'OUTL', [0, b.split_z], [W, b.split_z]); L('SIDE', 'split', 'OUTL', [0, b.split_z], [D, b.split_z]); }

  // 부품 (배열이면 낱개마다)
  for (const f of b.features) {
    const fd = FACE_DEF[f.face];
    const S = surfaceAt(b, f.face);
    const list = copyCentres(f);
    const manyMarks = list.length > 12; // 촘촘한 배열은 낱개 중심선 대신 전체 가운데에 한 번만
    for (const [name, v] of Object.entries(V)) {
      for (const centre of list) {
        centre[fd.n] = S;
        if (fd.n === v.axis) {
          // 정면으로 보이는 면 (또는 반대쪽 면 → 숨은선)
          const layer = f.face === v.hidden ? 'HIDN' : 'OUTL';
          const [cu, cv] = v.map(centre);
          if (f.kind === 'round') {
            rows.push({ t: 'C', layer, view: name, tag: f.id, p: [r2(cu), r2(cv), r2(f.d / 2)] });
            if (layer === 'OUTL' && !manyMarks) cross(name, `${f.id}#cl`, cu, cv, f.d / 2);
          } else {
            const p0 = { ...centre }, p1 = { ...centre };
            p0[fd.u] -= f.w / 2; p0[fd.v] -= f.h / 2; p1[fd.u] += f.w / 2; p1[fd.v] += f.h / 2;
            const [a0, b0] = v.map(p0), [a1, b1] = v.map(p1);
            softRect(name, f.id, layer, Math.min(a0, a1), Math.min(b0, b1), Math.max(a0, a1), Math.max(b0, b1), f.r || 0, f.r || 0);
          }
        } else if (f.protrude !== 0) {
          // 옆에서 보이는 면: 돌출은 외형선, 파인 곳은 숨은선
          const inPlane = fd.u === v.axis ? fd.v : fd.u;
          const h = unitHalf(f, inPlane);
          const q = (off: number, along: number) => { const p = { ...centre }; p[inPlane] = centre[inPlane] + off; p[fd.n] = S + fd.out * along; return v.map(p); };
          const layer = f.protrude > 0 ? 'OUTL' : 'HIDN';
          const e = f.protrude > 0 ? Math.min(f.edge || 0, f.protrude) : 0, P = f.protrude;
          line(name, f.id, layer, q(-h, 0), q(-h, P - e)); line(name, f.id, layer, q(-h + e, P), q(h - e, P)); line(name, f.id, layer, q(h, P - e), q(h, 0));
          if (e > 0) { quarter(name, f.id, layer, q(-h + e, P - e), q(-h, P - e), q(-h + e, P)); quarter(name, f.id, layer, q(h - e, P - e), q(h, P - e), q(h - e, P)); }
        }
      }
      if (manyMarks && f.kind === 'round' && fd.n === v.axis && f.face !== v.hidden) { const c: Record<Axis, number> = { x: f.x, y: f.y, z: f.z }; c[fd.n] = S; const [cu, cv] = v.map(c); cross(name, `${f.id}#cl`, cu, cv, Math.max(half(f, fd.u), half(f, fd.v))); }
    }
  }
  // 같은 뷰에서 완전히 겹치는 도형은 한 번만 그리고, 겹친 부품 ID 를 남긴다
  const seen = new Map<string, Row>();
  const out: Row[] = [];
  for (const r of rows) {
    const k = `${r.view}|${sig(r)}`;
    const first = seen.get(k);
    if (!first) { seen.set(k, r); out.push(r); continue; }
    if (first.tag !== r.tag && !(first.share || []).includes(r.tag)) first.share = [...(first.share || []), r.tag];
  }
  return out;
}

// 뷰 안 좌표 → 배치 좌표
export function place(b: Brief, rows: Row[]): Row[] {
  const off = offsets(b);
  return rows.map((r) => {
    const [dx, dy] = off[r.view];
    const p = r.t === 'L' ? [r.p[0] + dx, r.p[1] + dy, r.p[2] + dx, r.p[3] + dy] : r.t === 'C' ? [r.p[0] + dx, r.p[1] + dy, r.p[2]] : [r.p[0] + dx, r.p[1] + dy, r.p[2], r.p[3], r.p[4]];
    return { ...r, p: p.map(r2) };
  });
}

// ── 검사 (코드): 만든 좌표를 brief 와 다시 맞춰 본다 ────────────────
const sig = (r: Row) => {
  if (r.t === 'L') { const a = `${r.p[0]},${r.p[1]}`, c = `${r.p[2]},${r.p[3]}`; return `L|${r.layer}|${a < c ? a + '|' + c : c + '|' + a}`; }
  return `${r.t}|${r.layer}|${r.p.map((v) => r2(v)).join(',')}`;
};
export const rowSig = sig;
const ends = (r: Row): number[][] => {
  if (r.t === 'L') return [[r.p[0], r.p[1]], [r.p[2], r.p[3]]];
  if (r.t === 'A') { const [cx, cy, rr, a0, a1] = r.p; const pt = (a: number) => [r2(cx + rr * Math.cos((a * Math.PI) / 180)), r2(cy + rr * Math.sin((a * Math.PI) / 180))]; return [pt(a0), pt(a1)]; }
  return [];
};
const bbox = (rows: Row[]) => {
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  const add = (u: number, v: number) => { u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v); };
  for (const r of rows) {
    if (r.t === 'L') { add(r.p[0], r.p[1]); add(r.p[2], r.p[3]); }
    else if (r.t === 'C') { add(r.p[0] - r.p[2], r.p[1] - r.p[2]); add(r.p[0] + r.p[2], r.p[1] + r.p[2]); }
    else {
      const [cx, cy, rr, a0, a1] = r.p; for (const [u, v] of ends(r)) add(u, v);
      for (const q of [0, 90, 180, 270, 360]) if (q > a0 && q < a1) add(cx + rr * Math.cos((q * Math.PI) / 180), cy + rr * Math.sin((q * Math.PI) / 180));
    }
  }
  return { u0: r2(u0), v0: r2(v0), u1: r2(u1), v1: r2(v1) };
};
const near = (a: number, b: number) => Math.abs(a - b) <= TOL + 1e-9;

export function checkViews(b: Brief, rows: Row[]) {
  const checks: { id: string; label: string; ok: boolean; detail: string }[] = [];
  const add = (id: string, label: string, bad: string[], okText = '') => checks.push({ id, label, ok: bad.length === 0, detail: bad.length ? bad.slice(0, 8).join(' / ') + (bad.length > 8 ? ` 외 ${bad.length - 8}건` : '') : okText });
  const V = viewDefs(b);
  const of = (view: string, pred: (r: Row) => boolean = () => true) => rows.filter((r) => r.view === view && pred(r));

  // 1. 형식
  const bad1: string[] = [];
  rows.forEach((r, i) => {
    if (!(LAYERS as readonly string[]).includes(r.layer)) bad1.push(`${i + 1}번 레이어 ${r.layer}`);
    if (!(VIEWS as readonly string[]).includes(r.view)) bad1.push(`${i + 1}번 뷰 ${r.view}`);
    if (!r.p.every(Number.isFinite)) bad1.push(`${i + 1}번 숫자 아님`);
    if ((r.t === 'C' || r.t === 'A') && !(r.p[2] > 0)) bad1.push(`${i + 1}번 반지름 0 이하`);
    if (r.t === 'L' && near(r.p[0], r.p[2]) && near(r.p[1], r.p[3])) bad1.push(`${i + 1}번 길이 0 선`);
    if (r.t === 'A' && !(r.p[4] > r.p[3])) bad1.push(`${i + 1}번 호 각도`);
  });
  add('format', '형식 (레이어 · 숫자 · 반지름 · 길이 0 선)', bad1, `${rows.length}개 모두 정상`);

  // 2. 중복
  const bad2: string[] = [];
  for (const view of VIEWS) { const seen = new Set<string>(); for (const r of of(view)) { const s = sig(r); if (seen.has(s)) bad2.push(`${VIEW_LABEL[view]} ${s}`); seen.add(s); } }
  add('dup', '같은 뷰 안 중복 도형 (방향 무시)', bad2, '없음');

  // 3. 몸통 범위 = 폭·깊이·높이, 세 뷰가 서로 맞음 (투상 일치)
  const body = (view: string) => bbox(of(view, (r) => r.tag === 'body'));
  const F = body('FRONT'), T = body('TOP'), S = body('SIDE');
  const bad3: string[] = [];
  const want = (name: string, got: number, exp: number) => { if (!near(got, exp)) bad3.push(`${name} ${got} (기대 ${exp})`); };
  want('정면도 폭', F.u1 - F.u0, b.width); want('정면도 높이', F.v1 - F.v0, b.height);
  want('평면도 폭', T.u1 - T.u0, b.width); want('평면도 깊이', T.v1 - T.v0, b.depth);
  want('측면도 깊이', S.u1 - S.u0, b.depth); want('측면도 높이', S.v1 - S.v0, b.height);
  want('정면도·평면도 폭 일치', F.u1 - F.u0, T.u1 - T.u0); want('정면도·측면도 높이 일치', F.v1 - F.v0, S.v1 - S.v0); want('평면도·측면도 깊이 일치', T.v1 - T.v0, S.u1 - S.u0);
  for (const [n, bb] of [['정면도', F], ['평면도', T], ['측면도', S]] as const) if (!near(bb.u0, 0) || !near(bb.v0, 0)) bad3.push(`${n} 원점 (${bb.u0},${bb.v0})`);
  add('extent', '세 뷰 외형 크기 · 투상 일치', bad3, `폭 ${b.width} · 깊이 ${b.depth} · 높이 ${b.height} mm`);

  // 4. 외형선 닫힘 (끝점마다 두 번)
  const bad4: string[] = [];
  for (const view of VIEWS) {
    const cnt = new Map<string, number>();
    for (const r of of(view, (r) => r.tag === 'body' && r.t !== 'C')) for (const [u, v] of ends(r)) { const k = `${r2(u)},${r2(v)}`; cnt.set(k, (cnt.get(k) || 0) + 1); }
    for (const [k, c] of cnt) if (c !== 2) bad4.push(`${VIEW_LABEL[view]} (${k}) ${c}번`);
  }
  add('closed', '외형선 닫힘', bad4, '세 뷰 모두 닫힘');

  // 5. 둥근 모서리 접선
  const bad5: string[] = [];
  if (b.shape === 'box' && b.corner_r > 0) {
    for (const [view, len] of [['FRONT', b.width], ['SIDE', b.depth]] as const) for (const u of [b.corner_r, len - b.corner_r]) {
      if (!of(view, (r) => r.t === 'L' && r.layer === 'OUTL' && near(r.p[0], u) && near(r.p[2], u) && near(Math.min(r.p[1], r.p[3]), b.edge_bottom || 0) && near(Math.max(r.p[1], r.p[3]), b.height - (b.edge_top || 0))).length && b.height - (b.edge_top || 0) - (b.edge_bottom || 0) > TOL) bad5.push(`${VIEW_LABEL[view]} ${r2(u)} 위치 접선 없음`);
    }
    const arcs = of('TOP', (r) => r.t === 'A' && r.tag === 'body');
    if (arcs.length !== 4 || !arcs.every((a) => near(a.p[2], b.corner_r))) bad5.push(`평면도 모서리 호 ${arcs.length}개`);
  }
  add('round', '둥근 모서리 (평면도 R · 정면도·측면도 접선)', bad5, b.shape === 'box' && b.corner_r > 0 ? `R${b.corner_r} 일치` : '해당 없음');

  // 6~8. 부품: 세 뷰 존재 · 숨은선 규칙 · 위치 · 뷰 사이 정렬
  const bad6: string[] = [], bad7: string[] = [], bad8: string[] = [], bad9: string[] = [];
  const to3d = (view: string, bb: ReturnType<typeof bbox>) => {
    const v = (V as any)[view];
    const flipSpan = (lo: number, hi: number) => [r2(b.depth - hi), r2(b.depth - lo)];
    const uSpan = v.flipU ? flipSpan(bb.u0, bb.u1) : [bb.u0, bb.u1];
    const vSpan = v.flipV ? flipSpan(bb.v0, bb.v1) : [bb.v0, bb.v1];
    return { [v.uAxis]: uSpan, [v.vAxis]: vSpan } as Record<string, number[]>;
  };
  for (const f of b.features) {
    const fd = FACE_DEF[f.face];
    const name = `${f.name}(${FACE_LABEL[f.face]})`;
    const spans: Record<string, Record<string, number[]>> = {};
    for (const [view, v] of Object.entries(V)) {
      const mine = of(view, (r) => r.tag === f.id || (r.share || []).includes(f.id));
      const faceOn = fd.n === v.axis;
      if (faceOn || f.protrude !== 0) { if (!mine.length) { bad6.push(`${name} ${VIEW_LABEL[view]}에 없음`); continue; } }
      else { if (mine.length) bad6.push(`${name} ${VIEW_LABEL[view]}에 표시가 있으면 안 됨 (면 표시만 있는 부품)`); continue; }
      const wantLayer = faceOn ? (f.face === v.hidden ? 'HIDN' : 'OUTL') : f.protrude > 0 ? 'OUTL' : 'HIDN';
      const wrong = mine.filter((r) => r.layer !== wantLayer);
      if (wrong.length) bad7.push(`${name} ${VIEW_LABEL[view]} ${wrong.length}개가 ${wrong[0].layer} (기대 ${wantLayer})`);
      spans[view] = to3d(view, bbox(mine));
      if (faceOn) {
        const c: Record<Axis, number> = { x: f.x, y: f.y, z: f.z };
        for (const ax of [fd.u, fd.v]) {
          const sp = spans[view][ax];
          if (!sp || !near(sp[0], c[ax] - half(f, ax)) || !near(sp[1], c[ax] + half(f, ax))) bad8.push(`${name} ${VIEW_LABEL[view]} ${ax.toUpperCase()} ${sp?.join('~')} (기대 ${r2(c[ax] - half(f, ax))}~${r2(c[ax] + half(f, ax))})`);
        }
      }
    }
    // 같은 축을 보여 주는 두 뷰는 같은 범위여야 한다
    const vs = Object.keys(spans);
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) for (const ax of ['x', 'y', 'z']) {
      const a = spans[vs[i]][ax], c = spans[vs[j]][ax];
      if (a && c && (!near(a[0], c[0]) || !near(a[1], c[1]))) bad9.push(`${name} ${ax.toUpperCase()}: ${VIEW_LABEL[vs[i]]} ${a.join('~')} ≠ ${VIEW_LABEL[vs[j]]} ${c.join('~')}`);
    }
  }
  add('feat_views', '부품이 필요한 뷰에 모두 있음', bad6, `${b.features.length}개`);
  add('hidden', '보이는 면은 외형선 · 반대쪽·파인 곳은 숨은선', bad7, '규칙대로');
  add('feat_pos', '부품 위치 · 크기 = 치수표', bad8, '일치');
  add('align', '부품 위치 뷰 사이 정렬', bad9, '일치');

  // 10. 상판·하판 나누는 선
  const bad10: string[] = [];
  if (b.split_z > 0) for (const [view, len] of [['FRONT', b.width], ['SIDE', b.depth]] as const) {
    if (!of(view, (r) => r.tag === 'split' && r.t === 'L' && near(r.p[1], b.split_z) && near(r.p[3], b.split_z) && near(Math.abs(r.p[2] - r.p[0]), len)).length) bad10.push(`${VIEW_LABEL[view]} 높이 ${b.split_z} 선 없음`);
  }
  add('split', '상판·하판 나누는 선', bad10, b.split_z > 0 ? `높이 ${b.split_z} · 정면도·측면도` : '해당 없음 (통짜 몸통)');

  // 11. 위·아래 테두리 · 12. 배열 개수와 부품 세부 모양
  const bad11: string[] = [];
  const eT = b.edge_top || 0, eB = b.edge_bottom || 0;
  for (const [view, len] of [['FRONT', b.width], ['SIDE', b.depth]] as const) for (const [z, e, at] of [[b.height - eT, eT, b.height], [eB, eB, 0]]) {
    if (!(e > 0)) continue;
    if (!of(view, (r) => r.tag === 'edge' && near(r.p[1], z) && near(r.p[3], z)).length) bad11.push(`${VIEW_LABEL[view]} 높이 ${r2(z)} 경계선 없음`);
    const corner = of(view, (r) => r.tag === 'body' && (b.edge_type === 'chamfer' ? r.t === 'L' && !near(r.p[0], r.p[2]) && !near(r.p[1], r.p[3]) : r.t === 'A' && near(r.p[2], e)) && ends(r).some(([, v]) => near(v, at)));
    if (corner.length !== 2 || !corner.some((r) => ends(r).some(([u]) => near(u, 0))) || !corner.some((r) => ends(r).some(([u]) => near(u, len)))) bad11.push(`${VIEW_LABEL[view]} ${at ? '위' : '아래'} 모서리 ${corner.length}개`);
  }
  add('edge', '위·아래 테두리 (둥글림·모따기)', bad11, eT + eB > 0 ? `${b.edge_type === 'chamfer' ? '모따기' : '둥글림'} 위 ${eT} · 아래 ${eB}` : '해당 없음 (각진 모서리)');
  const bad12: string[] = [];
  for (const f of b.features) for (const [view, v] of Object.entries(V)) if (FACE_DEF[f.face].n === v.axis) {
    const mine = of(view, (r) => r.tag === f.id || (r.share || []).includes(f.id)); const n = copiesOf(f);
    const got = f.kind === 'round' ? mine.filter((r) => r.t === 'C').length : f.r > 0 ? mine.filter((r) => r.t === 'A' && near(r.p[2], f.r)).length / 4 : mine.length / 4;
    if (got !== n) bad12.push(`${f.name} ${VIEW_LABEL[view]} ${got}개 (기대 ${n}개)`);
  }
  add('copies', '부품 낱개 수 · 모서리 R', bad12, `모두 ${b.features.reduce((m, f) => m + copiesOf(f), 0)}개`);

  const counts = countRows(rows);
  const status = checks.every((c) => c.ok) ? 'PASS' : 'HOLD';
  return { status, checks, counts };
}

export function countRows(rows: Row[]) {
  const by: Record<string, number> = {};
  for (const r of rows) { const k = `${r.layer}:${r.t}`; by[k] = (by[k] || 0) + 1; }
  return { lines: rows.filter((r) => r.t === 'L').length, circles: rows.filter((r) => r.t === 'C').length, arcs: rows.filter((r) => r.t === 'A').length, total: rows.length, by_layer: by };
}

// ── DXF 쓰기 (R2000) ─────────────────────────────────────────────
const fmt = (v: number) => { const s = r2(v).toString(); return s.includes('.') || s.includes('e') ? s : `${s}.0`; };
export function toDxf(placed: Row[]) {
  let h = FIRST_ENTITY_HANDLE;
  const out: string[] = [];
  const head = (type: string, layer: string) => { out.push('  0', type, '  5', (h++).toString(16).toUpperCase(), '330', MODEL_SPACE_HANDLE, '100', 'AcDbEntity', '  8', layer); };
  for (const r of placed) {
    if (r.t === 'L') { head('LINE', r.layer); out.push('100', 'AcDbLine', ' 10', fmt(r.p[0]), ' 20', fmt(r.p[1]), ' 30', '0.0', ' 11', fmt(r.p[2]), ' 21', fmt(r.p[3]), ' 31', '0.0'); }
    else if (r.t === 'C') { head('CIRCLE', r.layer); out.push('100', 'AcDbCircle', ' 10', fmt(r.p[0]), ' 20', fmt(r.p[1]), ' 30', '0.0', ' 40', fmt(r.p[2])); }
    else { head('ARC', r.layer); out.push('100', 'AcDbCircle', ' 10', fmt(r.p[0]), ' 20', fmt(r.p[1]), ' 30', '0.0', ' 40', fmt(r.p[2]), '100', 'AcDbArc', ' 50', fmt(r.p[3]), ' 51', fmt(r.p[4])); }
  }
  const bb = bbox(placed);
  const x0 = isFinite(bb.u0) ? bb.u0 : 0, y0 = isFinite(bb.v0) ? bb.v0 : 0, x1 = isFinite(bb.u1) ? bb.u1 : 100, y1 = isFinite(bb.v1) ? bb.v1 : 100;
  const vh = Math.max(y1 - y0, (x1 - x0) / 1.6) * 1.15 || 100;
  return DXF_TEMPLATE
    .replace('@@X0@@', fmt(x0)).replace('@@Y0@@', fmt(y0)).replace('@@X1@@', fmt(x1)).replace('@@Y1@@', fmt(y1))
    .replace('@@HANDSEED@@', h.toString(16).toUpperCase())
    .replace('@@VCX@@', fmt((x0 + x1) / 2)).replace('@@VCY@@', fmt((y0 + y1) / 2)).replace('@@VH@@', fmt(vh))
    .replace('@@ENTITIES@@\n', out.length ? out.join('\n') + '\n' : '')
    .replace(/\n/g, '\r\n');
}

// DXF 다시 읽기 (LINE · CIRCLE · ARC 만) → 같은 행 형식
export function readDxfRows(text: string): Row[] {
  const lines = text.split(/\r\n|\n|\r/);
  const s = lines.findIndex((l, i) => l.trim() === 'ENTITIES' && lines[i - 1]?.trim() === '2');
  if (s < 0) return [];
  const rows: Row[] = [];
  let cur: { type: string; g: Record<string, string> } | null = null;
  const flush = () => {
    if (!cur) return;
    const g = cur.g, n = (k: string) => Number(g[k]);
    if (cur.type === 'LINE') rows.push({ t: 'L', layer: g['8'], view: '', tag: '', p: [n('10'), n('20'), n('11'), n('21')].map(r2) });
    if (cur.type === 'CIRCLE') rows.push({ t: 'C', layer: g['8'], view: '', tag: '', p: [n('10'), n('20'), n('40')].map(r2) });
    if (cur.type === 'ARC') rows.push({ t: 'A', layer: g['8'], view: '', tag: '', p: [n('10'), n('20'), n('40'), n('50'), n('51')].map(r2) });
    cur = null;
  };
  for (let i = s + 1; i + 1 < lines.length; i += 2) {
    const code = lines[i].trim(), val = lines[i + 1].trim();
    if (code === '0') { flush(); if (val === 'ENDSEC') break; cur = { type: val, g: {} }; continue; }
    if (cur && !(code in cur.g)) cur.g[code] = val;
  }
  flush();
  return rows;
}

// 쓴 DXF 를 다시 읽어 전체 비교 (레이어 · 좌표 · 반지름 · 각도)
export function roundTrip(placed: Row[], text: string) {
  const back = readDxfRows(text);
  const a = placed.map(sig).sort(), c = back.map(sig).sort();
  const missing = a.filter((x) => !c.includes(x)), extra = c.filter((x) => !a.includes(x));
  const header = { insunits: /\$INSUNITS\r?\n\s*70\r?\n\s*4\r?\n/.test(text), version: /\$ACADVER\r?\n\s*1\r?\n\s*AC1015/.test(text) };
  return { ok: a.length === c.length && !missing.length && !extra.length && header.insunits && header.version, written: a.length, read: c.length, missing, extra, ...header };
}

// ── 수정본 차이 ─────────────────────────────────────────────────────
export function briefDiff(a: Brief, b: Brief) {
  const flat = (x: Brief) => {
    const m: Record<string, string> = { shape: x.shape, width: String(x.width), depth: String(x.depth), height: String(x.height), corner_r: String(x.corner_r), split_z: String(x.split_z || 0), wall: String(x.wall || 0), projection: x.projection, edge_type: x.edge_type || 'round', edge_top: String(x.edge_top || 0), edge_bottom: String(x.edge_bottom || 0), color: x.color || '', finish: x.finish || '' };
    for (const f of x.features) for (const k of ['name', 'type', 'note', 'face', 'kind', 'x', 'y', 'z', 'd', 'w', 'h', 'protrude'] as const) m[`${f.id}.${k}`] = String(f[k]);
    for (const f of x.features) for (const [k, d] of [['r', 0], ['edge', 0], ['nu', 1], ['nv', 1], ['pu', 0], ['pv', 0], ['color', ''], ['finish', '']] as const) m[`${f.id}.${k}`] = String(f[k] || d);
    return m;
  };
  const fa = flat(a), fb = flat(b);
  return [...new Set([...Object.keys(fa), ...Object.keys(fb)])].filter((k) => fa[k] !== fb[k]).map((k) => ({ key: k, from: fa[k] ?? null, to: fb[k] ?? null }));
}
export function rowDiff(a: Row[], b: Row[]) {
  const sa = new Set(a.map(sig)), sb = new Set(b.map(sig));
  return { added: [...sb].filter((x) => !sa.has(x)).length, removed: [...sa].filter((x) => !sb.has(x)).length, kept: [...sa].filter((x) => sb.has(x)).length };
}

// ── 한 번에: 검사 → 배치 → DXF → 다시 읽기 ─────────────────────────
export function produce(b: Brief, register: RegItem[]) {
  const valid = validateBrief(b, register);
  if (!valid.ok) return { ok: false, stage: 'brief', errors: valid.errors } as const;
  const rows = buildViews(b);
  const report = checkViews(b, rows);
  if (report.status !== 'PASS') return { ok: false, stage: 'check', errors: report.checks.filter((c) => !c.ok).map((c) => `${c.label}: ${c.detail}`), report } as const;
  const placed = place(b, rows);
  const dxf = toDxf(placed);
  const rt = roundTrip(placed, dxf);
  if (!rt.ok) return { ok: false, stage: 'dxf', errors: [`DXF 다시 읽기 불일치: 쓴 ${rt.written} / 읽은 ${rt.read}`], report } as const;
  return { ok: true, rows, placed, dxf, report: { ...report, round_trip: { written: rt.written, read: rt.read, insunits_mm: rt.insunits, version: 'AC1015 (R2000)' }, offsets: offsets(b), gap: gapOf(b) } } as const;
}

// ── AI: 채팅 → 치수표 · 형상 값 · 질문 하나 ─────────────────────────
const num = { type: 'number' };
export const INTAKE_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    question: { type: 'string' },
    unsupported: { type: 'string' },
    title: { type: 'string' },
    shape: { type: 'string', enum: ['box', 'cylinder'] },
    width: num, depth: num, height: num, corner_r: num, split_z: num, wall: num,
    edge_type: { type: 'string', enum: ['round', 'chamfer'] }, edge_top: num, edge_bottom: num, color: { type: 'string' }, finish: { type: 'string', enum: [...FINISHES] },
    features: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, name: { type: 'string' }, type: { type: 'string', enum: [...PART_TYPES] }, note: { type: 'string' },
      face: { type: 'string', enum: [...FACES] }, kind: { type: 'string', enum: ['round', 'rect'] },
      x: num, y: num, z: num, d: num, w: num, h: num, protrude: num,
      r: num, edge: num, nu: num, nv: num, pu: num, pv: num, color: { type: 'string' }, finish: { type: 'string', enum: [...FINISHES] },
    } } },
    register: { type: 'array', items: { type: 'object', properties: {
      key: { type: 'string' }, label: { type: 'string' }, value: num, status: { type: 'string', enum: ['supplied', 'derived', 'unknown'] }, source: { type: 'string' }, formula: { type: 'string' },
    } } },
  },
};

export function intakePrompt({ messages, brief, register }: { messages: { role: string; text: string }[]; brief: Brief | null; register: RegItem[] }) {
  const convo = messages.map((m) => `${m.role === 'user' ? 'USER' : 'ASSISTANT'}: ${m.text}`).join('\n');
  return `You prepare the dimension register for a product outline drawing (three orthographic views: front, top, side) for a Korean product-development company.
You do NOT draw. Code draws the views from the values you return, so every value must be exact.

Coordinate system (mm): origin = left-front-bottom corner of the product's bounding box. X = width (left→right), Y = depth (front→back), Z = height (bottom→top).
Body shapes we support: "box" (rectangular body; corner_r = plan-view radius of the 4 vertical edges, 0 = sharp) and "cylinder" (upright; width = diameter; depth = width).
Features (buttons, ports, holes, feet, logos…) sit on one face: top, bottom, front, back, left, right.
- Position = feature centre on that face: top/bottom → x,y ; front/back → x,z ; left/right → y,z. Leave the other coordinate 0.
- kind "round": d = diameter. kind "rect": w = length along the face's first axis (top/bottom/front/back: X; left/right: Y), h = along the second axis (top/bottom: Y; front/back/left/right: Z).
- protrude: + height sticking out (buttons, feet), 0 = outline only (flush mark), − depth of a hole or recess.
- On a cylinder, side features must be centred (front/back: x = width/2; left/right: y = depth/2).
Feature ids: short ascii like "btn1", "usb", "foot1", "led1". Keep ids stable between turns. Keep each feature's name exactly as it is in the current values (the user may have renamed it) unless the user asks to rename it.
Body split and wall (optional): split_z = height (mm from the bottom) where the housing splits into an upper and a lower shell ("상판·하판을 높이 25 에서 나눠줘"); 0 = one-piece body. wall = housing wall thickness for a hollow case ("벽 두께 2"); 0 = solid. Only set them when the user asks; when set, add register entries "split_z" / "wall" like any other value. Keep the current values when the user does not mention them.
Top/bottom edges (optional): edge_top / edge_bottom = size in mm of the rounding or chamfer around the top / bottom rim; edge_type "round" (fillet, "윗 테두리 R3", "모서리 둥글게") or "chamfer" ("모따기 C2"). 0 = sharp. This is different from corner_r (plan-view corners). If the user wants the rim softened but gives no size, set status "unknown" and ask.
Part details (optional): r = corner radius of a rect part (0 = sharp; a slot has r = half of the short side), edge = rounding of the outer rim of a protruding part.
Repeated identical parts in a regular grid (speaker holes, vent slots, four feet, screw holes): use ONE feature with nu × nv copies (nu along the face's first axis, nv along the second; 1 = no repeat) and pu / pv = centre-to-centre pitch. The feature position is then the centre of the whole grid. Do not list many identical features.
Colour and finish (optional, 3D view only): color "#rrggbb" and finish "matte" | "gloss" | "metal" | "rubber" | "clear" on the body or a part, only when the user mentions them; they need no register entry. "" = default.
Register keys for the details, only when used: "edge_top", "edge_bottom", "<id>.r", "<id>.edge", "<id>.nu" + "<id>.pu", "<id>.nv" + "<id>.pv".
Feature type (what the part is): "button" physical push button, "touch" touch/capacitive button (flush), "led" LED or light window, "port" connector/USB/charging port, "hole" hole/vent/speaker grille, "window" display/lens/window, "foot" foot/stand, "mark" logo/printed mark, "other".
Feature note: one short Korean sentence on what the part does, from the user's words (e.g. "충전 중 빨간불, 완료되면 초록불", "길게 누르면 전원 켜짐"). Empty if the user said nothing about it. Never invent behaviour.
Adding a part by words (e.g. "LED 하나 추가해줘"): add a new feature with the right type and name; its unknown position/size/protrude go into the register as "unknown" and you ask for the most important one.
Changing a part's type (e.g. "물리 버튼을 터치 버튼으로"): keep its id, position and size, change type; a touch button is flush, so set protrude 0 with status "derived" and formula "터치 버튼은 면과 같은 높이" unless the user gave another value.

Register: one entry per value the drawing needs, keyed exactly: "width", "depth", "height", "corner_r" (box only), and for each feature "<id>.<axis>" for its two position axes, "<id>.d" or "<id>.w" + "<id>.h", and "<id>.protrude".
- status "supplied": the user stated it. source = short quote of where it came from.
- status "derived": you calculated it from supplied values. formula = the arithmetic (e.g. "120/2 = 60", "3 buttons evenly spaced: 120/4 = 30").
- status "unknown": not stated and not derivable. value 0. NEVER guess, never estimate from images, never take values from typical products.
  Common things that are often unknown: corner radius, protrusion heights, exact positions. Ask instead of assuming.
question: the SINGLE most consequential missing measurement, as one short Korean question (empty string if nothing is unknown).
reply: 1–3 short Korean sentences to the user: what you understood/changed and what you need next. Plain words, no jargon.
unsupported: if the request needs something we cannot draw yet (free-form curves, slopes, internal parts, dimensions lines, text, sections, more than ${MAX_FEATURES} features), describe briefly in Korean; else "". Electronics behaviour (LED colours, timers, modes) is not drawn but IS kept in the part note — do not list it as unsupported.
If the user asks to change something, start from the current values and change only what was asked.

Current values (may be empty):
${JSON.stringify({ brief, register })}

Conversation so far:
${convo}`;
}

export function cleanIntake(ai: any, prev: Brief | null = null) {
  // AI 가 빠뜨리기 쉬운 값은 앞 상태를 이어받는다: 묶음(사람이 화면에서 만든 것), 상·하판 높이, 벽 두께
  const src = { ...(ai || {}) };
  if (prev) {
    if (src.split_z == null) src.split_z = prev.split_z;
    if (src.wall == null) src.wall = prev.wall;
    if (src.groups == null) src.groups = prev.groups;
    for (const k of ['edge_type', 'edge_top', 'edge_bottom', 'color', 'finish'] as const) if (src[k] == null) src[k] = prev[k];
    if (Array.isArray(src.features)) src.features = src.features.map((f: any) => {
      const old = prev.features.find((x) => x.id === f?.id); if (!old) return f;
      const keep = Object.fromEntries((['r', 'edge', 'nu', 'nv', 'pu', 'pv', 'color', 'finish'] as const).filter((k) => f[k] == null).map((k) => [k, old[k]]));
      return { ...f, ...keep };
    });
  }
  const brief = cleanBrief(src);
  const register = cleanRegister(ai?.register);
  // 이어받은 세부 값은 앞 치수표 줄도 잇는다
  if (prev) for (const key of requiredKeys(brief)) {
    const k = key.split('.').pop() as string; if (!['split_z', 'wall', 'edge_top', 'edge_bottom', 'r', 'edge', 'nu', 'nv', 'pu', 'pv'].includes(k) || register.some((r) => r.key === key)) continue;
    const v = valueOf(brief, key); if (v === valueOf(prev, key)) register.push({ key, label: keyLabel(brief, key), value: v, status: 'derived', source: '앞 값 유지', formula: '' });
  }
  // 원통은 깊이 = 지름 (치수표에도 계산값으로)
  if (brief.shape === 'cylinder') {
    const w = register.find((r) => r.key === 'width');
    const d = register.find((r) => r.key === 'depth');
    if (w && w.status !== 'unknown' && !d) register.push({ key: 'depth', label: '깊이 (= 지름)', value: brief.width, status: 'derived', source: '원통', formula: `지름 ${brief.width}` });
  }
  // AI 가 치수표에 빠뜨린 값은 '모름'으로 넣는다 (그리기 전에 사람이 채운다)
  const have = new Set(register.map((r) => r.key));
  for (const key of requiredKeys(brief)) if (!have.has(key)) register.push({ key, label: keyLabel(brief, key), value: null, status: 'unknown', source: '치수표에 없음', formula: '' });
  return { reply: str(ai?.reply, 600), question: str(ai?.question, 300), unsupported: str(ai?.unsupported, 300), brief, register };
}

export const valueOf = (b: Brief, key: string) => { const [id, k] = key.split('.'); return (k ? (b.features.find((f) => f.id === id) as any)?.[k] : (b as any)[key]) as number; };
const AXIS_LABEL: Record<string, string> = { r: '모서리 R', edge: '끝 둥글림', nu: '가로 개수', nv: '세로 개수', pu: '가로 간격', pv: '세로 간격', color: '색', finish: '마감', x: 'X 위치', y: 'Y 위치', z: 'Z 위치', d: '지름', w: '가로', h: '세로', protrude: '돌출(+)/깊이(−)' };
export function keyLabel(b: Brief, key: string) {
  const base: Record<string, string> = { width: b.shape === 'cylinder' ? '지름' : '폭', depth: '깊이', height: '높이', corner_r: '모서리 R', split_z: '상·하판 나누는 높이', wall: '벽 두께', edge_top: '위 테두리', edge_bottom: '아래 테두리', edge_type: '테두리 모양', color: '몸통 색', finish: '몸통 마감' };
  if (base[key]) return base[key];
  const [id, k] = key.split('.');
  const f = b.features.find((x) => x.id === id);
  return `${f?.name || id} ${AXIS_LABEL[k] || k}`;
}

// 세부 값·새 부품처럼 화면이 정한 값을 치수표에 채운다 ('계산'으로 남긴다)
export function fillRegister(b: Brief, register: RegItem[], source: string, ids: string[] | null = null) {
  const have = new Set(register.map((r) => r.key));
  const mine = (key: string) => (ids ? ids.includes(key.split('.')[0]) : /(^edge_(top|bottom)|\.(r|edge|nu|nv|pu|pv))$/.test(key));
  return [...register, ...requiredKeys(b).filter((key) => !have.has(key) && mine(key)).map((key): RegItem => ({ key, label: keyLabel(b, key), value: valueOf(b, key), status: 'derived', source, formula: '' }))];
}

// 사람이 표에서 값을 고치면: brief 값과 치수표를 함께 바꾸고 '직접 입력'으로 남긴다
export function setValue(b: Brief, register: RegItem[], key: string, value: number, label = '', source = '직접 입력') {
  const nb: Brief = JSON.parse(JSON.stringify(b));
  const v = r2(value);
  if (['width', 'depth', 'height'].includes(key)) (nb as any)[key] = v;
  else if (['corner_r', 'split_z', 'wall', 'edge_top', 'edge_bottom'].includes(key)) (nb as any)[key] = Math.max(0, v);
  else {
    const [id, k] = key.split('.'); const f = nb.features.find((x) => x.id === id);
    if (f && ['x', 'y', 'z', 'd', 'w', 'h', 'protrude'].includes(k)) (f as any)[k] = v;
    if (f && ['r', 'edge', 'pu', 'pv'].includes(k)) (f as any)[k] = Math.max(0, v);
    if (f && ['nu', 'nv'].includes(k)) {
      (f as any)[k] = count(v); const p = k === 'nu' ? 'pu' : 'pv';
      if (f[k as 'nu' | 'nv'] > 1 && !(f[p] > 0)) f[p] = r2(unitHalf(f, k === 'nu' ? FACE_DEF[f.face].u : FACE_DEF[f.face].v) * 4); // 간격이 없으면 부품 크기의 두 배로 시작
    }
  }
  if (nb.shape === 'cylinder') nb.depth = nb.width;
  const reg = register.filter((r) => r.key !== key);
  const old = register.find((r) => r.key === key);
  reg.push({ key, label: old?.label || label || keyLabel(nb, key), value: valueOf(nb, key) ?? v, status: 'supplied', source, formula: '' });
  return { brief: nb, register: fillRegister(nb, reg, '화면 기본값') };
}

// ── 화면 편집 도우미: 도면에서 선·원을 골라 고치고, 부품을 끌어 옮긴다 ──
// 뷰 축: 뷰 안 u·v 가 어느 3D 축이고 방향이 뒤집혔는지 (1각법 평면도는 Y, 1각법 측면도는 Y 가 반대)
export function viewAxes(b: Brief) {
  const defs = viewDefs(b);
  const out: Record<string, { axis: Axis; uAxis: Axis; vAxis: Axis; su: 1 | -1; sv: 1 | -1 }> = {};
  for (const k of VIEWS) out[k] = { axis: defs[k].axis, uAxis: defs[k].uAxis, vAxis: defs[k].vAxis, su: defs[k].flipU ? -1 : 1, sv: defs[k].flipV ? -1 : 1 };
  return out;
}
export const faceAxes = (face: Face) => ({ n: FACE_DEF[face].n, u: FACE_DEF[face].u, v: FACE_DEF[face].v });

// 부품 중심이 놓일 수 있는 범위 (validateBrief 와 같은 규칙: 면 안, 둥근 모서리 옆면은 평평한 구간, 원통 옆면은 한가운데)
export function featureRange(b: Brief, f: Feature, ax: Axis): [number, number] {
  const d = FACE_DEF[f.face];
  if (b.shape === 'cylinder' && d.n !== 'z' && ax === d.u) return [r2(b.width / 2), r2(b.width / 2)];
  const [lo, hi] = flatRange(b, f.face, ax);
  const h = half(f, ax);
  return lo + h <= hi - h ? [r2(lo + h), r2(hi - h)] : [r2((lo + hi) / 2), r2((lo + hi) / 2)];
}

// 도면에서 고른 것(태그)의 치수표 키: 'body' = 몸통, 그 밖에는 부품 ID
export function editKeys(b: Brief, tag: string): string[] {
  if (tag === 'body') return b.shape === 'box' ? ['width', 'depth', 'height', 'corner_r', 'edge_top', 'edge_bottom', 'split_z', 'wall'] : ['width', 'height', 'edge_top', 'edge_bottom', 'split_z', 'wall'];
  const f = b.features.find((x) => x.id === tag);
  if (!f) return [];
  const d = FACE_DEF[f.face];
  return [`${f.id}.${d.u}`, `${f.id}.${d.v}`, ...(f.kind === 'round' ? [`${f.id}.d`] : [`${f.id}.w`, `${f.id}.h`]), `${f.id}.protrude`, ...(f.kind === 'rect' ? [`${f.id}.r`] : []), ...(f.protrude > 0 ? [`${f.id}.edge`] : []), `${f.id}.nu`, ...(f.nu > 1 ? [`${f.id}.pu`] : []), `${f.id}.nv`, ...(f.nv > 1 ? [`${f.id}.pv`] : [])];
}

// 뷰 안에서 (du, dv) mm 끌었을 때 부품 위치: 그 뷰에 보이는 면 위 축만 움직이고, step 단위로 맞추고, 범위 안으로 넣는다
export function moveFeature(b: Brief, start: Feature, view: string, du: number, dv: number, step = 0.5) {
  const va = viewAxes(b)[view];
  const d = FACE_DEF[start.face];
  const changes: { key: string; value: number }[] = [];
  for (const [ax, delta] of [[va.uAxis, du * va.su], [va.vAxis, dv * va.sv]] as [Axis, number][]) {
    if (ax !== d.u && ax !== d.v) continue;
    const [lo, hi] = featureRange(b, start, ax);
    const snapped = Math.round((start[ax] + delta) / step) * step;
    changes.push({ key: `${start.id}.${ax}`, value: r2(Math.min(hi, Math.max(lo, snapped))) });
  }
  return changes;
}
// 그 뷰에서 끌어 움직일 수 있는 축 (없으면 끌 수 없음: 예) 윗면 버튼을 측면도에서는 Y 만)
export function movableAxes(b: Brief, f: Feature, view: string): Axis[] {
  const va = viewAxes(b)[view];
  const d = FACE_DEF[f.face];
  return [va.uAxis, va.vAxis].filter((ax) => (ax === d.u || ax === d.v) && featureRange(b, f, ax)[0] < featureRange(b, f, ax)[1]);
}

// ── 3D 편집 도우미 ──
// 면 정보: 법선 축 · 바깥 방향 · 면 위 두 축 · 면이 놓인 좌표 (윗면 = 높이, 앞면 = 0 …)
export function faceInfo(b: Brief, face: Face) {
  const d = FACE_DEF[face];
  return { n: d.n, out: d.out, u: d.u, v: d.v, at: surfaceAt(b, face) };
}
// 3D 에서 끈 만큼(모델 좌표 x·y·z 변화) 부품을 붙은 면 위에서만 옮긴다 — 법선 방향 움직임은 버리고, step 단위로 맞추고, 범위 안으로 넣는다
export function moveOnFace(b: Brief, start: Feature, delta: Partial<Record<Axis, number>>, step = 0.5) {
  const d = FACE_DEF[start.face];
  const next = { ...start };
  for (const ax of [d.u, d.v]) {
    const [lo, hi] = featureRange(b, start, ax);
    next[ax] = r2(Math.min(hi, Math.max(lo, Math.round((start[ax] + (delta[ax] || 0)) / step) * step)));
  }
  const kept = keepInDisk(b, next);
  return [d.u, d.v].map((ax) => ({ key: `${start.id}.${ax}`, value: r2(kept[ax]) }));
}

// ── 부품 이름·종류·기능 바꾸기 (치수표 이름표도 같이) ──
export function setFeatureMeta(b: Brief, register: RegItem[], id: string, patch: { name?: string; type?: string; note?: string; color?: string; finish?: string }, source = '직접 입력') {
  let nb: Brief = JSON.parse(JSON.stringify(b));
  let reg = register.map((r) => ({ ...r }));
  const f = nb.features.find((x) => x.id === id);
  if (!f) return { brief: b, register };
  const was = { ...f };
  if (patch.name != null && str(patch.name, 60)) f.name = str(patch.name, 60);
  if (patch.type != null && (PART_TYPES as readonly string[]).includes(patch.type)) f.type = patch.type as PartType;
  if (patch.note != null) f.note = str(patch.note, 300);
  if (patch.color != null) f.color = hex(patch.color);
  if (patch.finish != null) f.finish = finishOf(patch.finish);
  // 이름이 바뀌면 치수표 이름표도 새 이름으로
  if (f.name !== was.name) reg = reg.map((r) => (r.key.startsWith(`${id}.`) && (!r.label || r.label.startsWith(was.name)) ? { ...r, label: keyLabel(nb, r.key) } : r));
  // 물리 버튼 → 터치 버튼: 솟은 높이는 의미가 없어 면과 같은 높이(0)로
  if (f.type === 'touch' && was.type !== 'touch' && f.protrude > 0) { f.edge = 0; ({ brief: nb, register: reg } = setValue(nb, reg, `${id}.protrude`, 0, '', '부품 종류 변경 · 터치 버튼은 면과 같은 높이')); }
  return { brief: nb, register: reg };
}

// ── 변경 기록: 두 상태의 차이를 사람이 읽을 수 있게 ──
const FIELD_LABEL: Record<string, string> = { name: '이름', type: '종류', note: '기능', face: '면', kind: '모양' };
const SETTING_LABEL: Record<string, string> = { shape: '몸통 모양', projection: '투상법', title: '도면 이름' };
const showVal = (k: string, v: any) => (v == null ? '' : k.endsWith('.type') ? PART_TYPE_LABEL[v] || v : k.endsWith('.face') ? FACE_LABEL[v] || v : k.endsWith('finish') ? FINISH_LABEL[v] || v : k === 'edge_type' ? (v === 'chamfer' ? '모따기' : '둥글림') : k === 'projection' ? (v === 'first' ? '1각법' : '3각법') : k === 'shape' ? (v === 'cylinder' ? '원통' : '사각') : String(v));
export function describeChanges(prev: Brief | null, next: Brief) {
  const before = prev ? cleanBrief(prev) : null;
  const after = cleanBrief(next);
  const ids0 = new Map((before?.features || []).map((f) => [f.id, f]));
  const ids1 = new Map(after.features.map((f) => [f.id, f]));
  const added = after.features.filter((f) => !ids0.has(f.id)).map((f) => f.name);
  const removed = (before?.features || []).filter((f) => !ids1.has(f.id)).map((f) => f.name);
  const changes: { key: string; label: string; from: string; to: string }[] = [];
  if (before) {
    for (const k of ['title', 'shape', 'projection'] as const) if (before[k] !== after[k]) changes.push({ key: k, label: SETTING_LABEL[k], from: showVal(k, before[k]), to: showVal(k, after[k]) });
    for (const d of briefDiff(before, after)) {
      const [id, field] = d.key.split('.');
      if (field && (!ids0.has(id) || !ids1.has(id))) continue; // 추가·삭제된 부품은 따로
      if (d.key === 'projection' || d.key === 'shape') continue;
      const name = ids1.get(id)?.name || id;
      const label = field ? (FIELD_LABEL[field] ? `${name} ${FIELD_LABEL[field]}` : keyLabel(after, d.key)) : keyLabel(after, d.key);
      changes.push({ key: d.key, label, from: showVal(d.key, d.from), to: showVal(d.key, d.to) });
    }
    // 묶음: 만들기·풀기·이름·구성
    const names = (b: Brief, g?: Group) => (g ? `${g.name} (${g.members.map((m) => b.features.find((f) => f.id === m)?.name || m).join(', ')})` : '');
    const g0 = new Map(before.groups.map((g) => [g.id, g]));
    const g1 = new Map(after.groups.map((g) => [g.id, g]));
    for (const id of new Set([...g0.keys(), ...g1.keys()])) {
      const a = names(before, g0.get(id)), c = names(after, g1.get(id));
      if (a !== c) changes.push({ key: `group.${id}`, label: '묶음', from: a, to: c });
    }
  }
  return { changes, added, removed };
}
// 한 줄 요약 (기록 목록용)
export function changeLine(c: ReturnType<typeof describeChanges>) {
  const parts = [
    ...c.added.map((n) => `${n} 추가`), ...c.removed.map((n) => `${n} 삭제`),
    ...c.changes.slice(0, 4).map((x) => `${x.label} ${x.from || '없음'}→${x.to || '없음'}`),
  ];
  if (c.changes.length > 4) parts.push(`외 ${c.changes.length - 4}개`);
  return parts.join(' · ');
}

// ── 묶기 · 풀기 · 합치기 · 나누기 ──
export const groupOf = (b: Brief, id: string) => (b.groups || []).find((g) => g.members.includes(id)) || null;
// 고른 부품들을 한 묶음으로 (다른 묶음에 있던 부품은 그 묶음에서 빠진다)
export function groupFeatures(b: Brief, ids: string[], name = '') {
  const nb: Brief = JSON.parse(JSON.stringify(b));
  const members = [...new Set(ids)].filter((id) => nb.features.some((f) => f.id === id));
  if (members.length < 2) return nb;
  nb.groups = (nb.groups || []).map((g) => ({ ...g, members: g.members.filter((m) => !members.includes(m)) })).filter((g) => g.members.length >= 2);
  let n = nb.groups.length + 1;
  while (nb.groups.some((g) => g.id === `g${n}`)) n++;
  nb.groups.push({ id: `g${n}`, name: str(name, 60) || `묶음 ${n}`, members });
  return nb;
}
export function ungroup(b: Brief, gid: string) {
  const nb: Brief = JSON.parse(JSON.stringify(b));
  nb.groups = (nb.groups || []).filter((g) => g.id !== gid);
  return nb;
}
export function renameGroup(b: Brief, gid: string, name: string) {
  const nb: Brief = JSON.parse(JSON.stringify(b));
  const g = nb.groups.find((x) => x.id === gid);
  if (g && str(name, 60)) g.name = str(name, 60);
  return nb;
}

// 같은 면의 부품 여러 개 → 그 범위를 덮는 네모 부품 하나 (첫 부품의 ID·이름·종류를 잇고, 돌출은 가장 큰 값)
export function mergeFeatures(b: Brief, register: RegItem[], ids: string[], source = '부품 합치기') {
  const list = b.features.filter((f) => ids.includes(f.id));
  if (list.length < 2) return { ok: false, error: '합칠 부품을 2개 이상 고르세요.' } as const;
  const face = list[0].face;
  if (list.some((f) => f.face !== face)) return { ok: false, error: '같은 면에 있는 부품끼리만 합칠 수 있습니다.' } as const;
  const d = FACE_DEF[face];
  const lo = (ax: Axis) => Math.min(...list.map((f) => f[ax] - half(f, ax)));
  const hi = (ax: Axis) => Math.max(...list.map((f) => f[ax] + half(f, ax)));
  const first = list[0];
  const merged: Feature = { ...first, kind: 'rect', d: 0, r: 0, edge: 0, nu: 1, nv: 1, pu: 0, pv: 0, w: r2(hi(d.u) - lo(d.u)), h: r2(hi(d.v) - lo(d.v)), protrude: r2(list.reduce((m, f) => (Math.abs(f.protrude) > Math.abs(m) ? f.protrude : m), 0)), note: list.map((f) => f.note).filter(Boolean).join(' / ').slice(0, 300) };
  merged[d.u] = r2((lo(d.u) + hi(d.u)) / 2); merged[d.v] = r2((lo(d.v) + hi(d.v)) / 2);
  const gone = new Set(list.slice(1).map((f) => f.id));
  const nb: Brief = JSON.parse(JSON.stringify(b));
  nb.features = nb.features.filter((f) => !gone.has(f.id)).map((f) => (f.id === first.id ? merged : f));
  nb.groups = cleanGroups(nb.groups.map((g) => ({ ...g, members: g.members.filter((m) => !gone.has(m)) })), new Set(nb.features.map((f) => f.id)));
  const formula = `${list.map((f) => f.name).join(' + ')} 범위`;
  const reg = register.filter((r) => !gone.has(r.key.split('.')[0]) && !r.key.startsWith(`${first.id}.`));
  for (const key of requiredKeys(nb).filter((k) => k.startsWith(`${first.id}.`))) {
    const k = key.split('.')[1] as keyof Feature;
    reg.push({ key, label: keyLabel(nb, key), value: merged[k] as number, status: 'derived', source, formula });
  }
  return { ok: true, brief: nb, register: reg } as const;
}

// 네모 부품 하나 → 같은 크기 두 개 (along 'u' = 면의 첫 축 방향으로 반씩, 'v' = 둘째 축)
export function splitFeature(b: Brief, register: RegItem[], id: string, along: 'u' | 'v', source = '부품 나누기') {
  const f = b.features.find((x) => x.id === id);
  if (!f) return { ok: false, error: '부품을 찾을 수 없습니다.' } as const;
  if (f.kind !== 'rect') return { ok: false, error: '둥근 부품은 둘로 나눌 수 없습니다. 네모 부품만 나눌 수 있습니다.' } as const;
  if (copiesOf(f) > 1) return { ok: false, error: '배열한 부품은 나눌 수 없습니다. 개수를 1로 바꾼 뒤 나누세요.' } as const;
  if (b.features.length >= MAX_FEATURES) return { ok: false, error: `부품은 ${MAX_FEATURES}개까지입니다.` } as const;
  const d = FACE_DEF[f.face];
  const ax = along === 'u' ? d.u : d.v;
  const sizeKey = along === 'u' ? 'w' : 'h';
  const half2 = r2(f[sizeKey] / 2);
  if (!(half2 > 0)) return { ok: false, error: '크기가 없는 부품입니다.' } as const;
  let nid = `${f.id}_2`;
  while (b.features.some((x) => x.id === nid)) nid = `${nid}_`;
  const a: Feature = { ...f, name: `${f.name} 1`.slice(0, 60), [sizeKey]: half2, [ax]: r2(f[ax] - half2 / 2), r: Math.min(f.r, half2 / 2), edge: Math.min(f.edge, half2 / 2) };
  const c: Feature = { ...f, id: nid, name: `${f.name} 2`.slice(0, 60), [sizeKey]: half2, [ax]: r2(f[ax] + half2 / 2), r: Math.min(f.r, half2 / 2), edge: Math.min(f.edge, half2 / 2) };
  const nb: Brief = JSON.parse(JSON.stringify(b));
  const i = nb.features.findIndex((x) => x.id === id);
  nb.features.splice(i, 1, a, c);
  const g = nb.groups.find((x) => x.members.includes(id));
  if (g) g.members.push(nid);
  const formula = `${f.name} ${sizeKey === 'w' ? '가로' : '세로'} ${f[sizeKey]} ÷ 2`;
  const reg = register.filter((r) => !r.key.startsWith(`${id}.`) && !r.key.startsWith(`${nid}.`));
  for (const key of requiredKeys(nb).filter((k) => k.startsWith(`${id}.`) || k.startsWith(`${nid}.`))) {
    const [fid, k] = key.split('.');
    const src = fid === id ? a : c;
    const old = register.find((r) => r.key === `${id}.${k}`);
    const changed = k === sizeKey || k === ax;
    reg.push({ key, label: keyLabel(nb, key), value: (src as any)[k], status: changed || fid !== id ? 'derived' : old?.status || 'derived', source: changed || fid !== id ? source : old?.source || source, formula: changed ? formula : fid !== id ? `${f.name} 와 같음` : old?.formula || '' });
  }
  return { ok: true, brief: nb, register: reg } as const;
}

// 묶음 끌기: 같은 면 부품끼리면 모두 같은 거리만큼 (가장 먼저 면 끝에 닿는 부품 기준으로 멈춤). 다른 면이 섞이면 끌 수 없음
export function moveGroup(b: Brief, members: Feature[], delta: Partial<Record<Axis, number>>, step = 0.5) {
  if (!members.length || members.some((f) => f.face !== members[0].face)) return [];
  const d = FACE_DEF[members[0].face];
  const changes: { key: string; value: number }[] = [];
  const allowed: Partial<Record<Axis, number>> = {};
  for (const ax of [d.u, d.v]) {
    let lo = -Infinity, hi = Infinity;
    for (const f of members) { const [a, c] = featureRange(b, f, ax); lo = Math.max(lo, a - f[ax]); hi = Math.min(hi, c - f[ax]); }
    const want = Math.round((delta[ax] || 0) / step) * step;
    allowed[ax] = lo > hi ? 0 : Math.min(hi, Math.max(lo, want));
  }
  for (const f of members) for (const ax of [d.u, d.v]) changes.push({ key: `${f.id}.${ax}`, value: r2(f[ax] + (allowed[ax] || 0)) });
  return changes;
}
// 뷰 안 끌기(du, dv) → 3D 축 변화 (뷰에 보이는 두 축만)
export function viewDelta(b: Brief, view: string, du: number, dv: number) {
  const va = viewAxes(b)[view];
  return { [va.uAxis]: du * va.su, [va.vAxis]: dv * va.sv } as Partial<Record<Axis, number>>;
}
// 3D 분해: 부품이 상판·하판 중 어디에 붙었는지 (나누지 않았으면 'body')
export function shellOf(b: Brief, f: Feature): 'upper' | 'lower' | 'body' {
  if (!(b.split_z > 0)) return 'body';
  if (f.face === 'top') return 'upper';
  if (f.face === 'bottom') return 'lower';
  return f.z >= b.split_z ? 'upper' : 'lower';
}

// ── 화면에서 부품 추가 · 복제 · 대칭 · 삭제 · 맞춤 · 크기 조절 ──
// 추가할 때 크기는 '화면 기본값' — 치수표에 '계산'으로 남아 사람이 확인·수정한다 (고객이 준 치수인 척하지 않는다)
export const PART_PRESETS: Record<string, { label: string; face: Face; part: Partial<Feature> }> = {
  button: { label: '버튼', face: 'top', part: { type: 'button', kind: 'round', d: 10, protrude: 1.5, edge: 0.5 } },
  touch: { label: '터치 버튼', face: 'top', part: { type: 'touch', kind: 'round', d: 12, protrude: 0 } },
  led: { label: 'LED', face: 'front', part: { type: 'led', kind: 'round', d: 3, protrude: 0.5 } },
  usbc: { label: 'USB-C', face: 'back', part: { type: 'port', kind: 'rect', w: 9, h: 3.2, r: 1.6, protrude: -6 } },
  dc: { label: 'DC 잭', face: 'back', part: { type: 'port', kind: 'round', d: 6, protrude: -8 } },
  window: { label: '화면·창', face: 'front', part: { type: 'window', kind: 'rect', w: 36, h: 18, r: 2, protrude: 0 } },
  speaker: { label: '스피커 구멍', face: 'front', part: { type: 'hole', kind: 'round', d: 1.6, protrude: -2, nu: 6, nv: 4, pu: 3.2, pv: 3.2 } },
  vent: { label: '통풍구', face: 'back', part: { type: 'hole', kind: 'rect', w: 16, h: 1.6, r: 0.8, protrude: -2, nv: 4, pv: 3.6 } },
  screw: { label: '나사 구멍', face: 'bottom', part: { type: 'hole', kind: 'round', d: 3, protrude: -6 } },
  foot: { label: '고무발 4개', face: 'bottom', part: { type: 'foot', kind: 'round', d: 8, protrude: 1.5, edge: 0.5, nu: 2, nv: 2 } },
  mark: { label: '로고', face: 'front', part: { type: 'mark', kind: 'rect', w: 24, h: 7, protrude: 0 } },
  slot: { label: '홈', face: 'top', part: { type: 'other', kind: 'rect', w: 24, h: 8, r: 2, protrude: -1.5 } },
};
const cloneBrief = (b: Brief): Brief => JSON.parse(JSON.stringify(b));
const newId = (b: Brief, stem: string) => { const base = stem.replace(/\d+$/, '') || 'part'; let n = 1; while (b.features.some((f) => f.id === `${base}${n}`)) n++; return `${base}${n}`; };
const newName = (b: Brief, name: string) => { if (!b.features.some((f) => f.name === name)) return name; const base = name.replace(/\s*\d+$/, ''); let n = 2; while (b.features.some((f) => f.name === `${base} ${n}`)) n++; return `${base} ${n}`.slice(0, 60); };
const clampOn = (b: Brief, f: Feature) => { const d = FACE_DEF[f.face]; for (const ax of [d.u, d.v]) { const [lo, hi] = featureRange(b, f, ax); f[ax] = r2(Math.min(hi, Math.max(lo, f[ax]))); } return Object.assign(f, keepInDisk(b, f)); };

// 새 부품 하나의 값 (놓을 자리 미리보기에도 쓴다). 면보다 크면 비율대로 줄인다
export function presetPart(b: Brief, preset: string, face?: Face, at?: Partial<Record<Axis, number>>, step = 0.5): Feature | null {
  const p = PART_PRESETS[preset]; if (!p) return null;
  const fc = face || p.face; const d = FACE_DEF[fc];
  const f = cleanFeature({ ...p.part, id: newId(b, preset), name: newName(b, p.label), face: fc }, b.features.length);
  const mid = (ax: Axis) => { const [lo, hi] = flatRange(b, fc, ax); return { c: (lo + hi) / 2, len: Math.max(0, hi - lo) }; };
  if (b.shape === 'cylinder' && d.n !== 'z') f.nu = 1;
  if (preset === 'foot') { // 고무발은 네 모서리로 벌린다
    const k = b.shape === 'cylinder' ? 0.55 : 0.75;
    f.pu = r2(mid(d.u).len * k); f.pv = r2(mid(d.v).len * k);
    if (f.nu > 1 && f.pu <= f.d + 1) f.nu = 1;
    if (f.pv <= f.d + 1) f.nv = 1;
  }
  const k = Math.min(1, ...[d.u, d.v].map((ax) => { const need = half(f, ax) * 2; return need > 0 ? (mid(ax).len * 0.9) / need : 1; }));
  const shrink = (m: number) => { for (const q of ['d', 'w', 'h', 'r', 'pu', 'pv'] as const) f[q] = Math.floor(f[q] * m * 100) / 100; };
  if (b.shape === 'cylinder' && d.n === 'z') { f.x = b.width / 2; f.y = b.width / 2; for (let i = 0; i < 40 && diskOver(b, f) > 0; i++) shrink(0.9); }
  else if (k < 1) shrink(k);
  if (f.protrude < 0) f.protrude = r2(-Math.min(-f.protrude, sizeOf(b)[d.n] * 0.6));
  f.edge = Math.min(f.edge, (f.kind === 'round' ? f.d : Math.min(f.w, f.h)) / 2);
  for (const ax of [d.u, d.v]) f[ax] = at?.[ax] != null ? Math.round((at[ax] as number) / step) * step : r2(mid(ax).c);
  return clampOn(b, f);
}
type PartsOut = { ok: true; brief: Brief; register: RegItem[]; ids: string[] } | { ok: false; error: string };
const addFeatures = (b: Brief, register: RegItem[], list: Feature[], source: string): PartsOut => {
  if (b.features.length + list.length > MAX_FEATURES) return { ok: false, error: `부품은 ${MAX_FEATURES}개까지입니다. 같은 부품 여러 개는 배열(가로·세로 개수)로 만드세요.` };
  const nb = cloneBrief(b); nb.features.push(...list);
  const ids = list.map((f) => f.id);
  return { ok: true, brief: nb, register: fillRegister(nb, register.filter((r) => !ids.includes(r.key.split('.')[0])), source, ids), ids };
};
export function addPart(b: Brief, register: RegItem[], preset: string, face?: Face, at?: Partial<Record<Axis, number>>, step = 0.5): PartsOut {
  const f = presetPart(b, preset, face, at, step);
  return f ? addFeatures(b, register, [f], '화면 기본값 (확인 필요)') : { ok: false, error: '모르는 부품입니다.' };
}
// 복제: 바로 옆에 놓는다 (면 끝이면 반대쪽, 그래도 안 되면 다른 축). 여러 개면 모두 같은 거리만큼
export function duplicateFeatures(b: Brief, register: RegItem[], ids: string[]): PartsOut {
  const src = b.features.filter((f) => ids.includes(f.id)); if (!src.length) return { ok: false, error: '복제할 부품을 고르세요.' };
  const shift: Partial<Record<Face, Partial<Record<Axis, number>>>> = {};
  for (const face of new Set(src.map((f) => f.face))) {
    const list = src.filter((f) => f.face === face), d = FACE_DEF[face];
    const tryAx = (ax: Axis) => {
      const span = Math.max(...list.map((f) => f[ax] + half(f, ax))) - Math.min(...list.map((f) => f[ax] - half(f, ax))); const step = Math.ceil((span + 2) * 2) / 2;
      for (const s of [step, -step]) if (list.every((f) => { const [lo, hi] = featureRange(b, f, ax); return f[ax] + s >= lo - TOL && f[ax] + s <= hi + TOL; })) return { [ax]: s };
      return null;
    };
    shift[face] = tryAx(d.u) || tryAx(d.v) || { [d.u]: 2, [d.v]: 2 };
  }
  const tmp = cloneBrief(b); const out: Feature[] = [];
  for (const f of src) {
    const c = { ...f, id: newId(tmp, f.id), name: newName(tmp, f.name) }; const s = shift[f.face] || {};
    for (const ax of ['x', 'y', 'z'] as const) c[ax] = r2(c[ax] + (s[ax] || 0));
    clampOn(b, c); tmp.features.push(c); out.push(c);
  }
  return addFeatures(b, register, out, `${src.map((f) => f.name).join(', ')} 복제`.slice(0, 200));
}
// 대칭 복사: 'x' = 좌우, 'y' = 앞뒤 (몸통 한가운데 기준). 옆면 부품은 맞은편 면으로 간다
export function mirrorFeatures(b: Brief, register: RegItem[], ids: string[], axis: 'x' | 'y'): PartsOut {
  const src = b.features.filter((f) => ids.includes(f.id)); if (!src.length) return { ok: false, error: '대칭으로 복사할 부품을 고르세요.' };
  const swap: Record<string, Face> = axis === 'x' ? { left: 'right', right: 'left' } : { front: 'back', back: 'front' };
  const size = sizeOf(b)[axis]; const tmp = cloneBrief(b); const out: Feature[] = [];
  for (const f of src) {
    const c = { ...f, id: newId(tmp, f.id), name: newName(tmp, f.name), face: swap[f.face] || f.face };
    if (FACE_DEF[f.face].n !== axis) { if (Math.abs(f[axis] * 2 - size) < TOL) continue; c[axis] = r2(size - f[axis]); } // 한가운데 부품은 자기 자신이라 만들지 않는다
    tmp.features.push(c); out.push(c);
  }
  return out.length ? addFeatures(b, register, out, `${src.map((f) => f.name).join(', ')} ${axis === 'x' ? '좌우' : '앞뒤'} 대칭`.slice(0, 200)) : { ok: false, error: '한가운데 있는 부품이라 대칭 복사할 자리가 같습니다.' };
}
export function removeFeatures(b: Brief, register: RegItem[], ids: string[]) {
  const nb = cloneBrief(b); nb.features = nb.features.filter((f) => !ids.includes(f.id));
  nb.groups = cleanGroups(nb.groups.map((g) => ({ ...g, members: g.members.filter((m) => !ids.includes(m)) })), new Set(nb.features.map((f) => f.id)));
  return { brief: nb, register: register.filter((r) => !ids.includes(r.key.split('.')[0])) };
}
// 맞춤: 하나면 면 한가운데로, 여러 개면 첫 부품 줄에 맞춤 · spread = 양 끝은 두고 같은 간격으로
export function alignFeatures(b: Brief, ids: string[], along: 'u' | 'v', spread = false) {
  const list = ids.map((id) => b.features.find((f) => f.id === id)).filter(Boolean) as Feature[];
  if (!list.length || list.some((f) => f.face !== list[0].face)) return [];
  const ax = FACE_DEF[list[0].face][along];
  const put = (f: Feature, v: number) => { const [lo, hi] = featureRange(b, f, ax); return { key: `${f.id}.${ax}`, value: r2(Math.min(hi, Math.max(lo, v))) }; };
  if (spread) { const s = [...list].sort((p, q) => p[ax] - q[ax]); const a = s[0][ax], z = s[s.length - 1][ax]; return s.length < 3 ? [] : s.map((f, i) => put(f, a + ((z - a) * i) / (s.length - 1))); }
  if (list.length === 1) { const [lo, hi] = flatRange(b, list[0].face, ax); return [put(list[0], (lo + hi) / 2)]; }
  return list.map((f) => put(f, list[0][ax]));
}
// 끄는 중 자석: 면 한가운데나 같은 면 다른 부품의 중심에 가까우면 붙는다. guides = 붙은 축과 좌표
export function snapMove(b: Brief, f: Feature, changes: { key: string; value: number }[], tol: number) {
  const guides: { axis: Axis; at: number }[] = []; const size = sizeOf(b);
  const out = changes.map((c) => {
    const ax = c.key.split('.')[1] as Axis; const [lo, hi] = featureRange(b, f, ax);
    const near = [size[ax] / 2, ...b.features.filter((o) => o.id !== f.id && o.face === f.face).map((o) => o[ax])].map(r2).filter((v) => v >= lo && v <= hi).sort((p, q) => Math.abs(p - c.value) - Math.abs(q - c.value))[0];
    if (near == null || lo >= hi || Math.abs(near - c.value) > tol) return c;
    guides.push({ axis: ax, at: near }); return { ...c, value: near };
  });
  if (diskOver(b, { ...f, ...Object.fromEntries(out.map((c) => [c.key.split('.')[1], c.value])) }) > TOL) return { changes, guides: [] };
  return { changes: out, guides };
}
// 크기 손잡이: 중심은 그대로 두고 크기·돌출을 바꾼다. 면 밖으로 나가지 않게 하고, 모서리 R·끝 둥글림은 맞게 줄인다
export function resizeFeature(b: Brief, f: Feature, field: 'd' | 'w' | 'h' | 'protrude', value: number, step = 0.5) {
  const d = FACE_DEF[f.face]; const next = { ...f }; let v = Math.round(value / step) * step;
  if (field === 'protrude') v = Math.max(-sizeOf(b)[d.n] * 0.95, v);
  else {
    const room = (ax: Axis) => { const [lo, hi] = flatRange(b, f.face, ax); return Math.min(f[ax] - lo, hi - f[ax]) * 2 - (half(f, ax) - unitHalf(f, ax)) * 2; };
    v = Math.max(0.5, Math.min(v, ...(field === 'd' ? [room(d.u), room(d.v)] : [room(field === 'w' ? d.u : d.v)])));
  }
  next[field] = r2(v);
  while (field !== 'protrude' && next[field] > step && diskOver(b, next) > TOL) next[field] = r2(next[field] - step);
  const short = next.kind === 'round' ? next.d : Math.min(next.w, next.h);
  next.r = r2(Math.min(next.r, short / 2)); next.edge = r2(Math.min(next.edge, short / 2, Math.max(0, next.protrude)));
  return ([field, 'r', 'edge'] as const).filter((k) => next[k] !== f[k]).map((k) => ({ key: `${f.id}.${k}`, value: next[k] }));
}
