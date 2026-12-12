// 빼기 방향(+Z) 높이맵: 제품 메시를 격자 기둥마다 위아래로 찔러 제품 층(아래면·윗면)을 구하고,
// 기둥마다 코어 · 캐비티를 나눌 높이 h 를 정한다. 제품 바깥은 파팅 평면 pz, 제품 안쪽은 첫 제품 층 안에서 나눈다
// (나누는 높이가 제품 살 속에 숨으므로 실제 금형 강재에는 계단이 생기지 않는다)

export function buildHeightfield(V, F, bounds, pz) {
  const [mn, mx] = bounds;
  const g = Math.max(0.4, Math.max(mx[0] - mn[0], mx[1] - mn[1]) / 220);
  const x0 = mn[0] - 2 * g, y0 = mn[1] - 2 * g;
  const nx = Math.ceil((mx[0] - mn[0]) / g) + 4, ny = Math.ceil((mx[1] - mn[1]) / g) + 4;
  const n = nx * ny;
  const raw = new Array(n);
  for (let t = 0; t < F.length; t += 3) {
    const a = F[t] * 3, b = F[t + 1] * 3, c = F[t + 2] * 3;
    const ax = V[a], ay = V[a + 1], az = V[a + 2], bx = V[b], by = V[b + 1], bz = V[b + 2], cx = V[c], cy = V[c + 1], cz = V[c + 2];
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(d) < 1e-9) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / g - 0.5)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / g - 0.5));
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / g - 0.5)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - y0) / g - 0.5));
    for (let j = j0; j <= j1; j++) {
      const py = y0 + (j + 0.5) * g;
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * g;
        const l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / d;
        const l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < -1e-7 || l2 < -1e-7 || l3 < -1e-7) continue;
        const k = j * nx + i;
        (raw[k] || (raw[k] = [])).push(l1 * az + l2 * bz + l3 * cz);
      }
    }
  }
  // 0 = 비어 있음, 1 = 제품 있음, 2 = 바깥, 3 = 제품에 둘러싸인 구멍
  const state = new Uint8Array(n);
  const layers = new Array(n);
  const lo = new Float32Array(n), hi = new Float32Array(n), top = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    if (!raw[k]) continue;
    const s = raw[k].sort((p, q) => p - q).filter((z, i, arr) => i === 0 || z - arr[i - 1] > 1e-3);
    if (s.length < 2) continue;
    const L = [];
    for (let i = 0; i + 1 < s.length; i += 2) L.push([s[i], s[i + 1]]);
    layers[k] = L; state[k] = 1; lo[k] = L[0][0]; hi[k] = L[0][1]; top[k] = L[L.length - 1][1];
  }
  const queue = [];
  for (let i = 0; i < nx; i++) queue.push(i, (ny - 1) * nx + i);
  for (let j = 0; j < ny; j++) queue.push(j * nx, j * nx + nx - 1);
  while (queue.length) {
    const k = queue.pop();
    if (state[k] !== 0) continue;
    state[k] = 2;
    const i = k % nx, j = (k - i) / nx;
    if (i > 0) queue.push(k - 1); if (i < nx - 1) queue.push(k + 1);
    if (j > 0) queue.push(k - nx); if (j < ny - 1) queue.push(k + nx);
  }
  const nb = (k) => { const i = k % nx; return [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, k - nx, k + nx].filter((q) => q >= 0 && q < n); };
  const h = new Float32Array(n).fill(pz);
  const done = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    if (state[k] === 0) state[k] = 3;
    if (state[k] !== 1) continue;
    const inside = nb(k).every((q) => state[q] === 1 || state[q] === 0 || state[q] === 3);
    const L = layers[k];
    const inset = (l) => Math.min(0.3, (l[1] - l[0]) / 2);
    if (inside) h[k] = L[0][1] - inset(L[0]);
    else {
      const hit = L.find((l) => pz >= l[0] && pz <= l[1]);
      if (hit) h[k] = pz;
      else {
        const near = L.reduce((p, q) => (Math.min(Math.abs(q[0] - pz), Math.abs(q[1] - pz)) < Math.min(Math.abs(p[0] - pz), Math.abs(p[1] - pz)) ? q : p));
        h[k] = pz < near[0] ? near[0] + inset(near) : near[1] - inset(near);
      }
    }
    done[k] = 1;
  }
  // 구멍은 둘레 제품 기둥의 높이로 메운다 (셧오프를 제품 살 높이에 둔다)
  let front = [];
  for (let k = 0; k < n; k++) if (state[k] === 3 && nb(k).some((q) => done[q])) front.push(k);
  while (front.length) {
    const next = [];
    for (const k of front) {
      if (done[k]) continue;
      const hs = nb(k).filter((q) => done[q] && state[q] !== 2).map((q) => h[q]);
      if (!hs.length) continue;
      h[k] = hs.reduce((s, v) => s + v, 0) / hs.length; done[k] = 1;
      for (const q of nb(k)) if (state[q] === 3 && !done[q]) next.push(q);
    }
    front = next;
  }
  for (let k = 0; k < n; k++) h[k] = Math.round(h[k] * 100) / 100;
  return { g, x0, y0, nx, ny, state, lo, hi, top, h, pz };
}

/** 파팅 평면에서 올리거나 내릴 칸을 같은 높이끼리 직사각형으로 묶는다 */
export function coreRects(hf) {
  const { nx, ny, h, pz, g, x0, y0 } = hf;
  const rects = [];
  let open = new Map();
  for (let j = 0; j < ny; j++) {
    const cur = new Map();
    let i = 0;
    while (i < nx) {
      const v = h[j * nx + i];
      if (Math.abs(v - pz) < 0.005) { i++; continue; }
      const s = i;
      while (i + 1 < nx && h[j * nx + i + 1] === v) i++;
      const key = `${s},${i},${v}`;
      const prev = open.get(key);
      if (prev) { prev.j1 = j; cur.set(key, prev); } else cur.set(key, { i0: s, i1: i, j0: j, j1: j, h: v });
      i++;
    }
    for (const [key, r] of open) if (!cur.has(key)) rects.push(r);
    open = cur;
  }
  rects.push(...open.values());
  return rects.map((r) => ({ x: [x0 + r.i0 * g, x0 + (r.i1 + 1) * g], y: [y0 + r.j0 * g, y0 + (r.j1 + 1) * g], h: r.h }));
}
/**
 * 테두리 계단: 제품 외곽에서 ring 칸 안쪽까지만 본다.
 * 제품 밑면이 파팅 평면보다 떠 있는 칸(아치 · 구멍 밑) → 코어를 제품 밑면(살 속)까지 올리는 상자 (kind 'up'),
 * 제품 윗면이 파팅 평면보다 낮은 칸 → 캐비티를 제품 윗면(살 속)까지 내리는 상자 (kind 'dn').
 * 바깥과 이어지는 통로만 막으면 안쪽은 "블록 윗면에 닿는가" 규칙으로 바르게 나뉜다.
 * 이웃 칸은 나눌 높이 범위가 겹치는 동안 한 상자로 묶는다 (높이가 제품 살 속에 숨으므로 강재에 계단이 남지 않는다)
 */
export function ringRects(hf, ring = 2) {
  const { nx, ny, g, x0, y0, state, pz, lo, hi, top } = hf;
  const n = nx * ny;
  const dist = new Int16Array(n).fill(-1);
  let q = [];
  for (let k = 0; k < n; k++) if (state[k] === 2) { dist[k] = 0; q.push(k); }
  for (let d = 1; d <= ring; d++) {
    const nq = [];
    for (const k of q) {
      const i = k % nx;
      for (const m of [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, k - nx, k + nx]) {
        if (m >= 0 && m < n && dist[m] < 0 && state[m] === 1) { dist[m] = d; nq.push(m); }
      }
    }
    q = nq;
  }
  const cellUp = (k) => {
    if (dist[k] < 1 || lo[k] <= pz + 0.15) return null;
    const m = Math.min(0.3, (hi[k] - lo[k]) / 2) * 0.5;
    return [lo[k] + m, hi[k] - m];
  };
  const cellDn = (k) => {
    if (dist[k] < 1 || top[k] >= pz - 0.15) return null;
    return [top[k] - Math.min(1, (hi[k] - lo[k]) * 0.6), top[k] - 0.1];
  };
  const out = [];
  const pad = g * 0.75;
  for (const [fn, kind] of [[cellUp, 'up'], [cellDn, 'dn']]) {
    for (let j = 0; j < ny; j++) {
      let i = 0;
      while (i < nx) {
        const iv = fn(j * nx + i);
        if (!iv) { i++; continue; }
        let [a, b] = iv;
        const s = i;
        while (i + 1 < nx) {
          const v = fn(j * nx + i + 1);
          if (!v) break;
          const na = Math.max(a, v[0]), nb = Math.min(b, v[1]);
          if (na > nb) break;
          a = na; b = nb; i++;
        }
        // 한 칸 가까이 넓힌다: 칸 중심만 보는 격자라 구멍 가장자리에 0.1mm 틈이 남으면 그 틈으로 바깥과 이어진다 (제품 자리는 나중에 빠진다)
        out.push({ kind, x: [x0 + s * g - pad, x0 + (i + 1) * g + pad], y: [y0 + j * g - pad, y0 + (j + 1) * g + pad], h: Math.round(((a + b) / 2) * 1000) / 1000 });
        i++;
      }
    }
  }
  return out;
}
