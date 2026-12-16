// 기판 사진 배치도 2단계 — 사진에서 읽은 부품 글자(실크 참조)를 BOM·배치와 맞춰 제안과 확인 사항으로 만든다.
// 서버(pcbPhotoRead)는 조각마다 글자와 상자(사진 픽셀)만 돌려주고, 판단은 여기서 한다 (검산 가능).
import { photoToMm } from './pcbPhoto.js';

export const TILES_PER_CALL = 6;
const CONF_RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 };

/**
 * 기판 외곽을 덮는 조각들 (사진 픽셀). 한 조각은 최대 30mm 정사각형, 25% 겹침, 바깥 여백 4%.
 * 조각이 너무 많으면(48개 초과) 조각을 키운다.
 */
export function planTiles(board, natural, { maxMm = 30, overlap = 0.25, margin = 0.04, maxTiles = 48 } = {}) {
  const box = board.box || [0, 0, natural.w, natural.h];
  const [wMm, hMm] = board.size_mm;
  const sx = (box[2] - box[0]) / wMm, sy = (box[3] - box[1]) / hMm;
  const mx = (box[2] - box[0]) * margin, my = (box[3] - box[1]) * margin;
  const R = [Math.max(0, box[0] - mx), Math.max(0, box[1] - my), Math.min(natural.w, box[2] + mx), Math.min(natural.h, box[3] + my)];
  let side = maxMm;
  for (;;) {
    const tw = Math.min(side * sx, R[2] - R[0]), th = Math.min(side * sy, R[3] - R[1]);
    const nx = Math.max(1, Math.ceil((R[2] - R[0] - tw * overlap) / (tw * (1 - overlap)) - 1e-9));
    const ny = Math.max(1, Math.ceil((R[3] - R[1] - th * overlap) / (th * (1 - overlap)) - 1e-9));
    if (nx * ny <= maxTiles || side > 400) {
      const step = (n, len, t) => (n === 1 ? 0 : (len - t) / (n - 1));
      const dx = step(nx, R[2] - R[0], tw), dy = step(ny, R[3] - R[1], th);
      const out = [];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const x0 = R[0] + i * dx, y0 = R[1] + j * dy;
        out.push([x0, y0, x0 + tw, y0 + th].map((v) => Math.round(v)));
      }
      return out;
    }
    side *= 1.25;
  }
}

export const chunk = (arr, n = TILES_PER_CALL) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

const center = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const better = (a, b) => {
  const ca = CONF_RANK[a.confidence] || 0, cb = CONF_RANK[b.confidence] || 0;
  if (ca !== cb) return ca > cb;
  if (!!a.part_px !== !!b.part_px) return !!a.part_px;
  return !a.edge && b.edge;
};

/**
 * 겹친 조각에서 같은 글자를 여러 번 읽은 것을 하나로. 같은 참조라도 멀리(15mm 이상) 떨어져 있으면
 * 둘 다 남긴다 (앞뒷면·실크 오타 확인용) — dup 표시.
 */
export function mergeReads(items = [], pxPerMm = 1) {
  const groups = [];
  for (const it of items) {
    const c = center(it.part_px || it.label_px);
    const g = groups.find((x) => x.ref === it.ref && Math.hypot(x.c[0] - c[0], x.c[1] - c[1]) < 15 * pxPerMm);
    if (!g) groups.push({ ref: it.ref, c, best: it, seen: 1 });
    else { g.seen += 1; if (better(it, g.best)) { g.best = it; g.c = c; } }
  }
  const count = {};
  groups.forEach((g) => { count[g.ref] = (count[g.ref] || 0) + 1; });
  return groups.map((g) => ({ ...g.best, seen: g.seen, dup: count[g.ref] > 1 }));
}

const alnum = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
/** IC 인쇄 글자와 BOM 품번이 서로 관계없어 보이는지 (공통 4글자 이상이 없으면 확인 필요) */
export function markingDiffers(marking, part) {
  const m = alnum(marking), p = alnum(part);
  if (m.length < 5 || p.length < 5) return false;
  for (let i = 0; i + 4 <= m.length; i++) if (p.includes(m.slice(i, i + 4))) return false;
  return true;
}

/**
 * 읽은 결과 → 제안과 확인 사항
 * @param reads mergeReads 결과 (사진 픽셀)
 * @param ctx { board, geom: {box}, merged (mergeParts), onBoard (boardItems), moveMm }
 * @returns { proposals: [{ id, kind: new|other(다른 면에 이미 있음)|move|extra, ref, x, y, from, est, confidence, populated, marking, part }], same: [ref], issues: [{ type, ref, text }] }
 */
export function compareReads(reads = [], { board, geom, merged = [], onBoard = [], moveMm = 2.5 }) {
  const b = { ...board, box: geom.box };
  const info = new Map(merged.map((m) => [m.ref, m]));
  const here = new Map(onBoard.map((m) => [m.ref, m]));
  const proposals = [], same = [], issues = [];
  const inside = (x, y) => x >= -1 && y >= -1 && x <= board.size_mm[0] + 1 && y <= board.size_mm[1] + 1;
  for (const r of reads) {
    const [cx, cy] = center(r.part_px || r.label_px);
    const [x, y] = photoToMm(b, cx, cy);
    if (!inside(x, y)) continue;
    const m = info.get(r.ref);
    const est = !r.part_px || r.confidence !== 'HIGH';
    const base = { ref: r.ref, x, y, est, confidence: r.confidence, populated: r.populated, marking: r.marking, part: m?.current || '', dup: r.dup };
    if (r.dup) issues.push({ type: 'dup', ref: r.ref, text: `${r.ref} 글자가 이 면의 두 곳에서 읽혔습니다. 실크 인쇄 오타이거나 잘못 읽은 것일 수 있습니다.` });
    if (!m) {
      proposals.push({ ...base, id: `extra:${r.ref}:${Math.round(x)}:${Math.round(y)}`, kind: 'extra' });
      issues.push({ type: 'not_in_bom', ref: r.ref, text: `${r.ref} 는 기판에 인쇄돼 있지만 BOM 에 없습니다${r.populated === 'YES' ? ' — 부품이 실장돼 있습니다. BOM 누락인지 확인하세요.' : r.populated === 'NO' ? ' (빈 패드).' : '.'}` });
      continue;
    }
    if (m.dnp && r.populated === 'YES') issues.push({ type: 'dnp_populated', ref: r.ref, text: `${r.ref} 는 BOM 에서 삭제·미삽인데 사진에는 부품이 실장돼 있습니다.` });
    if (!m.dnp && r.populated === 'NO') issues.push({ type: 'live_empty', ref: r.ref, text: `${r.ref} (${m.current}) 는 BOM 에 실장으로 되어 있는데 사진에는 빈 패드입니다.` });
    if (r.marking && /^(U|IC|Q)\d/.test(r.ref) && markingDiffers(r.marking, m.current)) issues.push({ type: 'marking', ref: r.ref, text: `${r.ref} 부품 인쇄 "${r.marking}" 이(가) BOM 품번 ${m.current} 와 달라 보입니다. 소형 부품은 약어 인쇄가 많으니 데이터시트의 마킹 코드로 확인하세요.` });
    const p = here.get(r.ref);
    if (!p) proposals.push({ ...base, id: `new:${r.ref}`, kind: m.placed ? 'other' : 'new' });
    else if (Math.hypot(p.x - x, p.y - y) > moveMm) proposals.push({ ...base, id: `move:${r.ref}`, kind: 'move', from: [p.x, p.y] });
    else same.push(r.ref);
  }
  // 같은 참조 제안이 둘이면(두 곳에서 읽힘) 신뢰도 높은 쪽만 기본 선택되게 정렬
  proposals.sort((a, c) => (CONF_RANK[c.confidence] || 0) - (CONF_RANK[a.confidence] || 0) || a.ref.localeCompare(c.ref));
  const seenId = new Set();
  const seenIssue = new Set();
  const uniq = issues.filter((i) => { const k = `${i.type}|${i.ref}`; return seenIssue.has(k) ? false : seenIssue.add(k); });
  return { proposals: proposals.filter((p) => (seenId.has(p.id) ? false : seenId.add(p.id))), same, issues: uniq };
}

/** 고른 제안을 배치에 반영 (그 면 기준). 새 부품은 BOM 정보로 패키지를 정하고, 확실하지 않으면 위치 추정 표시 */
export function applyProposals(layout, boardId, chosen = [], pkgOf = () => 'ETC') {
  let parts = [...(layout.parts || [])];
  for (const p of chosen) {
    const at = parts.findIndex((x) => x.ref === p.ref && x.board_id === boardId);
    const x = Math.round(p.x * 100) / 100, y = Math.round(p.y * 100) / 100;
    if (at >= 0) parts[at] = { ...parts[at], x, y, est: p.est };
    else parts = [...parts, { ref: p.ref, board_id: boardId, x, y, pkg: pkgOf(p.ref), rot: 0, est: p.est, ...(p.kind === 'extra' ? { part: '' } : {}) }];
  }
  return { ...layout, parts };
}

/** 마지막 읽기 결과 요약 (면별 저장용) */
export const readSummary = (res, by) => ({
  at: new Date().toISOString(), by: by || '', found: res.found, applied: res.applied || 0, same: res.same.length,
  issues: res.issues.slice(0, 60).map((i) => ({ type: i.type, ref: i.ref, text: String(i.text).slice(0, 200) })),
});
