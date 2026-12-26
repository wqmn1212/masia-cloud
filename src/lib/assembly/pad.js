// 휴대폰 조작판 계산: 조이스틱을 민 자리 → 방향과 세기 → 부품을 옮길 축과 칸 수.
// 화면 없이 계산하므로 화면과 Node 검산이 같은 답을 낸다. 시각은 밖에서 넣는다.
export const STEPS = [0.1, 0.5, 1, 5];
const DEAD = 0.28, FULL = 0.95, WAIT = 380; // 가운데 노는 범위, 끝까지 민 것으로 보는 자리, 이어서 가기까지 기다리는 시간(ms)

/**
 * 손가락 자리(가운데 0, 가장자리 1, 위가 +) → 네 방향 가운데 하나와 세기. 가운데에 있으면 null
 * @param was 바로 앞 방향. 대각선에서 떨리지 않게 앞 방향을 조금 더 붙든다
 */
export function stickAim(x, y, was = null) {
  const far = Math.hypot(x, y);
  if (!(far >= DEAD)) return null;
  const side = Math.abs(x) * (was ? (was.dx ? 1.3 : 0.77) : 1) > Math.abs(y);
  return { dx: side ? Math.sign(x) : 0, dy: side ? 0 : Math.sign(y), dz: 0, power: Math.min(1, (far - DEAD) / (FULL - DEAD)) };
}

/** 1초에 몇 칸 가는지: 살짝 밀면 4칸, 끝까지 밀면 28칸 */
export const paceOf = (power) => 4 + 24 * power * power;

/** 누르고 있는 동안 몇 칸 갈지 센다. 민 순간 한 칸, 잠깐 기다렸다가 이어서 간다 */
export function createDrive() {
  let key = '', from = 0, last = 0, left = 0;
  return (aim, now) => {
    if (!aim) { key = ''; return 0; }
    const k = `${aim.dx}|${aim.dy}|${aim.dz}`;
    if (k !== key) { key = k; from = last = now; left = 0; return 1; }
    const gone = Math.min(120, now - last); // 화면이 잠깐 멈췄다 돌아와도 한꺼번에 튀지 않는다
    last = now;
    if (now - from < WAIT) return 0;
    left += (paceOf(aim.power) * gone) / 1000;
    const n = Math.floor(left + 1e-9);
    left -= n;
    return n;
  };
}

/**
 * 보고 있는 방향에서 오른쪽·앞쪽에 가장 가까운 축 (높이는 그대로). 오른쪽과 앞쪽은 늘 서로 다른 축이다
 * @param right, up 카메라의 오른쪽·위쪽 (세계 좌표)
 */
export function stickAxis(right, up, { dx, dy, dz }) {
  if (dz) return [0, 0, dz];
  const x = Math.abs(right[0]) >= Math.abs(right[1]) ? [right[0] < 0 ? -1 : 1, 0] : [0, right[1] < 0 ? -1 : 1];
  if (dx) return [x[0] * dx || 0, x[1] * dx || 0, 0];
  const f = [-x[1], x[0]], turn = up[0] * f[0] + up[1] * f[1] < -0.17 ? -dy : dy; // 아래에서 올려다볼 때는 화면 위쪽이 반대로 간다
  return [f[0] * turn || 0, f[1] * turn || 0, 0];
}

/** 새로 겹친 짝이 있는지: 있을 때만 떨리게 한다 (이미 겹친 채 움직이는 동안에는 떨리지 않는다) */
export const newHits = (before, after) => after.filter((k) => !before.includes(k));
