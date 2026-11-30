// 표준 부품 라이브러리: 나사·인서트·너트·자석·베어링·USB-C·택트 스위치·LED·전지 (단순화한 외형, 단위 mm)
// 화면(목록·이름)과 워커(솔리드)가 같이 쓴다. 솔리드는 R(replicad)을 받아서 만든다 → 화면 번들에 CAD 엔진이 끌려오지 않는다.
//
// 놓는 법: 부품의 "끼우는 방향"이 dir 이다. 로컬 좌표에서 원점은 부품이 닿는 면(나사는 머리 밑면), 몸통은 −Z 로 뻗는다.
//   dir '-z' (기본) = 위에서 아래로 끼운다. at 은 닿는 면 위의 점.
// mold_design.std = [{ id, std, name?, at: [[x,y,z], ...], dir }]  — 템플릿 설계와 형상 프로그램 모두에 붙는다.

const steel = { material: '강철', color: '#8C8F93' };
const SCREW = (d, l, head) => ({ group: '체결', ...steel, fastener: true, dims: `M${d}×${l}`, size: [head, head, l + head * 0.35],
  build: (R) => R.makeCylinder(head / 2, head * 0.35, [0, 0, 0], [0, 0, 1]).fuse(R.makeCylinder(d / 2, l, [0, 0, -l], [0, 0, 1])) });

export const STD_PARTS = {
  screw_m2x6: { label: 'M2×6 나사', ...SCREW(2, 6, 3.8) },
  screw_m2x8: { label: 'M2×8 나사', ...SCREW(2, 8, 3.8) },
  screw_m2_6x8: { label: 'M2.6×8 태핑 나사 (플라스틱용)', ...SCREW(2.6, 8, 4.8) },
  screw_m3x6: { label: 'M3×6 나사', ...SCREW(3, 6, 5.5) },
  screw_m3x8: { label: 'M3×8 나사', ...SCREW(3, 8, 5.5) },
  screw_m3x10: { label: 'M3×10 나사', ...SCREW(3, 10, 5.5) },
  screw_m3x12: { label: 'M3×12 나사', ...SCREW(3, 12, 5.5) },
  insert_m3: { label: 'M3 열압입 인서트 (Ø4.6×5.7)', group: '체결', material: '황동', color: '#C9A64A', fastener: true, dims: 'Ø4.6×5.7', size: [4.6, 4.6, 5.7],
    build: (R) => R.makeCylinder(2.3, 5.7, [0, 0, -5.7], [0, 0, 1]).cut(R.makeCylinder(1.25, 5.9, [0, 0, -5.8], [0, 0, 1])) },
  nut_m3: { label: 'M3 너트', group: '체결', ...steel, fastener: true, dims: '5.5 AF × 2.4', size: [6.4, 5.5, 2.4],
    build: (R) => R.drawPolysides(3.18, 6).sketchOnPlane('XY', -2.4).extrude(2.4).cut(R.makeCylinder(1.5, 2.6, [0, 0, -2.5], [0, 0, 1])) },
  nut_m2: { label: 'M2 너트', group: '체결', ...steel, fastener: true, dims: '4 AF × 1.6', size: [4.6, 4, 1.6],
    build: (R) => R.drawPolysides(2.31, 6).sketchOnPlane('XY', -1.6).extrude(1.6).cut(R.makeCylinder(1, 1.8, [0, 0, -1.7], [0, 0, 1])) },
  magnet_d6x3: { label: '네오디뮴 자석 Ø6×3', group: '기구', material: '네오디뮴', color: '#B7BBC0', dims: 'Ø6×3', size: [6, 6, 3], build: (R) => R.makeCylinder(3, 3, [0, 0, -3], [0, 0, 1]) },
  magnet_d10x2: { label: '네오디뮴 자석 Ø10×2', group: '기구', material: '네오디뮴', color: '#B7BBC0', dims: 'Ø10×2', size: [10, 10, 2], build: (R) => R.makeCylinder(5, 2, [0, 0, -2], [0, 0, 1]) },
  bearing_608: { label: '베어링 608 (Ø22×7, 축 8)', group: '기구', ...steel, dims: 'Ø22×7 / 8', size: [22, 22, 7], build: (R) => R.makeCylinder(11, 7, [0, 0, -7], [0, 0, 1]).cut(R.makeCylinder(4, 7.2, [0, 0, -7.1], [0, 0, 1])) },
  bearing_625: { label: '베어링 625 (Ø16×5, 축 5)', group: '기구', ...steel, dims: 'Ø16×5 / 5', size: [16, 16, 5], build: (R) => R.makeCylinder(8, 5, [0, 0, -5], [0, 0, 1]).cut(R.makeCylinder(2.5, 5.2, [0, 0, -5.1], [0, 0, 1])) },
  usb_c: { label: 'USB-C 리셉터클 (8.94×3.26, 깊이 7.3)', group: '전자', ...steel, dims: '8.94×3.26×7.3', size: [8.94, 7.3, 3.26],
    // 입구가 원점, 몸통은 −Z (dir 을 단자가 열리는 방향의 반대로 준다)
    build: (R) => R.drawRoundedRectangle(8.94, 3.26, 1.5).sketchOnPlane('XY', -7.3).extrude(7.3) },
  tact_6x6: { label: '택트 스위치 6×6 (높이 5)', group: '전자', material: '부품', color: '#2E3238', dims: '6×6×5', size: [6, 6, 5],
    build: (R) => R.makeBox([-3, -3, -3.5], [3, 3, 0]).fuse(R.makeCylinder(1.75, 1.5, [0, 0, 0], [0, 0, 1])) },
  tact_12x12: { label: '택트 스위치 12×12 (높이 7.3)', group: '전자', material: '부품', color: '#2E3238', dims: '12×12×7.3', size: [12, 12, 7.3],
    build: (R) => R.makeBox([-6, -6, -4], [6, 6, 0]).fuse(R.makeCylinder(3.4, 3.3, [0, 0, 0], [0, 0, 1])) },
  led_5mm: { label: 'LED 5 mm', group: '전자', material: 'PC', color: '#F2D95C', dims: 'Ø5×8.6', size: [5.8, 5.8, 8.6],
    build: (R) => R.makeCylinder(2.9, 1, [0, 0, -8.6], [0, 0, 1]).fuse(R.makeCylinder(2.5, 5.1, [0, 0, -7.6], [0, 0, 1])).fuse(R.makeSphere(2.5).translate([0, 0, -2.5])) },
  led_3mm: { label: 'LED 3 mm', group: '전자', material: 'PC', color: '#F2D95C', dims: 'Ø3×5.3', size: [3.8, 3.8, 5.3],
    build: (R) => R.makeCylinder(1.9, 1, [0, 0, -5.3], [0, 0, 1]).fuse(R.makeCylinder(1.5, 2.8, [0, 0, -4.3], [0, 0, 1])).fuse(R.makeSphere(1.5).translate([0, 0, -1.5])) },
  coin_cr2032: { label: '코인 전지 CR2032', group: '전원', ...steel, dims: 'Ø20×3.2', size: [20, 20, 3.2], build: (R) => R.makeCylinder(10, 3.2, [0, 0, -3.2], [0, 0, 1]) },
  cell_18650: { label: '18650 리튬 전지', group: '전원', material: '전지', color: '#2D6FD6', dims: 'Ø18.6×65', size: [18.6, 18.6, 65], build: (R) => R.makeCylinder(9.3, 65, [0, 0, -65], [0, 0, 1]) },
  cell_21700: { label: '21700 리튬 전지', group: '전원', material: '전지', color: '#2D6FD6', dims: 'Ø21×70', size: [21, 21, 70], build: (R) => R.makeCylinder(10.5, 70, [0, 0, -70], [0, 0, 1]) },
  lipo_503040: { label: '리튬폴리머 503040 (5×30×40)', group: '전원', material: '전지', color: '#C0C4CA', dims: '5×30×40', size: [30, 40, 5], build: (R) => R.makeBox([-15, -20, -5], [15, 20, 0]) },
  lipo_103450: { label: '리튬폴리머 103450 (10×34×50)', group: '전원', material: '전지', color: '#C0C4CA', dims: '10×34×50', size: [34, 50, 10], build: (R) => R.makeBox([-17, -25, -10], [17, 25, 0]) },
  vib_motor_10x3: { label: '진동 모터 Ø10×3', group: '전자', ...steel, dims: 'Ø10×3', size: [10, 10, 3], build: (R) => R.makeCylinder(5, 3, [0, 0, -3], [0, 0, 1]) },
  speaker_28: { label: '스피커 Ø28', group: '전자', ...steel, dims: 'Ø28×5', size: [28, 28, 5], build: (R) => R.makeCylinder(14, 5, [0, 0, -5], [0, 0, 1]) },
};
export const STD_KEYS = Object.keys(STD_PARTS);
export const STD_DIRS = ['-z', 'z', '-x', 'x', '-y', 'y'];
const MAX_STD = 20;
const MAX_AT = 24;
const n1 = (v) => Math.round(Number(v) * 10) / 10;

/** 저장된·AI 가 보낸 표준 부품 목록 정리 */
export function cleanStd(list) {
  const out = [];
  const ids = new Set();
  for (const [i, s] of (Array.isArray(list) ? list : []).slice(0, MAX_STD).entries()) {
    if (!STD_PARTS[s?.std]) continue;
    const at = (Array.isArray(s.at) ? s.at : []).filter((p) => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every((x) => Number.isFinite(Number(x)) && Math.abs(Number(x)) < 5000)).slice(0, MAX_AT).map((p) => p.slice(0, 3).map(n1));
    if (!at.length) continue;
    let id = String(s.id || `std_${i + 1}`).replace(/[^A-Za-z0-9_]/g, '_').slice(0, 32);
    if (!id.startsWith('std_')) id = `std_${id}`;
    while (ids.has(id)) id = `${id}_2`;
    ids.add(id);
    out.push({ id, std: s.std, name: String(s.name || '').trim().slice(0, 40) || STD_PARTS[s.std].label, at, dir: STD_DIRS.includes(s.dir) ? s.dir : '-z' });
  }
  return out;
}

/** 표준 부품 목록 → 부품 이름·개수 요약 (화면·부품표) */
export function stdSummary(list) {
  return cleanStd(list).map((s) => ({ id: s.id, name: s.name, std: s.std, label: STD_PARTS[s.std].label, count: s.at.length, group: STD_PARTS[s.std].group }));
}

// 로컬 −Z(끼우는 방향) 을 dir 로 돌린다
function orient(shape, dir) {
  switch (dir) {
    case 'z': return shape.rotate(180, [0, 0, 0], [1, 0, 0]);
    case 'x': return shape.rotate(-90, [0, 0, 0], [0, 1, 0]);
    case '-x': return shape.rotate(90, [0, 0, 0], [0, 1, 0]);
    case 'y': return shape.rotate(90, [0, 0, 0], [1, 0, 0]);
    case '-y': return shape.rotate(-90, [0, 0, 0], [1, 0, 0]);
    default: return shape;
  }
}

/** 워커: 표준 부품 솔리드 (자리마다 하나씩 만들어 한 부품으로 합친다) */
export function buildStdParts(R, list) {
  return cleanStd(list).map((s) => {
    const def = STD_PARTS[s.std];
    const one = orient(def.build(R), s.dir);
    let shape = null;
    for (const p of s.at) { const c = one.clone().translate(p); shape = shape ? shape.fuse(c) : c; }
    return { id: s.id, name: s.at.length > 1 ? `${s.name} ×${s.at.length}` : s.name, role: `표준 부품 · ${def.dims}`, material: def.material, color: def.color, mold: false, group: 'fixed', pull: null, std: s.std, fastener: !!def.fastener, shape };
  });
}

/** 간섭 검사에서 빼는 쌍: 나사·인서트·너트는 보스·구멍에 박히는 것이 정상이다 */
export const fastenerIds = (list) => new Set(cleanStd(list).filter((s) => STD_PARTS[s.std].fastener).map((s) => s.id));

/** AI 프롬프트용 목록 */
export const stdCatalogText = () => STD_KEYS.map((k) => `${k}: ${STD_PARTS[k].label} (${STD_PARTS[k].dims})`).join('\n');
