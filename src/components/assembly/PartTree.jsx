import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Eye, EyeOff, Lock, Package, Blend, Box, CircuitBoard, Cylinder, FileBox, Cpu, PencilRuler } from 'lucide-react';
import { itemColor, treeRows } from '@/lib/assembly/model';

const ICON = { group: Package, step: FileBox, design: Box, std: Cpu, block: Cylinder, part: CircuitBoard, draw: PencilRuler };
const small = 'flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground';

// 부품 목록: 붙은 부품은 받침 아래로 들여쓴다. 눈 단추는 보임 → 비침 → 숨김 순서로 바뀐다
export default function PartTree({ items, selectedId, onSelect, onFocus, onFlag, hidden, ghosts, bad, roomy = false }) {
  const [closed, setClosed] = useState(() => new Set());
  const row = useRef(null);
  useEffect(() => { row.current?.scrollIntoView?.({ block: 'nearest' }); }, [selectedId]);
  const rows = treeRows(items, closed);
  const toggle = (id) => setClosed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const next = (i) => (hidden.has(i.id) ? { hidden: false, ghost: false } : ghosts.has(i.id) ? { hidden: true, ghost: false } : { hidden: false, ghost: true });
  if (!items.length) return <p className="px-3 py-4 text-caption text-muted-foreground">아직 부품이 없습니다. 아래 부품함에서 끌어다 놓거나 STEP 파일을 넣어 보세요.</p>;
  return (
    <ul className="py-1" role="tree" aria-label="부품 목록">
      {rows.map(({ item: i, depth, children }) => {
        const Icon = ICON[i.src.kind] || Box, on = i.id === selectedId, off = hidden.has(i.id), soft = ghosts.has(i.id);
        return (
          <li key={i.id} ref={on ? row : undefined} role="treeitem" aria-selected={on} aria-expanded={children ? !closed.has(i.id) : undefined} className={`group flex items-center gap-1 pr-1.5 ${on ? 'bg-primary/10' : 'hover:bg-secondary/70'}`} style={{ paddingLeft: 6 + Math.min(depth, 6) * 14 }}>
            {children ? <button type="button" className={`flex h-6 shrink-0 items-center justify-center text-muted-foreground ${roomy ? 'w-9' : 'w-5'}`} onClick={() => toggle(i.id)} aria-label={closed.has(i.id) ? '펼치기' : '접기'}>{closed.has(i.id) ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}</button> : <span className={`shrink-0 ${roomy ? 'w-9' : 'w-5'}`} />}
            <button type="button" onClick={() => onSelect(i.id)} onDoubleClick={() => onFocus(i.id)} className={`flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left text-caption ${off ? 'opacity-45' : ''} ${on ? 'font-semibold text-primary' : ''}`} title={`${i.name} (두 번 누르면 확대)`}>
              {i.src.kind === 'group' ? <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <span className="h-3 w-3 shrink-0 rounded-sm border" style={{ background: itemColor(i) }} />}
              <span className="truncate">{i.name}</span>
              {bad.has(i.id) && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-destructive" title="겹치거나 구멍이 맞지 않는 곳이 있습니다" />}
            </button>
            {i.locked && <Lock className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="고정됨" />}
            <button type="button" onClick={() => onFlag(i.id, next(i))} className={`${small} ${roomy ? 'w-11' : ''} ${off || soft ? '' : 'opacity-40 group-hover:opacity-100'}`} aria-label={`${i.name}: ${off ? '숨김' : soft ? '비침' : '보임'}. 눌러서 바꾸기`} title={off ? '숨김 → 보이기' : soft ? '비침 → 숨기기' : '보임 → 비치게'}>
              {off ? <EyeOff className="h-3.5 w-3.5" /> : soft ? <Blend className="h-3.5 w-3.5 text-primary" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
