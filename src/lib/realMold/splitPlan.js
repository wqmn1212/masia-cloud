// 2차 코어 · 캐비티 분할 조건과 판정 (화면용 순수 계산)
const AXIS_KEYS = ['x', 'y', 'z'];

/** 빼기 방향 벡터 → 'z+' 같은 축 키. 기운 방향이면 null */
export function axisKey(dir) {
  const k = dir.findIndex((v) => Math.abs(v) > 0.999);
  return k < 0 ? null : `${AXIS_KEYS[k]}${dir[k] > 0 ? '+' : '-'}`;
}

/** 파팅선 점들의 빼기 방향 높이 중앙값 (원래 좌표) */
export function partingHeight(result) {
  const seg = result.parting.segments;
  const dir = result.pull.dir;
  const hs = [];
  for (let i = 0; i < seg.length; i += 3) hs.push(seg[i] * dir[0] + seg[i + 1] * dir[1] + seg[i + 2] * dir[2]);
  if (!hs.length) return null;
  hs.sort((a, b) => a - b);
  return hs[Math.floor(hs.length / 2)];
}

/** 금형 강재 여유 기본값: 옆 = 큰 변의 30% (25~60mm), 위·아래 = 제품 높이 기준 (25~50mm) */
export function defaultMargin(size, dir) {
  const k = dir.findIndex((v) => Math.abs(v) > 0.999);
  const h = size[k >= 0 ? k : 2];
  const w = Math.max(...size.filter((_, i) => i !== k));
  const clamp = (v, a, b) => Math.round(Math.min(b, Math.max(a, v)));
  return { side: clamp(w * 0.3, 25, 60), top: clamp(h * 1.2, 25, 50), bottom: clamp(h * 1.2, 25, 50) };
}

/** 분할 전에 막아야 할 것 · 알려야 할 것 */
export function splitChecks(result, margin) {
  const block = [];
  const warn = [];
  if (!axisKey(result.pull.dir)) block.push('빼기 방향이 좌표축에서 기울어져 있습니다. 2차 분할은 X · Y · Z 축 방향만 지원합니다 (빼기 방향을 축으로 고정해 1차를 다시 통과시키세요)');
  if (!result.parting.segments.length) block.push('파팅선을 찾지 못했습니다');
  if (result.parting.step > 1) block.push(`파팅선 높이 차이가 ${Math.round(result.parting.step * 10) / 10}mm 입니다. 평면 파팅으로 나누면 제품이 걸리거나 버가 생기므로 단차(계단 · 곡면) 파팅이 필요합니다. 금형 설계자 검토가 필요합니다`);
  else if (result.parting.step > 0.3) warn.push(`파팅선 높이 차이 ${Math.round(result.parting.step * 10) / 10}mm — 평면 파팅으로 근사합니다. 맞춤면 높이를 금형 설계자가 확인하세요`);
  if (result.parting.shutoffs) warn.push(`관통 구멍 등 셧오프 ${result.parting.shutoffs}곳 — 코어 · 캐비티가 맞닿는 면은 3° 이상 셧오프 각을 권장합니다`);
  if (margin.side < 20 || margin.top < 20 || margin.bottom < 20) warn.push('강재 여유가 20mm 보다 얇은 쪽이 있습니다. 사출 압력에 금형이 휘거나 냉각 · 볼트 자리가 부족할 수 있습니다');
  if (result.undercuts.length) warn.push(`언더컷 ${result.undercuts.length}곳은 이 분할에 포함되지 않습니다. 슬라이드 · 리프터 블록은 다음 단계에서 코어 · 캐비티에서 잘라냅니다`);
  return { block, warn };
}

export const steelKg = (mm3) => Math.round((mm3 / 1e6) * 7.85 * 10) / 10;