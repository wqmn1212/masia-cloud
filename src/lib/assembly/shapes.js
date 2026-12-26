// 조립 화면에서 CAD 엔진 없이 바로 만드는 형상 (기판·상자·원통 블록). 원점은 바닥면 가운데, 몸통은 +Z.
function box([w, d, h]) {
  const x = w / 2, y = d / 2;
  const c = [[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0], [-x, -y, h], [x, -y, h], [x, y, h], [-x, y, h]];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const V = [], F = [];
  for (const f of faces) { const o = V.length / 3; for (const i of f) V.push(...c[i]); F.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  return { V: Float32Array.from(V), F: Uint32Array.from(F) };
}
function cyl([d, , h], seg = 48) {
  const r = d / 2, V = [], F = [];
  const p = (i, z) => { const a = (i / seg) * Math.PI * 2; return [r * Math.cos(a), r * Math.sin(a), z]; };
  for (let i = 0; i < seg; i++) { const o = V.length / 3; V.push(...p(i, 0), ...p(i + 1, 0), ...p(i + 1, h), ...p(i, h)); F.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  for (const [z, up] of [[0, false], [h, true]]) {
    const o = V.length / 3; V.push(0, 0, z);
    for (let i = 0; i <= seg; i++) V.push(...p(i, z));
    for (let i = 0; i < seg; i++) F.push(o, up ? o + 1 + i : o + 2 + i, up ? o + 2 + i : o + 1 + i);
  }
  return { V: Float32Array.from(V), F: Uint32Array.from(F) };
}
export const blockMesh = (shape, size) => (shape === 'cyl' ? cyl(size) : box(size));
