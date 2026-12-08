// 금형 작동 시뮬레이션: 사이클 단계별 시간과 각 부품의 위치(빼기 방향 +Z 좌표, mm)를 계산한다 — 화면용 순수 계산
const DEFAULT_T = { fill: 1, pack: 2, cool: 10, open: 3, eject: 2 };

/** 형개량 기본값 = 파팅면 위 제품 높이 + 이젝터 행정 + 제품 높이 + 꺼낼 여유 10mm */
export function needOpen({ productTop, partingZ, productH, ejectStroke }) {
  return Math.ceil(Math.max(0, productTop - partingZ) + ejectStroke + productH + 10);
}

/** 사이클 단계 (초). 4차 사이클 계산이 없으면 대표값을 쓰고 assumed 로 표시 */
export function buildPhases(cycle) {
  const c = cycle && !cycle.error ? cycle : null;
  const t = c ? {
    fill: c.fill, pack: c.rubber ? 0 : c.pack, cool: c.rubber ? c.cure : Math.max(c.cooling || 0, c.cool_use || 0),
    open: c.open, eject: c.rubber ? c.demold : c.eject,
  } : DEFAULT_T;
  const list = [
    ['fill', c?.rubber ? '충전 (주입)' : '충전 (사출)', t.fill],
    ['pack', '보압', t.pack],
    ['cool', c?.rubber ? '경화' : '냉각', t.cool],
    ['open', '형개 · 슬라이드 후퇴', t.open / 2],
    ['eject', '이젝트 (핀 · 리프터)', t.eject / 2],
    ['take', '취출', t.eject / 2],
    ['close', '이젝터 복귀 · 형폐 · 슬라이드 전진', t.open / 2],
  ].filter(([, , d]) => d > 0);
  let at = 0;
  const phases = list.map(([key, label, d]) => { const p = { key, label, start: at, dur: Math.round(d * 100) / 100 }; at += d; return p; });
  return { phases, total: Math.round(at * 100) / 100, assumed: !c };
}

const clamp = (v) => Math.min(1, Math.max(0, v));

/** t 초 시점의 상태: 캐비티 열림(mm) · 슬라이드 후퇴 비율 · 이젝트 비율 · 취출 비율 · 제품 온도 느낌(0~1) · 충전 비율 */
export function poseAt(t, { phases }, openStroke) {
  const ph = phases.find((p) => t < p.start + p.dur) || phases[phases.length - 1];
  const u = ph.dur ? clamp((t - ph.start) / ph.dur) : 1;
  const s = { phase: ph, u, open: 0, slide: 0, eject: 0, take: 0, heat: 0, fill: 1, product: true };
  if (ph.key === 'fill') { s.fill = u; s.heat = 1; }
  else if (ph.key === 'pack') s.heat = 1;
  else if (ph.key === 'cool') s.heat = 1 - u;
  else if (ph.key === 'open') { s.open = openStroke * u; s.slide = clamp(u / 0.4); }
  else if (ph.key === 'eject') { s.open = openStroke; s.slide = 1; s.eject = u; }
  else if (ph.key === 'take') { s.open = openStroke; s.slide = 1; s.eject = 1; s.take = u; }
  else if (ph.key === 'close') { s.open = openStroke * (1 - u); s.slide = 1 - u; s.eject = 1 - u; s.product = false; }
  return s;
}

/** 부품 역할별 이동량 [x, y, z] */
export function offsetFor(role, s, { ejectStroke, takeDist }) {
  if (role.kind === 'cavity') return [0, 0, s.open];
  if (role.kind === 'slide') { const v = [0, 0, 0]; v[role.axis] = role.sign * (role.stroke + 3) * s.slide; return v; }
  if (role.kind === 'lifter') { const v = [0, 0, ejectStroke * s.eject]; v[role.axis] = -role.sign * role.stroke * s.eject; return v; }
  if (role.kind === 'pins') return [0, 0, ejectStroke * s.eject];
  if (role.kind === 'product') return [takeDist * s.take, 0, ejectStroke * s.eject + 15 * s.take];
  return [0, 0, 0];
}