// 4차(2): 냉각 회로 배치 (빼기 방향 +Z 좌표, 순수 계산)
//  회로 지름 d = 살 두께 2mm 이하 8 · 4mm 이하 10 · 그 이상 12
//  성형면에서 회로 중심까지 1.5d (강재가 얇으면 1d 까지), 회로 간격 3d, 제품 긴 방향으로 블록을 관통해 뚫는다
//  이젝터 핀 · 슬라이드 · 리프터 · 스프루 · 러너와 3mm 이상 떨어뜨리고, 깊은 코어에는 아래에서 버블러를 넣는다
import { coreRects } from './heightfield.js';
import { cellXY, overlap, productExtent, r1 } from './feedPlan.js';

export const COOL_SIZES = [8, 10, 12];

export function planCooling(hf, { wall, B0, B1, dia, avoid = [] }) {
  const d = dia || (wall <= 2 ? 8 : wall <= 4 ? 10 : 12);
  const a = 1.5 * d, pitch = 3 * d, clr = d / 2 + 3;
  const { pz } = hf;
  const { xy: ext } = productExtent(hf);
  const la = ext[0][1] - ext[0][0] >= ext[1][1] - ext[1][0] ? 0 : 1, o = 1 - la;
  const span = ext[o][1] - ext[o][0];
  const n = span < 2 * d ? 1 : Math.max(2, Math.floor(span / pitch) + 1);
  const base = n === 1 ? [(ext[o][0] + ext[o][1]) / 2] : Array.from({ length: n }, (_, i) => ext[o][0] + (span * i) / (n - 1));
  const cells = [];
  for (let k = 0; k < hf.state.length; k++) if (hf.state[k] === 1) cells.push([cellXY(hf, k)[o], hf.lo[k], hf.top[k]]);
  const surf = (u, depth) => {
    let mn = Infinity, mx = -Infinity;
    for (const c of cells) if (Math.abs(c[0] - u) <= d / 2 + depth) { mn = Math.min(mn, c[1]); mx = Math.max(mx, c[2]); }
    return [Number.isFinite(mn) ? mn : pz, Number.isFinite(mx) ? mx : pz];
  };
  const lineBox = (u, z) => {
    const A = [0, 0, z - d / 2], B = [0, 0, z + d / 2];
    A[la] = B0[la]; B[la] = B1[la]; A[o] = u - d / 2; B[o] = u + d / 2;
    return [A, B];
  };
  const lines = [], notes = [];
  let shallow = 0;
  for (const side of ['cavity', 'core']) {
    let missed = 0;
    for (const u0 of base) {
      let ok = false;
      for (const off of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2].map((f) => f * d)) {
        const u = u0 + off;
        if (u < B0[o] + d || u > B1[o] - d) continue;
        for (const depth of [a, 2 * d, d]) {
          const [mn, mx] = surf(u, depth);
          const z = side === 'cavity' ? Math.max(mx + depth, pz + clr) : Math.min(mn - depth, pz - clr);
          if (side === 'cavity' ? z + clr > B1[2] : z - clr < B0[2]) continue;
          const box = lineBox(u, z);
          if (avoid.some((x) => overlap(box, x, 3))) continue;
          if (lines.some((l) => l.side === side && Math.abs(l.u - u) < d + 6 && Math.abs(l.z - z) < d + 6)) continue;
          lines.push({ side, axis: la, u: r1(u), z: r1(z), d, depth: r1(depth) });
          if (depth < a) shallow++;
          ok = true; break;
        }
        if (ok) break;
      }
      if (!ok) missed++;
    }
    const label = side === 'cavity' ? '캐비티' : '코어';
    if (missed) notes.push(`${label} 회로 ${base.length}줄 중 ${missed}줄은 핀 · 슬라이드 · 러너와 겹치거나 강재가 얇아 넣지 못했습니다. ${label} 쪽 강재 여유를 늘리거나 핀 위치를 옮기세요`);
  }
  if (shallow) notes.push(`${shallow}줄은 강재가 얇아 성형면에서 1d(${d}mm) 거리로 붙였습니다. 이 부분은 냉각이 강해 다른 곳과 온도 차이가 날 수 있습니다`);

  const bubblers = [];
  let deep = 0;
  const rects = coreRects(hf).filter((r) => r.h - pz >= 15).sort((p, q) => (q.x[1] - q.x[0]) * (q.y[1] - q.y[0]) - (p.x[1] - p.x[0]) * (p.y[1] - p.y[0]));
  for (const r of rects) {
    deep++;
    if (bubblers.length >= 4 || Math.min(r.x[1] - r.x[0], r.y[1] - r.y[0]) < d + 8) continue;
    const c = [(r.x[0] + r.x[1]) / 2, (r.y[0] + r.y[1]) / 2];
    // 버블러 둘레(반지름 1.5d)의 코어 성형면 중 가장 낮은 곳에서 1d 아래까지 뚫는다 (옆 벽이 가까우면 자연히 빠진다)
    let mn = Infinity;
    for (let k = 0; k < hf.state.length; k++) {
      if (hf.state[k] !== 1) continue;
      const p = cellXY(hf, k);
      if (Math.hypot(p[0] - c[0], p[1] - c[1]) <= 1.5 * d) mn = Math.min(mn, hf.lo[k]);
    }
    const zt = mn - d;
    if (!Number.isFinite(zt) || zt - pz < 5) continue;
    const box = [[c[0] - d / 2, c[1] - d / 2, B0[2]], [c[0] + d / 2, c[1] + d / 2, zt]];
    if (avoid.some((x) => overlap(box, x, 3)) || bubblers.some((q) => Math.hypot(q.x - c[0], q.y - c[1]) < 2 * d)) continue;
    bubblers.push({ x: r1(c[0]), y: r1(c[1]), z0: B0[2], z1: r1(zt), d });
  }
  if (deep && !bubblers.length) notes.push('깊게 솟은 코어가 있지만 버블러가 들어갈 만큼 넓지 않습니다. 베릴륨동 코어 인서트 · 히트 파이프를 검토하세요');
  if (!lines.length) notes.push('냉각 회로를 하나도 넣지 못했습니다. 2차에서 위 · 아래 강재 여유를 늘려 다시 만드세요');
  return { d, depth: r1(a), pitch: r1(pitch), axis: la, lines, bubblers, notes };
}