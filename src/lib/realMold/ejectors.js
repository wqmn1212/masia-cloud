// 이젝터 핀 배치: 코어 쪽 평평한 아래면(지름 + 여유 1mm 원이 모두 같은 높이)에만, 필요한 최소 개수를 넓게 퍼뜨린다
export const PIN_SIZES = [6, 5, 4, 3];

/** 이젝터 행정 = 제품이 코어에서 완전히 빠지는 높이 + 5mm */
export function ejectStroke(hf) {
  let s = 0;
  for (let k = 0; k < hf.state.length; k++) if (hf.state[k] === 1) s = Math.max(s, hf.h[k] - hf.lo[k]);
  return Math.ceil(s + 5);
}

/** 투영 면적 10cm² 당 1개 (2~8개), 리프터가 밀어 주는 만큼 줄인다 */
export function defaultPinCount(hf, lifters = 0) {
  let cells = 0;
  for (let k = 0; k < hf.state.length; k++) if (hf.state[k] === 1) cells++;
  const cm2 = (cells * hf.g * hf.g) / 100;
  return Math.max(1, Math.min(8, Math.ceil(cm2 / 10)) - lifters);
}

const insideBox = (x, y, b, pad) => x >= b[0][0] - pad && x <= b[1][0] + pad && y >= b[0][1] - pad && y <= b[1][1] + pad;

function candidates(hf, d, minWall, avoid) {
  const { g, nx, ny, x0, y0, state, lo, hi } = hf;
  const R = d / 2 + 1;
  const rc = Math.ceil(R / g);
  const ok = [];
  for (let j = rc; j < ny - rc; j++) {
    for (let i = rc; i < nx - rc; i++) {
      const k = j * nx + i;
      if (state[k] !== 1 || hi[k] - lo[k] < minWall) continue;
      const x = x0 + (i + 0.5) * g, y = y0 + (j + 0.5) * g, z = lo[k];
      if (avoid.some((b) => insideBox(x, y, b, R + 1))) continue;
      let flat = true;
      for (let dj = -rc; dj <= rc && flat; dj++) {
        for (let di = -rc; di <= rc; di++) {
          if ((di * di + dj * dj) * g * g > R * R) continue;
          const q = k + dj * nx + di;
          if (state[q] !== 1 || Math.abs(lo[q] - z) > 0.05) { flat = false; break; }
        }
      }
      if (flat) ok.push({ x, y, z });
    }
  }
  return ok;
}

export function placeEjectors(hf, { count, dia, minWall = 0.8, avoid = [] }) {
  const sizes = dia ? [dia, ...PIN_SIZES.filter((s) => s < dia)] : PIN_SIZES.slice(1);
  let d = sizes[0], ok = [];
  for (const s of sizes) {
    d = s; ok = candidates(hf, s, minWall, avoid);
    if (ok.length >= count * 4) break;
  }
  if (!ok.length) return { pins: [], dia: d, note: '지름 3mm 핀이 들어갈 평평한 코어면이 없습니다. 스트리퍼판 · 에어 이젝트 · 블레이드 핀을 검토해야 합니다' };
  const stride = Math.max(1, Math.floor(ok.length / 6000));
  const pool = ok.filter((_, i) => i % stride === 0);
  const cx = pool.reduce((s, p) => s + p.x, 0) / pool.length, cy = pool.reduce((s, p) => s + p.y, 0) / pool.length;
  const dist = pool.map((p) => Math.hypot(p.x - cx, p.y - cy));
  const pins = [];
  const minGap = 2.5 * d;
  while (pins.length < count) {
    let best = -1;
    for (let i = 0; i < pool.length; i++) if (best < 0 || dist[i] > dist[best]) best = i;
    if (best < 0 || (pins.length && dist[best] < minGap)) break;
    const p = pool[best];
    pins.push({ ...p, d });
    for (let i = 0; i < pool.length; i++) {
      const v = Math.hypot(pool[i].x - p.x, pool[i].y - p.y);
      dist[i] = pins.length === 1 ? v : Math.min(dist[i], v);
    }
  }
  const note = pins.length < count ? `평평한 코어면이 좁아 ${count}개 중 ${pins.length}개만 넣었습니다 (핀 간격 ${minGap}mm 이상 유지)` : '';
  return { pins, dia: d, note };
}