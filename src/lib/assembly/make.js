// 마무리: 조립한 부품을 사출·판금·기판·구매품으로 나누고, 금형 검사 결과와 단가를 모아 부품표와 견적 초안을 만든다.
// 조립 파일에는 사람이 고른 것과 금형 검사 요약만 담는다 (asm.make). 공장 단가와 원가 합계는 담지 않는다.
//   make: { name, qty, fit, pack, tex, draft, rows: { [원본 형상 열쇠]: { as, mat, unit, fin, cav, pull } }, mold: { [형상 열쇠]: 검사 요약 } }
import { STD_PARTS } from '../cad/stdParts.js';
import { MATERIAL_OPTIONS, computeWeightG, guessMaterial } from '../materialGuess.js';
import { analyzeMesh } from '../meshVolume.js';
import { estimateMoldParams } from '../moldEstimate.js';
import { materialKeyFromGuess } from '../moldReview/materials.js';
import { classifyPartForMolding } from '../moldReview/partFilter.js';
import { normKey, resolvePrice } from '../devkit/partPricing.js';
import { baseKey, hiddenIds, partKey, shapeKey } from './model.js';
import { isLocal } from './partData.js';

/** 만드는 방법. mold 만 금형 검사와 사출 원가에 들어간다 */
export const AS = { mold: '사출', metal: '판금·가공', board: '기판', buy: '구매품', skip: '빼기' };
export const AS_CN = { mold: '注塑件', metal: '钣金·机加工', board: '电路板', buy: '外购件', skip: '' };
export const FINISH = { RAW: ['없음', '无'], PAINT: ['도장', '喷涂'], PLATING: ['도금', '电镀'], NCVM: ['NCVM', 'NCVM'], PRINT: ['인쇄', '印刷'], OTHER: ['기타', '其他'] };
export const PULLS = { auto: '자동', 'z+': '위로', 'z-': '아래로', 'y-': '앞으로', 'y+': '뒤로', 'x-': '왼쪽으로', 'x+': '오른쪽으로' };
export const FIT_KRW = 1500, PACK_KRW = 900; // 조립·포장비의 처음 값 (원, 시제품 원가 화면과 같은 값)

const num = (v, lo, hi) => { if (v === '' || v == null) return null; const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const text = (v, n) => String(v ?? '').trim().slice(0, n);
const MATS = new Set(MATERIAL_OPTIONS.map((m) => m.material));

const cleanRow = (r) => ({
  ...(AS[r?.as] ? { as: r.as } : {}), ...(MATS.has(r?.mat) ? { mat: r.mat } : {}), ...(FINISH[r?.fin] && r.fin !== 'RAW' ? { fin: r.fin } : {}), ...(PULLS[r?.pull] && r.pull !== 'auto' ? { pull: r.pull } : {}),
  ...(num(r?.unit, 0.01, 1e8) != null ? { unit: Number(r.unit) } : {}), ...(num(r?.cav, 1, 64) != null ? { cav: Math.round(Number(r.cav)) } : {}),
});
const cleanMold = (m) => ({ sig: text(m.sig, 80), mat: text(m.mat, 12), hi: Math.round(num(m.hi, 0, 999) ?? 0), mid: Math.round(num(m.mid, 0, 999) ?? 0), slide: Math.round(num(m.slide, 0, 99) ?? 0), lifter: Math.round(num(m.lifter, 0, 99) ?? 0), area: num(m.area, 0, 1e5) ?? 0, ton: num(m.ton, 0, 1e4) ?? 0, wall: num(m.wall, 0, 999) ?? 0, pull: text(m.pull, 20), at: text(m.at, 30) });
/** 저장된 값 정리. 조립에 없는 부품의 값은 걷어 낸다 */
export function cleanMake(raw, items) {
  if (!raw || typeof raw !== 'object') return null;
  const bases = new Set(items.map((i) => baseKey(i.src))), shapes = new Set(items.map((i) => shapeKey(i.src))), rows = {}, mold = {};
  for (const [k, r] of Object.entries(raw.rows || {})) { const c = bases.has(k) ? cleanRow(r) : {}; if (Object.keys(c).length) rows[k] = c; }
  for (const [k, m] of Object.entries(raw.mold || {})) if (shapes.has(k) && m?.sig) mold[k] = cleanMold(m);
  const out = {
    ...(text(raw.name, 60) ? { name: text(raw.name, 60) } : {}), ...(num(raw.qty, 1, 1e6) != null ? { qty: Math.round(Number(raw.qty)) } : {}),
    ...(num(raw.fit, 0, 1e7) != null ? { fit: Number(raw.fit) } : {}), ...(num(raw.pack, 0, 1e7) != null ? { pack: Number(raw.pack) } : {}),
    ...(num(raw.tex, 0.001, 0.2) != null ? { tex: Number(raw.tex) } : {}), ...(num(raw.draft, 0, 10) != null ? { draft: Number(raw.draft) } : {}),
    ...(Object.keys(rows).length ? { rows } : {}), ...(Object.keys(mold).length ? { mold } : {}),
  };
  return Object.keys(out).length ? out : null;
}
export const withMake = (asm, patch) => { const make = cleanMake({ ...asm.make, ...patch }, asm.items), { make: _, ...rest } = asm; return make ? { ...rest, make } : rest; };
/** 한 줄 고치기. null 을 주면 처음 값으로 돌아간다 */
export const withRow = (asm, key, patch) => withMake(asm, { rows: { ...asm.make?.rows, [key]: { ...asm.make?.rows?.[key], ...patch } } });

/** 설계 재질 이름 → 사출 재질 목록의 이름. 사출 재질이 아니면 null */
export function plasticOf(name) {
  const n = String(name || '').trim();
  if (MATS.has(n)) return n;
  return /^PC\/ABS/i.test(n) ? 'PC/ABS' : /^(PC|PP|ABS|PMMA|TPU|POM|LSR)\b/i.exec(n)?.[1].toUpperCase() || (/나일론|nylon|^PA\d/i.test(n) ? 'NYLON' : /실리콘/.test(n) ? '실리콘' : null);
}
const METAL = /강판|강철|스테인리스|알루미늄|아연|황동판|steel|SUS|SPCC/i, BOARD = /FR-?4|MCPCB|기판/i;

/** 처음에 무엇으로 볼지. why: 그렇게 본 까닭, sure: 이름 짐작이 아니라 부품 자료로 안 것 */
export function guessAs(src, { name = '', mat = '', tri = 0, size = [0, 0, 0] } = {}) {
  if (src.kind === 'std') return { as: 'buy', sure: true, why: '표준 부품' };
  if (src.kind === 'part') return { as: 'buy', sure: true, why: isLocal(src) ? '부품표·채팅으로 넣은 부품' : '데이터시트 부품' };
  if (src.kind === 'draw') return { as: 'mold', mat: 'ABS', why: '직접 그린 부품' };
  if (src.kind === 'block') return src.shape === 'board' ? { as: 'board', sure: true, why: '기판' } : { as: 'buy', why: '치수만 잡은 부품' };
  if (src.kind === 'design') {
    const p = plasticOf(mat);
    if (p) return { as: 'mold', mat: p, sure: true, why: '기본 케이스 재질' };
    return BOARD.test(mat) ? { as: 'board', sure: true, why: mat } : METAL.test(mat) ? { as: 'metal', sure: true, why: mat } : { as: 'buy', sure: true, why: mat || '구매품' };
  }
  const c = classifyPartForMolding({ part_name: name, triangle_count: tri, bbox_x_mm: size[0], bbox_y_mm: size[1], bbox_z_mm: size[2] });
  if (!c.molded) return { as: c.reason === '기판' ? 'board' : 'buy', why: `이름으로 짐작: ${c.reason}` };
  const g = guessMaterial(name);
  return { as: 'mold', mat: g.is_purchased ? 'ABS' : g.material, why: '이름으로 짐작' };
}

const measured = new WeakMap();
const measure = (rec) => { let m = measured.get(rec); if (!m) { m = analyzeMesh(rec.V, rec.F); measured.set(rec, m); } return m; };
/** 모양이 바뀌었는지 보는 표시: 삼각형 수, 크기, 부피 */
export const sigOf = (rec) => { const m = measure(rec); return [rec.F.length / 3, r2(m.bbox_x_mm), r2(m.bbox_y_mm), r2(m.bbox_z_mm), Math.round(m.volume_cm3 * 1000)].join('_'); };

/**
 * 부품표 줄: 같은 모양끼리 묶는다. 숨긴 부품은 빠진다
 * @param look { of(src) → 형상, matOf(src) → 설계 재질, volumeOf(src) → 정확한 부피(mm³)가 있으면 }
 */
export function makeRows(asm, look) {
  const hidden = hiddenIds(asm.items), by = new Map(), all = new Set(asm.items.map((i) => i.name));
  for (const it of asm.items) { const k = shapeKey(it.src); if (!k || hidden.has(it.id)) continue; if (!by.has(k)) by.set(k, []); by.get(k).push(it); }
  return [...by].map(([key, items], i) => {
    const it = items[0], { src } = it, base = baseKey(src), hand = asm.make?.rows?.[base] || {}, rec = look.of(src), m = rec ? measure(rec) : null, std = src.kind === 'std' ? STD_PARTS[src.std] : null, team = asm.parts?.[partKey(src)];
    const size = m ? [m.bbox_x_mm, m.bbox_y_mm, m.bbox_z_mm].map(r1) : [0, 0, 0], g = guessAs(src, { name: it.name, mat: look.matOf?.(src) || '', tri: m?.triangle_count, size }), as = hand.as || g.as;
    const mat = as === 'mold' ? hand.mat || g.mat || 'ABS' : '', exact = look.volumeOf?.(src), vol = exact > 0 ? exact / 1000 : m?.volume_cm3 || 0, weight = as === 'mold' ? r2(computeWeightG(vol, MATERIAL_OPTIONS.find((o) => o.material === mat)?.density)) : null;
    const saved = asm.make?.mold?.[key], sig = rec ? sigOf(rec) : '', mold = saved ? { ...saved, old: saved.sig !== sig || saved.mat !== materialKeyFromGuess(mat).key } : null;
    const est = estimateMoldParams({ weight_g: weight || 0, bbox_x_mm: size[0], bbox_y_mm: size[1], bbox_z_mm: size[2] });
    return {
      no: i + 1, key, base, id: it.id, ids: items.map((x) => x.id), src, name: items.length > 1 && all.size !== by.size ? it.name.replace(/ \d+$/, '') : it.name, qty: items.length, as, guess: g, sure: !!(hand.as || g.sure),
      mat, matOk: !!hand.mat || (as === 'mold' && !!g.sure && !!g.mat), size, vol: r2(vol), weight, area: mold && !mold.old && mold.area ? mold.area : r1((m?.projected_area_cm2 || 0)), fin: hand.fin || 'RAW', pull: hand.pull || 'auto', cav: hand.cav || est.cavity_count, est, unit: hand.unit ?? null,
      partNo: team?.part_no || '', maker: team?.maker || '', group: std?.group || '', mold, sig, ready: !!rec,
    };
  });
}

/** 사지 않고 만들지도 않는 줄을 뺀 것 */
export const usedRows = (rows) => rows.filter((r) => r.as !== 'skip');
export const moldRows = (rows) => rows.filter((r) => r.as === 'mold');

/** 부품표 저장과 사출 원가 계산에 넘기는 모양 (BomItem 과 같다) */
export const bomParts = (rows) => usedRows(rows).map((r) => ({
  part_name: r.name, display_name: r.name, quantity: r.qty, volume_cm3: r.vol, bbox_x_mm: r.size[0], bbox_y_mm: r.size[1], bbox_z_mm: r.size[2], projected_area_cm2: r.area,
  material: r.as === 'mold' ? r.mat : AS[r.as], material_confirmed: r.as === 'mold' ? r.matOk : true, density: MATERIAL_OPTIONS.find((o) => o.material === r.mat)?.density || 0, weight_g: r.weight || 0,
  finish: r.fin, insert_count: 0, cavity_count: r.cav, cycle_time_sec: r.est.cycle_time_sec, machine_class: r.est.machine_class, is_purchased: r.as !== 'mold', slide_count: r.mold && !r.mold.old ? r.mold.slide + r.mold.lifter : 0,
}));

/** 사출이 아닌 부품의 단가 (원). 직접 넣은 값 → 팀 단가표 → 기본표 */
export function buyPrice(r, book) {
  const keys = [normKey(r.partNo), normKey(r.name), normKey(r.src.kind === 'std' ? STD_PARTS[r.src.std]?.label : '')].filter(Boolean);
  return resolvePrice({ typed: r.unit, keys, text: r.src.kind === 'std' || r.src.kind === 'part' ? `${r.name} ${r.partNo} ${STD_PARTS[r.src.std]?.label || ''}` : r.name, book });
}

/**
 * 원가 모으기. 사출은 서버가 계산한 위안(est), 나머지는 원. 환율(1위안 = 원)이 있으면 원으로 합친다
 * @param est estimateInjectionCost 결과 (볼 권한이 없으면 null)
 */
export function costOf(rows, { est = null, book = null, fx = 0, make = {}, qty = 1000 } = {}) {
  const used = usedRows(rows), lines = est?.lines || [], injected = moldRows(rows), buys = used.filter((r) => r.as !== 'mold').map((r) => { const p = buyPrice(r, book); return { key: r.key, name: r.name, qty: r.qty, ...p, total: (p.unit || 0) * r.qty }; });
  const shot = injected.map((r) => { const l = lines[used.indexOf(r)] || null; return { key: r.key, name: r.name, qty: r.qty, unit: l?.unit_cost ?? null, mold: l?.mold_cost ?? null }; });
  const cny = shot.reduce((n, s) => n + (s.unit || 0) * s.qty, 0), moldCny = shot.reduce((n, s) => n + (s.mold || 0), 0), fit = make.fit ?? FIT_KRW, pack = make.pack ?? PACK_KRW, krw = buys.reduce((n, b) => n + b.total, 0) + fit + pack;
  const known = !!est || !injected.length, all = known && (fx > 0 || !injected.length);
  const at = (n) => ({ qty: n, unit: krw + cny * fx, tool: (moldCny * fx) / n, total: krw + cny * fx + (moldCny * fx) / n });
  return { buys, shot, cny, moldCny, krw, fit, pack, fx, known, all, unpriced: buys.filter((b) => b.unit == null).map((b) => b.name), each: all ? krw + cny * fx : null, mold: all ? moldCny * fx : null, by: all ? [...new Set([500, 1000, 3000, 5000, qty])].sort((a, b) => a - b).map(at) : [] };
}

const up = (v, to) => Math.ceil(v / to - 1e-9) * to;
/** 견적 입력창에 채울 초안. 금액은 원가이고, 마진은 견적 화면이 팀 기준으로 넣는다 */
export function quoteDraft({ title, rows, cost, qty, day }) {
  const injected = moldRows(rows), used = usedRows(rows), others = used.length - injected.length, opt = [], unitSpec = [injected.length ? `사출 부품 ${injected.length}종` : '', others ? `구매·가공 부품 ${others}종` : '', '조립·포장 포함'].filter(Boolean).join(', ');
  for (const r of injected) {
    const s = cost.shot.find((x) => x.key === r.key), n = r.mold && !r.mold.old ? r.mold.slide + r.mold.lifter : 0;
    if (s?.mold) opt.push({ option_name: `금형 제작 - ${r.name}`, specification: `${r.mat} · 캐비티 ${r.cav}개${n ? ` · 슬라이드 ${n}개` : ''}`, quantity: 1, unit_price: up(s.mold, 10), currency: 'CNY', unit_label: '벌' });
  }
  if (cost.fx > 0 || !injected.length) opt.push({ option_name: /제품$/.test(title) ? title : `${title} 제품`, specification: unitSpec, quantity: qty, unit_price: injected.length ? up(cost.cny + cost.krw / cost.fx, 0.1) : up(cost.krw, 1), currency: injected.length ? 'CNY' : 'KRW', unit_label: '대' });
  else { opt.push({ option_name: `${title} 사출 부품 1대분`, specification: `사출 부품 ${injected.length}종`, quantity: qty, unit_price: up(cost.cny, 0.1), currency: 'CNY', unit_label: '대' }, { option_name: `${title} 구매 부품·조립·포장 1대분`, specification: `구매·가공 부품 ${others}종`, quantity: qty, unit_price: up(cost.krw, 1), currency: 'KRW', unit_label: '대' }); }
  const notes = [`통합 설계실에서 어림한 원가입니다 (${day}). 공장 견적을 받으면 단가를 바꿔 주세요.`, ...(cost.unpriced.length ? [`단가가 없어 0원으로 들어간 부품: ${cost.unpriced.join(', ')}`] : []), ...(rows.some((r) => r.as === 'mold' && !r.matOk) ? [`재질을 확인하지 않은 부품: ${rows.filter((r) => r.as === 'mold' && !r.matOk).map((r) => r.name).join(', ')}`] : [])];
  return { product_name: title, quote_title: `${title} 견적`, quote_options: opt.map((o) => ({ ...o, unit_price: r2(o.unit_price) })), spec_table: [], internal_notes: notes.join('\n') };
}

/** 공장용 부품표. 단가와 고객 이름은 넣지 않는다. cn: 부품 이름 번역 { [형상 열쇠]: 중국어 } */
export function factorySheet(rows, cn = {}) {
  return [
    ['번호 序号', '부품 이름 零件名称', '중국어 이름 中文名称', '개수 数量', '만드는 방법 工艺', '재질 材料', '후처리 表面处理', '부품 번호 型号', '제조사 品牌', '크기 尺寸 (mm)', '무게 重量 (g)', '빼는 방향 脱模方向', '슬라이드 滑块'],
    ...usedRows(rows).map((r, i) => [i + 1, r.name, cn[r.key] || '', r.qty, `${AS[r.as]} ${AS_CN[r.as]}`, r.mat ? `${r.mat}${r.matOk ? '' : ' (확인 필요 待确认)'}` : '', FINISH[r.fin].join(' '), r.partNo, r.maker, r.size.join(' × '), r.weight ?? '', r.as === 'mold' && r.mold && !r.mold.old ? r.mold.pull : '', r.as === 'mold' && r.mold && !r.mold.old ? r.mold.slide + r.mold.lifter : '']),
  ];
}
/** 공장에 나가는 글자에 고객사 이름이 들어 있는지 */
export function leaksIn(texts, names) {
  const bad = names.map((n) => String(n || '').replace(/\(주\)|㈜|주식회사|\s/g, '')).filter((n) => n.length >= 2);
  return texts.filter((t) => { const s = String(t || '').replace(/\s/g, '').toLowerCase(); return bad.some((n) => s.includes(n.toLowerCase())); });
}

/** 공장에 보내기 전 확인할 것. ok: true 됨 · false 고쳐야 함 · null 아직 안 봄 */
export function readyList({ rows, issues = [], checked = true, lost = 0, live = null, unsure = 0, drawn = false }) {
  const molds = moldRows(rows), overlaps = issues.filter((i) => i.kind === 'overlap' && !i.base).length, seen = molds.filter((r) => r.mold && !r.mold.old), hi = seen.reduce((n, r) => n + r.mold.hi, 0), noMat = molds.filter((r) => !r.matOk).length;
  return [
    { key: 'fit', label: '겹친 부품', ok: !checked ? null : !overlaps && !lost, text: !checked ? '검사 중입니다' : lost ? `모양을 못 연 부품 ${lost}개는 검사하지 못했습니다` : overlaps ? `${overlaps}곳이 겹쳐 있습니다` : '겹친 곳이 없습니다' },
    ...(live ? [{ key: 'run', label: '작동', ok: !live.bad, text: live.bad ? `고칠 곳 ${live.bad}개가 있습니다` : '걸리는 문제가 없습니다 (어림 계산)' }] : []),
    { key: 'mat', label: '재질', ok: !noMat, text: noMat ? `사출 부품 ${noMat}종의 재질을 확인하지 않았습니다` : '사출 부품의 재질을 모두 정했습니다' },
    ...(molds.length ? [{ key: 'mold', label: '금형 검사', ok: seen.length < molds.length ? null : !hi, text: seen.length < molds.length ? `사출 부품 ${molds.length}종 가운데 ${molds.length - seen.length}종을 아직 검사하지 않았습니다` : hi ? `높음 판정 ${hi}건이 있습니다` : '높음 판정이 없습니다' }] : []),
    ...(unsure ? [{ key: 'sheet', label: '데이터시트 값', ok: false, text: `확인하지 않은 값이 ${unsure}개 있습니다` }] : []),
    { key: 'draw', label: '도면', ok: drawn ? true : null, text: drawn ? '저장한 도면이 있습니다' : '저장한 도면이 없습니다' },
  ];
}
