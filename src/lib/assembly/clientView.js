// 고객 보기: 조립에서 고객에게 보여도 되는 것만 골라 보기용 파일을 만들고, 고객 화면에서 그것을 움직인다.
// 담는 것은 이름·자리·색·줄인 모양·버튼 동작뿐이다 (형식과 검사는 base44/shared/viewFile.ts). 단가·제조사·부품 번호·전기값·원본 STEP 은 담지 않는다.
import { MAX_VIEW_ITEMS, readView, writeView } from '../../../base44/shared/viewFile.ts';
import { ROLES } from './elec.js';
import { add, boxUnion, boxOf, meshBox, mul, norm, qAxis, qRot, sub } from './math.js';
import { hiddenIds, isFastener, itemColor, shapeKey, withChildren } from './model.js';
import { alwaysOn, glowOf, solve } from './live.js';
import { ease, motorAxis, posesOf, shift, turnedBy } from './motion.js';
import { pickRay } from './snap.js';

const r3 = (v) => Math.round(v * 1000) / 1000, r6 = (v) => Math.round(v * 1e6) / 1e6;
const TRIS = 250000; // 휴대폰에서도 부드럽게 도는 만큼
const STEP_LV = [0.3, 0.6, 1]; // 약·중·강

/** 고객에게 보일 이름. 규격품과 데이터시트 부품은 무엇인지만 적고 번호는 적지 않는다 */
export function viewName(it, plan) {
  if (isFastener(it)) return '체결 부품';
  if (it.src.kind !== 'part' && it.src.kind !== 'std') return it.name;
  const role = plan?.info.get(it.id)?.role;
  return role && role !== 'none' ? ROLES[role]?.label || '전자 부품' : '부품';
}

/** 밖에서 볼 수 있는 부품. 부품 겉면의 점에서 바깥으로 선을 쏘아 막히지 않는 것이 있으면 보이는 부품이다 */
export function outsideIds(items, of, poses = [null]) {
  const seen = new Set(), dirs = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) dirs.push(norm([x + 0.013, y + 0.027, z + 0.041]));
  for (const pose of poses) {
    const list = items.map((i) => ({ id: i.id, p: pose?.get(i.id)?.p || i.p, q: pose?.get(i.id)?.q || i.q, rec: of(i.src) })).filter((i) => i.rec?.pick).map((i) => ({ ...i, shape: i.rec.pick }));
    for (const it of list) {
      if (seen.has(it.id)) continue;
      const { V, F } = it.rec, n = F.length / 3, jump = Math.max(1, Math.floor(n / 48));
      look: for (let t = 0; t < n; t += jump) {
        const [a, b, c] = [0, 1, 2].map((k) => { const v = F[t * 3 + k] * 3; return [V[v], V[v + 1], V[v + 2]]; }), u = sub(b, a), w = sub(c, a), m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        if (Math.hypot(...m) < 1e-9) continue;
        const nn = qRot(it.q, norm(m)), at = add(qRot(it.q, mul(add(add(a, b), c), 1 / 3)), it.p);
        for (const d of dirs) {
          if (d[0] * nn[0] + d[1] * nn[1] + d[2] * nn[2] < 0.2) continue;
          if (!pickRay(list, { o: add(at, mul(nn, 0.02)), d })) { seen.add(it.id); break look; }
        }
      }
    }
  }
  return seen;
}

/** 모양 줄이기: 칸(cell)으로 나눠 가까운 점을 하나로 모은다. 모서리가 뭉개지지 않게 면 방향이 다른 점은 따로 둔다 */
export function slimMesh(V, F, N, cell) {
  const n = V.length / 3;
  if (!N) { // 면 방향이 없으면 삼각형에서 구한다
    N = new Float32Array(V.length);
    for (let t = 0; t < F.length; t += 3) {
      const [a, b, c] = [F[t] * 3, F[t + 1] * 3, F[t + 2] * 3], u = [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]], w = [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]], m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      for (const k of [a, b, c]) for (let j = 0; j < 3; j++) N[k + j] += m[j];
    }
    for (let k = 0; k < N.length; k += 3) { const l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1; N[k] /= l; N[k + 1] /= l; N[k + 2] /= l; }
  }
  const spot = new Map(), sum = [], corner = new Map(), own = new Uint32Array(n), of = [], dir = [];
  for (let i = 0; i < n; i++) {
    const k = i * 3, key = `${Math.round(V[k] / cell)},${Math.round(V[k + 1] / cell)},${Math.round(V[k + 2] / cell)}`;
    let s = spot.get(key);
    if (s === undefined) { s = sum.length; spot.set(key, s); sum.push([0, 0, 0, 0]); }
    const q = sum[s]; q[0] += V[k]; q[1] += V[k + 1]; q[2] += V[k + 2]; q[3]++;
    const c = `${s}|${Math.round(N[k] * 3)},${Math.round(N[k + 1] * 3)},${Math.round(N[k + 2] * 3)}`;
    let o = corner.get(c);
    if (o === undefined) { o = of.length; corner.set(c, o); of.push(s); dir.push([0, 0, 0]); }
    const d = dir[o]; d[0] += N[k]; d[1] += N[k + 1]; d[2] += N[k + 2];
    own[i] = o;
  }
  const tri = [], used = new Map();
  const put = (o) => { let k = used.get(o); if (k === undefined) { k = used.size; used.set(o, k); } return k; };
  for (let t = 0; t < F.length; t += 3) { const [a, b, c] = [own[F[t]], own[F[t + 1]], own[F[t + 2]]]; if (of[a] !== of[b] && of[b] !== of[c] && of[a] !== of[c]) tri.push(put(a), put(b), put(c)); }
  const P = new Float32Array(used.size * 3), D = new Int8Array(used.size * 3);
  for (const [o, k] of used) { const q = sum[of[o]], d = dir[o], l = Math.hypot(...d) || 1; for (let j = 0; j < 3; j++) { P[k * 3 + j] = q[j] / q[3]; D[k * 3 + j] = Math.round((d[j] / l) * 127); } }
  return { P, D, F: tri };
}
function pack(rec, cell, most) {
  let c = cell, m = slimMesh(rec.V, rec.F, rec.N, c);
  const span = Math.max(...[0, 1, 2].map((k) => rec.bbox[k + 3] - rec.bbox[k]));
  while (m.F.length / 3 > most && c < span / 12) { c *= 1.5; m = slimMesh(rec.V, rec.F, rec.N, c); }
  if (!m.F.length) m = slimMesh(rec.V, rec.F, rec.N, Math.max(1e-4, span / 200)); // 아주 작은 부품이 사라지지 않게
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < m.P.length; k++) { const j = k % 3; if (m.P[k] < lo[j]) lo[j] = m.P[k]; if (m.P[k] > hi[j]) hi[j] = m.P[k]; }
  const o = [0, 1, 2].map((k) => r3((lo[k] + hi[k]) / 2)), s = Math.max(1e-6, Math.max(...[0, 1, 2].map((k) => Math.max(hi[k] - o[k], o[k] - lo[k]))) / 32700), n = m.P.length / 3, wide = n > 65535;
  return { head: { n, f: m.F.length / 3, i: wide ? 32 : 16, o, s }, P: Int16Array.from(m.P, (v, k) => Math.round((v - o[k % 3]) / s)), N: m.D, F: wide ? Uint32Array.from(m.F) : Uint16Array.from(m.F) };
}

/** 고객에게 보일 부품 id. deep 이 아니면 밖에서 보이는 것만 (여는 뚜껑이 있으면 열었을 때 보이는 것까지) */
export function viewIds(asm, of, { deep = false, moves = true } = {}) {
  const hidden = hiddenIds(asm.items), items = asm.items.filter((i) => shapeKey(i.src) && !hidden.has(i.id));
  if (deep) return new Set(items.map((i) => i.id));
  const open = moves && asm.run?.moves?.length ? posesOf(asm, { open: Object.fromEntries(asm.run.moves.map((m) => [m.id, 1])) }, (i) => of(i.src)?.bbox || null) : null;
  return outsideIds(items, of, open ? [null, open] : [null]);
}

/** 고객에게 보일 버튼 이름: 손으로 누르는 버튼 머리의 이름. 안에 든 스위치의 이름은 쓰지 않는다 */
const headName = (plan, w, k, plain) => { const it = plan.byId.get(w.cap || w.id); return plain || !it || ['part', 'std'].includes(it.src.kind) ? `버튼 ${k + 1}` : it.name.slice(0, 60); };
/** 버튼마다 무엇이 켜지는지. 전기값은 밝기와 빠르기(0~1)로만 바뀌어 들어간다 */
function actsOf(asm, plan, of, at, plain) {
  const always = alwaysOn(plan), idx = (ids) => ids.map(at).filter((k) => k !== null);
  const outOf = (o, lvs, base) => {
    const got = lvs.map((k) => solve(plan, { lv: { ...base, [o.id]: k }, soc: 100 }).outs[o.id]), items = idx(o.items);
    if (!got.some((d) => d?.on)) return [];
    if (o.role === 'led' || o.role === 'heater') return items.length ? [{ k: 'glow', items, rgb: o.role === 'led' ? glowOf(o) : [255, 90, 30], lv: got.map((d) => r3(o.role === 'led' ? Math.min(1.5, d.light || 0) : Math.min(0.5, (d.light || 0) * 0.4))) }] : [];
    if (o.role !== 'motor') return items.length ? [{ k: 'near', items, lv: got.map((d) => (d.on ? 1 : 0)) }] : [];
    return o.items.flatMap((id) => { // 모터는 저마다 자기 축으로 돈다
      const it = plan.byId.get(id), rec = of(it.src), ids = idx([...turnedBy(asm, id)]);
      if (!rec || !ids.length) return at(id) === null ? [] : [{ k: 'near', items: idx([id]), lv: got.map((d) => (d.on ? 1 : 0)) }];
      const m = motorAxis(it, asm, rec.bbox), ax = norm(qRot(it.q, m.axis)), c = add(qRot(it.q, m.at), it.p);
      return [{ k: 'spin', items: idx([id]), ax: ax.map(r6), at: c.map(r3), ids, lv: got.map((d) => r3(Math.min(1.5, d.speed || 0))) }];
    });
  };
  const acts = plan.sws.map((w, k) => {
    const mine = plan.outs.filter((o) => o.sw === w.id && o.ready), hold = !w.latch && (plan.via === 'wire' || (mine.length && mine.every((o) => o.act === 'hold'))), steps = !w.latch && !hold && mine.some((o) => o.act === 'steps');
    const outs = mine.flatMap((o) => outOf(o, steps ? (o.act === 'steps' ? STEP_LV : [1, 1, 1]) : [1], always)), it = plan.byId.get(w.id), cap = w.cap ? at(w.cap) : null;
    return outs.length ? { n: headName(plan, w, k, plain), hit: idx([w.id, w.cap].filter(Boolean)), cap: cap ?? at(w.id), mode: hold ? 'hold' : steps ? 'steps' : 'toggle', on: (it.on || [0, 0, 1]).map(r3), outs } : null;
  }).filter(Boolean).slice(0, 50);
  return { acts, always: plan.outs.filter((o) => o.ready && !o.sw).flatMap((o) => outOf(o, [1], always)).slice(0, 100) };
}

/**
 * 고객 보기 파일 만들기
 * @param opt { title, note, date, deep: 속까지(자르기·펼치기), live: 버튼 동작, moves: 뚜껑 여닫기, plain: 이름을 빼고 }
 * @returns { bytes, head, ids: 들어간 부품 id, off: 형상이 없어 빠진 부품 이름 }
 */
export function buildView(asm, of, plan, opt) {
  const ids = viewIds(asm, of, opt), want = asm.items.filter((i) => ids.has(i.id)), list = want.filter((i) => of(i.src)).slice(0, MAX_VIEW_ITEMS), off = want.filter((i) => !of(i.src)).map((i) => i.name);
  if (!list.length) throw new Error('보여 줄 부품이 없습니다');
  const slot = new Map(list.map((i, k) => [i.id, k])), at = (id) => slot.get(id) ?? null, keys = [...new Set(list.map((i) => shapeKey(i.src)))], recs = keys.map((k) => of(list.find((i) => shapeKey(i.src) === k).src));
  const whole = list.map((i) => boxOf(of(i.src).bbox, i.p, i.q)).reduce((a, b) => (a ? boxUnion([a, b]) : b), null), diag = Math.hypot(whole[3] - whole[0], whole[4] - whole[1], whole[5] - whole[2]), total = recs.reduce((n, r) => n + r.F.length / 3, 0);
  const meshes = recs.map((r) => pack(r, Math.max(0.05, diag / 4000), total > TRIS ? Math.max(300, ((r.F.length / 3) * TRIS) / total) : Infinity));
  const run = opt.live && plan ? actsOf(asm, plan, of, at, opt.plain) : { acts: [], always: [] };
  const moves = opt.moves === false ? [] : (asm.run?.moves || []).filter((m) => at(m.item) !== null).map((m) => { const o = asm.items.find((i) => i.id === m.item); return { n: opt.plain ? '여닫는 부품' : String(viewName(o, plan)).slice(0, 60), item: at(m.item), ids: [...withChildren(asm.items, m.item)].map(at).filter((k) => k !== null), kind: m.kind, dir: qRot(o.q, m.dir).map(r6), at: m.kind === 'swing' ? add(qRot(o.q, m.at), o.p).map(r3) : null, to: m.to }; });
  const head = {
    v: 1, title: String(opt.title || '제품').slice(0, 80), note: String(opt.note || '').slice(0, 500), date: opt.date, deep: !!opt.deep,
    items: list.map((i) => ({ n: opt.plain ? '' : String(viewName(i, plan)).slice(0, 60), m: keys.indexOf(shapeKey(i.src)), p: i.p.map(r3), q: i.q.map(r6), c: itemColor(i) })), meshes: meshes.map((m) => m.head), ...run, moves,
  };
  return { bytes: writeView(head, meshes), head, ids: new Set(list.map((i) => i.id)), off };
}

// ── 고객 화면: 파일을 읽어 조립처럼 그리고 움직인다
/** 파일 → { head, meshes, items } items 는 3D 화면에 그대로 넘긴다 */
export function openView(bytes) {
  const { head, meshes } = readView(bytes);
  return { head, meshes, items: head.items.map((i, k) => ({ id: `v${k}`, name: i.n, src: { kind: 'step', file: 'view', index: i.m }, p: i.p, q: i.q, color: i.c, parent: null })) };
}
/** 켜지거나 도는 부품을 감싸고 있는 겉 부품. 버튼을 눌렀을 때 속이 보이게 비춘다 */
export function coversOf({ head, meshes, items }) {
  const boxes = items.map((i, k) => boxOf(meshBox(meshes[head.items[k].m].V), i.p, i.q)), size = (b) => (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]);
  const outs = [...head.always, ...head.acts.flatMap((a) => a.outs)].flatMap((o) => o.items), hit = new Set(head.acts.flatMap((a) => a.hit)), out = new Set();
  for (const k of new Set(outs)) {
    const c = [0, 1, 2].map((j) => (boxes[k][j] + boxes[k][j + 3]) / 2);
    boxes.forEach((b, j) => { if (j !== k && !hit.has(j) && size(b) > size(boxes[k]) * 4 && [0, 1, 2].every((n) => c[n] > b[n] && c[n] < b[n + 3])) out.add(`v${j}`); });
  }
  return out;
}
export const viewStart = () => ({ on: {}, down: {}, open: {}, want: {}, spin: {}, turn: {} });
/** 버튼 누르기·떼기 */
export function viewPress(head, s, k, down) {
  const a = head.acts[k];
  if (!a || !!s.down[k] === down) return;
  s.down[k] = down;
  if (a.mode === 'hold') s.on[k] = down ? 1 : 0; else if (down) s.on[k] = a.mode === 'steps' ? ((s.on[k] || 0) + 1) % 4 : s.on[k] ? 0 : 1;
}
const lvOf = (o, n) => (n ? o.lv[Math.min(o.lv.length, n) - 1] : 0);
/** 시간을 dt 초 보내고 3D 에 넘길 값을 만든다 */
export function viewStep(view, s, dt) {
  const { head, items } = view, glow = new Map(), near = new Set(), id = (k) => `v${k}`, pos = new Map(items.map((i) => [i.id, { p: i.p, q: i.q }])), hit = new Set(), go = (ids, dq, c, d) => { const l = ids.map(id); shift(pos, l, dq, c, d); l.forEach((x) => hit.add(x)); };
  const all = [...head.always.map((o, k) => [`a${k}`, o, 1]), ...head.acts.flatMap((a, k) => a.outs.map((o, j) => [`${k}.${j}`, o, s.on[k] || 0]))];
  for (const [key, o, n] of all) {
    const lv = lvOf(o, n);
    if (o.k === 'glow' && lv > 0.01) for (const k of o.items) glow.set(id(k), { rgb: o.rgb, k: lv });
    if (o.k === 'near' && lv) for (const k of o.items) near.add(id(k));
    if (o.k !== 'spin') continue;
    s.spin[key] = (s.spin[key] || 0) + (lv - (s.spin[key] || 0)) * (1 - Math.exp(-dt / (lv ? 0.15 : 0.5)));
    s.turn[key] = ((s.turn[key] || 0) + s.spin[key] * dt * 540) % 360;
    if (s.turn[key]) go(o.ids, qAxis(o.ax, s.turn[key]), o.at, [0, 0, 0]);
  }
  head.acts.forEach((a, k) => { if (s.down[k] && a.cap !== null) { go([a.cap], [0, 0, 0, 1], [0, 0, 0], mul(a.on, -0.5)); near.add(id(a.cap)); } });
  head.moves.forEach((m, k) => {
    const to = s.want[k] || 0, now = s.open[k] || 0;
    if (to !== now) s.open[k] = ease(now, to, dt);
    const v = s.open[k] || 0;
    if (v) { if (m.kind === 'slide') go(m.ids, [0, 0, 0, 1], [0, 0, 0], mul(norm(m.dir), m.to * v)); else go(m.ids, qAxis(norm(m.dir), m.to * v), m.at, [0, 0, 0]); }
  });
  return { pose: new Map([...pos].filter(([k]) => hit.has(k))), glow, near };
}
