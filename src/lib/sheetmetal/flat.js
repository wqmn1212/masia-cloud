// 판금 전개도 DXF → 윤곽·구멍·굽힘선
// 굽힘선: 레이어 이름에 BEND·절곡·벤딩·굽힘이 들어간 선. 레이어 이름이나 가까운 글자의 UP/DOWN·위/아래, 90°·90deg, R0.5 를 읽는다.
import { read, outline, get, n } from '@/components/cad2d/dxf';

const BEND_LAYER = /bend|절곡|벤딩|굽힘|밴딩/i;
const DOWN = /down|\bdn\b|아래|하향/i;
const UP = /up|위|상향/i;
const SKIP = new Set(['TEXT', 'MTEXT', 'ATTRIB', 'ATTDEF', 'DIMENSION', 'INSERT', 'POINT', 'HATCH', 'LEADER', 'SOLID', 'TRACE']);

const area = pts => pts.reduce((s, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return s + x * y2 - x2 * y; }, 0) / 2;
const inside = ([x, y], pts) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
// 이어 붙인 자리의 겹친 점은 삼각형 나누기를 망가뜨린다 (구멍이 메워짐)
const dedupe = l => l.filter((p, i) => { const q = l[(i + 1) % l.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
const same = (a, b, tol) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol;
const textOf = e => e.p.filter(([k]) => k === 1 || k === 3).map(([, s]) => s).join('').replace(/\\[A-Za-z][^;]*;|[{}]/g, '').replace(/%%d/gi, '°');

/** 열린 조각(선·호)을 끝점끼리 이어 닫힌 고리로 만든다 */
export function chain(pieces, tol) {
  const loops = [], open = pieces.map(p => p.slice());
  while (open.length) {
    let cur = open.pop(), grew = true;
    while (grew && !same(cur[0], cur.at(-1), tol)) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const p = open[i], end = cur.at(-1);
        if (same(end, p[0], tol)) cur = cur.concat(p.slice(1));
        else if (same(end, p.at(-1), tol)) cur = cur.concat(p.slice(0, -1).reverse());
        else continue;
        open.splice(i, 1); grew = true; break;
      }
    }
    if (!same(cur[0], cur.at(-1), tol)) throw Error('전개도 윤곽선이 닫혀 있지 않습니다. 끊긴 선을 이어 다시 저장해 주세요.');
    cur.pop();
    if (cur.length >= 3) loops.push(cur);
  }
  return loops;
}

/** 굽힘선 하나에 붙은 각도·방향·R 읽기 */
function bendInfo(layer, text) {
  const s = `${layer} ${text}`;
  const deg = Number(s.match(/(\d+(?:\.\d+)?)\s*(?:°|deg|도)/i)?.[1]);
  const r = Number(s.match(/R\s*(\d+(?:\.\d+)?)/i)?.[1]);
  return { deg: deg > 0 && deg < 180 ? deg : 90, dir: DOWN.test(s) && !UP.test(s.replace(DOWN, '')) ? -1 : 1, r: r >= 0 ? r : null };
}

/**
 * DXF 바이트 → { outline, holes, bends:[{c, deg, dir, r}], width, length, units }
 * 굽힘선이 서로 평행해야 한다. 좌표는 굽힘선이 가로(x)가 되도록 돌려서, u(세로)는 굽힘선과 수직인 방향이다.
 */
export function flatFromDxf(bytes) {
  const { model, units } = read(bytes);
  const pieces = [], closed = [], bendLines = [], texts = [];
  for (const e of model) {
    if (n(e, 60) || n(e, 67)) continue;
    const layer = get(e, 8);
    if (e.type === 'TEXT' || e.type === 'MTEXT') { texts.push({ x: n(e, 10), y: n(e, 20), text: textOf(e), layer }); continue; }
    if (SKIP.has(e.type)) continue;
    if (BEND_LAYER.test(layer)) {
      if (e.type === 'LINE') bendLines.push({ a: [n(e, 10), n(e, 20)], b: [n(e, 11), n(e, 21)], layer });
      continue;
    }
    const pts = outline(e);
    if (pts.length < 2) continue;
    const isClosed = e.type === 'CIRCLE' || ((e.type === 'POLYLINE' || e.type === 'LWPOLYLINE') && (n(e, 70) & 1)) || (e.type === 'ELLIPSE' && same(pts[0], pts.at(-1), 1e-6));
    if (isClosed) { const p = pts.slice(); if (same(p[0], p.at(-1), 1e-6)) p.pop(); if (p.length >= 3) closed.push(p); }
    else pieces.push(pts);
  }
  if (!bendLines.length) return null;
  const all = [...closed, ...pieces].flat();
  const span = Math.max(...all.map(p => p[0])) - Math.min(...all.map(p => p[0])) + Math.max(...all.map(p => p[1])) - Math.min(...all.map(p => p[1]));
  const loops = [...closed, ...chain(pieces, Math.max(1e-3, span * 1e-5))].map(dedupe).filter(l => l.length >= 3);
  if (!loops.length) throw Error('전개도 윤곽선을 찾지 못했습니다.');

  // 굽힘선 방향 통일
  const dir0 = (() => { const { a, b } = bendLines[0]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; })();
  for (const { a, b } of bendLines) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), cross = ((b[0] - a[0]) * dir0[1] - (b[1] - a[1]) * dir0[0]) / l;
    if (Math.abs(cross) > Math.sin(0.5 * Math.PI / 180)) throw Error('굽힘선이 서로 평행하지 않습니다. 지금은 평행한 굽힘(ㄱ·ㄷ·Z 형태)만 접어 볼 수 있습니다.');
  }
  const nrm = [-dir0[1], dir0[0]];
  const rot = ([x, y]) => [x * dir0[0] + y * dir0[1], x * nrm[0] + y * nrm[1]];
  let rl = loops.map(l => l.map(rot));
  rl.sort((p, q) => Math.abs(area(q)) - Math.abs(area(p)));
  const outer = rl[0];
  const holes = rl.slice(1).filter(h => inside(h[0], outer));
  const xs = outer.map(p => p[0]), us = outer.map(p => p[1]);
  const x0 = Math.min(...xs), u0 = Math.min(...us);
  const shift = l => l.map(([x, u]) => [x - x0, u - u0]);
  const bends = bendLines.map(({ a, b, layer }) => {
    const ra = rot(a), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const near = texts.map(t => ({ t, d: Math.min(Math.hypot(t.x - a[0], t.y - a[1]), Math.hypot(t.x - b[0], t.y - b[1]), Math.hypot(t.x - mid[0], t.y - mid[1])) }))
      .filter(({ t, d }) => d < Math.max(20, span * 0.03) && /deg|°|도|up|down|위|아래|R\s*\d/i.test(t.text))
      .sort((p, q) => p.d - q.d)[0];
    return { c: ra[1] - u0, ...bendInfo(layer, near?.t.text || '') };
  }).sort((p, q) => p.c - q.c);
  const length = Math.max(...us) - u0, width = Math.max(...xs) - x0;
  for (const b of bends) if (b.c <= 0 || b.c >= length) throw Error('굽힘선이 전개도 바깥에 있습니다.');
  return { outline: shift(outer), holes: holes.map(shift), bends, width, length, units, area: Math.abs(area(outer)) - holes.reduce((s, h) => s + Math.abs(area(h)), 0) };
}
