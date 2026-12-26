// 짜 놓은 도면(sheet.js 의 그림 조각)을 SVG · DXF · PDF 로. 세 파일의 선과 글자가 같다.
import { DXF_TEMPLATE, FIRST_ENTITY_HANDLE, MODEL_SPACE_HANDLE } from '../../../base44/shared/dxfTemplate.ts';
import { angOf, polyOf } from '../sketch/model.js';
import { PAPER } from './sheet.js';

const n = (v) => Number(v.toFixed(3)), esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** 선 종류: [굵기 mm, 끊는 선, 회색 농도] */
export const LINES = { vis: [0.5, null, 17], soft: [0.18, null, 110], hid: [0.25, [2.2, 1.1], 85], cen: [0.18, [4, 0.8, 0.8, 0.8], 90], dim: [0.18, null, 17], frame: [0.7, null, 17], thin: [0.18, null, 17] };
const HEAD = [2.8, 0.45]; // 화살표 길이·반폭
const head = (p) => { const [L, w] = HEAD, [x, y] = p.at, [ux, uy] = p.u, bx = x - ux * L, by = y - uy * L; return [[x, y], [bx - uy * w, by + ux * w], [bx + uy * w, by - ux * w]]; };

/** SVG 문자열. mark: 고를 수 있는 치수에 붙일 표시(화면용) */
export function sheetSvg(prims, { only, pick } = {}) {
  const X = (p) => `${n(p[0])} ${n(PAPER.h - p[1])}`, S = [], g = {};
  for (const p of prims) if (p.t !== 'text' && p.t !== 'head' && p.t !== 'dot') (g[`${p.l}|${pick && p.id === pick ? 'on' : ''}`] ||= []).push(p.t === 'line' ? `M${X(p.a)}L${X(p.b)}` : p.t === 'poly' ? `M${p.pts.map(X).join('L')}` : p.t === 'circle' ? `M${X([p.c[0] - p.r, p.c[1]])}a${n(p.r)} ${n(p.r)} 0 1 0 ${n(p.r * 2)} 0a${n(p.r)} ${n(p.r)} 0 1 0 ${n(-p.r * 2)} 0` : (() => { let s = angOf(p.c, p.b) - angOf(p.c, p.a); while (s <= 1e-9) s += Math.PI * 2; return `M${X(p.a)}A${n(p.r)} ${n(p.r)} 0 ${s > Math.PI ? 1 : 0} 0 ${X(p.b)}`; })());
  S.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${PAPER.w}mm" height="${PAPER.h}mm" viewBox="0 0 ${PAPER.w} ${PAPER.h}" font-family="'Pretendard','Noto Sans KR','Noto Sans SC','Noto Sans CJK KR','Malgun Gothic','Apple SD Gothic Neo','Microsoft YaHei',sans-serif"><rect width="${PAPER.w}" height="${PAPER.h}" fill="#fff"/>`);
  const ink = (p) => (pick && p.id === pick ? '#e11d48' : '#111');
  if (only !== 'text') {
    for (const [k, d] of Object.entries(g)) { const [l, on] = k.split('|'), [w, dash, c] = LINES[l]; S.push(`<path d="${d.join('')}" fill="none" stroke="${on ? '#e11d48' : `rgb(${c},${c},${c})`}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''}/>`); }
    for (const p of prims) if (p.t === 'head') S.push(`<path d="M${head(p).map(X).join('L')}z" fill="${ink(p)}"/>`); else if (p.t === 'dot') S.push(`<circle cx="${n(p.at[0])}" cy="${n(PAPER.h - p.at[1])}" r="0.6" fill="#111"/>`);
  }
  for (const p of prims) if (p.t === 'text') { const x = n(p.at[0]), y = n(PAPER.h - p.at[1]); S.push(`<text x="${x}" y="${y}" font-size="${n(p.h * 1.12)}" fill="${ink(p)}"${p.al === 'c' ? ' text-anchor="middle"' : p.al === 'r' ? ' text-anchor="end"' : ''}${p.b ? ' font-weight="700"' : ''}${p.rot ? ` transform="rotate(${n(-p.rot)} ${x} ${y})"` : ''}>${esc(p.s)}</text>`); }
  S.push('</svg>');
  return S.join('');
}

// ── DXF (AutoCAD R2000, 실제 치수 1:1 — 보기 안의 길이를 재면 부품 치수가 나온다)
const LAYER = { vis: 'OUTL', soft: 'SOFT', hid: 'HIDN', cen: 'CENT', dim: 'DIMS', frame: 'FRAM', thin: 'NOTE' };
const EXTRA = [['SOFT', 9, 13], ['DIMS', 3, 18], ['FRAM', 7, 70], ['NOTE', 7, 18]];
const num = (v) => { const s = String(Math.round(v * 1e5) / 1e5); return /[.e]/.test(s) ? s : `${s}.0`; };
const uni = (s) => [...String(s)].map((c) => { const k = c.codePointAt(0); return k === 0xd8 ? '%%c' : k === 0xb0 ? '%%d' : k === 0xb1 ? '%%p' : k < 0x7f ? c : `\\U+${k.toString(16).toUpperCase().padStart(4, '0')}`; }).join('');
let template = null;
function base() { // 틀에 치수·글자 레이어와 한글 글꼴을 더한다
  if (template) return template;
  const layer = ([name, color, w], i) => `  0\nLAYER\n  5\n${(0xf0 + i).toString(16).toUpperCase()}\n330\n1\n100\nAcDbSymbolTableRecord\n100\nAcDbLayerTableRecord\n  2\n${name}\n 70\n0\n 62\n${color}\n  6\nContinuous\n370\n${w}\n390\n13\n`;
  const style = '  0\nSTYLE\n  5\nF8\n330\n5\n100\nAcDbSymbolTableRecord\n100\nAcDbTextStyleTableRecord\n  2\nKOR\n 70\n0\n 40\n0.0\n 41\n1.0\n 50\n0.0\n 71\n0\n 42\n2.5\n  3\nmalgun.ttf\n  4\n\n';
  const end = (text, table, add) => { const i = text.indexOf(`  0\nTABLE\n  2\n${table}\n`), j = text.indexOf('  0\nENDTAB\n', i); return text.slice(0, j) + add + text.slice(j); };
  template = end(end(DXF_TEMPLATE, 'LAYER', EXTRA.map(layer).join('')), 'STYLE', style);
  return template;
}
export function sheetDxf(prims, k = 1) {
  const q = 1 / k, out = []; let h = FIRST_ENTITY_HANDLE;
  const open = (type, l, sub) => out.push('  0', type, '  5', (h++).toString(16).toUpperCase(), '330', MODEL_SPACE_HANDLE, '100', 'AcDbEntity', '  8', LAYER[l] || 'NOTE', '100', sub);
  const pt = (i, p) => out.push(` 1${i}`, num(p[0] * q), ` 2${i}`, num(p[1] * q), ` 3${i}`, '0.0');
  for (const p of prims) {
    if (p.t === 'line') { open('LINE', p.l, 'AcDbLine'); pt(0, p.a); pt(1, p.b); }
    else if (p.t === 'circle') { open('CIRCLE', p.l, 'AcDbCircle'); pt(0, p.c); out.push(' 40', num(p.r * q)); }
    else if (p.t === 'arc') { open('ARC', p.l, 'AcDbCircle'); pt(0, p.c); out.push(' 40', num(p.r * q), '100', 'AcDbArc', ' 50', num((angOf(p.c, p.a) * 180) / Math.PI), ' 51', num((angOf(p.c, p.b) * 180) / Math.PI)); }
    else if (p.t === 'poly') { open('LWPOLYLINE', p.l, 'AcDbPolyline'); out.push(' 90', String(p.pts.length), ' 70', '0'); for (const v of p.pts) out.push(' 10', num(v[0] * q), ' 20', num(v[1] * q)); }
    else if (p.t === 'head') { const [a, b, c] = head(p); open('SOLID', 'dim', 'AcDbTrace'); pt(0, a); pt(1, b); pt(2, c); pt(3, c); }
    else if (p.t === 'dot') { open('CIRCLE', 'dim', 'AcDbCircle'); pt(0, p.at); out.push(' 40', num(0.6 * q)); }
    else {
      open('TEXT', p.l, 'AcDbText'); pt(0, p.at); out.push(' 40', num(p.h * q), '  1', uni(p.s), ...(p.rot ? [' 50', num(p.rot)] : []), '  7', 'KOR');
      const al = p.al === 'c' ? 1 : p.al === 'r' ? 2 : 0; if (al) { out.push(' 72', String(al)); pt(1, p.at); }
      out.push('100', 'AcDbText');
    }
  }
  const W = PAPER.w * q, Hh = PAPER.h * q;
  return base().replace('@@X0@@', '0.0').replace('@@Y0@@', '0.0').replace('@@X1@@', num(W)).replace('@@Y1@@', num(Hh)).replace('@@HANDSEED@@', h.toString(16).toUpperCase())
    .replace('@@VCX@@', num(W / 2)).replace('@@VCY@@', num(Hh / 2)).replace('@@VH@@', num(Hh * 1.05)).replace('@@ENTITIES@@\n', () => (out.length ? `${out.join('\n')}\n` : '')).replace(/\n/g, '\r\n');
}

// ── PDF (브라우저): 글자는 밑에 그림으로, 선은 그 위에 벡터로
async function textImage(prims, scale = 10) {
  const url = URL.createObjectURL(new Blob([sheetSvg(prims, { only: 'text' })], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = PAPER.w * scale; c.height = PAPER.h * scale;
    const g = c.getContext('2d', { alpha: false }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } catch { throw new Error('도면 글자를 그리지 못했습니다'); } finally { URL.revokeObjectURL(url); }
}
/** 도면 여러 장 → A3 가로 PDF 한 파일 */
export async function sheetsPdf(sheets, progress = () => {}) {
  const { jsPDF } = await import('jspdf'), pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3', compress: true }), Y = (y) => PAPER.h - y;
  for (const [i, prims] of sheets.entries()) {
    progress(`PDF 만드는 중 ${i + 1}/${sheets.length}`);
    if (i) pdf.addPage('a3', 'landscape');
    pdf.addImage(await textImage(prims), 'PNG', 0, 0, PAPER.w, PAPER.h, undefined, 'FAST');
    pdf.setLineCap('round'); pdf.setLineJoin('round');
    for (const [l, [w, dash, c]] of Object.entries(LINES)) {
      pdf.setLineWidth(w); pdf.setDrawColor(c); pdf.setLineDashPattern(dash || [], 0);
      for (const p of prims) {
        if (p.l !== l || p.t === 'text') continue;
        if (p.t === 'line') { pdf.line(p.a[0], Y(p.a[1]), p.b[0], Y(p.b[1])); continue; }
        if (p.t === 'circle') { pdf.circle(p.c[0], Y(p.c[1]), p.r); continue; }
        const pts = p.t === 'poly' ? p.pts : polyOf({ k: 'arc', c: p.c, r: p.r, a: p.a, b: p.b }, 0.06);
        pdf.lines(pts.slice(1).map((q, j) => [q[0] - pts[j][0], -(q[1] - pts[j][1])]), pts[0][0], Y(pts[0][1]));
      }
    }
    pdf.setLineDashPattern([], 0); pdf.setFillColor(17);
    for (const p of prims) if (p.t === 'head') { const [a, b, c] = head(p); pdf.triangle(a[0], Y(a[1]), b[0], Y(b[1]), c[0], Y(c[1]), 'F'); } else if (p.t === 'dot') pdf.circle(p.at[0], Y(p.at[1]), 0.6, 'F');
  }
  return pdf.output('blob');
}
