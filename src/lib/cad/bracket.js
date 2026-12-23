// 판을 굽힌 브래킷 (ㄱ자 · ㄷ자). 모양은 치수에서 공식으로만 만든다 — 만든 부피가 공식과 1% 넘게 다르면 쓰지 않는다.
// 좌표: 밑판 바깥면이 z = 0, 밑판 가운데가 x = y = 0. 폭은 Y 방향, 밑판 길이는 X 방향.
//   ㄱ자(L): 세운 판이 -X 끝에 하나 · ㄷ자(U): -X 끝과 +X 끝에 하나씩
//
// 노드: { op: 'bracket', kind: 'L'|'U', t, r, w, base, side, side2?(ㄷ자 오른쪽), corner?, base_hole?, side_hole?, at? }
//   구멍: { d, n, pitch, pos }. pos = 굽힌 곳 바깥면에서 구멍 가운데까지 (ㄷ자 밑판은 늘 가운데라 쓰지 않는다)
//   구멍은 폭 방향으로 늘어놓는다. ㄷ자 밑판만 길이 방향으로 늘어놓는다.

export const BRACKET_KINDS = ['L', 'U'];
const f = (n) => String(Math.round(n * 100) / 100);
const VOLUME_TOL = 0.01;

/** 식 자리 목록 (cleanProgram 이 빠진 값을 찾는다) */
export function bracketMissing(n) {
  const need = ['t', 'r', 'w', 'base', 'side'].filter((k) => n[k] === undefined || n[k] === null || n[k] === '');
  for (const h of ['base_hole', 'side_hole']) if (n[h] && (n[h].d === undefined || (h === 'side_hole' || n.kind !== 'U') && n[h].pos === undefined)) need.push(`${h}.d·pos`);
  return need;
}

/**
 * 치수 확인. 만들 수 없으면 이유와 가능한 범위를 담은 Error, 만들 수는 있지만 확인할 것은 warnings
 * @param v 식 → 숫자
 */
export function bracketSpec(n, v) {
  const kind = n.kind === 'U' ? 'U' : 'L';
  const t = v(n.t), r = v(n.r), w = v(n.w), base = v(n.base), side = v(n.side), side2 = kind === 'U' ? v(n.side2 ?? n.side) : 0, corner = v(n.corner ?? 0);
  const fail = (m) => { throw new Error(m); };
  if (!(t >= 0.2 && t <= 20)) fail(`판 두께 ${f(t)} mm 로는 만들 수 없습니다. 0.2~20 mm 로 넣어 주세요`);
  if (!(r >= 0)) fail('굽힘 안쪽 R 은 0 이상이어야 합니다');
  if (!(w >= 1)) fail(`폭 ${f(w)} mm 가 너무 좁습니다. 1 mm 이상으로 넣어 주세요`);
  const bend = r + t; // 굽힌 곳이 차지하는 길이 (바깥면 기준)
  const minBase = (kind === 'U' ? 2 : 1) * bend + 1, minSide = bend + 1;
  if (!(base >= minBase)) fail(`밑판 길이 ${f(base)} mm 가 너무 짧습니다 (굽힌 곳이 ${f(minBase - 1)} mm 를 차지합니다). ${f(minBase)} mm 이상으로 넣어 주세요`);
  for (const [name, s] of kind === 'U' ? [['왼쪽 높이', side], ['오른쪽 높이', side2]] : [['세운 판 높이', side]]) if (!(s >= minSide)) fail(`${name} ${f(s)} mm 가 너무 짧습니다 (굽힌 곳이 ${f(minSide - 1)} mm 를 차지합니다). ${f(minSide)} mm 이상으로 넣어 주세요`);
  const warnings = [];
  if (r < t * 0.5) warnings.push(`굽힘 안쪽 R ${f(r)} mm 가 판 두께의 절반보다 작아, 재질에 따라 굽힌 곳이 갈라질 수 있습니다. 공장에 확인하세요.`);
  const flats = [kind === 'U' ? null : base - bend, side - bend, kind === 'U' ? side2 - bend : null].filter((x) => x !== null);
  const shortest = Math.min(...flats);
  if (shortest < t * 3) warnings.push(`가장 짧은 다리의 평평한 부분이 ${f(shortest)} mm 입니다. 판 두께의 3배(${f(t * 3)} mm)보다 짧으면 굽힘 틀에 걸리지 않을 수 있습니다.`);
  const maxCorner = Math.min(w / 2, shortest) - 0.05;
  if (!(corner >= 0)) fail('끝 모서리 R 은 0 이상이어야 합니다');
  if (corner > maxCorner) fail(`끝 모서리 R ${f(corner)} mm 가 너무 큽니다. ${f(Math.floor(maxCorner * 10) / 10)} mm 이하로 넣어 주세요`);

  // 구멍: 판 위 좌표 (a = 굽힘에서 멀어지는 쪽 바깥면 기준, b = 폭 방향 가운데 기준)
  const holes = [];
  const row = (h, where, name, len) => {
    if (!h) return;
    const count = Math.round(v(h.n ?? 1)), d = v(h.d);
    if (count < 1 || d <= 0) return;
    if (count > 20) fail(`${name} 구멍은 20개까지 만들 수 있습니다 (지금 ${count}개)`);
    const pitch = count > 1 ? v(h.pitch ?? 0) : 0;
    if (count > 1 && pitch < d + 0.2) fail(`${name} 구멍끼리 겹칩니다. 간격을 ${f(d + 0.2)} mm 보다 크게 넣어 주세요 (지금 ${f(pitch)} mm)`);
    const along = where === 'base' && kind === 'U'; // 밑판 길이 방향으로 늘어놓기
    const span = (count - 1) * pitch + d;
    if (along) {
      const room = base - 2 * bend;
      if (span > room) fail(`${name} 구멍이 굽힌 곳에 걸립니다. 평평한 부분은 ${f(room)} mm 인데 구멍 줄이 ${f(span)} mm 입니다`);
      if (d > w - 0.2) fail(`${name} 구멍 지름 ${f(d)} mm 가 폭보다 큽니다. ${f(w - 0.2)} mm 이하로 넣어 주세요`);
      if ((room - span) / 2 < t * 2) warnings.push(`${name} 구멍 끝이 굽힘에서 ${f((room - span) / 2)} mm 떨어져 있습니다. 판 두께의 2배(${f(t * 2)} mm)보다 가까우면 굽힐 때 구멍이 늘어날 수 있습니다.`);
      if ((w - d) / 2 < t * 1.5) warnings.push(`${name} 구멍과 판 끝 사이가 ${f((w - d) / 2)} mm 로 얇습니다. 판 두께의 1.5배(${f(t * 1.5)} mm) 이상을 권합니다.`);
      for (let i = 0; i < count; i++) holes.push({ where, d, a: base / 2 + (i - (count - 1) / 2) * pitch, b: 0 });
      return;
    }
    const pos = v(h.pos), lo = bend + d / 2, hi = len - d / 2;
    if (lo > hi - 0.1) fail(`${name} 구멍 지름 ${f(d)} mm 가 평평한 부분(${f(len - bend)} mm)보다 큽니다. 구멍을 줄이거나 판을 늘려 주세요`);
    if (pos < lo || pos > hi - 0.1) fail(`${name} 구멍 위치 ${f(pos)} mm 는 ${pos < lo ? '굽힌 곳에 걸립니다' : '판 밖으로 나갑니다'}. ${f(lo)}~${f(hi - 0.1)} mm 로 넣어 주세요`);
    if (span > w - 0.2) fail(`${name} 구멍 줄 ${f(span)} mm 가 폭 ${f(w)} mm 를 벗어납니다. 구멍 수나 간격을 줄여 주세요`);
    if (pos - lo < t * 2) warnings.push(`${name} 구멍 끝이 굽힘에서 ${f(pos - lo)} mm 떨어져 있습니다. 판 두께의 2배(${f(t * 2)} mm)보다 가까우면 굽힐 때 구멍이 늘어날 수 있습니다.`);
    const rim = Math.min(hi - pos, (w - span) / 2);
    if (rim < t * 1.5) warnings.push(`${name} 구멍과 판 끝 사이가 ${f(rim)} mm 로 얇습니다. 판 두께의 1.5배(${f(t * 1.5)} mm) 이상을 권합니다.`);
    for (let i = 0; i < count; i++) holes.push({ where, d, a: pos, b: (i - (count - 1) / 2) * pitch });
  };
  row(n.base_hole, 'base', '밑판', base);
  row(n.side_hole, 'left', kind === 'U' ? '왼쪽 판' : '세운 판', side);
  if (kind === 'U') row(n.side_hole, 'right', '오른쪽 판', side2);
  // 둥근 끝 모서리에 걸리는 구멍
  if (corner > 0) for (const h of holes) {
    const len = h.where === 'base' ? (kind === 'U' ? Infinity : base) : h.where === 'left' ? side : side2;
    const da = h.a - (len - corner), db = Math.abs(h.b) - (w / 2 - corner);
    if (da > 0 && db > 0 && Math.hypot(da, db) + h.d / 2 > corner - 0.1) fail('구멍이 둥근 끝 모서리에 걸립니다. 끝 모서리 R 을 줄이거나 구멍을 안쪽으로 옮겨 주세요');
  }

  // 공식으로 구한 부피
  const bends = kind === 'U' ? 2 : 1;
  const flat = kind === 'U' ? base - 2 * bend + (side - bend) + (side2 - bend) : base - bend + (side - bend);
  const volume = flat * t * w + bends * (Math.PI / 4) * (bend ** 2 - r ** 2) * w
    - holes.reduce((a, h) => a + (Math.PI / 4) * h.d ** 2 * t, 0) - 4 * (1 - Math.PI / 4) * corner ** 2 * t;
  return { kind, t, r, w, base, side, side2, corner, bend, holes, warnings: [...new Set(warnings)], volume };
}

/** 솔리드 만들기 (R = replicad). 결과는 원점 기준 */
export function makeBracket(R, s) {
  const q = 1 - Math.SQRT1_2, { t, r, w, base, side, side2, bend } = s;
  const B = base; // x 0..B
  let pen = R.draw([0, side]).lineTo([0, bend]).threePointsArcTo([bend, 0], [bend * q, bend * q]);
  const innerLeft = (p) => (r > 0.01 ? p.lineTo([bend, t]).threePointsArcTo([t, bend], [t + r * q, t + r * q]) : p.lineTo([t, t])).lineTo([t, side]);
  if (s.kind === 'U') {
    pen = pen.lineTo([B - bend, 0]).threePointsArcTo([B, bend], [B - bend * q, bend * q]).lineTo([B, side2]).lineTo([B - t, side2]);
    pen = r > 0.01 ? pen.lineTo([B - t, bend]).threePointsArcTo([B - bend, t], [B - t - r * q, t + r * q]) : pen.lineTo([B - t, t]);
  } else pen = pen.lineTo([B, 0]).lineTo([B, t]);
  let out = innerLeft(pen).close().sketchOnPlane('XZ').extrude(w).translate([0, w / 2, 0]);
  if (s.corner > 0.01) {
    const ends = [(e) => e.inDirection('X').inPlane('XY', side)];
    if (s.kind === 'U') { if (Math.abs(side2 - side) > 1e-6) ends.push((e) => e.inDirection('X').inPlane('XY', side2)); } else ends.push((e) => e.inDirection('Z').inPlane('YZ', B));
    for (const pick of ends) out = out.fillet(s.corner, pick);
  }
  for (const h of s.holes) {
    const rad = h.d / 2;
    out = out.cut(h.where === 'base' ? R.makeCylinder(rad, t + 2, [h.a, h.b, -1], [0, 0, 1])
      : R.makeCylinder(rad, t + 2, [h.where === 'left' ? -1 : B - t - 1, h.b, h.a], [1, 0, 0]));
  }
  const made = R.measureVolume(out);
  if (!(Math.abs(made / s.volume - 1) <= VOLUME_TOL)) throw new Error('브래킷 모양이 계산과 맞지 않아 만들지 않았습니다. 치수를 조금 바꿔 다시 해 보세요');
  return out.translate([-B / 2, 0, 0]);
}

