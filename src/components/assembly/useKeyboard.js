import { useEffect, useState } from 'react';

/** 휴대폰 글자판이 올라왔을 때 실제로 보이는 높이와 자리. 글자판이 없으면 null */
export default function useKeyboard(on) {
  const [box, setBox] = useState(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!on || !v) { setBox(null); return undefined; }
    const read = () => setBox((old) => { const up = window.innerHeight - v.height > 120 && v.scale < 1.05; if (!up) return null; const next = { height: Math.round(v.height), top: Math.round(v.offsetTop) }; return old?.height === next.height && old?.top === next.top ? old : next; });
    read(); v.addEventListener('resize', read); v.addEventListener('scroll', read);
    return () => { v.removeEventListener('resize', read); v.removeEventListener('scroll', read); };
  }, [on]);
  return box;
}
