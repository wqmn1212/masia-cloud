// 타임라인 → MP4 (브라우저 안에서 인코딩, 파일이 밖으로 나가지 않는다)
import { clipEnd, drawFrame, durationOf, isOn, sourceTime } from '@/lib/studio/timeline';

async function mixAudio(p, total, warn) {
  const clips = p.clips.filter((c) => ['video', 'audio'].includes(c.type) && c.volume > 0); if (!clips.length) return null;
  const rate = 48000; const ctx = new OfflineAudioContext(2, Math.ceil(total * rate), rate); const cache = {}; let used = 0;
  for (const c of clips) {
    const a = p.assets[c.assetId];
    if (!(c.assetId in cache)) { try { cache[c.assetId] = await ctx.decodeAudioData(await a.blob.arrayBuffer()); } catch { cache[c.assetId] = null; if (c.type === 'audio' || a.hasAudio) warn(`'${a.name}' 의 소리를 읽지 못해 빼고 만들었습니다`); } }
    const buf = cache[c.assetId]; if (!buf) continue;
    const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = c.speed; const g = ctx.createGain(); const end = clipEnd(c); g.gain.setValueAtTime(c.fadeIn ? 0 : c.volume, c.start);
    if (c.fadeIn) g.gain.linearRampToValueAtTime(c.volume, Math.min(end, c.start + c.fadeIn));
    if (c.fadeOut) { const f = Math.max(c.start + (c.fadeIn || 0), end - c.fadeOut); g.gain.setValueAtTime(c.volume, f); g.gain.linearRampToValueAtTime(0, end); }
    s.connect(g).connect(ctx.destination); s.start(c.start, c.in, c.dur * c.speed); used += 1;
  }
  return used ? ctx.startRendering() : null;
}

export async function exportVideo(p, { onProgress, signal, images }) {
  if (typeof VideoEncoder === 'undefined') throw new Error('이 브라우저는 영상 만들기를 지원하지 않습니다. 최신 크롬이나 엣지에서 열어 주세요');
  const m = await import('mediabunny'); const total = durationOf(p); if (!total) throw new Error('타임라인이 비어 있습니다');
  const w = Math.round(p.w / 2) * 2; const h = Math.round(p.h / 2) * 2; const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; const x = canvas.getContext('2d');
  const warnings = []; const format = new m.Mp4OutputFormat({ fastStart: 'in-memory' }); const target = new m.BufferTarget(); const output = new m.Output({ format, target });
  const bitrate = Math.round(w * h * p.fps * 0.12);
  const codec = await m.getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: w, height: h, bitrate }); if (!codec) throw new Error('이 브라우저에서 만들 수 있는 영상 형식이 없습니다');
  if (codec !== 'avc') warnings.push('H.264 를 쓸 수 없어 다른 방식으로 만들었습니다. 일부 기기에서 재생되지 않을 수 있습니다');
  const video = new m.CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 }); output.addVideoTrack(video, { frameRate: p.fps });
  const mixed = await mixAudio(p, total, (t) => warnings.push(t)); let audio = null;
  if (mixed) { const ac = await m.getFirstEncodableAudioCodec(['aac', 'opus', 'mp3'], { numberOfChannels: 2, sampleRate: 48000, bitrate: 160000 }); if (ac) { audio = new m.AudioBufferSource({ codec: ac, bitrate: 160000 }); output.addAudioTrack(audio); if (ac !== 'aac') warnings.push('AAC 를 쓸 수 없는 브라우저라 소리를 다른 방식으로 넣었습니다. 일부 기기에서 소리가 안 날 수 있습니다'); } else warnings.push('소리를 넣을 수 없는 브라우저라 영상만 만들었습니다'); }
  const inputs = []; const feeds = {}; const frames = Math.max(1, Math.round(total * p.fps));
  try {
    for (const c of p.clips.filter((q) => q.type === 'video')) {
      const input = new m.Input({ source: new m.BlobSource(p.assets[c.assetId].blob), formats: m.ALL_FORMATS }); inputs.push(input);
      const track = await input.getPrimaryVideoTrack(); if (!track || !(await track.canDecode())) throw new Error(`'${p.assets[c.assetId].name}' 영상을 읽을 수 없습니다`);
      const base = await track.getFirstTimestamp(); const times = []; for (let i = 0; i < frames; i += 1) { const t = i / p.fps; if (isOn(c, t)) times.push(base + sourceTime(c, t)); }
      feeds[c.id] = { it: new m.CanvasSink(track, { poolSize: 2 }).canvasesAtTimestamps(times), cur: null };
    }
    await output.start(); if (audio) { await audio.add(mixed); audio.close(); }
    for (let i = 0; i < frames; i += 1) {
      if (signal?.aborted) throw new DOMException('취소', 'AbortError');
      const t = i / p.fps;
      for (const c of p.clips) if (feeds[c.id] && isOn(c, t)) { const { value } = await feeds[c.id].it.next(); if (value) feeds[c.id].cur = value.canvas; }
      drawFrame(x, { ...p, w, h }, t, (c) => { if (c.type === 'image') { const im = images[c.assetId]; return im && { el: im, w: im.naturalWidth, h: im.naturalHeight }; } const k = feeds[c.id]?.cur; return k && { el: k, w: k.width, h: k.height }; });
      await video.add(t, 1 / p.fps); if (i % 10 === 0) { onProgress?.(i / frames); await new Promise((r) => { setTimeout(r); }); }
    }
    video.close(); await output.finalize(); onProgress?.(1);
    return { blob: new Blob([target.buffer], { type: 'video/mp4' }), warnings };
  } catch (e) { if (output.state !== 'finalized') await output.cancel().catch(() => {}); throw e; } finally { await Promise.all(Object.values(feeds).map((f) => f.it.return?.())); inputs.forEach((i) => i.dispose()); }
}
