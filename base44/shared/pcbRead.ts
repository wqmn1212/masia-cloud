// 기판 사진에서 부품 글자(실크 인쇄 참조) 읽기 — pcbPhotoRead 함수와 검산이 같이 쓴다.
//
// 1) 앱(화면)이 기판 외곽을 기준으로 조각(사진 픽셀 사각형)을 정해 보낸다.
// 2) 서버가 원본 사진을 풀어(EXIF 회전 반영) 조각을 잘라 크게 키운 뒤 비공개로 올리고 AI 에 한 장씩 보인다.
// 3) AI 는 "보이는 글자"와 그 글자·부품의 상자(조각 안 0~1000)만 적는다. 위치(mm)는 앱이 계산한다.
import { exifOrientation } from './protoVision.ts';

export const MAX_TILES_PER_CALL = 6;
export const TILE_OUT = 1024;
const CONF = ['HIGH', 'MEDIUM', 'LOW'];
const POP = ['YES', 'NO', 'UNKNOWN'];

const box = { type: 'array', items: { type: 'number' } };
export const READ_SCHEMA = {
  type: 'object',
  properties: {
    items: { type: 'array', items: { type: 'object', properties: {
      text: { type: 'string' },
      label_box: box,
      part_box: box,
      populated: { type: 'string', enum: POP },
      marking: { type: 'string' },
      confidence: { type: 'string', enum: CONF },
    } } },
    notes: { type: 'string' },
  },
};

export function readPrompt(refs: string[] = []) {
  const hint = refs.length ? `\nReference designators that exist in this board's BOM (for spelling only — report only what you can actually read): ${refs.slice(0, 400).join(', ')}` : '';
  return `This image is an enlarged crop of a printed circuit board photo. Find every reference designator printed on the board silkscreen (white or yellow printed text such as R12, C3, U16, Q4, D10, LED2, SW1, J3, TP1, H2).

For each designator you can read:
- text: the designator exactly as printed (letters + number, no spaces).
- label_box: tight box around the printed text as [x0, y0, x1, y1], integers 0-1000 relative to this image's width and height, origin top-left.
- part_box: tight box around the component footprint this label belongs to (the component body, or its empty pads if nothing is soldered). Silkscreen labels sit next to their part; pick the nearest footprint whose outline or orientation matches. Use [] if you cannot tell which footprint it is.
- populated: YES if a component is soldered on that footprint, NO if the pads are empty, UNKNOWN if unclear.
- marking: text printed on the component body itself (IC part markings, resistor codes like 103), or "".
- confidence: HIGH if the text is sharp and unambiguous, MEDIUM if partly blurred or cut at the crop edge, LOW if guessed.
Do not report text that is cut off so much that you cannot read the whole designator. Do not report component body markings as designators. Do not invent designators that are not visible.${hint}
notes: Korean, one or two sentences about anything unclear (glare, blur, labels hidden under parts).`;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v));

/** 조각 요청 정리: 사진 안쪽 정수 사각형, 최소 크기, 개수 제한 */
export function cleanTiles(tiles: unknown, W: number, H: number) {
  if (!Array.isArray(tiles)) return [];
  return tiles.slice(0, MAX_TILES_PER_CALL).map((t) => (Array.isArray(t) ? t.map(num) : [])).filter((t) => t.length === 4 && t.every(Number.isFinite)).map(([a, b, c, d]) => {
    const x0 = clamp(Math.floor(Math.min(a, c)), 0, W - 1), y0 = clamp(Math.floor(Math.min(b, d)), 0, H - 1);
    const x1 = clamp(Math.ceil(Math.max(a, c)), x0 + 1, W), y1 = clamp(Math.ceil(Math.max(b, d)), y0 + 1, H);
    return [x0, y0, x1, y1];
  }).filter(([x0, y0, x1, y1]) => x1 - x0 >= 16 && y1 - y0 >= 16);
}

/** JPEG EXIF 방향 (1~8, 없으면 1) */
export function jpegOrientation(bytes: Uint8Array) {
  if (!(bytes?.[0] === 0xff && bytes[1] === 0xd8)) return 1;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue; }
    const m = bytes[i + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
    if (m === 0xda) break;
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (m === 0xe1 && String.fromCharCode(...bytes.slice(i + 4, i + 8)) === 'Exif') return exifOrientation(bytes, i + 10) || 1;
    i += 2 + len;
  }
  return 1;
}

/** 원본 RGBA(rawW×rawH) + EXIF 방향 → 화면에 보이는 크기와 화면 좌표 → 원본 좌표 함수 */
export function orientedView(rawW: number, rawH: number, orient: number) {
  const swap = orient >= 5 && orient <= 8;
  const W = swap ? rawH : rawW, H = swap ? rawW : rawH;
  const at = (X: number, Y: number): [number, number] => {
    switch (orient) {
      case 2: return [rawW - 1 - X, Y];
      case 3: return [rawW - 1 - X, rawH - 1 - Y];
      case 4: return [X, rawH - 1 - Y];
      case 5: return [Y, X];
      case 6: return [Y, rawH - 1 - X];
      case 7: return [rawW - 1 - Y, rawH - 1 - X];
      case 8: return [rawW - 1 - Y, X];
      default: return [X, Y];
    }
  };
  return { W, H, at };
}

/** 화면 좌표 사각형을 잘라 긴 변 TILE_OUT 로 키운(또는 줄인) RGBA — 양선형 보간 */
export function cropTile(data: Uint8Array, rawW: number, rawH: number, orient: number, rect: number[], out = TILE_OUT) {
  const { at } = orientedView(rawW, rawH, orient);
  const [x0, y0, x1, y1] = rect;
  const cw = x1 - x0, ch = y1 - y0;
  const s = out / Math.max(cw, ch);
  const w = Math.max(1, Math.round(cw * s)), h = Math.max(1, Math.round(ch * s));
  const px = new Uint8Array(w * h * 4);
  const get = (X: number, Y: number, c: number) => {
    const [rx, ry] = at(clamp(X, 0, Infinity), clamp(Y, 0, Infinity));
    return data[(clamp(ry, 0, rawH - 1) * rawW + clamp(rx, 0, rawW - 1)) * 4 + c];
  };
  for (let y = 0; y < h; y++) {
    const fy = y0 + (y + 0.5) / s - 0.5;
    const iy = Math.floor(fy), ty = fy - iy;
    for (let x = 0; x < w; x++) {
      const fx = x0 + (x + 0.5) / s - 0.5;
      const ix = Math.floor(fx), tx = fx - ix;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const a = get(ix, iy, c), b = get(ix + 1, iy, c), d = get(ix, iy + 1, c), e = get(ix + 1, iy + 1, c);
        px[o + c] = Math.round((a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty);
      }
      px[o + 3] = 255;
    }
  }
  return { data: px, width: w, height: h };
}

const REF = /^[A-Z]{1,4}\d{1,4}[A-Z]?$/;
const cleanBox = (b: unknown) => {
  if (!Array.isArray(b) || b.length !== 4) return null;
  const v = b.map(num);
  if (!v.every(Number.isFinite)) return null;
  const [x0, y0, x1, y1] = [Math.min(v[0], v[2]), Math.min(v[1], v[3]), Math.max(v[0], v[2]), Math.max(v[1], v[3])].map((n) => clamp(n, 0, 1000));
  return x1 - x0 < 1 || y1 - y0 < 1 ? null : [x0, y0, x1, y1];
};

/** 실크 글자 정리: 공백 제거·대문자, 흔한 오독(O↔0, I↔1)은 숫자 자리에서만 고친다 */
export function normRef(t: unknown) {
  const s = String(t ?? '').toUpperCase().replace(/[\s._-]/g, '');
  const m = s.match(/^([A-Z]{1,4}?)([0-9OIL]{1,4})([A-Z]?)$/);
  if (!m) return REF.test(s) ? s : '';
  const digits = m[2].replace(/O/g, '0').replace(/[IL]/g, '1');
  const out = `${m[1]}${digits}${m[3]}`;
  return REF.test(out) ? out : '';
}

/** AI 결과(조각 안 0~1000) → 사진 화면 픽셀 */
export function mapItems(raw: any, rect: number[], tileIndex: number) {
  const [x0, y0, x1, y1] = rect;
  const sx = (x1 - x0) / 1000, sy = (y1 - y0) / 1000;
  const toPx = (b: number[] | null) => (b ? [x0 + b[0] * sx, y0 + b[1] * sy, x0 + b[2] * sx, y0 + b[3] * sy].map((v) => Math.round(v * 10) / 10) : null);
  const items = Array.isArray(raw?.items) ? raw.items : [];
  return items.slice(0, 300).map((it: any) => {
    const ref = normRef(it?.text);
    const label = cleanBox(it?.label_box);
    if (!ref || !label) return null;
    const part = cleanBox(it?.part_box);
    // 조각 가장자리에 걸친 글자는 옆 조각 결과를 우선하도록 신뢰도를 낮춘다
    const edge = Math.min(label[0], label[1], 1000 - label[2], 1000 - label[3]) < 8;
    const conf = CONF.includes(it?.confidence) ? it.confidence : 'LOW';
    return {
      ref, tile: tileIndex, label_px: toPx(label), part_px: toPx(part),
      populated: POP.includes(it?.populated) ? it.populated : 'UNKNOWN',
      marking: typeof it?.marking === 'string' ? it.marking.replace(/\s+/g, ' ').trim().slice(0, 40) : '',
      confidence: edge && conf === 'HIGH' ? 'MEDIUM' : conf,
      edge,
    };
  }).filter(Boolean);
}
