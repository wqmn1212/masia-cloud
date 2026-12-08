// 3·4차 결과(asm)를 시뮬레이션 부품 목록(역할 · 색)으로 바꾼다
export function simParts(asm) {
  const m = asm.meshes;
  const list = [
    { part_name: '캐비티 (고정측)', mesh: m.cavity, color: '#d97a3a', role: { kind: 'cavity' }, ghost: true },
    { part_name: '코어 (가동측)', mesh: m.core, color: '#3a7ad9', role: { kind: 'core' }, ghost: true },
    ...asm.mechs.map((x) => ({ part_name: `${x.kind === 'slide' ? '슬라이드' : '리프터'} ${x.no}`, mesh: x.mesh, color: x.kind === 'slide' ? '#3aa86b' : '#a83a9b', role: { kind: x.kind, axis: x.axis ?? 0, sign: x.sign ?? 1, stroke: x.stroke } })),
  ];
  if (asm.pins) list.push({ part_name: '이젝터 핀', mesh: asm.pins, color: '#555555', role: { kind: 'pins' } });
  if (m.feed) list.push({ part_name: '스프루 · 러너', mesh: m.feed, color: '#e0b030', role: { kind: 'product' } });
  if (m.coolCavity) list.push({ part_name: '냉각 (캐비티)', mesh: m.coolCavity, color: '#20c0e0', role: { kind: 'cavity' } });
  if (m.coolCore) list.push({ part_name: '냉각 (코어)', mesh: m.coolCore, color: '#2090e0', role: { kind: 'core' } });
  list.push({ part_name: '제품', mesh: m.product, color: '#cfd4da', role: { kind: 'product' }, heat: true });
  return list;
}

export function zRange(mesh) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < mesh.positions.length; i += 3) { lo = Math.min(lo, mesh.positions[i]); hi = Math.max(hi, mesh.positions[i]); }
  return [lo, hi];
}