import React, { useEffect, useRef, useState } from 'react';

const DOUBLE_MS = 450;

// 누르는 방식을 실제 시간으로 판별: 누름·뗌, 짧게, 두 번(450ms 안), 길게(long_sec 이상 누르고 있음)
export default function GestureButton({ input, gestures, onGesture }) {
  const [held, setHeld] = useState(0);
  const st = useRef({ t0: 0, long: false, pending: null, raf: 0 });
  useEffect(() => () => { clearTimeout(st.current.pending); cancelAnimationFrame(st.current.raf); }, []);

  const down = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const s = st.current;
    s.t0 = performance.now(); s.long = false;
    onGesture('press');
    const loop = () => {
      const sec = (performance.now() - s.t0) / 1000;
      setHeld(Math.min(sec / input.long_sec, 1));
      if (gestures.has('long') && !s.long && sec >= input.long_sec) { s.long = true; onGesture('long'); }
      s.raf = requestAnimationFrame(loop);
    };
    s.raf = requestAnimationFrame(loop);
  };
  const up = () => {
    const s = st.current;
    if (!s.t0) return;
    cancelAnimationFrame(s.raf); s.t0 = 0; setHeld(0);
    onGesture('release');
    if (s.long) return;
    if (!gestures.has('double')) return onGesture('tap');
    if (s.pending) { clearTimeout(s.pending); s.pending = null; return onGesture('double'); }
    s.pending = setTimeout(() => { s.pending = null; onGesture('tap'); }, DOUBLE_MS);
  };

  return (
    <button type="button" onPointerDown={down} onPointerUp={up} onPointerCancel={up} title={input.hint || undefined}
      className="relative min-w-[64px] select-none touch-none overflow-hidden rounded-xl border bg-card px-3 py-2.5 text-label font-semibold active:scale-95 active:bg-primary/10 transition-transform">
      {input.label}
      {gestures.has('long') && <span className="absolute inset-x-0 bottom-0 h-1 bg-primary/80" style={{ width: `${held * 100}%` }} />}
    </button>
  );
}