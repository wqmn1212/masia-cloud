// 기구 시험 작동: 컨셉 3D 부품에 관절(힌지·슬라이드·연속 회전·누름)을 달아 움직이고,
// 움직이는 동안 다른 부품과 부딪히는지·얼마나 여유가 있는지·제품이 몇 도에서 넘어지는지를 계산한다.
// three.js 없이 순수 계산이라 화면과 검산(scripts/check-mechanism.mjs)이 같은 코드를 쓴다.
// 부품 = 컨셉 부품 {id, name, layer, shape, size{x,y,z}, position{x,y,z}, rotation_deg{x,y,z}} (mm, 앞 = +z, 위 = +y)
// 도형은 conceptScene.js 의 three.js 도형과 같은 크기·회전 규칙(Euler XYZ)을 따른다.

export const JOINT_TYPES = {
  hinge: { label: '힌지 (여닫이)', unit: '°', min: 0, max: 100, note: '뚜껑·문·노브처럼 축을 중심으로 정해진 각도만큼 돈다' },
  slide: { label: '슬라이드 (밀고 당기기)', unit: 'mm', min: 0, max: 40, note: '서랍·트레이·잠금 걸쇠처럼 한 방향으로 움직인다' },
  spin: { label: '연속 회전 (팬·바퀴)', unit: '°', min: 0, max: 360, note: '팬 날개·바퀴·롤러처럼 계속 돈다' },
  press: { label: '누름 (스프링 복귀)', unit: 'mm', min: 0, max: 1.5, note: '버튼처럼 눌렀다 떼면 돌아온다' },
};
// 관절을 움직이는 것: 직접(슬라이더), 뚜껑 조작, 기능(서보 각도·모터·릴레이·버튼·스위치)
export const DRIVE_KINDS = ['servo', 'motor', 'relay', 'button', 'encoder', 'switch'];
export const DEFAULTS = { wall: 2, tol: 0.2, touch: 0.6, inside: 0.6, tipMin: 10, gapWarn: 0.5 };
const SPIN_VIS_DEG = 1440; // 화면에서 모터 최고 속도일 때 초당 도는 각도 (실제 rpm 은 너무 빨라 보이지 않는다)

// ── 3차원 계산 ──
const rad = (d) => ((Number(d) || 0) * Math.PI) / 180;
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const v3 = (o) => [num(o?.x), num(o?.y), num(o?.z)];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mulMV = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const mulTV = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
const mulMM = (a, b) => {
  const r = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
};
/** three.js Euler 'XYZ' 와 같은 회전 행렬 (행 우선) */
export function eulerXYZ(deg) {
  const a = Math.cos(rad(deg?.x)), b = Math.sin(rad(deg?.x)), c = Math.cos(rad(deg?.y)), d = Math.sin(rad(deg?.y)), e = Math.cos(rad(deg?.z)), f = Math.sin(rad(deg?.z));
  const ae = a * e, af = a * f, be = b * e, bf = b * f;
  return [c * e, -c * f, d, af + be * d, ae - bf * d, -b * c, bf - ae * d, be + af * d, a * c];
}
/** 축 u(단위 벡터) 둘레 θ 회전 (로드리게스) */
export function axisAngle(u, deg) {
  const [x, y, z] = norm(u);
  const t = rad(deg), c = Math.cos(t), s = Math.sin(t), k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}
/** 변환 {R, t}: world = R·p + t */
const apply = (T, p) => add(mulMV(T.R, p), T.t);
const invApply = (T, w) => mulTV(T.R, sub(w, T.t));
const compose = (A, B) => ({ R: mulMM(A.R, B.R), t: add(mulMV(A.R, B.t), A.t) }); // A ∘ B
const IDENT = { R: I3, t: [0, 0, 0] };

/** 부품 좌표계 → 세계 좌표 */
export const partFrame = (p) => ({ R: eulerXYZ(p.rotation_deg), t: v3(p.position) });
const dims = (p) => {
  const x = Math.max(0.1, num(p.size?.x, 1)), y = Math.max(0.1, num(p.size?.y, 1));
  return [x, y, Math.max(0.1, num(p.size?.z, x))];
};
/** 도형의 실제 '위쪽' 축 (원통·원뿔·캡슐·원환은 로컬 y 가 회전축) */
export const partAxis = (p) => norm(mulMV(eulerXYZ(p.rotation_deg), [0, 1, 0]));

// ── 부호 거리 함수 (부품 로컬 좌표, mm). 음수 = 안쪽. 타원 단면은 근사 ──
const box2 = (dx, dy) => Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
const sdBox = (q, h) => {
  const dx = Math.abs(q[0]) - h[0], dy = Math.abs(q[1]) - h[1], dz = Math.abs(q[2]) - h[2];
  return Math.min(Math.max(dx, dy, dz), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0));
};
const sdEllipsoid = (q, r) => {
  const k0 = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]);
  const k1 = Math.hypot(q[0] / (r[0] * r[0]), q[1] / (r[1] * r[1]), q[2] / (r[2] * r[2]));
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(r[0], r[1], r[2]);
};
export function sdfLocal(p, q) {
  const [X, Y, Z] = dims(p);
  const shape = p.shape || 'box';
  if (shape === 'box') return sdBox(q, [X / 2, Y / 2, Z / 2]);
  if (shape === 'rounded_box') { const r = Math.min(X, Y, Z) * 0.14; return sdBox(q, [X / 2 - r, Y / 2 - r, Z / 2 - r]) - r; }
  if (shape === 'cylinder') {
    const rx = X / 2, rz = Z / 2;
    const dr = (Math.hypot(q[0] / rx, q[2] / rz) - 1) * Math.min(rx, rz);
    return box2(dr, Math.abs(q[1]) - Y / 2);
  }
  if (shape === 'cone') {
    // three.js 원뿔: 아래(−y/2) 반지름 0.5, 꼭짓점 +y/2
    const s = Math.max(0, Math.min(1, 0.5 - q[1] / Y));
    const rx = X / 2, rz = Z / 2, rm = Math.min(rx, rz);
    const slope = Y / Math.hypot(Y, rm);
    const dr = (Math.hypot(q[0] / rx, q[2] / rz) - s) * rm * slope;
    return box2(dr, Math.abs(q[1]) - Y / 2);
  }
  if (shape === 'sphere') return sdEllipsoid(q, [X / 2, Y / 2, Z / 2]);
  if (shape === 'sphere_cut') {
    // 그릇(얇은 껍데기): 타원체 표면 ± 두께, 자르는 면 위쪽은 없음
    const c = Math.max(-0.95, Math.min(0.95, num(p.cut)));
    const t = Math.max(0.8, Math.min(X, Y, Z) * 0.02);
    const shell = Math.abs(sdEllipsoid(q, [X / 2, Y / 2, Z / 2])) - t;
    return Math.max(shell, q[1] - c * (Y / 2));
  }
  if (shape === 'capsule') {
    const r = Math.min(X, Z, Y) / 2;
    const sx = r / (X / 2), sz = r / (Z / 2);
    const qq = [q[0] * sx, q[1], q[2] * sz];
    const h = Math.max(0, Y / 2 - r);
    const yy = Math.max(-h, Math.min(h, qq[1]));
    return (Math.hypot(qq[0], qq[1] - yy, qq[2]) - r) / Math.max(sx, sz, 1);
  }
  if (shape === 'torus') {
    const tube = Math.min(Y, X / 2 - 0.01) / 2;
    const R = X / 2 - tube;
    return Math.hypot(Math.hypot(q[0], q[2]) - R, q[1]) - tube;
  }
  return sdBox(q, [X / 2, Y / 2, Z / 2]);
}
/** 세계 좌표 점의 부호 거리 */
export const sdfWorld = (p, w, frame = partFrame(p)) => sdfLocal(p, invApply(frame, w));

// ── 표면 점 (로컬 좌표). 간섭 검사에서 이 점들이 다른 부품 안으로 들어가는지 본다 ──
const cache = new Map();
const keyOf = (p) => `${p.shape}|${dims(p).join(',')}|${num(p.cut)}`;
const steps = (L, max = 9) => Math.max(3, Math.min(max, Math.ceil(L / 8) + 1));
const lin = (n) => Array.from({ length: n }, (_, i) => (n === 1 ? 0 : -1 + (2 * i) / (n - 1)));
export function surfaceSamples(p) {
  const key = keyOf(p);
  if (cache.has(key)) return cache.get(key);
  const [X, Y, Z] = dims(p);
  const pts = [];
  const shape = p.shape || 'box';
  if (shape === 'box' || shape === 'rounded_box') {
    const h = [X / 2, Y / 2, Z / 2];
    const n = [steps(X), steps(Y), steps(Z)];
    const r = shape === 'rounded_box' ? Math.min(X, Y, Z) * 0.14 : 0;
    for (let ax = 0; ax < 3; ax++) {
      const a = (ax + 1) % 3, b = (ax + 2) % 3;
      for (const sgn of [-1, 1]) for (const u of lin(n[a])) for (const v of lin(n[b])) {
        const q = [0, 0, 0]; q[ax] = sgn * h[ax]; q[a] = u * h[a]; q[b] = v * h[b];
        if (r > 0) {
          const inner = q.map((c, i) => Math.max(-(h[i] - r), Math.min(h[i] - r, c)));
          const d = sub(q, inner);
          const dl = len(d);
          pts.push(dl > 1e-9 ? add(inner, scale(d, r / dl)) : q);
        } else pts.push(q);
      }
    }
  } else if (shape === 'cylinder' || shape === 'cone' || shape === 'capsule') {
    const m = 24, rings = steps(Y, 7);
    const rr = (y) => (shape === 'cone' ? Math.max(0, 0.5 - y / Y) : 1);
    for (const u of lin(rings)) {
      const y = (u * Y) / 2;
      for (let k = 0; k < m; k++) { const a = (2 * Math.PI * k) / m; pts.push([Math.cos(a) * (X / 2) * rr(y), y, Math.sin(a) * (Z / 2) * rr(y)]); }
    }
    for (const y of shape === 'cone' ? [-Y / 2] : [-Y / 2, Y / 2]) {
      pts.push([0, y, 0]);
      for (const f of [0.35, 0.7]) for (let k = 0; k < 12; k++) { const a = (2 * Math.PI * k) / 12; pts.push([Math.cos(a) * (X / 2) * f * rr(y), y, Math.sin(a) * (Z / 2) * f * rr(y)]); }
    }
  } else if (shape === 'sphere' || shape === 'sphere_cut') {
    const c = shape === 'sphere_cut' ? Math.max(-0.95, Math.min(0.95, num(p.cut))) : 1;
    const t0 = shape === 'sphere_cut' ? Math.acos(c) : 0;
    const lat = 9, lon = 16;
    for (let i = 0; i <= lat; i++) {
      const th = t0 + ((Math.PI - t0) * i) / lat;
      for (let k = 0; k < (i === 0 || i === lat ? 1 : lon); k++) {
        const ph = (2 * Math.PI * k) / lon;
        pts.push([Math.sin(th) * Math.cos(ph) * (X / 2), Math.cos(th) * (Y / 2), Math.sin(th) * Math.sin(ph) * (Z / 2)]);
      }
    }
  } else if (shape === 'torus') {
    const tube = Math.min(Y, X / 2 - 0.01) / 2, R = X / 2 - tube;
    for (let i = 0; i < 24; i++) for (let k = 0; k < 8; k++) {
      const a = (2 * Math.PI * i) / 24, b = (2 * Math.PI * k) / 8;
      pts.push([(R + tube * Math.cos(b)) * Math.cos(a), tube * Math.sin(b), (R + tube * Math.cos(b)) * Math.sin(a)]);
    }
  } else return surfaceSamples({ ...p, shape: 'box' });
  cache.set(key, pts);
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return pts;
}

/** 세계 좌표 상자 (부품 회전을 반영한 8 꼭짓점 기준, 보수적) */
export function worldBox(p, T = partFrame(p)) {
  const [X, Y, Z] = dims(p);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const w = apply(T, [(sx * X) / 2, (sy * Y) / 2, (sz * Z) / 2]);
    for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], w[i]); hi[i] = Math.max(hi[i], w[i]); }
  }
  return { min: lo, max: hi };
}
const unionBox = (boxes) => boxes.reduce((a, b) => ({ min: a.min.map((v, i) => Math.min(v, b.min[i])), max: a.max.map((v, i) => Math.max(v, b.max[i])) }), { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
const boxCenter = (b) => b.min.map((v, i) => (v + b.max[i]) / 2);
const boxSize = (b) => b.max.map((v, i) => v - b.min[i]);
const boxesNear = (a, b, m) => a.min.every((v, i) => v <= b.max[i] + m && b.min[i] <= a.max[i] + m);

// ── 관절 ──
const ID = () => Math.random().toString(36).slice(2, 9);
/** 관절 값 v 에서의 변환 (홈 좌표 기준) */
export function jointTransform(j, v) {
  const u = norm(Array.isArray(j.axis) ? j.axis : [0, 1, 0]);
  if (j.type === 'slide' || j.type === 'press') return { R: I3, t: scale(u, num(v)) };
  const R = axisAngle(u, num(v));
  const o = Array.isArray(j.origin) ? j.origin : [0, 0, 0];
  return { R, t: sub(o, mulMV(R, o)) };
}
/** 저장된 관절을 계산용으로 정리 (빠진 값 채우기) */
export function normalizeJoint(j) {
  const T = JOINT_TYPES[j?.type] ? j.type : 'hinge';
  const def = JOINT_TYPES[T];
  const min = T === 'spin' ? 0 : num(j?.min, def.min);
  const max = T === 'spin' ? 360 : Math.max(min, num(j?.max, def.max));
  return {
    id: j?.id || ID(), name: String(j?.name || def.label), type: T,
    part_ids: [...new Set((j?.part_ids || []).filter(Boolean))],
    axis: norm(Array.isArray(j?.axis) && j.axis.some((x) => num(x)) ? j.axis.map((x) => num(x)) : [0, 1, 0]),
    origin: Array.isArray(j?.origin) ? j.origin.map((x) => num(x)) : [0, 0, 0],
    min, max, drive: j?.drive || 'manual', parent: j?.parent || null,
    travel_s: Math.max(0.1, num(j?.travel_s, 1.5)), auto: !!j?.auto,
  };
}
/** 관절마다 부모까지 이어 붙인 변환 (values: {joint_id: 값}, 없으면 홈) */
export function jointFrames(joints, values = {}) {
  const byId = new Map(joints.map((j) => [j.id, j]));
  const memo = new Map();
  const get = (j, depth = 0) => {
    if (memo.has(j.id)) return memo.get(j.id);
    const own = jointTransform(j, values[j.id] ?? homeValue(j));
    const par = j.parent && byId.get(j.parent) && depth < 6 ? get(byId.get(j.parent), depth + 1) : IDENT;
    const T = compose(par, own);
    memo.set(j.id, T);
    return T;
  };
  joints.forEach((j) => get(j));
  return memo;
}
export const homeValue = (j) => (j.type === 'spin' ? 0 : Math.max(j.min, Math.min(j.max, 0)));
/** 부품 → 그 부품을 움직이는 관절 (먼저 적힌 관절) */
export function partOwners(joints) {
  const m = new Map();
  joints.forEach((j) => j.part_ids.forEach((id) => { if (!m.has(id)) m.set(id, j.id); }));
  return m;
}
/** 관절 j 가 움직이면 같이 움직이는 부품 (자식 관절 부품 포함) */
export function moversOf(joints, jid) {
  const kids = new Set([jid]);
  let grew = true;
  while (grew) { grew = false; joints.forEach((j) => { if (j.parent && kids.has(j.parent) && !kids.has(j.id)) { kids.add(j.id); grew = true; } }); }
  const owners = partOwners(joints);
  return [...owners.entries()].filter(([, o]) => kids.has(o)).map(([id]) => id);
}

const DIR_WORDS = [[[0, 1, 0], '위로'], [[0, -1, 0], '아래로'], [[0, 0, 1], '앞으로'], [[0, 0, -1], '뒤로'], [[1, 0, 0], '오른쪽으로'], [[-1, 0, 0], '왼쪽으로']];
export const dirWord = (v) => DIR_WORDS.reduce((best, [d, w]) => (dot(norm(v), d) > best[0] ? [dot(norm(v), d), w] : best), [-2, ''])[1];

// ── 관절 자동 추정 (이름·위치) ──
const RX = {
  lid: /뚜껑|커버|덮개|상판|상단\s*커버|상부\s*커버|lid|cover|cap\b|hatch/i,
  door: /문$|도어|door|플랩|flap|해치/i,
  drawer: /서랍|트레이|drawer|tray|카트리지|cartridge|슬라이더|slider/i,
  spin: /팬|fan|날개|blade|임펠러|impeller|프로펠러|propeller|바퀴|wheel|롤러|roller|로터|rotor|턴테이블|turntable|회전판|브러시|brush|드럼|drum/i,
  knob: /노브|knob|다이얼|dial|볼륨|volume|조절\s*휠/i,
  button: /버튼|button|키$|key\b|스위치|switch/i,
  notPanel: /손잡이|handle|힌지|hinge|감지|센서|sensor|스위치|switch|자석|magnet|패킹|gasket/i,
  notMove: /그릴|grill|가드|guard|케이스|case|하우징|housing|외장|몸통|본체|body|프레임|frame|받침|base|토출구|흡입구|분무구|노즐|덕트|duct/i,
  touch: /터치|touch|정전/i,
};
// 바깥 면 판단: 부품이 제품 전체 상자의 어느 면에 붙어 있는가 (바닥 제외)
function nearestFace(box, asm) {
  const c = [
    ['top', asm.max[1] - box.max[1], [0, 1, 0]],
    ['front', asm.max[2] - box.max[2], [0, 0, 1]],
    ['back', box.min[2] - asm.min[2], [0, 0, -1]],
    ['right', asm.max[0] - box.max[0], [1, 0, 0]],
    ['left', box.min[0] - asm.min[0], [-1, 0, 0]],
  ];
  return c.sort((a, b) => a[1] - b[1])[0];
}
// 판(뚜껑·문·버튼): 얇은 방향이 뚜렷하면 그 방향이 바깥 면 (제품 가운데에서 어느 쪽인지로 부호). 바닥(−y)은 제외
const FACE_OF = { '0,1': ['right', [1, 0, 0]], '0,-1': ['left', [-1, 0, 0]], '1,1': ['top', [0, 1, 0]], '2,1': ['front', [0, 0, 1]], '2,-1': ['back', [0, 0, -1]] };
function panelFace(box, asm) {
  const sz = boxSize(box);
  const order = [0, 1, 2].sort((a, b) => sz[a] - sz[b]);
  const k = order[0];
  if (sz[k] < sz[order[1]] * 0.5) {
    const sgn = boxCenter(box)[k] >= boxCenter(asm)[k] ? 1 : -1;
    const f = FACE_OF[`${k},${sgn}`];
    if (f) return [f[0], 0, f[1]];
  }
  return nearestFace(box, asm);
}
// 경첩 쪽: 윗면은 뒤, 앞·뒤면은 왼쪽(−x), 옆면은 뒤(−z)에 둔다
const HINGE_W = { top: [0, 0, 1], front: [1, 0, 0], back: [1, 0, 0], right: [0, 0, 1], left: [0, 0, 1] };
/** 면 위의 판(뚜껑·문)을 여는 힌지: 경첩 모서리(안쪽 면) 위치와 바깥으로 열리는 축 */
export function hingeFor(box, faceKey, normal) {
  const w = HINGE_W[faceKey] || [0, 0, 1];
  const c = boxCenter(box), h = scale(boxSize(box), 0.5);
  const half = (d) => Math.abs(d[0]) * h[0] + Math.abs(d[1]) * h[1] + Math.abs(d[2]) * h[2];
  const origin = sub(sub(c, scale(w, half(w))), scale(normal, half(normal)));
  return { axis: norm(cross(w, normal)), origin };
}
/** 판 부품 위에 얹힌 작은 부품 (손잡이·표시등·분무구): 함께 움직인다 */
export function attachedParts(parts, mainId, normal = [0, 1, 0], taken = new Set()) {
  const main = parts.find((p) => p.id === mainId);
  if (!main) return [];
  const mb = worldBox(main);
  const msz = boxSize(mb);
  const mvol = msz[0] * msz[1] * msz[2];
  const k = normal.findIndex((x) => Math.abs(x) > 0.5);
  const sgn = Math.sign(normal[k] || 1);
  return parts.filter((p) => {
    if (p.id === mainId || taken.has(p.id) || p.layer === 'INTERNAL' || p.layer === 'PCB') return false;
    const b = worldBox(p);
    const sz = boxSize(b);
    if (sz[0] * sz[1] * sz[2] >= mvol || !boxesNear(b, mb, 0.8)) return false;
    const c = boxCenter(b);
    // 판의 면 범위 안 + 판의 안쪽 면보다 바깥쪽
    const inFoot = [0, 1, 2].every((i) => i === k || (c[i] >= mb.min[i] - 0.5 && c[i] <= mb.max[i] + 0.5));
    const outward = sgn > 0 ? b.min[k] >= mb.min[k] - 0.5 && c[k] > (mb.min[k] + mb.max[k]) / 2 : b.max[k] <= mb.max[k] + 0.5 && c[k] < (mb.min[k] + mb.max[k]) / 2;
    return inFoot && outward;
  }).map((p) => p.id);
}

/**
 * 컨셉 부품·기능으로 관절 초안을 만든다. 이미 관절이 있는 부품은 건너뛴다.
 * links: simLinks 결과 {part_id: {feature_id, kind}}, lidPartId: 시뮬레이션의 뚜껑 부품
 */
export function suggestJoints(parts, features = [], { links = {}, lidPartId = null, existing = [] } = {}) {
  const list = (parts || []).filter((p) => p && p.id);
  if (!list.length) return [];
  const asm = unionBox(list.map((p) => worldBox(p)));
  const asmSize = boxSize(asm);
  const taken = new Set(existing.flatMap((j) => j.part_ids || [])); // 이미 자기 관절이 있는 부품
  const hostOf = new Map(); // 판 위에 얹혀 같이 움직이는 부품 → 판 관절
  const out = [];
  const featureOf = (pid) => { const l = links[pid]; return l ? features.find((f) => f.id === l.feature_id) || null : null; };
  const push = (j) => {
    const n = normalizeJoint({ ...j, auto: true });
    n.part_ids.forEach((id) => taken.add(id));
    // 판 위 부품이 자기 관절을 가지면 판 관절의 자식으로 (판 관절 목록에서는 뺀다)
    const host = out.find((h) => h.id === hostOf.get(n.part_ids[0]));
    if (host && n.part_ids.length === 1) { n.parent = host.id; host.part_ids = host.part_ids.filter((id) => id !== n.part_ids[0]); }
    out.push(n);
    return n;
  };
  const lidFeature = features.find((f) => f.kind === 'lid');
  // 1) 뚜껑·문 (외장 판) + 그 위에 얹힌 부품. 뚜껑 감지 기능은 처음 찾은 뚜껑(없으면 문)이 움직인다
  let lidDriven = existing.some((j) => j.drive === 'lid');
  list.forEach((p) => {
    if (taken.has(p.id) || hostOf.has(p.id)) return;
    const panel = p.layer === 'SHELL' && !RX.notPanel.test(p.name || '');
    const isLid = p.id === lidPartId || (panel && RX.lid.test(p.name || ''));
    const isDoor = !isLid && panel && RX.door.test(p.name || '');
    if (!isLid && !isDoor) return;
    const b = worldBox(p);
    let [face, , normal] = panelFace(b, asm);
    if (isLid && face !== 'top' && asm.max[1] - b.max[1] < asmSize[1] * 0.2) { face = 'top'; normal = [0, 1, 0]; }
    const { axis, origin } = hingeFor(b, face, normal);
    const extra = attachedParts(list, p.id, normal, new Set([...taken, ...hostOf.keys(), p.id]));
    const lidDrive = !lidDriven && (p.id === lidPartId || (lidFeature && (isLid || !list.some((x) => x.layer === 'SHELL' && (x.id === lidPartId || RX.lid.test(x.name || ''))))));
    if (lidDrive) lidDriven = true;
    const j = push({ name: `${p.name} 열기`, type: 'hinge', part_ids: [p.id, ...extra], axis, origin, min: 0, max: isLid ? 100 : 95, drive: lidDrive ? 'lid' : 'manual' });
    extra.forEach((id) => { taken.delete(id); hostOf.set(id, j.id); });
  });
  // 2) 서랍·트레이
  list.forEach((p) => {
    if (taken.has(p.id) || hostOf.has(p.id) || !RX.drawer.test(p.name || '')) return;
    const b = worldBox(p);
    // 서랍은 앞으로 뺀다. 다른 면에 바짝 붙어 있고(3 mm 안) 앞은 아니면 그 면으로
    const nf = nearestFace(b, asm);
    const normal = nf[1] < 3 && nf[0] !== 'front' && asm.max[2] - b.max[2] >= 3 ? nf[2] : [0, 0, 1];
    const depth = Math.abs(dot(boxSize(b), normal));
    const extra = attachedParts(list, p.id, normal, new Set([...taken, ...hostOf.keys(), p.id]));
    const j = push({ name: `${p.name} 빼기`, type: 'slide', part_ids: [p.id, ...extra], axis: normal, origin: boxCenter(b), min: 0, max: Math.round(depth * 0.8) });
    extra.forEach((id) => { taken.delete(id); hostOf.set(id, j.id); });
  });
  // 3) 기능이 움직이는 부품 (서보·모터) + 이름이 팬·바퀴·노브인 부품
  list.forEach((p) => {
    if (taken.has(p.id)) return;
    const f = featureOf(p.id);
    const nm = p.name || '';
    const ax = partAxis(p);
    const c = v3(p.position);
    if (f?.kind === 'encoder') { push({ name: `${p.name} 돌리기`, type: 'spin', part_ids: [p.id], axis: ax, origin: c, drive: 'manual' }); return; }
    if (f?.kind === 'servo') {
      const b = worldBox(p), sz = boxSize(b), o = [0, 1, 2].sort((x, y) => sz[x] - sz[y]);
      const plate = (p.shape || 'box').includes('box') && sz[o[0]] < sz[o[1]] * 0.5;
      if (plate) {
        // 긴 변(o[2]) 방향이 축, 짧은 변(o[1]) 쪽 한 모서리(제품 가운데에서 먼 쪽 반대 = 안쪽)에 경첩
        const axisV = [0, 0, 0]; axisV[o[2]] = 1;
        const bc = boxCenter(b), mid = boxCenter(asm);
        const k = o[1], side = bc[k] >= mid[k] ? -1 : 1;
        const origin = [...bc]; origin[k] = side < 0 ? b.min[k] : b.max[k];
        push({ name: `${p.name} (서보)`, type: 'hinge', part_ids: [p.id], axis: axisV, origin, min: 0, max: 90, drive: `f:${f.id}` });
      } else push({ name: `${p.name} (서보)`, type: 'hinge', part_ids: [p.id], axis: ax, origin: c, min: 0, max: 180, drive: `f:${f.id}` });
      return;
    }
    if (f?.kind === 'motor' || (RX.spin.test(nm) && !RX.notMove.test(nm))) {
      const linked = new Set(Object.values(links).map((l) => l.feature_id));
      const motor = f?.kind === 'motor' ? f : features.find((x) => x.kind === 'motor' && !linked.has(x.id) && RX.spin.test(x.name || ''));
      push({ name: `${p.name} 회전`, type: 'spin', part_ids: [p.id], axis: ax, origin: c, drive: motor ? `f:${motor.id}` : 'manual' });
      return;
    }
    if (RX.knob.test(nm) && !RX.notMove.test(nm)) push({ name: `${p.name} 돌리기`, type: 'hinge', part_ids: [p.id], axis: ax, origin: c, min: -135, max: 135 });
  });
  // 4) 누르는 버튼 (정전식 터치는 움직이지 않는다)
  list.forEach((p) => {
    if (taken.has(p.id) || RX.touch.test(p.name || '')) return;
    const f = featureOf(p.id);
    const isBtn = f?.kind === 'button' || f?.kind === 'encoder' || (p.layer === 'UI' && RX.button.test(p.name || '') && !RX.notMove.test(p.name || ''));
    if (!isBtn || (f && RX.touch.test(f.name || ''))) return;
    const b = worldBox(p);
    const [, , normal] = panelFace(b, asm);
    push({ name: `${p.name} 누르기`, type: 'press', part_ids: [p.id], axis: scale(normal, -1), origin: boxCenter(b), min: 0, max: 1.5, drive: f ? `f:${f.id}` : 'manual' });
  });
  return out;
}

// ── 간섭 검사 ──
/**
 * 검사 준비: 부품·관절로 쌍(pair)을 만들고, 홈(닫힘) 자세에서 쌍의 관계를 정한다.
 *  - 떨어짐·맞닿음: 단단한 부품끼리 → 겹치면 간섭
 *  - 들어 있음: 외장 안의 부품 → 외장 벽(두께 wall)에 닿거나 뚫고 나가면 간섭
 *  - 원래 겹침: 컨셉에서 이미 겹쳐 놓인 쌍(구멍에 끼운 버튼 등) → 검사 제외로 따로 알린다
 */
export function makeChecker(parts, rawJoints, opts = {}, shared = null) {
  const o = { ...DEFAULTS, ...opts };
  const joints = (rawJoints || []).map(normalizeJoint).filter((j) => j.part_ids.length);
  const P = shared?.P || new Map();
  if (!shared) (parts || []).filter((p) => p && p.id).forEach((p) => P.set(p.id, { p, id: p.id, name: p.name || p.id, frame: partFrame(p), samples: surfaceSamples(p) }));
  joints.forEach((j) => { j.part_ids = j.part_ids.filter((id) => P.has(id)); });
  const owners = partOwners(joints);
  const ownerOf = (id) => owners.get(id) || null;
  const worldOf = (id, frames) => { const own = ownerOf(id); const base = P.get(id).frame; return own && frames?.get(own) ? compose(frames.get(own), base) : base; };

  // 한 쌍의 겹침 깊이·틈. mode: solid | hollowB (b 가 a 를 감쌈) | hollowA
  function pair(a, Ta, b, Tb, mode, wall = o.wall) {
    let depth = -Infinity, gap = Infinity;
    const test = (src, Ts, dst, Td, hollow) => {
      for (const s of src.samples) {
        const d = sdfLocal(dst.p, invApply(Td, apply(Ts, s)));
        if (hollow) { const pen = d + wall; if (pen > depth) depth = pen; if (-pen < gap) gap = -pen; }
        else { if (-d > depth) depth = -d; if (d < gap) gap = d; }
      }
    };
    if (mode === 'hollowB') test(a, Ta, b, Tb, true);
    else if (mode === 'hollowA') test(b, Tb, a, Ta, true);
    else { test(a, Ta, b, Tb, false); test(b, Tb, a, Ta, false); }
    return { depth, gap };
  }
  const insideFrac = (a, b) => a.samples.filter((s) => sdfLocal(b.p, invApply(b.frame, apply(a.frame, s))) < 0).length / Math.max(1, a.samples.length);
  const wallOf = (c) => (c.p.layer === 'SHELL' ? o.wall : null);

  // 쌍 목록: 적어도 하나가 움직이고, 둘이 같은 관절에 묶이지 않은 것 (관절 위치·범위가 바뀌어도 그대로 쓴다)
  let pairs = shared?.pairs;
  let ignored = shared?.ignored;
  if (!pairs) {
    pairs = []; ignored = [];
    const ids = [...P.keys()];
    const homeBox = new Map(ids.map((id) => [id, worldBox(P.get(id).p)]));
    for (let i = 0; i < ids.length; i++) for (let k = i + 1; k < ids.length; k++) {
      const A = P.get(ids[i]), B = P.get(ids[k]);
      const oa = ownerOf(A.id), ob = ownerOf(B.id);
      if ((!oa && !ob) || (oa && oa === ob)) continue;
      const a = oa ? A : B, b = oa ? B : A; // a = 움직이는 쪽
      if (!boxesNear(homeBox.get(a.id), homeBox.get(b.id), o.touch)) { pairs.push({ a: a.id, b: b.id, mode: 'solid', base: 0, wall: o.wall, touch: false }); continue; }
      // 버튼·서랍이 외장을 지나 움직이면 그 외장에는 구멍이 있다고 본다 (안쪽 부품과는 그대로 검사)
      const aj = joints.find((j) => j.id === ownerOf(a.id));
      if ((aj?.type === 'press' || aj?.type === 'slide') && b.p.layer === 'SHELL' && !ownerOf(b.id)) {
        const dir = aj.axis, ca = boxCenter(homeBox.get(a.id)), bb = homeBox.get(b.id);
        // 움직이는 방향 앞쪽에 외장이 있을 때만 (옆에 붙은 외장은 그대로 검사)
        const ahead = [0, 1, 2].every((i) => Math.abs(dir[i]) > 0.5 || (ca[i] >= bb.min[i] - 1 && ca[i] <= bb.max[i] + 1));
        if (ahead) { ignored.push({ a: a.id, b: b.id, depth: 0, opening: true }); continue; }
      }
      let mode = 'solid', base, wall = o.wall;
      const home = pair(a, a.frame, b, b.frame, 'solid');
      if (home.depth > o.touch) {
        const inB = insideFrac(a, b), inA = insideFrac(b, a);
        if (inB >= o.inside && wallOf(b)) { mode = 'hollowB'; wall = wallOf(b); }
        else if (inA >= o.inside && wallOf(a)) { mode = 'hollowA'; wall = wallOf(a); }
        else { ignored.push({ a: a.id, b: b.id, depth: Math.round(home.depth * 10) / 10 }); continue; }
        // 서랍·트레이처럼 외장 밖으로 빼는 부품: 외장에 빼는 구멍이 있다고 보고 그 벽은 검사하지 않는다 (안쪽 부품과는 그대로 검사)
        const sj = joints.find((j) => j.id === ownerOf(a.id));
        if (mode === 'hollowB' && sj?.type === 'slide') { ignored.push({ a: a.id, b: b.id, depth: 0, opening: true }); continue; }
        base = Math.max(0, pair(a, a.frame, b, b.frame, mode, wall).depth);
      } else base = Math.max(0, home.depth);
      // 닫힌 상태에서 이미 맞닿은 쌍(뚜껑과 본체)은 '가장 가까운 틈'에서 뺀다
      pairs.push({ a: a.id, b: b.id, mode, base, wall, touch: mode === 'solid' && home.gap < o.touch });
    }
  }

  /** 지금 자세(values)에서 닿는 쌍. 멀리 떨어진 쌍(상자 기준 near mm 밖)은 건너뛴다 */
  function check(values = {}, { only = null, near = 10 } = {}) {
    const frames = jointFrames(joints, values);
    const T = new Map();
    const Tof = (id) => { if (!T.has(id)) T.set(id, worldOf(id, frames)); return T.get(id); };
    const B = new Map();
    const Bof = (id) => { if (!B.has(id)) B.set(id, worldBox(P.get(id).p, Tof(id))); return B.get(id); };
    const hits = [];
    let closest = null;
    for (const pr of pairs) {
      if (only && !only(pr)) continue;
      if (pr.mode === 'solid' && !boxesNear(Bof(pr.a), Bof(pr.b), near)) continue;
      const r = pair(P.get(pr.a), Tof(pr.a), P.get(pr.b), Tof(pr.b), pr.mode, pr.wall);
      const over = r.depth - pr.base;
      if (over > o.tol) hits.push({ a: pr.a, b: pr.b, depth: Math.round(over * 10) / 10, mode: pr.mode });
      else if (pr.base <= 0 && !pr.touch && Number.isFinite(r.gap) && (!closest || r.gap < closest.gap)) closest = { a: pr.a, b: pr.b, gap: Math.round(Math.max(0, r.gap) * 10) / 10 };
    }
    return { hits: hits.sort((x, y) => y.depth - x.depth), closest };
  }

  /** 관절 하나를 범위 끝까지 움직이며 검사 (다른 관절은 others 값, 없으면 홈) */
  function sweep(jid, { n = null, others = {} } = {}) {
    const j = joints.find((x) => x.id === jid);
    if (!j) return null;
    const movers = new Set(moversOf(joints, j.id));
    const span = j.max - j.min;
    const count = n || (j.type === 'spin' ? 24 : j.type === 'press' ? 6 : j.type === 'hinge' ? Math.min(60, Math.max(8, Math.ceil(span / 2.5))) : Math.min(60, Math.max(6, Math.ceil(span / 1.5))));
    const home = homeValue(j);
    const vals = Array.from({ length: count + 1 }, (_, i) => j.min + (span * i) / count);
    if (!vals.some((v) => Math.abs(v - home) < 1e-9)) vals.push(home);
    vals.sort((x, y) => x - y);
    const only = (pr) => movers.has(pr.a) !== movers.has(pr.b);
    const samples = vals.map((v) => {
      const r = check({ ...others, [j.id]: v }, { only });
      return { v: Math.round(v * 100) / 100, hits: r.hits, closest: r.closest };
    });
    // 홈에서 양쪽으로 걸림 없이 갈 수 있는 끝
    const reach = (arr) => { let last = arr[0]?.v ?? home; for (const s of arr) { if (s.hits.length) break; last = s.v; } return last; };
    const bad = samples.filter((s) => s.hits.length);
    const first = [...bad].sort((x, y) => Math.abs(x.v - home) - Math.abs(y.v - home))[0] || null;
    const close = samples.filter((s) => s.closest).sort((x, y) => x.closest.gap - y.closest.gap)[0] || null;
    const maxDepth = samples.reduce((m, s) => Math.max(m, ...s.hits.map((h) => h.depth)), 0);
    return {
      joint_id: j.id, name: j.name, type: j.type, unit: JOINT_TYPES[j.type].unit, min: j.min, max: j.max,
      clear: !bad.length, samples, free: [reach(samples.filter((s) => s.v <= home).reverse()), reach(samples.filter((s) => s.v >= home))], maxDepth,
      first: first ? { v: first.v, ...first.hits[0] } : null,
      closest: close ? { v: close.v, ...close.closest } : null,
    };
  }

  /** 관절 위치·범위만 바꿔 다시 검사 (부품 쌍은 그대로) */
  const withJoints = (next) => makeChecker(parts, next, opts, { P, pairs, ignored });
  const api = { joints, pairs, ignored, check, sweep, withJoints, partName: (id) => P.get(id)?.name || id, options: o };
  return api;
}

const fmtV = (v, unit) => `${Math.round(v * 10) / 10}${unit}`;
/** 간섭 결과를 사람이 읽는 문장으로 */
export function describeSweep(r, nameOf = (id) => id) {
  if (!r) return '';
  const range = r.type === 'spin' ? '한 바퀴 내내' : `${fmtV(r.min, r.unit)} ~ ${fmtV(r.max, r.unit)}`;
  if (r.clear) {
    const c = r.closest;
    return `${range} 걸림 없음${c && c.gap < 10 ? ` · 가장 가까울 때 ${nameOf(c.a)} ↔ ${nameOf(c.b)} ${c.gap} mm` : ''}`;
  }
  const f = r.first;
  return `${fmtV(f.v, r.unit)}에서 ${nameOf(f.a)} ↔ ${nameOf(f.b)} ${f.depth} mm 겹침${r.type !== 'spin' ? ` (걸림 없이 ${fmtV(r.free[0], r.unit)} ~ ${fmtV(r.free[1], r.unit)})` : ''}`;
}

/**
 * 고치기 제안: 힌지는 축 위치를 1~10 mm 옮겨 보고, 모든 관절은 움직이는 범위를 줄여 보며, 회전은 지름을 줄인다.
 * checker: makeChecker 결과, 돌려줌 [{ text, patch? (관절에 덮어쓸 값) }]
 */
export function fixSuggestions(checker, jid, result) {
  if (!checker || !result || result.clear) return [];
  const j = checker.joints.find((x) => x.id === jid);
  if (!j) return [];
  const out = [];
  const unit = JOINT_TYPES[j.type].unit;
  if (j.type === 'hinge') {
    const e1 = norm(Math.abs(j.axis[1]) > 0.9 ? cross(j.axis, [0, 0, 1]) : cross(j.axis, [0, 1, 0]));
    const e2 = norm(cross(j.axis, e1));
    const n = Math.min(24, Math.max(8, Math.ceil((j.max - j.min) / 5)));
    let best = null;
    for (let d = 1; d <= 10 && !best; d++) {
      for (const e of [e1, scale(e1, -1), e2, scale(e2, -1)]) {
        const cand = { ...j, origin: add(j.origin, scale(e, d)) };
        const c2 = checker.withJoints(checker.joints.map((x) => (x.id === j.id ? cand : x)));
        // 거칠게 먼저 보고, 걸림 없으면 원래 촘촘함으로 다시 확인 (제안대로 고쳤는데 다시 걸리지 않게)
        // 걸림이 없을 뿐 아니라 사출 공차를 생각한 틈(gapWarn, 0.5 mm)도 남는 위치만
        const roomy = (r) => r?.clear && !(r.closest && r.closest.gap < checker.options.gapWarn);
        if (roomy(c2.sweep(j.id, { n })) && roomy(c2.sweep(j.id))) { best = { d, e, origin: cand.origin }; break; }
      }
    }
    if (best) out.push({ text: `힌지 축을 ${dirWord(best.e)} ${best.d} mm 옮기면 ${fmtV(j.min, unit)} ~ ${fmtV(j.max, unit)} 걸림 없이 움직입니다 (틈 ${checker.options.gapWarn} mm 이상).`, patch: { origin: best.origin.map((x) => Math.round(x * 10) / 10) } });
  }
  if (j.type === 'spin') out.push({ text: `도는 부품의 바깥 지름을 ${Math.ceil((result.maxDepth + 0.5) * 2)} mm 줄이거나, 닿는 부품을 ${Math.ceil(result.maxDepth + 0.5)} mm 이상 떨어뜨리세요.` });
  else {
    const free = j.max > 0 ? result.free[1] : result.free[0];
    const margin = j.type === 'hinge' ? 2 : j.type === 'press' ? 0.1 : 1;
    const nm = Math.floor((free - margin) * 10) / 10;
    if (nm > Math.max(j.min, 0) && nm < j.max) out.push({ text: `${j.type === 'hinge' ? '여는 각도' : j.type === 'press' ? '누름 깊이' : '움직이는 거리'}를 ${fmtV(nm, unit)}까지로 줄이면 걸리지 않습니다 (여유 ${margin}${unit}).`, patch: { max: nm } });
  }
  return out;
}

// ── 무게·무게중심·넘어짐 ──
const ELL = (a, b) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); // 타원 둘레 (라마누잔)
function volumeArea(p) {
  const [X, Y, Z] = dims(p);
  const s = p.shape || 'box';
  if (s === 'cylinder') return { vol: (Math.PI * X * Z * Y) / 4, area: ELL(X / 2, Z / 2) * Y + (Math.PI * X * Z) / 2 };
  if (s === 'cone') return { vol: (Math.PI * X * Z * Y) / 12, area: (ELL(X / 2, Z / 2) / 2) * Math.hypot(Y, Math.min(X, Z) / 2) + (Math.PI * X * Z) / 4 };
  if (s === 'sphere' || s === 'sphere_cut') {
    const a = X / 2, b = Y / 2, c = Z / 2, q = 1.6;
    const area = 4 * Math.PI * (((a * b) ** q + (a * c) ** q + (b * c) ** q) / 3) ** (1 / q);
    if (s === 'sphere') return { vol: (4 / 3) * Math.PI * a * b * c, area };
    const keep = (1 - Math.max(-0.95, Math.min(0.95, num(p.cut)))) / 2;
    return { vol: area * keep * Math.max(0.8, Math.min(X, Y, Z) * 0.02) * 2, area: area * keep, shellOnly: true };
  }
  if (s === 'capsule') { const r = Math.min(X, Z, Y) / 2; return { vol: (Math.PI * X * Z * Math.max(0, Y - 2 * r)) / 4 + (4 / 3) * Math.PI * (X / 2) * r * (Z / 2), area: ELL(X / 2, Z / 2) * Y }; }
  if (s === 'torus') { const t = Math.min(Y, X / 2 - 0.01) / 2, R = X / 2 - t; return { vol: 2 * Math.PI * Math.PI * R * t * t, area: 4 * Math.PI * Math.PI * R * t }; }
  const k = s === 'rounded_box' ? 0.96 : 1;
  return { vol: X * Y * Z * k, area: 2 * (X * Y + Y * Z + X * Z) * k };
}
// g/cm³. 외장은 속이 빈 껍데기(살두께 wall)로, 나머지는 채움 비율을 넣은 평균 밀도로 본다
const DENSITY = [
  [/강판|철판|스틸|steel|무게판|무게추|weight\s*plate/i, 7.8],
  [/방열판|알루미늄|aluminum|aluminium|heat\s*sink/i, 2.7],
  [/배터리|battery|전지|cell/i, 2.4],
  [/모터|motor/i, 2.2],
  [/변압기|transformer|코일|coil|자석|magnet/i, 4.5],
  [/기판|pcb/i, 1.85],
  [/물통|사료\s*통|탱크|tank|reservoir|hopper|호퍼|용기|container|bottle|병$/i, 0.2], // 속이 빈 통 (벽 무게만)
  [/필터|filter/i, 0.12],
  [/팬|fan|날개|blade/i, 0.3],
];
/** 부품별 추정 무게 (g). overrides: {part_id: g} 가 있으면 그 값 */
export function massModel(parts, overrides = {}, wall = DEFAULTS.wall) {
  return (parts || []).filter((p) => p && p.id).map((p) => {
    const ov = Number(overrides?.[p.id]);
    const { vol, area, shellOnly } = volumeArea(p);
    let g;
    let how;
    if (p.layer === 'SHELL' || shellOnly) {
      const rho = p.finish === 'metal' ? 2.7 : p.finish === 'glass' ? 1.2 : p.finish === 'rubber' ? 1.15 : 1.05;
      const t = Math.min(wall, Math.min(...dims(p)) / 2);
      g = Math.min(area * t, vol) * rho / 1000;
      how = `껍데기 ${t} mm × ${rho} g/cm³`;
    } else {
      const hit = DENSITY.find(([re]) => re.test(p.name || '')); // 설명(role)에는 다른 부품 이름이 섞여 이름만 본다
      const rho = hit ? hit[1] : p.layer === 'PCB' ? 1.85 : p.finish === 'metal' ? 2.5 : p.layer === 'UI' ? 1.1 : 0.6;
      g = (vol * rho) / 1000;
      how = `부피 × ${rho} g/cm³`;
    }
    return { id: p.id, name: p.name || p.id, g: Number.isFinite(ov) && ov > 0 ? ov : Math.round(g * 10) / 10, est: Math.round(g * 10) / 10, how, override: Number.isFinite(ov) && ov > 0 };
  });
}

// 2D 볼록 껍질 (x, z), 반시계
function hull(pts) {
  const P = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (P.length < 3) return P;
  const crs = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && crs(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && crs(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
// 볼록 껍질의 최소 폭 (각 변에서 가장 먼 점까지 거리 중 최소)
function hullWidth(h) {
  if (h.length < 3) return 0;
  let w = Infinity;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    w = Math.min(w, Math.max(...h.map((p) => Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / L)));
  }
  return w;
}
const SIDE = (nx, nz) => (Math.abs(nz) >= Math.abs(nx) ? (nz > 0 ? '앞' : '뒤') : nx > 0 ? '오른쪽' : '왼쪽');
/**
 * 넘어짐: 무게중심과 바닥에 닿는 면(볼록 껍질)으로, 어느 쪽으로 몇 도 기울이면 넘어지는지 계산한다.
 * values: 관절 자세 (예: 뚜껑을 연 상태). 돌려줌 { com:[x,y,z], mass_g, angle, side, sides:{앞,뒤,왼쪽,오른쪽}, footprint }
 */
export function tipStability(parts, rawJoints = [], values = {}, { mass = {}, wall = DEFAULTS.wall } = {}) {
  const list = (parts || []).filter((p) => p && p.id);
  if (!list.length) return null;
  const joints = (rawJoints || []).map(normalizeJoint);
  const owners = partOwners(joints);
  const frames = jointFrames(joints, values);
  const Tof = (p) => { const o = owners.get(p.id); return o && frames.get(o) ? compose(frames.get(o), partFrame(p)) : partFrame(p); };
  const masses = new Map(massModel(list, mass, wall).map((m) => [m.id, m.g]));
  let M = 0; let com = [0, 0, 0];
  const pts = [];
  let minY = Infinity;
  list.forEach((p) => {
    const T = Tof(p);
    const g = masses.get(p.id) || 0;
    M += g; com = add(com, scale(apply(T, [0, 0, 0]), g));
    surfaceSamples(p).forEach((s) => { const w = apply(T, s); pts.push(w); if (w[1] < minY) minY = w[1]; });
  });
  if (M <= 0) return null;
  com = scale(com, 1 / M);
  // 바닥에 닿는 점들. 둥근 바닥은 한 점·한 줄만 닿으므로, 앞뒤·좌우로 폭이 생길 때까지 닿는 띠를 높이의 10 %까지 넓혀 본다
  const maxY = Math.max(...pts.map((w) => w[1]));
  const span = Math.max(...['0', '2'].map((k) => Math.max(...pts.map((w) => w[k])) - Math.min(...pts.map((w) => w[k]))));
  let band = 1.5, foot = [];
  while (band <= Math.max(1.5, (maxY - minY) * 0.1)) {
    foot = hull(pts.filter((w) => w[1] <= minY + band).map((w) => [w[0], w[2]]));
    if (foot.length >= 3 && hullWidth(foot) >= span * 0.08) break;
    band *= 1.4;
  }
  if (foot.length >= 3 && hullWidth(foot) < span * 0.08) foot = [];
  const h = com[1] - minY;
  const sides = {};
  let best = null;
  if (foot.length >= 3) {
    for (let i = 0; i < foot.length; i++) {
      const a = foot[i], b = foot[(i + 1) % foot.length];
      const ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez) || 1;
      const nx = ez / L, nz = -ex / L; // 반시계 껍질의 바깥 법선
      const dist = -((com[0] - a[0]) * nx + (com[2] - a[1]) * nz); // 안쪽 양수
      const ang = (Math.atan2(dist, Math.max(h, 0.1)) * 180) / Math.PI;
      const side = SIDE(nx, nz);
      if (sides[side] == null || ang < sides[side]) sides[side] = Math.round(ang * 10) / 10;
      if (!best || ang < best.ang) best = { ang, side };
    }
  }
  return {
    com: com.map((x) => Math.round(x * 10) / 10), mass_g: Math.round(M), height: Math.round(h * 10) / 10,
    angle: best ? Math.round(best.ang * 10) / 10 : null, side: best?.side || '—', sides, footprint: foot.length,
    rounded: band > 1.5, // 둥근 바닥: 닿는 면을 넓혀 잡은 근사
  };
}

// ── 시뮬레이터와 연결: 관절 값 정하기 (화면 매 프레임) ──
/**
 * s: deviceSim 상태, st: 관절별 기억(회전 각도·이동 위치), dt: 실제 지난 초
 * drive: 'manual' (s.input.joints[id]) · 'lid' (뚜껑 조작) · 'f:<기능 id>' (서보 각도·모터·릴레이·버튼·스위치)
 */
export function driveValue(j, s, st, dt) {
  const lo = j.min, hi = j.max;
  const manual = s?.input?.joints?.[j.id];
  const d = String(j.drive || 'manual');
  const fid = d.startsWith('f:') ? d.slice(2) : null;
  const f = fid ? (s?.features || []).find((x) => x.id === fid) : null;
  if (j.type === 'spin') {
    const speed = f ? (f.kind === 'motor' ? s.phys?.motor?.[f.id] || 0 : (s.out?.[f.id] || 0) > 0 ? 1 : 0) : Math.max(0, Math.min(1, num(manual) / 100));
    st[j.id] = (((st[j.id] || 0) + speed * SPIN_VIS_DEG * dt) % 360 + 360) % 360;
    return st[j.id];
  }
  const clamp = (v) => Math.max(Math.min(lo, hi), Math.min(Math.max(lo, hi), v));
  if (d === 'lid' && s?.input) return clamp(lo + (hi - lo) * num(s.input.lid));
  if (f) {
    if (f.kind === 'servo') return clamp(lo + ((hi - lo) * Math.max(0, Math.min(180, s.phys?.servo?.[f.id] || 0))) / 180);
    if (f.kind === 'button' || f.kind === 'encoder') return s.input?.pressed?.[f.id] ? hi : lo;
    if (f.kind === 'switch') return s.input?.switches?.[f.id] ? hi : lo;
    // 모터·릴레이(솔레노이드) 등: 켜져 있으면 끝까지, 꺼지면 처음으로 (이동 시간 travel_s)
    const target = (s.out?.[f.id] || 0) > 0 ? hi : lo;
    const cur = st[j.id] ?? lo;
    const stepV = (Math.abs(hi - lo) / Math.max(0.1, j.travel_s)) * dt;
    st[j.id] = Math.abs(target - cur) <= stepV ? target : cur + Math.sign(target - cur) * stepV;
    return st[j.id];
  }
  return clamp(manual ?? homeValue(j));
}
/** 관절 값을 조작하는 쪽 설명 */
export function driveText(j, features = []) {
  const d = String(j.drive || 'manual');
  if (d === 'lid') return '뚜껑 조작';
  if (d.startsWith('f:')) { const f = features.find((x) => x.id === d.slice(2)); return f ? `${f.name}${f.kind === 'servo' ? ' 각도' : f.kind === 'motor' ? ' (모터)' : ''}` : '연결 끊김'; }
  return '직접 움직이기';
}
/** 관절에 연결할 수 있는 기능 */
export const driveFeatures = (features = []) => features.filter((f) => DRIVE_KINDS.includes(f.kind));
