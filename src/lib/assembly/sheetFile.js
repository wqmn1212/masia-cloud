// 데이터시트 파일(PDF·사진)을 쪽 단위로 다룬다: 글자 읽기, 화면에 그리기, AI 에게 보낼 그림 만들기
import { loadPdfjs } from '@/lib/pdfjs';

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const jpegOf = (c) => c.toDataURL('image/jpeg', 0.86);
const loadImage = (url) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('사진을 열지 못했습니다')); i.src = url; });

/** pdfjs 글자 조각 → 쪽 크기를 1 로 본 상자 */
function boxesOf(content, viewport) {
  const [a, b, c, d, e, f] = viewport.transform, out = [];
  for (const it of content.items) {
    if (!it.str?.trim()) continue;
    const [ta, tb, , , tx, ty] = it.transform, size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 8, len = Math.hypot(ta, tb) || 1;
    const ux = ta / len, uy = tb / len, pts = [[0, 0], [it.width, 0], [0, size], [it.width, size]].map(([s, t]) => { const x = tx + ux * s - uy * t, y = ty + uy * s + ux * t; return [a * x + c * y + e, b * x + d * y + f]; });
    const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
    out.push({ str: it.str, x: x0 / viewport.width, y: y0 / viewport.height, w: (x1 - x0) / viewport.width, h: (y1 - y0) / viewport.height });
  }
  return out;
}

async function openPdf(url) {
  const lib = await loadPdfjs();
  const doc = await lib.getDocument({ url, isEvalSupported: false }).promise, items = new Map();
  const itemsOf = (n) => {
    if (!items.has(n)) items.set(n, doc.getPage(n).then(async (p) => boxesOf(await p.getTextContent(), p.getViewport({ scale: 1 }))).catch(() => []));
    return items.get(n);
  };
  const render = async (n, width, max = 4000) => {
    const page = await doc.getPage(n), base = page.getViewport({ scale: 1 }), k = Math.min(width / base.width, max / Math.max(base.width, base.height)), vp = page.getViewport({ scale: k });
    const c = canvasOf(vp.width, vp.height), g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    return c;
  };
  return {
    kind: 'pdf', count: doc.numPages, itemsOf, render,
    /** 종이의 가로 크기(mm) */
    widthMm: async (n) => ((await doc.getPage(n)).getViewport({ scale: 1 }).width * 25.4) / 72,
    textOf: async (n) => (await itemsOf(n)).map((i) => i.str).join(' '),
    /** AI 가 볼 그림: 긴 쪽 1900 화소 */
    jpegOf: async (n) => { const p = (await doc.getPage(n)).getViewport({ scale: 1 }); return jpegOf(await render(n, (1900 * p.width) / Math.max(p.width, p.height))); },
    close: () => { doc.destroy(); },
  };
}

async function openImage(url) {
  const img = await loadImage(url), W = img.naturalWidth, H = img.naturalHeight;
  const render = async (_, width, max = 4000) => { const k = Math.min(width / W, max / Math.max(W, H)), c = canvasOf(W * k, H * k), g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); return c; };
  return { kind: 'image', count: 1, itemsOf: async () => [], textOf: async () => '', render, jpegOf: async () => jpegOf(await render(1, Math.min(W, (1900 * W) / Math.max(W, H)))), close: () => {} };
}

export const isSheet = (name = '') => /\.(pdf|png|jpe?g|webp)$/i.test(name);
export const openSheet = (url, name) => (/\.pdf$/i.test(name) ? openPdf(url) : openImage(url));
