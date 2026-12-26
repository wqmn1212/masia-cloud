// 채팅에 올린 파일을 무엇으로 읽을지 정한다 (DOM 없음). 부품표는 줄 번호를 붙인 글자로, 데이터시트는 쪽 그림으로 AI 에게 보낸다
import { parseCsv, readXlsx } from '../xlsxLite.js';
import { scorePage } from './datasheet.js';

export const ACCEPT = '.xlsx,.csv,.tsv,.txt,.xls,.pdf,.png,.jpg,.jpeg,.webp,.step,.stp,.stl,.dxf,.dwg,image/*';
/** 이름으로 본 파일 종류. sheet: 표나 글, pdf, image, model: STEP·STL, plan: 도면(DXF·DWG), old: 옛 엑셀 */
export function fileKind(name = '') {
  const e = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return { xlsx: 'sheet', csv: 'sheet', tsv: 'sheet', txt: 'sheet', xls: 'old', pdf: 'pdf', png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', step: 'model', stp: 'model', stl: 'model', dxf: 'plan', dwg: 'plan' }[e] || null;
}

const KO = /품명|부품|수량|규격|번호|비고|단위|이름|용도|제조/g, CN = /名称|数量|规格|型号|序号|单位|备注|位号|描述|材料/g, bad = (t) => (t.match(/\ufffd/g) || []).length;
/** 엑셀이 저장한 CSV 는 나라마다 글자 방식이 다르다: UTF-8 → 한국(euc-kr)·중국(gb18030) 가운데 덜 깨지는 쪽 */
export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { /* 옛 글자 방식 */ }
  const ko = new TextDecoder('euc-kr').decode(bytes), cn = new TextDecoder('gb18030').decode(bytes), score = (t, re) => (t.match(re) || []).length * 5 - bad(t);
  return score(cn, CN) > score(ko, KO) ? cn : ko;
}
const PACK_HEAD = /^(규격|사양|패키지|크기|사이즈|封装|规格|尺寸|package|footprint|size|case|spec)/i;
const cell = (v) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, 160));
/** 표 → '[줄] 칸 | 칸' 글자. 빈 줄은 빼고, 시트가 여럿이면 줄 번호를 이어서 매긴다 */
export async function sheetRows(bytes, name = '') {
  const text = /\.xlsx$/i.test(name) ? null : decodeText(bytes), sheets = text === null ? await readXlsx(bytes) : [{ name: '', rows: /\.tsv$/i.test(name) || (/\.txt$/i.test(name) && text.includes('\t')) ? text.split(/\r?\n/).map((l) => l.split('\t')) : /\.txt$/i.test(name) ? text.split(/\r?\n/).map((l) => [l]) : parseCsv(text) }];
  const out = []; let n = 0;
  for (const s of sheets) {
    const rows = s.rows.map((r) => (r || []).map(cell)).filter((r) => r.some(Boolean));
    const top = rows.findIndex((r) => r.filter((c) => PACK_HEAD.test(c)).length && r.filter(Boolean).length > 1), packs = top < 0 ? [] : rows[top].flatMap((c, k) => (PACK_HEAD.test(c) ? [k] : []));
    for (const r of rows.slice(top + 1)) for (const k of packs) if (/^(402|603|805)$/.test(r[k] || '')) r[k] = `0${r[k]}`; // 엑셀이 앞자리 0 을 지운 칩 크기
    if (rows.length && sheets.length > 1) out.push(`[${++n}] (시트: ${cell(s.name)})`);
    for (const r of rows) { while (r.length && !r.at(-1)) r.pop(); out.push(`[${++n}] ${r.join(' | ')}`); }
  }
  return { text: out.join('\n'), count: n };
}

const BOM_NAME = /\bBOM\b|부품\s*표|부품\s*(리스트|목록|명세)|자재\s*(명세|목록|표)|物料清单|物料表|parts?[\s_-]*list|bill[\s_-]*of[\s_-]*materials?/i, SHEET_NAME = /data\s*-?_?sheet|데이터\s*시트|규격서|사양서|规格书|specification|承认书/i, QTY = /수량|\bq'?ty\b|quantity|数量|用量/i;
/** 글자가 있는 PDF 가 부품표인지 데이터시트인지. 애매하면 null (AI 에게 물어본다) */
export function guessPdf(texts, name = '') {
  const head = texts.slice(0, 3).join('\n'), refs = new Set(head.match(/\b[RCULQDJ]\d{1,3}\b/g) || []).size, score = texts.slice(0, 60).map(scorePage), dim = Math.max(0, ...score.map((s) => s.dim)), elec = Math.max(0, ...score.map((s) => s.elec));
  if ((BOM_NAME.test(name.replace(/_/g, ' ')) || BOM_NAME.test(head)) && QTY.test(head) && texts.length <= 10) return 'bom';
  if (QTY.test(head) && refs >= 6 && texts.length <= 10) return 'bom';
  if (SHEET_NAME.test(name) || texts.length > 6 || (dim >= 10 && elec >= 6) || (dim >= 8 && SHEET_NAME.test(head))) return 'datasheet';
  return null;
}
/** 화면에 끌어다 놓은 파일 가운데 채팅이 읽을 것: 표와 글 파일, 이름에 부품표나 데이터시트라고 적힌 PDF·사진. 나머지는 지금처럼 도면으로 연다 */
export const forChat = (name = '') => ['sheet', 'old'].includes(fileKind(name)) || (['pdf', 'image'].includes(fileKind(name)) && (BOM_NAME.test(name.replace(/_/g, ' ')) || SHEET_NAME.test(name)));
/** '20x15x4', '20 × 15 × 4 mm', '지름 12 높이 8' → 크기. 겉 크기를 되물은 뒤의 답을 읽는다 */
export function sizeIn(text) {
  const t = String(text).replace(/,/g, '.'), N = '(\\d+(?:\\.\\d+)?)', box = t.match(new RegExp(`${N}\\s*(?:mm)?\\s*[x×X*]\\s*${N}\\s*(?:mm)?\\s*[x×X*]\\s*${N}`)), cyl = t.match(new RegExp(`(?:지름|직경|[ØΦφ])\\s*${N}[^\\d]{0,12}?(?:높이|길이|두께|[x×X*])\\s*${N}`));
  const ok = (a) => a.every((v) => v >= 0.1 && v <= 1000);
  if (box) { const [l, w, h] = box.slice(1).map(Number); return ok([l, w, h]) ? { x: l, y: w, z: h } : null; }
  if (cyl) { const [d, h] = cyl.slice(1).map(Number); return ok([d, h]) ? { x: d, y: d, z: h, round: true } : null; }
  return null;
}
