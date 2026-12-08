// 1차 검토의 언더컷 면(side 0)을 가장 가까운 언더컷 중심에 묶어 언더컷마다 범위 상자를 만든다 (원래 좌표)
export function undercutBoxes(result) {
  const { V, F } = result.mesh;
  const side = result.face.side;
  const uc = result.undercuts;
  const boxes = uc.map(() => [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]);
  if (!uc.length) return [];
  for (let t = 0; t < side.length; t++) {
    if (side[t] !== 0) continue;
    const vs = [F[t * 3] * 3, F[t * 3 + 1] * 3, F[t * 3 + 2] * 3];
    const c = [0, 1, 2].map((k) => (V[vs[0] + k] + V[vs[1] + k] + V[vs[2] + k]) / 3);
    let best = 0, bd = Infinity;
    uc.forEach((u, i) => { const d = Math.hypot(c[0] - u.center[0], c[1] - u.center[1], c[2] - u.center[2]); if (d < bd) { bd = d; best = i; } });
    const b = boxes[best];
    for (const v of vs) for (let k = 0; k < 3; k++) { b[0][k] = Math.min(b[0][k], V[v + k]); b[1][k] = Math.max(b[1][k], V[v + k]); }
  }
  return boxes.map((b, i) => (Number.isFinite(b[0][0]) ? b : [uc[i].center.map((v) => v - 1), uc[i].center.map((v) => v + 1)]));
}