// 판금 접기: 전개도 점 (x, u, w) → 접힌 3D 점 (x, y, z)
// u 는 굽힘선과 수직인 전개 방향, w 는 판 두께 방향(0 = 아랫면, t = 윗면). "위로" 굽힘은 윗면 쪽으로 접힌다.
// 굽힘 구간 길이는 BA = 각도(rad) × (R + K·t). 접는 동안에도 중립면 길이는 그대로 둔다.

const RAD = Math.PI / 180;

export const bendAllowance = (deg, R, K, t) => deg * RAD * (R + K * t);

/** 굽힘 구간·고정 판 계산. 겹치면 오류 */
export function layout({ bends, length, t, R, K, base = null }) {
  const zones = bends.map((b, i) => {
    const r = b.r ?? R, ba = bendAllowance(b.deg, r, K, t);
    return { i, c: b.c, deg: b.deg, dir: b.dir, r, ba, u0: b.c - ba / 2, u1: b.c + ba / 2 };
  }).sort((p, q) => p.c - q.c);
  for (let k = 0; k < zones.length; k++) {
    const z = zones[k], prev = zones[k - 1];
    if (z.u0 < 0 || z.u1 > length) throw Error(`${k + 1}번 굽힘이 판 끝에 너무 가깝습니다.`);
    if (prev && z.u0 < prev.u1) throw Error(`${k}번과 ${k + 1}번 굽힘 구간이 겹칩니다. 두께·R 값을 확인해 주세요.`);
  }
  // 곧은 판 가운데 가장 긴 것을 바닥으로 고정
  const edges = [0, ...zones.flatMap(z => [z.u0, z.u1]), length];
  const panels = Array.from({ length: zones.length + 1 }, (_, k) => edges[2 * k + 1] - edges[2 * k]);
  let fixed = 0;
  panels.forEach((len, k) => { if (len > panels[fixed]) fixed = k; });
  if (Number.isInteger(base) && base >= 0 && base <= zones.length) fixed = base;
  return { zones, panels, fixed, f0: edges[2 * fixed], f1: edges[2 * fixed + 1] };
}

/**
 * 접기 함수 만들기. 돌려주는 map(x, u, w, frac) 의 frac[i] 는 bends[i] 의 진행률 0~1.
 * 고정 판은 z = 0~t 바닥에 눕고, y 는 전개도 u 와 같은 방향이다.
 */
export function makeFold({ bends, length, t, R, K, base = null }) {
  const L = layout({ bends, length, t, R, K, base });
  const { zones, fixed, f0, f1 } = L;
  // 앞으로: 고정 판 끝 f1 부터 / 뒤로: f0 부터
  const fwd = [], bwd = [];
  for (let k = fixed; k < zones.length; k++) {
    const z = zones[k];
    fwd.push(z, { len: (zones[k + 1]?.u0 ?? Infinity) - z.u1 });
  }
  for (let k = fixed - 1; k >= 0; k--) {
    const z = zones[k];
    bwd.push(z, { len: z.u0 - (zones[k - 1]?.u1 ?? -Infinity) });
  }
  const walk = (segs, P, d, n, dist, x, o, frac) => {
    for (const g of segs) {
      const len = g.ba ?? g.len;
      const phi = g.ba ? g.deg * RAD * (frac[g.i] ?? 0) : 0;
      if (phi < 1e-6) {
        if (dist <= len) return [x, P[0] + d[0] * dist + n[0] * o, P[1] + d[1] * dist + n[1] * o];
        P = [P[0] + d[0] * len, P[1] + d[1] * len]; dist -= len; continue;
      }
      const s = g.dir, on = s * (t / 2 - K * t);
      const Rr = len / phi;
      const C = [P[0] + n[0] * on + s * n[0] * Rr, P[1] + n[1] * on + s * n[1] * Rr];
      const at = a => {
        const c = Math.cos(a), sn = Math.sin(a);
        return { d: [d[0] * c + s * n[0] * sn, d[1] * c + s * n[1] * sn], n: [n[0] * c - s * d[0] * sn, n[1] * c - s * d[1] * sn] };
      };
      const pos = (a, oo) => { const r = at(a), k = Rr - s * (oo - on); return [C[0] - s * r.n[0] * k, C[1] - s * r.n[1] * k]; };
      if (dist <= len) { const p = pos(phi * dist / len, o); return [x, p[0], p[1]]; }
      const e = at(phi); P = pos(phi, 0); d = e.d; n = e.n; dist -= len;
    }
    return [x, P[0], P[1]];
  };
  function map(x, u, w, frac) {
    const o = w - t / 2;
    if (u >= f0 && u <= f1) return [x, u, t / 2 + o];
    if (u > f1) return walk(fwd, [f1, t / 2], [1, 0], [0, 1], u - f1, x, o, frac);
    return walk(bwd, [f0, t / 2], [-1, 0], [0, 1], f0 - u, x, o, frac);
  }
  return { map, ...L };
}

/** 기본 접는 순서: 고정 판에서 먼 굽힘부터 */
export function defaultOrder(zones, fixedZone) {
  const rank = zones.map((z, k) => ({ i: z.i, far: k < fixedZone ? fixedZone - k : k - fixedZone + 1 }));
  return rank.sort((p, q) => q.far - p.far || p.i - q.i).map(r => r.i);
}

/** 진행값 p (0~N) 와 순서 → 굽힘별 진행률 */
export function fractions(order, p, count) {
  const f = new Array(count).fill(0);
  order.forEach((i, k) => { f[i] = Math.min(1, Math.max(0, p - k)); });
  return f;
}
