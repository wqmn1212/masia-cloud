import React, { useEffect, useRef, useState } from 'react';
import { fastShipping, tx } from '@/lib/landingContent';

const ROUTE = '/home/shipping-route.mp4'; // H.264. 원본(HEVC)은 못 읽는 브라우저가 많아 다시 만들었다
const ORIGINAL = 'https://media.base44.com/videos/public/6a0c1b56a385588fbd4454f5/606ee0808_1080p.mp4';

// 화면 가까이 왔을 때 통째로 받아서 튼다. 앱 서버가 나눠 받기(Range)를 지원하지 않아, 주소를 바로 넣으면 아이폰에서 재생되지 않는다
export default function ShippingVideo({ lang }) {
  const videoRef = useRef(null);
  const visibleRef = useRef(false);
  const [src, setSrc] = useState('');

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined; // 움직임을 줄인 사람에게는 경로 그림만
    const video = videoRef.current;
    let alive = true, url = '';
    const load = async () => {
      try {
        const res = await fetch(ROUTE);
        if (!res.ok || /html/.test(res.headers.get('content-type') || '')) throw new Error('route');
        url = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'video/mp4' }));
        if (alive) setSrc(url); else URL.revokeObjectURL(url);
      } catch { if (alive) setSrc(ORIGINAL); }
    };
    const near = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { near.disconnect(); load(); } }, { rootMargin: '400px' });
    const seen = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry.isIntersecting;
      if (entry.isIntersecting) video.play().catch(() => {}); else video.pause();
    }, { threshold: 0.3 });
    near.observe(video);
    seen.observe(video);
    return () => { alive = false; near.disconnect(); seen.disconnect(); video.pause(); if (url) URL.revokeObjectURL(url); };
  }, []);

  return (
    <figure className="min-w-0">
      <video
        ref={videoRef}
        src={src || undefined}
        poster="/home/shipping-route.webp"
        muted
        playsInline
        loop
        onCanPlay={() => { if (visibleRef.current) videoRef.current?.play().catch(() => {}); }}
        aria-label={tx(fastShipping.videoCaption, lang)}
        className="aspect-[4/3] w-full rounded-xl border border-landing-line bg-white object-cover lg:aspect-[3/2]"
      />
      <figcaption className="mt-2 text-xs text-landing-muted">{tx(fastShipping.videoCaption, lang)}</figcaption>
    </figure>
  );
}
