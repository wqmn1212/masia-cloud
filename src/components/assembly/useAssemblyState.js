import { useCallback, useRef, useState } from 'react';

// 조립 상태와 되돌리기. tag 가 같은 변경이 이어지면(치수 끌기·화살표 키) 한 번으로 묶는다
export default function useAssemblyState(initial) {
  const [asm, setAsm] = useState(initial), now = useRef(asm), h = useRef({ past: [], future: [], tag: '', at: 0 });
  const set = (next) => { now.current = next; setAsm(next); };
  const apply = useCallback((change, tag = '') => {
    const cur = now.current, next = typeof change === 'function' ? change(cur) : change;
    if (!next || next === cur) return cur;
    const t = Date.now(), s = h.current;
    if (!(tag && tag === s.tag && t - s.at < 900)) { s.past.push(cur); if (s.past.length > 100) s.past.shift(); }
    s.future = []; s.tag = tag; s.at = t;
    set(next);
    return next;
  }, []);
  /** 기록에 남기지 않는 변경 (케이스를 다시 만든 뒤 부품 목록 맞추기) */
  const quiet = useCallback((change) => { const next = change(now.current); if (next !== now.current) set(next); }, []);
  const undo = useCallback(() => { const s = h.current; if (!s.past.length) return; s.future.push(now.current); s.tag = ''; set(s.past.pop()); }, []);
  const redo = useCallback(() => { const s = h.current; if (!s.future.length) return; s.past.push(now.current); s.tag = ''; set(s.future.pop()); }, []);
  return { asm, now, apply, quiet, undo, redo, canUndo: h.current.past.length > 0, canRedo: h.current.future.length > 0, last: h.current.past.at(-1) || null }; // last: 되돌리면 돌아갈 조립
}
