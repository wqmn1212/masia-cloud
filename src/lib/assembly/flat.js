// 그림을 그릴 수 있는 평평한 면인지. 원통처럼 둥근 면은 메시에서 길쭉한 조각으로 나뉘어 있는데, 그 조각은 옆 조각과 크기가 비슷하고 조금씩 꺾인다.
import { dot } from './math.js';

const memo = new WeakMap();
function links(shape) { // 면마다 맞닿은 면들
  if (memo.has(shape)) return memo.get(shape);
  const { F, reg } = shape, by = new Map(), out = shape.faces.map(() => new Set());
  for (let t = 0; t < reg.length; t++) for (let k = 0; k < 3; k++) {
    const a = F[t * 3 + k], b = F[t * 3 + ((k + 1) % 3)], key = Math.min(a, b) * 4294967 + Math.max(a, b), o = by.get(key);
    if (o === undefined) by.set(key, reg[t]); else if (o !== reg[t]) { out[o].add(reg[t]); out[reg[t]].add(o); }
  }
  memo.set(shape, out);
  return out;
}
export function flatFace(shape, i) {
  const f = shape.faces[i];
  if (!f || f.area < 0.2) return false;
  let like = 0;
  for (const j of links(shape)[i]) { const g = shape.faces[j], c = dot(f.n, g.n); if (c > 0.85 && c < 0.99995 && g.area > f.area * 0.4 && g.area < f.area * 2.5) like++; }
  return like < 2;
}
