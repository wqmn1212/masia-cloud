// 부품마다 면에 놓이는 자세: into = 면 속으로 끼운다(나사·인서트), up = 면 바깥을 보는 로컬 축, fwd = 면의 가로와 나란한 로컬 축
import { STD_PARTS } from '../cad/stdParts.js';

const LYING = { cell_18650: true, cell_21700: true };
const Z = [0, 0, 1], Y = [0, 1, 0], X = [1, 0, 0];

export function seatOf(src) {
  if (src?.kind === 'std') {
    const d = STD_PARTS[src.std];
    if (/^(screw|insert)_/.test(src.std)) return { into: true, up: Z, fwd: X, axis: [-(d.size[2] - (/^screw/.test(src.std) ? d.size[0] * 0.35 : 0)), 0] };
    if (src.std === 'usb_c') return { up: Y, fwd: Z, edge: true }; // 눕혀서 입구를 가까운 끝으로
    if (LYING[src.std]) return { up: Y, fwd: Z };
    return d && d.size[1] > d.size[0] ? { up: Z, fwd: Y } : { up: Z, fwd: X };
  }
  if (src?.kind === 'block') return src.size[1] > src.size[0] ? { up: Z, fwd: Y } : { up: Z, fwd: X };
  return { up: Z, fwd: X, asis: true };
}
/** 나사·인서트 축 범위(로컬 z). 구멍이 있는지, 깊이가 모자라는지 볼 때 쓴다 */
export const boltAxis = (src) => seatOf(src).axis || null;
