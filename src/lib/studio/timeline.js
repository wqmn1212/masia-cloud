// 영상 편집 타임라인 (화면과 무관한 계산만). 시간은 초.
// clip: { id, track, type: video|image|text|audio, assetId, start, in, dur, speed, volume, opacity, x, y, scale, rotation, fadeIn, fadeOut, brightness, contrast, saturate, text, ... }
export const TRACKS = [['text', '자막'], ['v2', '영상 2'], ['v1', '영상 1'], ['a1', '소리 1'], ['a2', '소리 2']];
export const DRAW_ORDER = ['v1', 'v2', 'text'];
export const MIN = 0.1;
const r3 = (n) => Math.round(n * 1000) / 1000;
export const newId = () => Math.random().toString(36).slice(2, 10);
export const emptyProject = () => ({ w: 1920, h: 1080, fps: 30, bg: '#000000', assets: {}, clips: [] });
export const clipEnd = (c) => r3(c.start + c.dur);
export const durationOf = (p) => p.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
export const allowed = (type) => (type === 'audio' ? ['a1', 'a2'] : type === 'text' ? ['text'] : ['v1', 'v2']);
export const trackEnd = (p, t) => p.clips.filter((c) => c.track === t).reduce((m, c) => Math.max(m, clipEnd(c)), 0);
/** 원본에서 이 조각이 쓸 수 있는 최대 길이 (그림·글자는 제한 없음) */
export const maxDur = (p, c, from = c.in) => (['video', 'audio'].includes(c.type) ? Math.max(MIN, ((p.assets[c.assetId]?.duration || 0) - from) / c.speed) : 3600);

export function makeClip(p, type, assetId, track) {
  const t = track || allowed(type)[type === 'audio' ? 0 : type === 'text' ? 0 : 0];
  const dur = ['video', 'audio'].includes(type) ? p.assets[assetId].duration : 4;
  return { id: newId(), type, track: t, assetId, start: r3(trackEnd(p, t)), in: 0, dur: r3(dur), speed: 1, volume: 1, opacity: 1, x: 0, y: 0, scale: 1, rotation: 0, fadeIn: 0, fadeOut: 0, brightness: 1, contrast: 1, saturate: 1,
    ...(type === 'text' ? { text: '자막을 입력하세요', size: 64, color: '#ffffff', box: true, bold: true, y: 0.36 } : {}) };
}
export const patchClip = (p, id, patch) => ({ ...p, clips: p.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
export const removeClip = (p, id, ripple) => {
  const c = p.clips.find((q) => q.id === id); if (!c) return p;
  return { ...p, clips: p.clips.filter((q) => q.id !== id).map((q) => (ripple && q.track === c.track && q.start >= clipEnd(c) - 0.001 ? { ...q, start: r3(q.start - c.dur) } : q)) };
};
export function splitClip(p, id, t) {
  const c = p.clips.find((q) => q.id === id); if (!c || t <= c.start + MIN || t >= clipEnd(c) - MIN) return p;
  const a = r3(t - c.start);
  return { ...p, clips: p.clips.flatMap((q) => (q.id !== id ? [q] : [{ ...c, dur: a, fadeOut: 0 }, { ...c, id: newId(), start: r3(t), in: r3(c.in + a * c.speed), dur: r3(c.dur - a), fadeIn: 0 }])) };
}
/** 앞·뒤 끝을 끌어 자르기 */
export function trimClip(p, id, edge, t) {
  const c = p.clips.find((q) => q.id === id); if (!c) return p;
  if (edge === 'end') return patchClip(p, id, { dur: r3(Math.min(maxDur(p, c), Math.max(MIN, t - c.start))) });
  const media = ['video', 'audio'].includes(c.type); const low = Math.max(0, media ? c.start - c.in / c.speed : 0);
  const s = Math.min(clipEnd(c) - MIN, Math.max(low, t));
  return patchClip(p, id, { start: r3(s), dur: r3(clipEnd(c) - s), in: media ? r3(c.in + (s - c.start) * c.speed) : 0 });
}
/** 속도를 바꾸면 같은 원본 구간을 유지하고 길이가 달라진다 */
export function setSpeed(p, id, speed) { const c = p.clips.find((q) => q.id === id); if (!c || !(speed > 0)) return p; return patchClip(p, id, { speed, dur: r3((c.dur * c.speed) / speed) }); }
export function snapTime(p, t, ignore, tol, extra = []) {
  let best = t; let d = tol;
  for (const v of [0, ...extra, ...p.clips.filter((c) => c.id !== ignore).flatMap((c) => [c.start, clipEnd(c)])]) if (Math.abs(v - t) < d) { d = Math.abs(v - t); best = v; }
  return Math.max(0, r3(best));
}
export const isOn = (c, t) => t >= c.start - 1e-6 && t < clipEnd(c) - 1e-6;
export const sourceTime = (c, t) => c.in + (t - c.start) * c.speed;
export function fadeAt(c, t) {
  let a = 1; if (c.fadeIn > 0) a = Math.min(a, (t - c.start) / c.fadeIn); if (c.fadeOut > 0) a = Math.min(a, (clipEnd(c) - t) / c.fadeOut);
  return Math.min(1, Math.max(0, a));
}
export const visualsAt = (p, t) => DRAW_ORDER.flatMap((tr) => p.clips.filter((c) => c.track === tr && isOn(c, t)).sort((a, b) => a.start - b.start));

/** 한 장면 그리기. 미리보기와 내보내기가 같은 함수를 쓴다. pic(clip) → {el,w,h} | null */
export function drawFrame(x, p, t, pic) {
  x.save(); x.globalAlpha = 1; x.filter = 'none'; x.fillStyle = p.bg; x.fillRect(0, 0, p.w, p.h);
  for (const c of visualsAt(p, t)) {
    x.save(); x.globalAlpha = c.opacity * fadeAt(c, t); x.translate(p.w * (0.5 + c.x), p.h * (0.5 + c.y)); x.rotate((c.rotation * Math.PI) / 180); x.scale(c.scale, c.scale);
    if (c.type === 'text') {
      const size = (c.size * Math.min(p.w, p.h)) / 1080; x.font = `${c.bold ? 700 : 400} ${size}px Pretendard, "Noto Sans KR", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      const lines = String(c.text || '').split('\n'); const lh = size * 1.3; const w = Math.max(...lines.map((l) => x.measureText(l).width));
      if (c.box && c.text) { x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(-w / 2 - size * 0.4, -(lines.length * lh) / 2 - size * 0.15, w + size * 0.8, lines.length * lh + size * 0.3); }
      x.fillStyle = c.color; lines.forEach((l, i) => x.fillText(l, 0, (i - (lines.length - 1) / 2) * lh));
    } else {
      const s = pic(c); if (s?.w && s?.h) {
        const k = Math.min(p.w / s.w, p.h / s.h); if (c.brightness !== 1 || c.contrast !== 1 || c.saturate !== 1) x.filter = `brightness(${c.brightness}) contrast(${c.contrast}) saturate(${c.saturate})`;
        x.drawImage(s.el, (-s.w * k) / 2, (-s.h * k) / 2, s.w * k, s.h * k);
      }
    }
    x.restore();
  }
  x.restore();
}
export const timeText = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor((t * 10) % 10)}`;
