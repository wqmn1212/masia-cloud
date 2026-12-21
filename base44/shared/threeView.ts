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
export type Feature = { id: string; name: string; type: PartType; note: string; face: Face; kind: 'round' | 'rect'; x: number; y: number; z: number; d: number; w: number; h: number; protrude: number };
// 묶음: 여러 부품을 한 덩어리로 (함께 움직이고 함께 분해된다). 도면 선에는 영향 없음
export type Group = { id: string; name: string; members: string[] };
// split_z: 상판·하판을 나누는 높이 (0 = 통짜) · wall: 케이스 벽 두께 (0 = 속이 꽉 찬 몸통, 3D·단면에만 보임)
export type Brief = { title: string; shape: 'box' | 'cylinder'; width: number; depth: number; height: number; corner_r: number; split_z: number; wall: number; projection: 'third' | 'first'; features: Feature[]; groups: Group[] };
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
const half = (f: Feature, axis: Axis) => (f.kind === 'round' ? f.d / 2 : axis === FACE_DEF[f.face].u ? f.w / 2 : f.h / 2);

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
export function cleanFeature(f: any, i: number): Feature {
  const face = (FACES as readonly string[]).includes(f?.face) ? f.face : 'top';
  return {
    id: str(f?.id, 30).replace(/[^\w-]/g, '') || `f${i + 1}`, name: str(f?.name, 60) || `부품 ${i + 1}`,
    type: (PART_TYPES as readonly string[]).includes(f?.type) ? f.type : 'other', note: str(f?.note, 300), face,
    kind: f?.kind === 'rect' ? 'rect' : 'round',
    x: numOr(f?.x), y: numOr(f?.y), z: numOr(f?.z), d: numOr(f?.d), w: numOr(f?.w), h: numOr(f?.h), protrude: numOr(f?.protrude),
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

// 형상에 꼭 필요한 값 목록 (치수표 키)
export function requiredKeys(b: Brief) {
  const keys = ['width', 'height'];
  if (b.shape === 'box') keys.push('depth', 'corner_r');
  if (b.split_z > 0) keys.push('split_z');
  if (b.wall > 0) keys.push('wall');
  for (const f of b.features) {
    const d = FACE_DEF[f.face];
    keys.push(`${f.id}.${d.u}`, `${f.id}.${d.v}`, `${f.id}.protrude`, ...(f.kind === 'round' ? [`${f.id}.d`] : [`${f.id}.w`, `${f.id}.h`]));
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
  const size = sizeOf(b);
  for (const f of b.features) {
    const d = FACE_DEF[f.face];
    const tag = `${f.name}(${FACE_LABEL[f.face]})`;
    if (f.kind === 'round' && !(f.d > 0)) errors.push(`${tag}: 지름이 없습니다`);
    if (f.kind === 'rect' && !(f.w > 0 && f.h > 0)) errors.push(`${tag}: 가로·세로가 없습니다`);
    if (Math.abs(f.protrude) > MAX_DIM) errors.push(`${tag}: 돌출·깊이가 너무 큽니다`);
    if (f.protrude < 0 && -f.protrude >= size[d.n]) errors.push(`${tag}: 파인 깊이가 제품 두께 이상입니다`);
    // 면 안에 들어오는지 (둥근 모서리·원통이면 평평한 구간 안)
    for (const ax of [d.u, d.v]) {
      const c = f[ax], h = half(f, ax);
      let lo = 0, hi = size[ax];
      if (b.shape === 'box' && b.corner_r > 0 && ax !== 'z' && d.n !== 'z') { lo = b.corner_r; hi = size[ax] - b.corner_r; }
      if (c - h < lo - TOL || c + h > hi + TOL) errors.push(`${tag}: ${ax.toUpperCase()} ${c}±${h} 가 면 범위 ${lo}~${hi} 밖입니다`);
    }
    if (b.shape === 'cylinder') {
      if (d.n === 'z') {
        const rr = Math.hypot(f.x - b.width / 2, f.y - b.width / 2) + (f.kind === 'round' ? f.d / 2 : Math.hypot(f.w, f.h) / 2);
        if (rr > b.width / 2 + TOL) errors.push(`${tag}: 원 밖으로 나갑니다`);
      } else if (Math.abs(f[d.u] - b.width / 2) > TOL) errors.push(`${tag}: 원통 옆면 부품은 ${FACE_LABEL[f.face]} 한가운데(${d.u.toUpperCase()}=${b.width / 2})에만 둘 수 있습니다`);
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

  // 몸통
  if (b.shape === 'box') {
    rect('FRONT', 'body', 'OUTL', 0, 0, W, H);
    rect('SIDE', 'body', 'OUTL', 0, 0, D, H);
    if (R > 0) {
      L('TOP', 'body', 'OUTL', [R, 0], [W - R, 0]); L('TOP', 'body', 'OUTL', [W, R], [W, D - R]);
      L('TOP', 'body', 'OUTL', [W - R, D], [R, D]); L('TOP', 'body', 'OUTL', [0, D - R], [0, R]);
      for (const [cu, cv, a] of [[R, R, 180], [W - R, R, 270], [W - R, D - R, 0], [R, D - R, 90]]) rows.push({ t: 'A', layer: 'OUTL', view: 'TOP', tag: 'body', p: [r2(cu), r2(cv), r2(R), a, a + 90] });
      for (const u of [R, W - R]) L('FRONT', 'tan', 'OUTL', [u, 0], [u, H]);
      for (const u of [R, D - R]) L('SIDE', 'tan', 'OUTL', [u, 0], [u, H]);
    } else rect('TOP', 'body', 'OUTL', 0, 0, W, D);
  } else {
    rect('FRONT', 'body', 'OUTL', 0, 0, W, H);
    rect('SIDE', 'body', 'OUTL', 0, 0, D, H);
    rows.push({ t: 'C', layer: 'OUTL', view: 'TOP', tag: 'body', p: [r2(W / 2), r2(D / 2), r2(W / 2)] });
    cross('TOP', 'axis', W / 2, D / 2, W / 2);
    L('FRONT', 'axis', 'CENT', [W / 2, -5], [W / 2, H + 5]);
    L('SIDE', 'axis', 'CENT', [D / 2, -5], [D / 2, H + 5]);
  }

  // 상판·하판 나누는 선 (정면도·측면도에 보이는 맞물림 선)
  if (b.split_z > 0 && b.split_z < H) { L('FRONT', 'split', 'OUTL', [0, b.split_z], [W, b.split_z]); L('SIDE', 'split', 'OUTL', [0, b.split_z], [D, b.split_z]); }

  // 부품
  for (const f of b.features) {
    const fd = FACE_DEF[f.face];
    const S = surfaceAt(b, f.face);
    const centre: Record<Axis, number> = { x: f.x, y: f.y, z: f.z };
    centre[fd.n] = S;
    for (const [name, v] of Object.entries(V)) {
      if (fd.n === v.axis) {
        // 정면으로 보이는 면 (또는 반대쪽 면 → 숨은선)
        const layer = f.face === v.hidden ? 'HIDN' : 'OUTL';
        const [cu, cv] = v.map(centre);
        if (f.kind === 'round') {
          rows.push({ t: 'C', layer, view: name, tag: f.id, p: [r2(cu), r2(cv), r2(f.d / 2)] });
          if (layer === 'OUTL') cross(name, `${f.id}#cl`, cu, cv, f.d / 2);
        } else {
          const p0 = { ...centre }, p1 = { ...centre };
          p0[fd.u] -= f.w / 2; p0[fd.v] -= f.h / 2; p1[fd.u] += f.w / 2; p1[fd.v] += f.h / 2;
          const [a0, b0] = v.map(p0), [a1, b1] = v.map(p1);
          rect(name, f.id, layer, Math.min(a0, a1), Math.min(b0, b1), Math.max(a0, a1), Math.max(b0, b1));
        }
      } else if (f.protrude !== 0) {
        // 옆에서 보이는 면: 돌출은 외형선, 파인 곳은 숨은선
        const inPlane = fd.u === v.axis ? fd.v : fd.u;
        const h = half(f, inPlane);
        const q = (s: number, along: number) => { const p = { ...centre }; p[inPlane] = centre[inPlane] + s * h; p[fd.n] = S + fd.out * along; return v.map(p); };
        const layer = f.protrude > 0 ? 'OUTL' : 'HIDN';
        const a = q(-1, 0), bb = q(-1, f.protrude), c = q(1, f.protrude), d = q(1, 0);
        L(name, f.id, layer, a, bb); L(name, f.id, layer, bb, c); L(name, f.id, layer, c, d);
      }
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
      if (!of(view, (r) => r.t === 'L' && r.layer === 'OUTL' && near(r.p[0], u) && near(r.p[2], u) && near(Math.min(r.p[1], r.p[3]), 0) && near(Math.max(r.p[1], r.p[3]), b.height)).length) bad5.push(`${VIEW_LABEL[view]} ${r2(u)} 위치 접선 없음`);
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
    const m: Record<string, string> = { shape: x.shape, width: String(x.width), depth: String(x.depth), height: String(x.height), corner_r: String(x.corner_r), split_z: String(x.split_z || 0), wall: String(x.wall || 0), projection: x.projection };
    for (const f of x.features) for (const k of ['name', 'type', 'note', 'face', 'kind', 'x', 'y', 'z', 'd', 'w', 'h', 'protrude'] as const) m[`${f.id}.${k}`] = String(f[k]);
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
    features: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, name: { type: 'string' }, type: { type: 'string', enum: [...PART_TYPES] }, note: { type: 'string' },
      face: { type: 'string', enum: [...FACES] }, kind: { type: 'string', enum: ['round', 'rect'] },
      x: num, y: num, z: num, d: num, w: num, h: num, protrude: num,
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
unsupported: if the request needs something we cannot draw yet (free-form curves, slopes, chamfers, internal parts, dimensions lines, text, sections, more than ${MAX_FEATURES} features), describe briefly in Korean; else "". Electronics behaviour (LED colours, timers, modes) is not drawn but IS kept in the part note — do not list it as unsupported.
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
  }
  const brief = cleanBrief(src);
  const register = cleanRegister(ai?.register);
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

const AXIS_LABEL: Record<string, string> = { x: 'X 위치', y: 'Y 위치', z: 'Z 위치', d: '지름', w: '가로', h: '세로', protrude: '돌출(+)/깊이(−)' };
export function keyLabel(b: Brief, key: string) {
  const base: Record<string, string> = { width: b.shape === 'cylinder' ? '지름' : '폭', depth: '깊이', height: '높이', corner_r: '모서리 R', split_z: '상·하판 나누는 높이', wall: '벽 두께' };
  if (base[key]) return base[key];
  const [id, k] = key.split('.');
  const f = b.features.find((x) => x.id === id);
  return `${f?.name || id} ${AXIS_LABEL[k] || k}`;
}

// 사람이 표에서 값을 고치면: brief 값과 치수표를 함께 바꾸고 '직접 입력'으로 남긴다
export function setValue(b: Brief, register: RegItem[], key: string, value: number, label = '', source = '직접 입력') {
  const nb: Brief = JSON.parse(JSON.stringify(b));
  const v = r2(value);
  if (['width', 'depth', 'height', 'corner_r', 'split_z', 'wall'].includes(key)) (nb as any)[key] = Math.max(key === 'corner_r' || key === 'split_z' || key === 'wall' ? 0 : -Infinity, v);
  else { const [id, k] = key.split('.'); const f = nb.features.find((x) => x.id === id); if (f && ['x', 'y', 'z', 'd', 'w', 'h', 'protrude'].includes(k)) (f as any)[k] = v; }
  if (nb.shape === 'cylinder') nb.depth = nb.width;
  const reg = register.filter((r) => r.key !== key);
  const old = register.find((r) => r.key === key);
  reg.push({ key, label: old?.label || label || keyLabel(nb, key), value: v, status: 'supplied', source, formula: '' });
  return { brief: nb, register: reg };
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
  const size = sizeOf(b);
  if (b.shape === 'cylinder' && d.n !== 'z' && ax === d.u) return [r2(b.width / 2), r2(b.width / 2)];
  let lo = 0, hi = size[ax];
  if (b.shape === 'box' && b.corner_r > 0 && ax !== 'z' && d.n !== 'z') { lo = b.corner_r; hi = size[ax] - b.corner_r; }
  const h = half(f, ax);
  return lo + h <= hi - h ? [r2(lo + h), r2(hi - h)] : [r2((lo + hi) / 2), r2((lo + hi) / 2)];
}

// 도면에서 고른 것(태그)의 치수표 키: 'body' = 몸통, 그 밖에는 부품 ID
export function editKeys(b: Brief, tag: string): string[] {
  if (tag === 'body') return b.shape === 'box' ? ['width', 'depth', 'height', 'corner_r', 'split_z', 'wall'] : ['width', 'height', 'split_z', 'wall'];
  const f = b.features.find((x) => x.id === tag);
  if (!f) return [];
  const d = FACE_DEF[f.face];
  return [`${f.id}.${d.u}`, `${f.id}.${d.v}`, ...(f.kind === 'round' ? [`${f.id}.d`] : [`${f.id}.w`, `${f.id}.h`]), `${f.id}.protrude`];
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
  return [d.u, d.v].map((ax) => {
    const [lo, hi] = featureRange(b, start, ax);
    const snapped = Math.round((start[ax] + (delta[ax] || 0)) / step) * step;
    return { key: `${start.id}.${ax}`, value: r2(Math.min(hi, Math.max(lo, snapped))) };
  });
}

// ── 부품 이름·종류·기능 바꾸기 (치수표 이름표도 같이) ──
export function setFeatureMeta(b: Brief, register: RegItem[], id: string, patch: { name?: string; type?: string; note?: string }, source = '직접 입력') {
  let nb: Brief = JSON.parse(JSON.stringify(b));
  let reg = register.map((r) => ({ ...r }));
  const f = nb.features.find((x) => x.id === id);
  if (!f) return { brief: b, register };
  const was = { ...f };
  if (patch.name != null && str(patch.name, 60)) f.name = str(patch.name, 60);
  if (patch.type != null && (PART_TYPES as readonly string[]).includes(patch.type)) f.type = patch.type as PartType;
  if (patch.note != null) f.note = str(patch.note, 300);
  // 이름이 바뀌면 치수표 이름표도 새 이름으로
  if (f.name !== was.name) reg = reg.map((r) => (r.key.startsWith(`${id}.`) && (!r.label || r.label.startsWith(was.name)) ? { ...r, label: keyLabel(nb, r.key) } : r));
  // 물리 버튼 → 터치 버튼: 솟은 높이는 의미가 없어 면과 같은 높이(0)로
  if (f.type === 'touch' && was.type !== 'touch' && f.protrude > 0) ({ brief: nb, register: reg } = setValue(nb, reg, `${id}.protrude`, 0, '', '부품 종류 변경 · 터치 버튼은 면과 같은 높이'));
  return { brief: nb, register: reg };
}

// ── 변경 기록: 두 상태의 차이를 사람이 읽을 수 있게 ──
const FIELD_LABEL: Record<string, string> = { name: '이름', type: '종류', note: '기능', face: '면', kind: '모양' };
const SETTING_LABEL: Record<string, string> = { shape: '몸통 모양', projection: '투상법', title: '도면 이름' };
const showVal = (k: string, v: any) => (v == null ? '' : k.endsWith('.type') ? PART_TYPE_LABEL[v] || v : k.endsWith('.face') ? FACE_LABEL[v] || v : k === 'projection' ? (v === 'first' ? '1각법' : '3각법') : k === 'shape' ? (v === 'cylinder' ? '원통' : '사각') : String(v));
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
  const merged: Feature = { ...first, kind: 'rect', d: 0, w: r2(hi(d.u) - lo(d.u)), h: r2(hi(d.v) - lo(d.v)), protrude: r2(list.reduce((m, f) => (Math.abs(f.protrude) > Math.abs(m) ? f.protrude : m), 0)), note: list.map((f) => f.note).filter(Boolean).join(' / ').slice(0, 300) };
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
  if (b.features.length >= MAX_FEATURES) return { ok: false, error: `부품은 ${MAX_FEATURES}개까지입니다.` } as const;
  const d = FACE_DEF[f.face];
  const ax = along === 'u' ? d.u : d.v;
  const sizeKey = along === 'u' ? 'w' : 'h';
  const half2 = r2(f[sizeKey] / 2);
  if (!(half2 > 0)) return { ok: false, error: '크기가 없는 부품입니다.' } as const;
  let nid = `${f.id}_2`;
  while (b.features.some((x) => x.id === nid)) nid = `${nid}_`;
  const a: Feature = { ...f, name: `${f.name} 1`.slice(0, 60), [sizeKey]: half2, [ax]: r2(f[ax] - half2 / 2) };
  const c: Feature = { ...f, id: nid, name: `${f.name} 2`.slice(0, 60), [sizeKey]: half2, [ax]: r2(f[ax] + half2 / 2) };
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
