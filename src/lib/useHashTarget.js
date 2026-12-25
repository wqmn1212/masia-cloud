import { useEffect } from 'react';

// 다른 페이지나 소개서에서 /#contact 처럼 구역 주소로 들어왔을 때 그 구역으로 간다.
// 화면을 앱이 그린 뒤라서 브라우저가 스스로 찾아가지 못한다. 위쪽 사진이 늦게 떠서 높이가 바뀌면 다시 맞추고,
// 사람이 화면을 만지기 시작하면(또는 4초 뒤) 멈춘다
export default function useHashTarget() {
  useEffect(() => {
    const target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
    if (!target) return undefined;
    const go = () => target.scrollIntoView({ behavior: 'instant', block: 'start' });
    const watch = new ResizeObserver(go);
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    const stop = () => { watch.disconnect(); clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, stop)); };
    const timer = setTimeout(stop, 4000);
    events.forEach((e) => window.addEventListener(e, stop, { passive: true }));
    go();
    watch.observe(document.body);
    return stop;
  }, []);
}
