// 굽힌 관·봉과 곡선 손잡이. 둥근 단면을 길을 따라 민다 — 만든 부피가 공식(단면적 × 중심선 길이)과 1% 넘게 다르면 쓰지 않는다.
//
// 노드 { op: 'pipe', path: [[x,y,z], ...], d: 바깥지름, t?: 관 두께 (0 = 속이 찬 봉), r?: 굽힘 R (중심선), n?: 앞에서부터 쓸 점의 수,
//        curve?: true → 점을 부드러운 곡선으로 잇는다 (r 대신), start?: [x,y,z], end?: [x,y,z] → 곡선 양 끝의 방향,
//        end_hole?: { d, depth } → 양 끝 나사 밑구멍 (속이 찬 봉만), at? }

export const PIPE_POINTS = 24;
const VOLUME_TOL = 0.01;
const f = (n) => String(Math.round(n * 100) / 100);
const down = (n) => f(Math.floor(n * 10 + 1e-6) / 10), up = (n) => f(Math.ceil(n * 10 - 1e-6) / 10);
const fail = (m) => { throw new Error(m); };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const k = len(a); return [a[0] / k, a[1] / k, a[2] / k]; };
const isPoint = (p) => Array.isArray(p) && p.length === 3 && p.every((x) => x !== undefined && x !== null && x !== '');

export function pipeMissing(n) {
  const out = [];
  if (n.d === undefined || n.d === null || n.d === '') out.push('d');
  if (!Array.isArray(n.path) || n.path.length < 2 || !n.path.every(isPoint)) out.push('path 점 2개 이상 [x,y,z]');
  else if (n.path.length > PIPE_POINTS) out.push(`path 점은 ${PIPE_POINTS}개까지`);
  else if (!n.curve && n.path.length > 2 && (n.r === undefined || n.r === null || n.r === '')) out.push('r');
  for (const k of ['start', 'end']) if (n[k] !== undefined && n[k] !== null && !isPoint(n[k])) out.push(k);
  return out;
}

export function pipeSpec(n, v) {
  const d = v(n.d), t = v(n.t ?? 0);
  if (!(d >= 0.5 && d <= 500)) fail(`바깥지름 ${f(d)} mm 로는 만들 수 없습니다. 0.5~500 mm 로 넣어 주세요`);
  if (t < 0 || (t > 0 && t < 0.1) || t > d / 2 - 0.1) fail(`관 두께 ${f(t)} mm 로는 만들 수 없습니다. 0.1~${down(d / 2 - 0.1)} mm 로 넣거나, 속이 찬 봉이면 0 으로 넣어 주세요`);
  const use = n.n === undefined || n.n === null ? n.path.length : Math.min(n.path.length, Math.max(2, Math.round(v(n.n))));
  const pts = n.path.slice(0, use).map((p) => p.map((x) => v(x)));
  for (let i = 1; i < pts.length; i++) if (len(sub(pts[i], pts[i - 1])) < 0.1) fail(`점 ${i}·${i + 1} 이(가) 같은 자리에 있습니다. 서로 떨어지게 넣어 주세요`);
  const warnings = [], name = t > 0 ? '관' : '봉';
  const spec = { d, t, pts, warnings, curve: !!n.curve && (pts.length > 2 || !!n.start || !!n.end) };
  const dirOf = (q) => { const w = q.map((x) => v(x)); return len(w) > 1e-6 ? unit(w) : null; };
  if (spec.curve) Object.assign(spec, curvePath(pts, n.start ? dirOf(n.start) : null, n.end ? dirOf(n.end) : null));
  else Object.assign(spec, bentPath(pts, pts.length > 2 ? v(n.r ?? 0) : 0, d, warnings));
  // 굽은 정도
  if (spec.curve) {
    if (spec.minR < d / 2 * 1.02) fail(`곡선이 가장 심하게 휜 곳의 R 이 ${f(spec.minR)} mm 라 ${name}끼리 겹칩니다. 점을 더 완만하게 놓거나 바깥지름을 ${down(spec.minR * 2 / 1.03)} mm 이하로 넣어 주세요`);
  }
  const tight = spec.minR / d, need = t > 0 ? 1.5 : 1;
  if (tight < need) warnings.push(`굽힘 R ${f(spec.minR)} mm 가 바깥지름의 ${f(need)}배(${f(d * need)} mm)보다 작아 ${t > 0 ? '굽힐 때 관이 찌그러지거나 주름질' : '굽힌 곳이 갈라질'} 수 있습니다. 공장에 확인하세요.`);
  const hit = selfHit(spec.sample, d);
  if (hit) fail(`${name}이 지나는 길이 스스로 부딪힙니다 (${hit.map((x) => f(x)).join(', ')} 근처). 점 사이를 ${f(d)} mm 보다 넓게 벌려 주세요`);
  // 양 끝 나사 밑구멍
  const hole = n.end_hole && v(n.end_hole.d ?? 0) > 0 ? { d: v(n.end_hole.d), depth: v(n.end_hole.depth ?? 10) } : null;
  let cutVolume = 0;
  if (hole) {
    if (t > 0) fail('양 끝 나사 구멍은 속이 찬 봉에만 낼 수 있습니다. 관 두께를 0 으로 넣거나 구멍 지름을 0 으로 넣어 주세요');
    if (hole.d > d - 1) fail(`끝 구멍 지름 ${f(hole.d)} mm 가 너무 큽니다. ${down(d - 1)} mm 이하로 넣어 주세요`);
    if (!(hole.depth > 0)) fail('끝 구멍 깊이는 0보다 커야 합니다');
    const room = spec.curve ? Math.min(spec.length * 0.2, d * 2) : pts.length > 2 ? Math.min(spec.straights[0], spec.straights.at(-1)) : spec.length / 2 - 0.5;
    if (hole.depth > room) fail(`끝 구멍 깊이 ${f(hole.depth)} mm 가 ${spec.curve ? '너무 깊습니다' : '끝의 곧은 부분보다 깊습니다'}. ${down(room)} mm 이하로 넣어 주세요`);
    if ((d - hole.d) / 2 < 1.5) warnings.push(`끝 구멍 둘레의 두께가 ${f((d - hole.d) / 2)} mm 로 얇습니다.`);
    cutVolume = 2 * (Math.PI / 4) * hole.d ** 2 * hole.depth;
  }
  spec.hole = hole;
  spec.volume = (Math.PI / 4) * (d ** 2 - (t > 0 ? (d - 2 * t) ** 2 : 0)) * spec.length - cutVolume;
  spec.info = [`${spec.curve ? `곡선 ${name}` : name} (바깥지름 ${f(d)} mm): 중심선 길이 ${f(spec.length)} mm${spec.angles?.length ? `, 굽힘 ${spec.angles.length}곳 (${spec.angles.map((a) => `${f(a)}°`).join(', ')})` : spec.curve ? `, 가장 심하게 휜 곳 R ${f(spec.minR)} mm` : ''}`];
  return spec;
}

// 곧은 부분 + 원호. 굽힘이 옆 굽힘이나 끝에 닿으면 만들지 않고 가능한 R 을 알린다
function bentPath(pts, r, d, warnings) {
  const dirs = pts.slice(1).map((p, i) => unit(sub(p, pts[i]))), lens = pts.slice(1).map((p, i) => len(sub(p, pts[i])));
  const bends = [null];
  for (let i = 1; i < pts.length - 1; i++) {
    const th = Math.acos(Math.max(-1, Math.min(1, dot(dirs[i - 1], dirs[i]))));
    if (th > (Math.PI * 175) / 180) fail(`점 ${i + 1} 에서 길이 거꾸로 되돌아갑니다. 옆으로 벌려 주세요`);
    bends.push(th < 1e-4 ? null : { th, k: Math.tan(th / 2) });
  }
  bends.push(null);
  const active = bends.some(Boolean);
  let maxR = Infinity, at = 0;
  lens.forEach((l, i) => { const k = (bends[i]?.k || 0) + (bends[i + 1]?.k || 0); if (k > 0 && l / k < maxR) { maxR = l / k; at = i; } });
  const minR = (d / 2) * 1.02;
  if (active && maxR < minR) fail(`점 ${at + 1}·${at + 2} 사이가 짧아 바깥지름 ${f(d)} mm 로는 굽힐 수 없습니다. 두 점을 더 벌리거나 바깥지름을 줄여 주세요`);
  if (active && r < minR) fail(`굽힘 R ${f(r)} mm 는 바깥지름의 절반보다 커야 합니다. ${up(minR)}~${down(maxR)} mm 로 넣어 주세요`);
  if (active && r > maxR + 1e-9) fail(`굽힘 R ${f(r)} mm 가 점 ${at + 1}·${at + 2} 사이에 들어가지 않습니다. ${up(minR)}~${down(maxR)} mm 로 넣어 주세요`);
  const segs = [], straights = [], angles = [];
  let cur = pts[0], length = 0;
  const line = (to) => { const l = len(sub(to, cur)); straights.push(l); if (l > 1e-6) segs.push({ type: 'line', a: cur, b: to }); length += l; };
  for (let i = 1; i < pts.length - 1; i++) {
    const b = bends[i]; if (!b) continue;
    const p = add(pts[i], dirs[i - 1], -r * b.k), q = add(pts[i], dirs[i], r * b.k), out = unit(sub(dirs[i], dirs[i - 1])), c = add(pts[i], out, r / Math.cos(b.th / 2));
    line(p); segs.push({ type: 'arc', a: p, m: add(c, out, -r), b: q, c, r, th: b.th }); length += r * b.th; angles.push((b.th * 180) / Math.PI); cur = q;
  }
  line(pts.at(-1));
  const inner = straights.slice(1, -1).filter((l) => l < d - 1e-6);
  if (inner.length) warnings.push(`굽힘과 굽힘 사이 곧은 부분이 ${f(Math.min(...inner))} mm 입니다. 바깥지름(${f(d)} mm)보다 짧으면 굽힘 틀이 관을 물지 못할 수 있습니다.`);
  const sample = [];
  let s = 0;
  const step = d / 6;
  for (const g of segs) {
    const l = g.type === 'line' ? len(sub(g.b, g.a)) : g.r * g.th, k = Math.max(1, Math.min(400, Math.ceil(l / step)));
    const u = g.type === 'arc' ? unit(sub(g.a, g.c)) : null, w = g.type === 'arc' ? unit(cross(cross(u, sub(g.b, g.c)), u)) : null;
    for (let i = 0; i < k; i++) { const x = i / k; sample.push([s + l * x, g.type === 'line' ? add(g.a, sub(g.b, g.a), x) : add(add(g.c, u, g.r * Math.cos(g.th * x)), w, g.r * Math.sin(g.th * x))]); }
    s += l;
  }
  sample.push([s, pts.at(-1)]);
  return { segs, length, straights, angles, minR: active ? r : Infinity, sample, dir0: dirs[0], dir1: dirs.at(-1) };
}

// 점을 지나는 3차 스플라인 (이은 곳에서 방향과 휨이 끊기지 않는다) → 베지에 조각
function curvePath(pts, start, end) {
  const n = pts.length, h = pts.slice(1).map((p, i) => len(sub(p, pts[i])));
  const a = Array(n).fill(0), b = Array(n).fill(0), c = Array(n).fill(0), rhs = Array.from({ length: n }, () => [0, 0, 0]);
  if (start) { b[0] = 1; rhs[0] = start; } else { b[0] = 2; c[0] = 1; rhs[0] = sub(pts[1], pts[0]).map((x) => (3 * x) / h[0]); }
  if (end) { b[n - 1] = 1; rhs[n - 1] = end; } else { a[n - 1] = 1; b[n - 1] = 2; rhs[n - 1] = sub(pts[n - 1], pts[n - 2]).map((x) => (3 * x) / h[n - 2]); }
  for (let i = 1; i < n - 1; i++) {
    a[i] = h[i]; b[i] = 2 * (h[i - 1] + h[i]); c[i] = h[i - 1];
    const p = sub(pts[i], pts[i - 1]), q = sub(pts[i + 1], pts[i]);
    rhs[i] = [0, 1, 2].map((k) => 3 * ((h[i] * p[k]) / h[i - 1] + (h[i - 1] * q[k]) / h[i]));
  }
  for (let i = 1; i < n; i++) { const m = a[i] / b[i - 1]; b[i] -= m * c[i - 1]; rhs[i] = add(rhs[i], rhs[i - 1], -m); }
  const D = Array(n); D[n - 1] = rhs[n - 1].map((x) => x / b[n - 1]);
  for (let i = n - 2; i >= 0; i--) D[i] = add(rhs[i], D[i + 1], -c[i]).map((x) => x / b[i]);
  const segs = h.map((l, i) => ({ type: 'bezier', p: [pts[i], add(pts[i], D[i], l / 3), add(pts[i + 1], D[i + 1], -l / 3), pts[i + 1]] }));
  let length = 0, minR = Infinity;
  const sample = [], N = 200;
  for (const g of segs) {
    const [p0, p1, p2, p3] = g.p, at = (u) => { const w = 1 - u; return [0, 1, 2].map((k) => w ** 3 * p0[k] + 3 * w * w * u * p1[k] + 3 * w * u * u * p2[k] + u ** 3 * p3[k]); };
    const d1 = (u) => { const w = 1 - u; return [0, 1, 2].map((k) => 3 * (w * w * (p1[k] - p0[k]) + 2 * w * u * (p2[k] - p1[k]) + u * u * (p3[k] - p2[k]))); };
    const d2 = (u) => [0, 1, 2].map((k) => 6 * ((1 - u) * (p2[k] - 2 * p1[k] + p0[k]) + u * (p3[k] - 2 * p2[k] + p1[k])));
    for (let i = 0; i < N; i++) {
      const u = i / N; sample.push([length, at(u)]);
      const v0 = len(d1(u)), vm = len(d1(u + 0.5 / N)), v1 = len(d1(u + 1 / N)); length += (v0 + 4 * vm + v1) / (6 * N); // 심프슨
      const k = len(cross(d1(u), d2(u))); minR = Math.min(minR, v0 < 1e-6 ? 0 : k > 1e-12 ? v0 ** 3 / k : Infinity);
    }
    const e = d1(1), k = len(cross(e, d2(1))); minR = Math.min(minR, k > 1e-12 ? len(e) ** 3 / k : Infinity);
  }
  sample.push([length, pts.at(-1)]);
  return { segs, length, minR, sample, dir0: unit(D[0]), dir1: unit(D[n - 1]) };
}

// 길에서 멀리 떨어진 두 곳이 바깥지름보다 가까우면 부딪힌다 (굽힘 R 이 지름의 절반 이상이면 가까운 곳끼리는 부딪히지 않는다)
function selfHit(sample, d) {
  const far = (Math.PI / 2) * d * 1.05, stride = Math.max(1, Math.ceil(sample.length / 1200)), S = sample.filter((_, i) => i % stride === 0 || i === sample.length - 1);
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) if (S[j][0] - S[i][0] > far && len(sub(S[j][1], S[i][1])) < d * 0.999) return S[i][1];
  return null;
}

/** 솔리드 만들기 (R = replicad) */
export function makePipe(R, s) {
  const wire = () => R.assembleWire(s.segs.map((g) => (g.type === 'line' ? R.makeLine(g.a, g.b) : g.type === 'arc' ? R.makeThreePointArc(g.a, g.m, g.b) : R.makeBezierCurve(g.p))));
  const sweep = (rad) => R.genericSweep(R.assembleWire([R.makeCircle(rad, s.pts[0], s.dir0)]), wire(), {}, false);
  let out = sweep(s.d / 2);
  if (s.t > 0) out = out.cut(sweep(s.d / 2 - s.t));
  if (s.hole) {
    out = out.cut(R.makeCylinder(s.hole.d / 2, s.hole.depth + 1, add(s.pts[0], s.dir0, -1), s.dir0));
    out = out.cut(R.makeCylinder(s.hole.d / 2, s.hole.depth + 1, add(s.pts.at(-1), s.dir1, 1), s.dir1.map((x) => -x)));
  }
  if (!(Math.abs(Math.abs(R.measureVolume(out)) / s.volume - 1) <= VOLUME_TOL)) throw new Error('관 모양이 계산과 맞지 않아 만들지 않았습니다. 치수를 조금 바꿔 다시 해 보세요');
  return out;
}
