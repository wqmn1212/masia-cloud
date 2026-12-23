// 사출 부품 도면 (A3 가로, 3각법, 한·중 병기): 실제 솔리드의 3면 정투영(보이는 선·숨은 선) + 전체 치수 + 공차 + 주요 맞춤 치수 + 표제란
// 투영 선은 CAD 워커의 'drawing' 명령이 준다 (replicad drawProjection). 이 파일은 그 선을 종이에 배치만 한다.
// 공차표(CSV)도 여기서 만든다. 일반 공차는 KS B ISO 2768-m (선형 치수), 사출 수축률은 재질 카탈로그 값.
import { SHEET, pickScale, dimH, dimV } from './drawing.js';
import { MATERIALS, templateOf } from '../cad/catalog.js';

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f1 = (v) => String(Math.round(Number(v) * 10) / 10);
const n = (v) => Number(Number(v).toFixed(2));

// KS B ISO 2768-1 중간(m) 등급 선형 치수 허용차
export const ISO2768M = [[0.5, 3, 0.1], [3, 6, 0.1], [6, 30, 0.2], [30, 120, 0.3], [120, 400, 0.5], [400, 1000, 0.8], [1000, 2000, 1.2]];
export function generalTol(size) {
  const s = Math.abs(Number(size) || 0);
  const row = ISO2768M.find(([lo, hi]) => s > lo && s <= hi) || (s <= 0.5 ? null : ISO2768M[ISO2768M.length - 1]);
  return row ? row[2] : null;
}

const SHRINK = Object.fromEntries(Object.values(MATERIALS).map((m) => [m.label, m.shrink]));
export const shrinkOf = (material) => SHRINK[material] ?? (/PC\/ABS/i.test(material) ? 0.5 : /^PC/i.test(material) ? 0.6 : /^PP/i.test(material) ? 1.5 : /^POM/i.test(material) ? 2 : /^(PA|NYLON|나일론)/i.test(material) ? 1.5 : /ABS/i.test(material) ? 0.5 : null);

/**
 * 설계에서 정해진 맞춤 치수 (구멍·턱·살두께·구배). 금형 업체가 꼭 지켜야 하는 값
 * @param md mold_design  @param params 지금 치수
 */
export function keyFits(md, params = md?.params || {}) {
  const rows = [];
  const wall = Number(params.wall ?? (md?.template === 'program' ? params.wall : 2));
  if (Number.isFinite(wall) && wall > 0) rows.push({ item: '살두께', item_zh: '壁厚', value: `${f1(wall)}`, tol: '±0.10', note: '균일하게 · 保持均匀' });
  const draft = Number(params.draft);
  rows.push({ item: '빼기 구배', item_zh: '脱模斜度', value: Number.isFinite(draft) ? `${f1(draft)}°` : '1° 이상', tol: '최소 · 最小', note: '외관 부식이 있으면 2~3° · 有咬花时2~3°' });
  const bosses = md?.template === 'program' ? Number(params._bosses ?? 0) : 4;
  if (bosses > 0) {
    rows.push({ item: '보스 나사 구멍 (M2.6 태핑)', item_zh: '螺柱自攻孔 (M2.6)', value: 'Ø2.20', tol: '+0.05 / 0', note: '보스 외경 Ø6 · 螺柱外径Ø6' });
    rows.push({ item: '나사 통과 구멍', item_zh: '螺丝过孔', value: 'Ø2.90', tol: '+0.10 / 0', note: '' });
    rows.push({ item: '나사 머리 자리', item_zh: '螺丝头沉孔', value: 'Ø5.40', tol: '+0.10 / 0', note: '' });
  }
  const lip = md?.template === 'program' ? Number(params._lip ?? 0) : 0;
  if (lip > 0.2) {
    rows.push({ item: '맞물림 턱 높이', item_zh: '止口高度', value: f1(lip), tol: '±0.05', note: '아래 케이스 · 下壳' });
    rows.push({ item: '턱·홈 틈 (한쪽)', item_zh: '止口间隙 (单边)', value: '0.10', tol: '+0.05 / 0', note: '위 케이스 홈 · 上壳凹槽' });
  }
  if (Number(params.button_d) > 0) rows.push({ item: '버튼 구멍', item_zh: '按键孔', value: `Ø${f1(params.button_d)}`, tol: '+0.10 / 0', note: '버튼과 틈 0.2~0.3 · 与按键间隙0.2~0.3' });
  return rows;
}

/** 부품별 공차 행: 크기마다 일반 공차, 재질 수축률 */
export function toleranceRows(parts) {
  return (parts || []).filter((p) => p.mold).map((p) => {
    const size = p.bbox ? [p.bbox[3] - p.bbox[0], p.bbox[4] - p.bbox[1], p.bbox[5] - p.bbox[2]] : [0, 0, 0];
    return { id: p.id, name: p.name, material: p.material, size: size.map((v) => Math.round(v * 10) / 10), tol: size.map(generalTol), shrink: shrinkOf(p.material), weight: Math.round((p.weight || 0) * 10) / 10 };
  });
}

/** 공차표 CSV (엑셀에서 바로 열리게 BOM 포함) */
export function toleranceCsv({ title, rows, fits }) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const L = [[`${title} 공차표 · 公差表`], ['일반 공차 · 一般公差', 'KS B ISO 2768-m (선형 치수 · 线性尺寸)'], [],
    ['부품 · 零件', '재질 · 材料', '폭 X · 宽', '±', '깊이 Y · 深', '±', '높이 Z · 高', '±', '수축률 % · 收缩率', '무게 g · 重量']];
  for (const r of rows) L.push([r.name, r.material, r.size[0], r.tol[0] ?? '', r.size[1], r.tol[1] ?? '', r.size[2], r.tol[2] ?? '', r.shrink ?? '금형 업체 확인', r.weight]);
  L.push([], ['주요 맞춤 치수 · 关键配合尺寸'], ['항목', '项目', '값 mm', '공차', '비고 · 备注']);
  for (const f of fits) L.push([f.item, f.item_zh, f.value, f.tol, f.note]);
  L.push([], ['이 표는 설계 초안 기준입니다. 금형 발주 전 금형 업체와 확정합니다. · 本表为设计草案，开模前需与模具厂确认。']);
  return `﻿${L.map((row) => row.map(q).join(',')).join('\r\n')}`;
}

// 투영 선 한 벌을 (x, y) 좌상단 · 척도 k 로 배치. 투영 좌표는 y 가 위로, SVG 경로는 y 가 이미 뒤집혀 있다
function placeView(view, x, y, k) {
  const [[bx0], [, by1]] = view.bb;
  const t = `translate(${n(x - bx0 * k)} ${n(y + by1 * k)}) scale(${n(k)})`;
  const hid = view.hid.map((d) => `<path d="${d}" class="hid" vector-effect="non-scaling-stroke"/>`).join('');
  const vis = view.vis.map((d) => `<path d="${d}" class="vis" vector-effect="non-scaling-stroke"/>`).join('');
  return `<g transform="${t}">${hid}${vis}</g>`;
}

const span = (bb) => [bb[1][0] - bb[0][0], bb[1][1] - bb[0][1]];

/**
 * @param o { title, part:{name, material, weight, bbox}, views:{top, front, right}, fits, docNo, rev, date, author, sheet:[i, n] }
 */
export function partDrawingSvg(o) {
  const { views, part } = o;
  const [W, D] = span(views.top.bb), [, H] = span(views.front.bb);
  const [k, scaleLabel] = pickScale(Math.max(W, 1), Math.max(D, 1), Math.max(H, 1));
  const g = 24, x0 = 40, yA = 28;
  const top = { x: x0, y: yA, w: W * k, h: D * k };
  const front = { x: x0, y: yA + D * k + g, w: W * k, h: H * k };
  const [RW] = span(views.right.bb);
  const right = { x: x0 + W * k + g, y: front.y, w: RW * k, h: H * k };
  const S = [];
  S.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET.w}mm" height="${SHEET.h}mm" viewBox="0 0 ${SHEET.w} ${SHEET.h}" font-family="'Pretendard','Noto Sans KR','Noto Sans SC','Malgun Gothic',sans-serif">`);
  S.push('<style>.vis{stroke:#111;stroke-width:0.5;fill:none;stroke-linejoin:round}.hid{stroke:#555;stroke-width:0.25;fill:none;stroke-dasharray:2.2 1.2}.thin{stroke:#111;stroke-width:0.18;fill:none}.frame{stroke:#111;stroke-width:0.7;fill:none}.dim{font-size:3.2px;fill:#111}.small{font-size:2.4px;fill:#111}.label{font-size:3.2px;fill:#111;font-weight:600}.tb{font-size:2.4px;fill:#444}.tbv{font-size:3.3px;fill:#111}.tbt{font-size:4.4px;fill:#111;font-weight:700}</style>');
  S.push(`<rect x="0" y="0" width="${SHEET.w}" height="${SHEET.h}" fill="#fff"/><rect x="10" y="10" width="${SHEET.w - 20}" height="${SHEET.h - 20}" class="frame"/>`);

  S.push(placeView(views.top, top.x, top.y, k));
  S.push(placeView(views.front, front.x, front.y, k));
  S.push(placeView(views.right, right.x, right.y, k));
  // 전체 치수 (일반 공차 함께)
  const t = (v) => `${f1(v)}${generalTol(v) ? ` ±${generalTol(v)}` : ''}`;
  S.push(dimV(top.y, top.y + top.h, top.x, top.x - 9, t(D)));
  S.push(dimH(front.x, front.x + front.w, front.y + front.h, front.y + front.h + 9, t(W)));
  S.push(dimV(front.y, front.y + front.h, front.x, front.x - 9, t(H)));
  S.push(dimH(right.x, right.x + right.w, right.y + right.h, right.y + right.h + 9, t(RW)));
  S.push(`<text x="${n(top.x + top.w / 2)}" y="${n(top.y - 4)}" class="label" text-anchor="middle">평면도 · 俯视图</text>`);
  S.push(`<text x="${n(front.x + front.w / 2)}" y="${n(front.y + front.h + 18)}" class="label" text-anchor="middle">정면도 · 主视图</text>`);
  S.push(`<text x="${n(right.x + right.w / 2)}" y="${n(right.y + right.h + 18)}" class="label" text-anchor="middle">우측면도 · 右视图</text>`);

  // 주요 맞춤 치수 표 (오른쪽 위 빈 곳, 없으면 아래)
  const fx = Math.max(right.x + right.w + 18, 250), fy = 24, fw = 400 - fx;
  const fits = (o.fits || []).slice(0, 10);
  if (fw > 110) {
    S.push(`<text x="${fx}" y="${fy}" class="label">주요 맞춤 치수 · 关键配合尺寸 (mm)</text>`);
    const cols = [[0, '항목 · 项目'], [fw * 0.55, '값 · 值'], [fw * 0.72, '공차 · 公差']];
    S.push(`<line x1="${fx}" y1="${fy + 2}" x2="${fx + fw}" y2="${fy + 2}" class="thin"/>`);
    cols.forEach(([dx, l]) => S.push(`<text x="${n(fx + dx + 1)}" y="${fy + 5.6}" class="tb">${l}</text>`));
    S.push(`<line x1="${fx}" y1="${fy + 7}" x2="${fx + fw}" y2="${fy + 7}" class="thin"/>`);
    fits.forEach((f, i) => {
      const y = fy + 7 + (i + 1) * 7.4;
      S.push(`<text x="${n(fx + 1)}" y="${n(y - 4)}" class="small">${esc(f.item)}</text><text x="${n(fx + 1)}" y="${n(y - 1.2)}" class="small" fill="#666">${esc(f.item_zh)}</text>`);
      S.push(`<text x="${n(fx + fw * 0.55 + 1)}" y="${n(y - 2.4)}" class="small">${esc(f.value)}</text><text x="${n(fx + fw * 0.72 + 1)}" y="${n(y - 2.4)}" class="small">${esc(f.tol)}</text>`);
      S.push(`<line x1="${fx}" y1="${n(y)}" x2="${fx + fw}" y2="${n(y)}" class="thin"/>`);
    });
  }

  // 주기
  const sh = shrinkOf(part.material);
  const notes = [
    '주기 · 技术要求',
    '1. 일반 공차 KS B ISO 2768-m (선형) · 未注公差按 ISO 2768-m',
    `2. 재질 ${part.material}${sh ? `, 수축률 약 ${sh} % (금형 치수에 반영) · 收缩率约${sh}%` : ''}`,
    '3. 지시 없는 모서리 R0.3~0.5, 버·웰드라인 외관면 금지 · 未注圆角R0.3~0.5，外观面无毛刺',
    '4. 숨은 선은 내부 형상(보스·턱·리브) · 虚线为内部结构',
    '5. 3D(STEP) 가 기준, 이 도면은 설계 초안 · 以3D(STEP)为准，本图为设计草案',
  ];
  notes.forEach((x, i) => S.push(`<text x="16" y="${244 + i * 4.6}" class="${i ? 'small' : 'label'}">${esc(x)}</text>`));

  // 표제란
  const tb = { x: 236, y: 233, w: 174, h: 54 };
  S.push(`<rect x="${tb.x}" y="${tb.y}" width="${tb.w}" height="${tb.h}" class="frame"/>`);
  let yy = tb.y;
  [14, 10, 10, 10, 10].forEach((h, i, a) => { yy += h; if (i < a.length - 1) S.push(`<line x1="${tb.x}" y1="${yy}" x2="${tb.x + tb.w}" y2="${yy}" class="thin"/>`); });
  S.push(`<text x="${tb.x + 2}" y="${tb.y + 4}" class="tb">품명 · 名称</text><text x="${tb.x + 2}" y="${tb.y + 11}" class="tbt">${esc(`${o.title || ''} — ${part.name}`.slice(0, 44))}</text>`);
  S.push(`<line x1="${tb.x + tb.w / 2}" y1="${tb.y + 14}" x2="${tb.x + tb.w / 2}" y2="${tb.y + tb.h}" class="thin"/>`);
  const cell = (row, c, label, value) => {
    const y = tb.y + 14 + row * 10, x = tb.x + c * (tb.w / 2);
    S.push(`<text x="${x + 2}" y="${y + 3.4}" class="tb">${esc(label)}</text><text x="${x + 2}" y="${y + 8.4}" class="tbv">${esc(value)}</text>`);
  };
  cell(0, 0, '도번 · 图号', o.docNo || '-'); cell(0, 1, '척도 · 比例', `${scaleLabel} (A3)`);
  cell(1, 0, '재질 · 材料', `${part.material}${part.weight ? ` · ${f1(part.weight)} g` : ''}`); cell(1, 1, '단위 · 单位', 'mm');
  cell(2, 0, '투상법 · 投影', '3각법 · 第三角'); cell(2, 1, '판 · 版本', o.rev || 'v0');
  cell(3, 0, '작성 · 制图', `${o.author || 'AEGIS'} · ${o.date || ''}`); cell(3, 1, '시트 · 页', o.sheet ? `${o.sheet[0]} / ${o.sheet[1]}` : '1 / 1');
  S.push('</svg>');
  return { svg: S.join(''), scale: scaleLabel };
}

/** 도면에 쓰는 형태 이름 (표제란 아래 메모 등) */
export const designLabel = (md) => templateOf(md)?.label || md?.template || '';
