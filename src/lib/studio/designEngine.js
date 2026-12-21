// 일러스트(벡터)·포토샵(사진) 화면이 함께 쓰는 캔버스 엔진. React 를 모른다.
// 그림 파일은 이 탭 안에서 blob: 주소로 다루고(되돌리기 기록이 가볍다), 저장할 때만 data: 로 바꾼다.
import * as fabric from 'fabric';

// fabric 7 은 기준점 기본값이 가운데다. 저장 파일과 좌표 계산은 왼쪽 위 기준이라 되돌려 둔다
fabric.BaseFabricObject.ownDefaults.originX = 'left'; fabric.BaseFabricObject.ownDefaults.originY = 'top';

export const MAX_SIDE = 4096;
fabric.config.configure({ textureSize: MAX_SIDE });
fabric.FabricObject.customProperties = ['name', 'uid', 'nodeEdit', 'selectable', 'evented'];
const { util } = fabric;
const uid = () => Math.random().toString(36).slice(2, 10);
const HISTORY = 40;

export const BLENDS = [
  ['source-over', '표준'], ['multiply', '곱하기'], ['screen', '스크린'], ['overlay', '오버레이'], ['darken', '어둡게'], ['lighten', '밝게'],
  ['color-dodge', '색상 닷지'], ['color-burn', '색상 번'], ['hard-light', '하드 라이트'], ['soft-light', '소프트 라이트'],
  ['difference', '차이'], ['exclusion', '제외'], ['hue', '색조'], ['saturation', '채도'], ['color', '색상'], ['luminosity', '광도'],
];
export const ADJUST = [
  ['brightness', '밝기', -1, 1], ['contrast', '대비', -1, 1], ['saturation', '채도', -1, 1], ['hue', '색조', -1, 1],
  ['gamma', '감마', 0.2, 2.2, 1], ['blur', '흐림', 0, 1], ['sharpen', '선명', 0, 1],
];

export const newCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
export const canvasBlob = (c, type = 'image/png', q = 0.92) => new Promise((ok, no) => { c.toBlob((b) => (b ? ok(b) : no(new Error('그림을 만들지 못했습니다'))), type, q); });
const blobToData = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });

function filtersOf(a) {
  const f = fabric.filters; const out = [];
  if (a.brightness) out.push(new f.Brightness({ brightness: a.brightness }));
  if (a.contrast) out.push(new f.Contrast({ contrast: a.contrast }));
  if (a.saturation) out.push(new f.Saturation({ saturation: a.saturation }));
  if (a.hue) out.push(new f.HueRotation({ rotation: a.hue }));
  if (a.gamma && a.gamma !== 1) out.push(new f.Gamma({ gamma: [a.gamma, a.gamma, a.gamma] }));
  if (a.blur) out.push(new f.Blur({ blur: a.blur * 0.5 }));
  if (a.sharpen) { const k = a.sharpen; out.push(new f.Convolute({ matrix: [0, -k, 0, -k, 1 + 4 * k, -k, 0, -k, 0] })); }
  if (a.gray) out.push(new f.Grayscale());
  if (a.sepia) out.push(new f.Sepia());
  if (a.invert) out.push(new f.Invert());
  return out;
}
export function adjustOf(img) {
  const a = {};
  for (const f of img?.filters || []) {
    if (f.type === 'Brightness') a.brightness = f.brightness;
    if (f.type === 'Contrast') a.contrast = f.contrast;
    if (f.type === 'Saturation') a.saturation = f.saturation;
    if (f.type === 'HueRotation') a.hue = f.rotation;
    if (f.type === 'Gamma') [a.gamma] = f.gamma;
    if (f.type === 'Blur') a.blur = f.blur * 2;
    if (f.type === 'Convolute') a.sharpen = (f.matrix[4] - 1) / 4;
    if (f.type === 'Grayscale') a.gray = true;
    if (f.type === 'Sepia') a.sepia = true;
    if (f.type === 'Invert') a.invert = true;
  }
  return a;
}

export class DesignEngine {
  constructor(el, { width = 1200, height = 1200, bg = '#ffffff', onChange } = {}) {
    this.c = new fabric.Canvas(el, { preserveObjectStacking: true, stopContextMenu: true, fireRightClick: false });
    this.w = width; this.h = height; this.z = 1; this.tool = 'select';
    this.style = { fill: '#3b82f6', stroke: '#111827', strokeWidth: 0 };
    this.brush = { size: 24, color: '#111827', soft: 0.5 };
    this.tolerance = 32; this.sides = 6;
    this.onChange = onChange || (() => {});
    this.past = []; this.future = []; this.lock = false; this.exporting = false; this.dirty = false;
    this.mask = null; this.drag = null; this.pen = null; this.crop = null; this.cloneFrom = null; this.urls = new Set();
    this.c.backgroundColor = bg;
    const c = this.c;
    c.on('mouse:down', (e) => this.down(e)); c.on('mouse:move', (e) => this.move(e)); c.on('mouse:up', () => this.up());
    c.on('mouse:dblclick', () => { if (this.tool === 'pen') this.finishPen(false); });
    for (const ev of ['object:modified', 'text:editing:exited']) c.on(ev, () => this.commit());
    c.on('path:created', ({ path }) => { path.set({ name: '붓', uid: uid() }); this.commit(); });
    for (const ev of ['selection:created', 'selection:updated', 'selection:cleared']) c.on(ev, () => this.onChange());
    c.on('after:render', ({ ctx }) => this.overlay(ctx));
    this.zoom(1); this.commit(true);
  }

  dispose() { this.dead = true; this.urls.forEach((u) => URL.revokeObjectURL(u)); return this.c.dispose(); }
  url(blob) { const u = URL.createObjectURL(blob); this.urls.add(u); return u; }

  /* ── 문서·보기 ── */
  zoom(z) {
    this.z = Math.min(8, Math.max(0.05, z));
    this.c.setDimensions({ width: Math.round(this.w * this.z), height: Math.round(this.h * this.z) });
    this.c.setViewportTransform([this.z, 0, 0, this.z, 0, 0]);
    this.c.requestRenderAll(); this.onChange();
  }

  fit(boxW, boxH) { this.zoom(Math.min((boxW - 32) / this.w, (boxH - 32) / this.h, 2)); }

  resizeDoc(w, h, { dx = 0, dy = 0, scale = 1 } = {}) {
    this.c.discardActiveObject();
    for (const o of this.c.getObjects()) {
      o.set({ left: o.left * scale + dx, top: o.top * scale + dy, scaleX: o.scaleX * scale, scaleY: o.scaleY * scale }); o.setCoords();
    }
    this.w = Math.round(Math.min(8000, Math.max(8, w))); this.h = Math.round(Math.min(8000, Math.max(8, h)));
    this.mask = null; this.zoom(this.z); this.commit();
  }

  setBg(color) { this.c.backgroundColor = color || ''; this.c.requestRenderAll(); this.commit(); }

  /* ── 되돌리기 ── */
  snap() { return { w: this.w, h: this.h, json: JSON.stringify(this.c.toObject()) }; }
  commit(first) {
    if (this.lock || this.dead) return;
    const s = this.snap(); const last = this.past.at(-1);
    if (last && last.json === s.json && last.w === s.w && last.h === s.h) { this.onChange(); return; }
    this.past.push(s); if (this.past.length > HISTORY) this.past.shift();
    this.future = []; if (!first) this.dirty = true;
    this.onChange();
  }

  async restore(s) {
    this.lock = true;
    try {
      this.cancelPen(); this.mask = null; this.crop = null;
      this.w = s.w; this.h = s.h;
      await this.c.loadFromJSON(s.json);
      if (this.dead) return;
      this.c.getObjects().forEach((o) => this.applyNodeEdit(o));
      this.setTool(this.tool); this.zoom(this.z);
    } finally { this.lock = false; }
    this.onChange();
  }

  async undo() { if (this.lock || this.past.length < 2) return; this.future.push(this.past.pop()); this.dirty = true; await this.restore(this.past.at(-1)); }
  async redo() { if (this.lock || !this.future.length) return; const s = this.future.pop(); this.past.push(s); this.dirty = true; await this.restore(s); }

  /* ── 도구 ── */
  setTool(tool) {
    if (this.pen && tool !== 'pen') this.finishPen(false);
    if (tool !== 'crop') this.crop = null;
    this.tool = tool; const c = this.c; const sel = tool === 'select';
    c.isDrawingMode = tool === 'brush';
    if (c.isDrawingMode) {
      const b = new fabric.PencilBrush(c);
      b.width = this.brush.size; b.color = this.brush.color; b.decimate = 2; c.freeDrawingBrush = b;
    }
    c.selection = sel; c.skipTargetFind = !sel; c.defaultCursor = sel ? 'default' : 'crosshair';
    c.requestRenderAll(); this.onChange();
  }

  setBrush(p) { this.brush = { ...this.brush, ...p }; if (this.c.freeDrawingBrush) { this.c.freeDrawingBrush.width = this.brush.size; this.c.freeDrawingBrush.color = this.brush.color; } this.onChange(); }

  add(o, name, { select = true } = {}) {
    o.set({ name: name || o.name || '레이어', uid: uid() }); this.c.add(o); o.setCoords();
    if (select && !['pen'].includes(this.tool)) this.c.setActiveObject(o);
    this.c.requestRenderAll(); this.commit(); return o;
  }

  shapeProps() { return { fill: this.style.fill || null, stroke: this.style.strokeWidth ? this.style.stroke : null, strokeWidth: this.style.strokeWidth || 0, strokeUniform: true }; }
  points(n, r, star) {
    const pts = []; const k = star ? n * 2 : n;
    for (let i = 0; i < k; i += 1) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / k; const q = star && i % 2 ? r * 0.45 : r; pts.push({ x: Math.cos(a) * q, y: Math.sin(a) * q }); }
    return pts;
  }

  down({ scenePoint: p, target, e }) {
    if (this.lock) return;
    const t = this.tool;
    if (t === 'select' || t === 'brush') return;
    if (t === 'pen') { this.penDown(p); return; }
    if (t === 'text') {
      const o = new fabric.IText('글자', { left: p.x, top: p.y, fontSize: Math.max(16, Math.round(this.w / 20)), fill: this.style.fill || '#111827', fontFamily: 'Pretendard, "Noto Sans KR", sans-serif' });
      this.setTool('select'); this.add(o, '글자'); o.enterEditing(); o.selectAll(); return;
    }
    if (t === 'wand') { this.wand(p, e.shiftKey); return; }
    if (t === 'eraser' || t === 'clone') { this.paintStart(p, e); return; }
    if (t === 'pick') { this.pickColor(p); return; }
    this.drag = { from: p, to: p, pts: [p], add: e.shiftKey };
    if (['rect', 'ellipse', 'line', 'polygon', 'star'].includes(t)) {
      const s = this.shapeProps(); const base = { ...s, left: p.x, top: p.y, selectable: false };
      let o;
      if (t === 'rect') o = new fabric.Rect({ ...base, width: 1, height: 1 });
      if (t === 'ellipse') o = new fabric.Ellipse({ ...base, rx: 0.5, ry: 0.5 });
      if (t === 'line') o = new fabric.Line([p.x, p.y, p.x, p.y], { stroke: this.style.stroke || '#111827', strokeWidth: this.style.strokeWidth || 4, strokeUniform: true });
      if (t === 'polygon' || t === 'star') o = new fabric.Polygon(this.points(t === 'star' ? 5 : this.sides, 1, t === 'star'), { ...base, strokeUniform: true });
      this.drag.o = o; this.c.add(o);
    }
    void target;
  }

  move({ scenePoint: p, e }) {
    this.hover = p;
    if (this.tool === 'pen') { this.penMove(p); return; }
    if (this.paint) { this.paintTo(p); return; }
    if (['eraser', 'clone'].includes(this.tool)) this.c.requestRenderAll();
    const d = this.drag; if (!d) return;
    d.to = p; d.pts.push(p);
    let w = Math.abs(p.x - d.from.x); let h = Math.abs(p.y - d.from.y);
    if (e.shiftKey && this.tool !== 'line') { w = Math.max(w, h); h = w; }
    const left = p.x < d.from.x ? d.from.x - w : d.from.x; const top = p.y < d.from.y ? d.from.y - h : d.from.y;
    d.box = { left, top, w, h };
    const o = d.o;
    if (o) {
      if (this.tool === 'line') {
        let to = p;
        if (e.shiftKey) { const a = Math.round(Math.atan2(p.y - d.from.y, p.x - d.from.x) / (Math.PI / 4)) * (Math.PI / 4); const l = Math.hypot(p.x - d.from.x, p.y - d.from.y); to = { x: d.from.x + Math.cos(a) * l, y: d.from.y + Math.sin(a) * l }; }
        o.set({ x2: to.x, y2: to.y });
      } else if (this.tool === 'ellipse') o.set({ left, top, rx: w / 2, ry: h / 2 });
      else if (this.tool === 'rect') o.set({ left, top, width: w, height: h });
      else o.set({ left, top, scaleX: Math.max(0.001, w / o.width), scaleY: Math.max(0.001, h / o.height) });
      o.setCoords();
    }
    this.c.requestRenderAll();
  }

  up() {
    if (this.tool === 'pen') { this.penUp(); return; }
    if (this.paint) { this.paintEnd(); return; }
    const d = this.drag; this.drag = null; if (!d) return;
    const t = this.tool; const small = Math.hypot(d.to.x - d.from.x, d.to.y - d.from.y) * this.z < 3;
    if (d.o) {
      this.c.remove(d.o); if (small) { this.c.requestRenderAll(); return; }
      let o = d.o;
      if (t === 'polygon' || t === 'star') { // 배율을 점 좌표에 굽는다 (선 두께가 늘어나지 않게)
        const pts = o.points.map((q) => ({ x: q.x * o.scaleX, y: q.y * o.scaleY }));
        o = new fabric.Polygon(pts, { ...this.shapeProps(), left: o.left, top: o.top });
      }
      o.set({ selectable: true });
      this.setTool('select'); this.add(o, { rect: '사각형', ellipse: '원', line: '선', polygon: '다각형', star: '별' }[t]);
      return;
    }
    if (t === 'marquee' || t === 'lasso') {
      if (small) { if (!d.add) this.mask = null; } else {
        this.select((x) => {
          x.beginPath();
          if (t === 'marquee') x.rect(d.box.left, d.box.top, d.box.w, d.box.h);
          else d.pts.forEach((q, i) => (i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y)));
          x.closePath(); x.fill();
        }, d.add);
      }
    }
    if (t === 'crop' && !small) {
      const l = Math.max(0, d.box.left); const tp = Math.max(0, d.box.top);
      this.crop = { left: l, top: tp, w: Math.min(this.w, d.box.left + d.box.w) - l, h: Math.min(this.h, d.box.top + d.box.h) - tp };
      if (this.crop.w < 8 || this.crop.h < 8) this.crop = null;
    }
    this.c.requestRenderAll(); this.onChange();
  }

  applyCrop() { const k = this.crop; if (!k) return; this.crop = null; this.resizeDoc(k.w, k.h, { dx: -k.left, dy: -k.top }); this.setTool('select'); }

  overlay(ctx) {
    if (this.exporting || ctx !== this.c.getContext()) return;
    ctx.save(); ctx.transform(...this.c.viewportTransform);
    const px = 1 / this.z;
    if (this.mask) { ctx.globalAlpha = 0.35; ctx.drawImage(this.maskTint, 0, 0); ctx.globalAlpha = 1; }
    const dash = (draw) => { ctx.lineWidth = px; ctx.setLineDash([]); ctx.strokeStyle = '#fff'; draw(); ctx.stroke(); ctx.setLineDash([5 * px, 5 * px]); ctx.strokeStyle = '#111'; draw(); ctx.stroke(); };
    const d = this.drag;
    if (d?.box && ['marquee', 'crop'].includes(this.tool)) dash(() => { ctx.beginPath(); ctx.rect(d.box.left, d.box.top, d.box.w, d.box.h); });
    if (d && this.tool === 'lasso') dash(() => { ctx.beginPath(); d.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); });
    if (this.crop) {
      const k = this.crop; ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.rect(0, 0, this.w, this.h); ctx.rect(k.left, k.top, k.w, k.h); ctx.fill('evenodd');
      dash(() => { ctx.beginPath(); ctx.rect(k.left, k.top, k.w, k.h); });
    }
    if (['eraser', 'clone'].includes(this.tool) && this.hover) {
      dash(() => { ctx.beginPath(); ctx.arc(this.hover.x, this.hover.y, this.brush.size / 2, 0, 7); });
      if (this.tool === 'clone' && this.cloneFrom) dash(() => { ctx.beginPath(); ctx.arc(this.cloneFrom.x, this.cloneFrom.y, this.brush.size / 2, 0, 7); });
    }
    if (this.pen) this.penOverlay(ctx, px);
    ctx.restore();
  }

  /* ── 펜 (베지어) ── */
  penDown(p) {
    const n = (this.pen ||= { a: [] }).a;
    if (n.length > 1 && Math.hypot(p.x - n[0].x, p.y - n[0].y) * this.z < 10) { this.finishPen(true); return; }
    const last = n.at(-1); if (last && Math.hypot(p.x - last.x, p.y - last.y) * this.z < 2) return; // 두 번 누름
    n.push({ x: p.x, y: p.y, hx: 0, hy: 0 }); this.pen.down = true; this.c.requestRenderAll(); this.onChange();
  }

  penMove(p) { if (!this.pen) return; this.pen.at = p; if (this.pen.down) { const q = this.pen.a.at(-1); q.hx = p.x - q.x; q.hy = p.y - q.y; } this.c.requestRenderAll(); }
  penUp() { if (this.pen) this.pen.down = false; }
  penPath(a, close) {
    const f = (v) => Math.round(v * 100) / 100; let d = `M ${f(a[0].x)} ${f(a[0].y)}`;
    const seg = (p, q) => (p.hx || p.hy || q.hx || q.hy ? ` C ${f(p.x + p.hx)} ${f(p.y + p.hy)} ${f(q.x - q.hx)} ${f(q.y - q.hy)} ${f(q.x)} ${f(q.y)}` : ` L ${f(q.x)} ${f(q.y)}`);
    for (let i = 1; i < a.length; i += 1) d += seg(a[i - 1], a[i]);
    return close ? `${d}${seg(a.at(-1), a[0])} Z` : d;
  }

  penOverlay(ctx, px) {
    const { a, at, down } = this.pen; if (!a.length) return;
    ctx.setLineDash([]); ctx.lineWidth = 1.5 * px; ctx.strokeStyle = '#2563eb'; ctx.stroke(new Path2D(this.penPath(at && !down ? [...a, { ...at, hx: 0, hy: 0 }] : a)));
    for (const q of a) {
      if (q.hx || q.hy) { ctx.beginPath(); ctx.moveTo(q.x - q.hx, q.y - q.hy); ctx.lineTo(q.x + q.hx, q.y + q.hy); ctx.stroke(); }
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.rect(q.x - 4 * px, q.y - 4 * px, 8 * px, 8 * px); ctx.fill(); ctx.stroke();
    }
  }

  cancelPen() { this.pen = null; this.c.requestRenderAll(); this.onChange(); }
  finishPen(close) {
    const a = this.pen?.a || []; this.pen = null;
    if (a.length < 2) { this.c.requestRenderAll(); this.onChange(); return; }
    const s = this.shapeProps(); if (!close) { s.fill = null; s.stroke = this.style.stroke || '#111827'; s.strokeWidth = this.style.strokeWidth || 3; }
    this.tool = 'select'; this.add(new fabric.Path(this.penPath(a, close), s), '펜 선'); this.setTool('select');
  }

  /* ── 점 편집 ── */
  applyNodeEdit(o) {
    const { controlsUtils: cu } = fabric;
    if (o.nodeEdit && (o.type === 'path' || o.type === 'polygon')) { o.controls = o.type === 'path' ? cu.createPathControls(o) : cu.createPolyControls(o); o.hasBorders = false; } else if (o.type === 'path' || o.type === 'polygon') { o.controls = cu.createObjectDefaultControls(); o.hasBorders = true; }
    o.setCoords();
  }

  toggleNodes() {
    let o = this.c.getActiveObject(); if (!o) return '도형을 하나 고르세요';
    if (['rect', 'ellipse', 'circle'].includes(o.type)) o = this.replaceWithPath(o);
    if (!['path', 'polygon'].includes(o.type)) return '점 편집은 도형과 펜 선에서만 됩니다';
    o.nodeEdit = !o.nodeEdit; this.applyNodeEdit(o); this.c.setActiveObject(o); this.c.requestRenderAll(); this.onChange(); return '';
  }

  replaceWithPath(o) {
    const w = o.width / 2; const h = o.height / 2; let d;
    if (o.type === 'rect') d = `M ${-w} ${-h} L ${w} ${-h} L ${w} ${h} L ${-w} ${h} Z`;
    else { const k = 0.5523; d = `M ${w} 0 C ${w} ${h * k} ${w * k} ${h} 0 ${h} C ${-w * k} ${h} ${-w} ${h * k} ${-w} 0 C ${-w} ${-h * k} ${-w * k} ${-h} 0 ${-h} C ${w * k} ${-h} ${w} ${-h * k} ${w} 0 Z`; }
    const p = new fabric.Path(d, { fill: o.fill, stroke: o.stroke, strokeWidth: o.strokeWidth, strokeUniform: true, opacity: o.opacity, scaleX: o.scaleX, scaleY: o.scaleY, angle: o.angle, flipX: o.flipX, flipY: o.flipY, name: o.name, uid: uid() });
    const at = this.c.getObjects().indexOf(o); const ctr = o.getCenterPoint();
    this.c.remove(o); this.c.insertAt(at, p); p.setPositionByOrigin(ctr, 'center', 'center'); p.setCoords(); return p;
  }

  /* ── 고른 것 바꾸기 ── */
  get active() { return this.c.getActiveObject() || null; }
  get picked() { return this.c.getActiveObjects(); }
  set(props, commit = true) {
    for (const o of this.picked) {
      const list = o.type === 'group' && ('fill' in props || 'stroke' in props || 'strokeWidth' in props) ? o.getObjects() : [o];
      list.forEach((q) => { q.set(props); q.dirty = true; }); o.set('dirty', true); o.setCoords();
    }
    this.c.requestRenderAll(); if (commit) this.commit(); else this.onChange();
  }

  gradient(type, c1, c2) {
    const o = this.active; if (!o || ['image', 'activeselection'].includes(o.type)) return;
    const { width: w, height: h } = o;
    const coords = type === 'radial' ? { x1: w / 2, y1: h / 2, r1: 0, x2: w / 2, y2: h / 2, r2: Math.max(w, h) / 2 } : { x1: 0, y1: 0, x2: type === 'vertical' ? 0 : w, y2: type === 'vertical' ? h : 0 };
    this.set({ fill: new fabric.Gradient({ type: type === 'radial' ? 'radial' : 'linear', coords, colorStops: [{ offset: 0, color: c1 }, { offset: 1, color: c2 }] }) });
  }

  adjust(a, commit = true) {
    const img = this.active; if (img?.type !== 'image') return;
    img.filters = filtersOf({ ...adjustOf(img), ...a }); img.applyFilters(); this.c.requestRenderAll();
    if (commit) this.commit(); else this.onChange();
  }

  remove(list = this.picked) { this.c.discardActiveObject(); list.forEach((o) => this.c.remove(o)); this.c.requestRenderAll(); this.commit(); }
  async duplicate() {
    const list = this.picked; if (!list.length) return;
    const all = this.c.getObjects(); list.sort((a, b) => all.indexOf(a) - all.indexOf(b)); this.c.discardActiveObject(); // 풀어야 좌표가 문서 기준이 된다
    const copies = await Promise.all(list.map((o) => o.clone()));
    this.lock = true; copies.forEach((o) => { o.set({ left: o.left + 20, top: o.top + 20, uid: uid() }); this.c.add(o); this.applyNodeEdit(o); }); this.lock = false;
    this.c.setActiveObject(copies.length > 1 ? new fabric.ActiveSelection(copies, { canvas: this.c }) : copies[0]); this.commit();
  }

  group() { const l = this.picked; if (l.length < 2) return; const all = this.c.getObjects(); l.sort((a, b) => all.indexOf(a) - all.indexOf(b)); this.c.discardActiveObject(); l.forEach((o) => this.c.remove(o)); this.add(new fabric.Group(l), '그룹'); }
  ungroup() { const g = this.active; if (g?.type !== 'group') return; const items = g.removeAll(); this.c.remove(g); items.forEach((o) => { o.uid ||= uid(); o.name ||= '도형'; this.c.add(o); }); this.c.setActiveObject(new fabric.ActiveSelection(items, { canvas: this.c })); this.commit(); }
  order(dir, o = this.active) { if (!o) return; const c = this.c; ({ up: () => c.bringObjectForward(o), down: () => c.sendObjectBackwards(o), top: () => c.bringObjectToFront(o), bottom: () => c.sendObjectToBack(o) })[dir](); c.requestRenderAll(); this.commit(); }
  flip(axis) { const o = this.active; if (!o) return; o.set(axis === 'x' ? { flipX: !o.flipX } : { flipY: !o.flipY }); this.c.requestRenderAll(); this.commit(); }

  /** 한 개면 문서 기준, 여러 개면 묶음 기준으로 맞춘다 */
  align(kind) {
    const l = [...this.picked]; if (!l.length) return; this.c.discardActiveObject();
    const box = l.map((o) => { o.setCoords(); return o.getBoundingRect(); });
    const X1 = l.length > 1 ? Math.min(...box.map((b) => b.left)) : 0; const Y1 = l.length > 1 ? Math.min(...box.map((b) => b.top)) : 0;
    const X2 = l.length > 1 ? Math.max(...box.map((b) => b.left + b.width)) : this.w; const Y2 = l.length > 1 ? Math.max(...box.map((b) => b.top + b.height)) : this.h;
    if (kind === 'hspace' || kind === 'vspace') {
      if (l.length < 3) { this.reselect(l); return; }
      const [k, s, from, to] = kind === 'hspace' ? ['left', 'width', X1, X2] : ['top', 'height', Y1, Y2];
      const idx = l.map((_, i) => i).sort((a, b) => box[a][k] - box[b][k]); const gap = (to - from - box.reduce((n, b) => n + b[s], 0)) / (l.length - 1); let at = from;
      idx.forEach((i) => { l[i].set(k, l[i][k] + at - box[i][k]); at += box[i][s] + gap; });
    } else {
      l.forEach((o, i) => {
        const b = box[i];
        if (kind === 'left') o.set('left', o.left + X1 - b.left);
        if (kind === 'right') o.set('left', o.left + X2 - b.left - b.width);
        if (kind === 'center') o.set('left', o.left + (X1 + X2) / 2 - b.left - b.width / 2);
        if (kind === 'top') o.set('top', o.top + Y1 - b.top);
        if (kind === 'bottom') o.set('top', o.top + Y2 - b.top - b.height);
        if (kind === 'middle') o.set('top', o.top + (Y1 + Y2) / 2 - b.top - b.height / 2);
      });
    }
    l.forEach((o) => o.setCoords()); this.reselect(l); this.commit();
  }

  reselect(l) { this.c.setActiveObject(l.length > 1 ? new fabric.ActiveSelection(l, { canvas: this.c }) : l[0]); this.c.requestRenderAll(); }

  /** 패스파인더: 합치기 unite · 빼기 subtract · 겹친 곳 intersect · 겹친 곳 빼기 exclude */
  async pathfinder(op) {
    const all = this.c.getObjects(); const l = [...this.picked].sort((a, b) => all.indexOf(a) - all.indexOf(b));
    if (l.length < 2) return '도형을 두 개 이상 고르세요';
    if (l.some((o) => /text|image/.test(o.type))) return '글자와 사진은 도형 합치기를 할 수 없습니다';
    const { default: paper } = await import('paper/dist/paper-core');
    const sc = new paper.PaperScope(); sc.setup(new sc.Size(10, 10));
    this.c.discardActiveObject();
    const toPath = (o) => {
      const item = sc.project.importSVG(`<svg xmlns="http://www.w3.org/2000/svg">${o.toSVG()}</svg>`, { expandShapes: true, insert: false, applyMatrix: true });
      const paths = item.getItems({ match: (i) => (i instanceof sc.Path && !(i.parent instanceof sc.CompoundPath) && i.segments.length > 1) || i instanceof sc.CompoundPath });
      return paths.reduce((acc, p) => { const q = p.clone({ insert: false }); if (q.closed === false) q.closed = true; return acc ? acc.unite(q, { insert: false }) : q; }, null);
    };
    const shapes = l.map(toPath);
    if (shapes.some((s) => !s)) { this.reselect(l); return '이 도형은 합칠 수 없습니다'; }
    const out = shapes.slice(1).reduce((acc, s) => acc[op](s, { insert: false }), shapes[0]);
    if (!out?.pathData) { this.reselect(l); return '겹치는 곳이 없습니다'; }
    const base = l[0]; const src = base.type === 'group' ? base.getObjects()[0] : base;
    const fill = typeof src.fill === 'string' ? src.fill : this.style.fill;
    l.forEach((o) => this.c.remove(o));
    this.add(new fabric.Path(out.pathData, { fill: fill || '#111827', stroke: src.stroke, strokeWidth: src.strokeWidth || 0, strokeUniform: true, fillRule: 'evenodd' }), '합친 도형');
    return '';
  }

  /* ── 사진 픽셀 ── */
  image() { const o = this.active; if (o?.type === 'image') return o; const l = this.c.getObjects().filter((q) => q.type === 'image' && q.visible); return l.length === 1 ? l[0] : null; }
  async addImage(blob, name, { at, select = true, commit = true } = {}) {
    const img = await fabric.FabricImage.fromURL(this.url(blob));
    if (img.width > MAX_SIDE || img.height > MAX_SIDE) {
      const k = MAX_SIDE / Math.max(img.width, img.height); const c = newCanvas(img.width * k, img.height * k);
      c.getContext('2d').drawImage(img.getElement(), 0, 0, c.width, c.height); await img.setSrc(this.url(await canvasBlob(c)));
    }
    if (at) img.set({ left: at.left, top: at.top });
    else { const k = Math.min(1, this.w / img.width, this.h / img.height); img.set({ scaleX: k, scaleY: k, left: (this.w - img.width * k) / 2, top: (this.h - img.height * k) / 2 }); }
    img.set({ name: name || '사진', uid: uid() }); this.c.add(img); img.setCoords();
    if (select) this.c.setActiveObject(img); this.c.requestRenderAll(); if (commit) this.commit();
    return img;
  }

  original(img) { const el = img._originalElement || img.getElement(); const c = newCanvas(img.width, img.height); c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); return c; }
  toPixel(img, p) { const q = util.transformPoint(p, util.invertTransform(img.calcTransformMatrix())); return { x: q.x + img.width / 2, y: q.y + img.height / 2 }; }
  async bake(img, canvas) { await img.setSrc(this.url(await canvasBlob(canvas))); if (img.filters?.length) img.applyFilters(); img.set('dirty', true); this.c.requestRenderAll(); }

  /** 선택 영역(문서 좌표 마스크) */
  select(draw, add) {
    const m = newCanvas(this.w, this.h); const x = m.getContext('2d'); if (add && this.mask) x.drawImage(this.mask, 0, 0);
    x.fillStyle = '#000'; draw(x); this.setMask(m);
  }

  setMask(m) {
    this.mask = m;
    if (m) { const t = newCanvas(m.width, m.height); const x = t.getContext('2d'); x.drawImage(m, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#2563eb'; x.fillRect(0, 0, t.width, t.height); this.maskTint = t; }
    this.c.requestRenderAll(); this.onChange();
  }

  invertMask() { const m = newCanvas(this.w, this.h); const x = m.getContext('2d'); x.fillRect(0, 0, m.width, m.height); if (this.mask) { x.globalCompositeOperation = 'destination-out'; x.drawImage(this.mask, 0, 0); } this.setMask(m); }
  drawObject(x, img, el) { x.save(); x.transform(...img.calcTransformMatrix()); x.drawImage(el || img.getElement(), -img.width / 2, -img.height / 2, img.width, img.height); x.restore(); }

  wand(p, add) {
    const img = this.image(); if (!img) { this.say?.('사진 레이어를 먼저 고르세요'); return; }
    const c = newCanvas(this.w, this.h); const x = c.getContext('2d', { willReadFrequently: true }); this.drawObject(x, img);
    const W = c.width; const H = c.height; const X = Math.floor(p.x); const Y = Math.floor(p.y); if (X < 0 || Y < 0 || X >= W || Y >= H) return;
    const { data } = x.getImageData(0, 0, W, H); const s = (Y * W + X) * 4; const [r, g, b, al] = data.slice(s, s + 4); const tol = this.tolerance;
    const ok = (i) => Math.abs(data[i] - r) <= tol && Math.abs(data[i + 1] - g) <= tol && Math.abs(data[i + 2] - b) <= tol && Math.abs(data[i + 3] - al) <= tol;
    const m = newCanvas(W, H); const mx = m.getContext('2d'); const out = mx.createImageData(W, H); const seen = new Uint8Array(W * H); const st = [Y * W + X]; seen[st[0]] = 1;
    while (st.length) {
      const i = st.pop(); out.data[i * 4 + 3] = 255; const cx = i % W;
      for (const n of [cx > 0 ? i - 1 : -1, cx < W - 1 ? i + 1 : -1, i - W, i + W]) if (n >= 0 && n < W * H && !seen[n]) { seen[n] = 1; if (ok(n * 4)) st.push(n); }
    }
    mx.putImageData(out, 0, 0);
    if (add && this.mask) mx.drawImage(this.mask, 0, 0);
    this.setMask(m);
  }

  async maskOp(kind) {
    const img = this.image(); if (!img || !this.mask) return '사진 레이어와 선택 영역이 필요합니다';
    if (kind === 'copy') {
      const c = newCanvas(this.w, this.h); const x = c.getContext('2d', { willReadFrequently: true }); this.drawObject(x, img); x.globalCompositeOperation = 'destination-in'; x.drawImage(this.mask, 0, 0);
      const { data } = x.getImageData(0, 0, c.width, c.height); let x1 = c.width; let y1 = c.height; let x2 = -1; let y2 = -1;
      for (let i = 3, n = 0; i < data.length; i += 4, n += 1) if (data[i]) { const a = n % c.width; const b = (n / c.width) | 0; if (a < x1) x1 = a; if (a > x2) x2 = a; if (b < y1) y1 = b; if (b > y2) y2 = b; }
      if (x2 < 0) return '선택 영역에 사진이 없습니다';
      const k = newCanvas(x2 - x1 + 1, y2 - y1 + 1); k.getContext('2d').drawImage(c, -x1, -y1);
      this.mask = null; await this.addImage(await canvasBlob(k), `${img.name || '사진'} 조각`, { at: { left: x1, top: y1 } }); return '';
    }
    const c = this.original(img); const x = c.getContext('2d'); const inv = util.invertTransform(img.calcTransformMatrix());
    let layer = this.mask;
    if (kind === 'fill') { layer = newCanvas(this.w, this.h); const y = layer.getContext('2d'); y.drawImage(this.mask, 0, 0); y.globalCompositeOperation = 'source-in'; y.fillStyle = this.brush.color; y.fillRect(0, 0, this.w, this.h); }
    x.globalCompositeOperation = kind === 'fill' ? 'source-over' : 'destination-out';
    x.setTransform(1, 0, 0, 1, img.width / 2, img.height / 2); x.transform(...inv); x.drawImage(layer, 0, 0);
    await this.bake(img, c); this.commit(); return '';
  }

  /* 지우개 · 복제 도장 */
  paintStart(p, e) {
    const img = this.image(); if (!img) { this.say?.('사진 레이어를 먼저 고르세요'); return; }
    if (this.tool === 'clone' && (e.altKey || !this.cloneFrom)) { this.cloneFrom = { ...p }; this.say?.('복제할 원본 위치를 정했습니다. 고칠 곳을 문지르세요'); this.c.requestRenderAll(); this.onChange(); return; }
    const canvas = this.original(img); const q = this.toPixel(img, p); const s = img.getObjectScaling();
    const src = this.tool === 'clone' ? { snap: this.original(img), at: this.toPixel(img, this.cloneFrom) } : null;
    this.paint = { img, canvas, x: canvas.getContext('2d'), last: q, r: Math.max(0.5, this.brush.size / 2 / ((s.x + s.y) / 2)), src: src && { snap: src.snap, dx: src.at.x - q.x, dy: src.at.y - q.y } };
    this.paint.stamp = newCanvas(this.paint.r * 2 + 2, this.paint.r * 2 + 2); this.dab(q);
    img.setElement(canvas); this.c.requestRenderAll();
  }

  dab(q) {
    const { x, r, src, stamp } = this.paint; const s = stamp.getContext('2d'); const m = stamp.width / 2;
    s.globalCompositeOperation = 'source-over'; s.clearRect(0, 0, stamp.width, stamp.height);
    const g = s.createRadialGradient(m, m, r * (1 - this.brush.soft), m, m, r); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); s.fillStyle = g; s.fillRect(0, 0, stamp.width, stamp.height);
    if (src) { s.globalCompositeOperation = 'source-in'; s.drawImage(src.snap, m - q.x - src.dx, m - q.y - src.dy); }
    x.globalCompositeOperation = src ? 'source-over' : 'destination-out'; x.drawImage(stamp, q.x - m, q.y - m);
  }

  paintTo(p) {
    const k = this.paint; const q = this.toPixel(k.img, p); const d = Math.hypot(q.x - k.last.x, q.y - k.last.y); const step = Math.max(1, k.r / 4);
    for (let i = step; i <= d; i += step) this.dab({ x: k.last.x + ((q.x - k.last.x) * i) / d, y: k.last.y + ((q.y - k.last.y) * i) / d });
    if (d >= step) k.last = q;
    k.img.setElement(k.canvas); k.img.set('dirty', true); this.c.requestRenderAll();
  }

  async paintEnd() {
    const { img, canvas } = this.paint; this.paint = null; this.lock = true;
    try { await this.bake(img, canvas); } finally { this.lock = false; }
    this.commit();
  }

  pickColor(p) { const c = this.render(1); const d = c.getContext('2d').getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data; const hex = `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`; this.style.fill = hex; this.setBrush({ color: hex }); if (this.active) this.set({ fill: hex }); }

  /* ── 내보내기 ── */
  render(scale = 1) {
    const c = this.c; const v = [...c.viewportTransform]; this.exporting = true;
    try { c.viewportTransform = [1, 0, 0, 1, 0, 0]; return c.toCanvasElement(scale, { left: 0, top: 0, width: this.w, height: this.h }); } finally { this.exporting = false; c.setViewportTransform(v); }
  }

  async exportBlob(type, scale = 1) {
    const src = this.render(scale); if (type === 'png') return canvasBlob(src);
    if (type === 'pdf') {
      const { jsPDF } = await import('jspdf'); const w = this.w * 0.75; const h = this.h * 0.75;
      const f = this.flat(src); const pdf = new jsPDF({ unit: 'pt', format: [w, h], orientation: w > h ? 'l' : 'p' }); pdf.addImage(f.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, w, h); return pdf.output('blob');
    }
    return canvasBlob(type === 'jpg' ? this.flat(src) : src, type === 'jpg' ? 'image/jpeg' : 'image/webp');
  }

  flat(src) { const c = newCanvas(src.width, src.height); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0); return c; }

  async inline(text) {
    let out = text;
    for (const u of new Set(text.match(/blob:[^"'\\\s)<]+/g) || [])) out = out.split(u).join(await blobToData(await (await fetch(u)).blob()));
    return out;
  }

  async svg() {
    const v = [...this.c.viewportTransform]; this.c.viewportTransform = [1, 0, 0, 1, 0, 0];
    let s; try { s = this.c.toSVG({ width: `${this.w}`, height: `${this.h}`, viewBox: { x: 0, y: 0, width: this.w, height: this.h } }); } finally { this.c.setViewportTransform(v); }
    return new Blob([await this.inline(s)], { type: 'image/svg+xml' });
  }

  /** 레이어를 살린 PSD */
  async psd() {
    const { writePsd } = await import('ag-psd'); const blend = { 'source-over': 'normal' }; const objs = this.c.getObjects(); const children = [];
    const back = objs.map((o) => ({ v: o.visible, a: o.opacity, b: o.globalCompositeOperation })); const composite = this.render(1); const bg = this.c.backgroundColor;
    if (bg) { const k = newCanvas(this.w, this.h); const x = k.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, this.w, this.h); children.push({ name: '배경', canvas: k, left: 0, top: 0 }); }
    try {
      this.c.backgroundColor = '';
      objs.forEach((o, i) => {
        objs.forEach((q) => { q.visible = q === o; }); o.opacity = 1; o.globalCompositeOperation = 'source-over'; o.dirty = true;
        children.push({ name: o.name || '레이어', canvas: this.render(1), left: 0, top: 0, opacity: back[i].a, hidden: !back[i].v, blendMode: blend[back[i].b] || back[i].b.replace('-', ' ') });
        o.opacity = back[i].a; o.globalCompositeOperation = back[i].b; o.dirty = true;
      });
    } finally { this.c.backgroundColor = bg; objs.forEach((o, i) => { o.visible = back[i].v; }); this.c.requestRenderAll(); }
    return new Blob([writePsd({ width: this.w, height: this.h, canvas: composite, children })], { type: 'image/vnd.adobe.photoshop' });
  }

  async project(meta) { const doc = this.snap(); return new Blob([await this.inline(JSON.stringify({ app: 'aegis-artcraft', v: 1, kind: 'design', ...meta, w: doc.w, h: doc.h, canvas: JSON.parse(doc.json) }))], { type: 'application/json' }); }

  async openProject(p) {
    if (p?.app !== 'aegis-artcraft' || p.kind !== 'design' || !p.canvas) throw new Error('이 화면의 작업 파일이 아닙니다');
    let json = JSON.stringify(p.canvas); // data: 그림을 blob: 로 바꿔 되돌리기 기록을 가볍게
    for (const d of new Set(json.match(/data:image\/[^"]+/g) || [])) json = json.split(d).join(this.url(await (await fetch(d)).blob()));
    await this.restore({ w: p.w, h: p.h, json }); this.past = []; this.future = []; this.commit(true); this.dirty = false;
  }

  /* ── 가져오기: 사진 · SVG · PSD · PDF/AI ── */
  async importFile(file, { asDoc } = {}) {
    const name = file.name || '파일'; const ext = (name.split('.').pop() || '').toLowerCase(); const label = name.replace(/\.[^.]+$/, '');
    if (ext === 'svg') {
      const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml'); if (doc.querySelector('parsererror')) throw new Error('SVG 파일을 읽지 못했습니다');
      doc.querySelectorAll('image').forEach((n) => { const h = n.getAttribute('href') || n.getAttribute('xlink:href') || ''; if (!h.startsWith('data:')) n.remove(); }); // 바깥 주소는 부르지 않는다
      const { objects, options } = await fabric.loadSVGFromString(new XMLSerializer().serializeToString(doc)); const list = objects.filter(Boolean); if (!list.length) throw new Error('SVG 안에 그릴 도형이 없습니다');
      const g = list.length === 1 ? list[0] : util.groupSVGElements(list, options);
      if (asDoc && options.width && options.height) { this.w = Math.round(options.width); this.h = Math.round(options.height); this.zoom(this.z); } else if (g.width * g.scaleX > this.w || g.height * g.scaleY > this.h) g.scale(Math.min(this.w / g.width, this.h / g.height));
      this.add(g, label); return '';
    }
    if (ext === 'psd') {
      const { readPsd } = await import('ag-psd'); const psd = readPsd(await file.arrayBuffer());
      if (Math.max(psd.width, psd.height) > 8000) throw new Error('한 변이 8000px 를 넘는 PSD 는 열 수 없습니다');
      const flat = []; const walk = (l, hid, op) => (l || []).forEach((y) => { const h = hid || y.hidden; const a = op * (y.opacity ?? 1); if (y.children) walk(y.children, h, a); else if (y.canvas) flat.push({ ...y, h, a }); }); walk(psd.children, false, 1);
      if (!flat.length && psd.canvas) flat.push({ canvas: psd.canvas, left: 0, top: 0, a: 1, name: label });
      if (!flat.length) throw new Error('PSD 안에 그림 레이어가 없습니다');
      this.lock = true;
      try {
        if (asDoc) { this.w = psd.width; this.h = psd.height; this.c.backgroundColor = ''; this.zoom(this.z); }
        const known = new Set(BLENDS.map((b) => b[0]));
        for (const y of flat) {
          const gco = (y.blendMode || 'normal').replace(' ', '-'); const im = await this.addImage(await canvasBlob(y.canvas), y.name, { at: { left: y.left || 0, top: y.top || 0 }, select: false, commit: false });
          im.set({ opacity: y.a, visible: !y.h, globalCompositeOperation: known.has(gco) ? gco : 'source-over' });
        }
      } finally { this.lock = false; }
      this.c.requestRenderAll(); this.commit(); return `레이어 ${flat.length}개를 열었습니다. 글자와 효과는 그림으로 바뀝니다`;
    }
    if (ext === 'pdf' || ext === 'ai') {
      const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]); pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      let pdf; try { pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise; } catch { throw new Error(ext === 'ai' ? '이 AI 파일은 열 수 없습니다. 일러스트레이터에서 ‘PDF 호환 파일 만들기’ 를 켜고 저장하거나 SVG 로 내보내 주세요' : 'PDF 를 읽지 못했습니다'); }
      const page = await pdf.getPage(1); const v1 = page.getViewport({ scale: 1 }); const viewport = page.getViewport({ scale: Math.min(3, MAX_SIDE / Math.max(v1.width, v1.height)) });
      const c = newCanvas(viewport.width, viewport.height); await page.render({ canvasContext: c.getContext('2d'), viewport, background: 'rgba(0,0,0,0)' }).promise;
      if (asDoc) { this.w = c.width; this.h = c.height; this.zoom(this.z); }
      await this.addImage(await canvasBlob(c), label); await pdf.destroy();
      return `${pdf.numPages > 1 ? '첫 페이지만 ' : ''}그림으로 열었습니다. 선을 고치려면 SVG 로 내보내 열어 주세요`;
    }
    if (!/^image\//.test(file.type) && !/^(png|jpe?g|webp|gif|bmp|avif)$/.test(ext)) throw new Error('지원하지 않는 파일입니다');
    if (asDoc) { const bmp = await createImageBitmap(file); const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height)); this.w = Math.round(bmp.width * k); this.h = Math.round(bmp.height * k); bmp.close(); this.zoom(this.z); }
    await this.addImage(file, label); return '';
  }
}
