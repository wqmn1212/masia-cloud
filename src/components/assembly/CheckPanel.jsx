import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Loader2 } from 'lucide-react';

/** 검사 결과를 문장으로 */
export function issuesOf(r, nameOf) {
  if (!r) return [];
  return [
    ...r.bolts.map((b) => ({ key: `b${b.bolt}${b.part}`, kind: 'overlap', base: b.base, ids: [b.bolt, b.part], at: b.at, title: `${nameOf(b.bolt)} → ${nameOf(b.part)}`, text: b.tip ? `나사 끝 ${b.len.toFixed(1)} mm 가 막힙니다 (구멍이 얕거나 없음)` : `나사가 지나갈 구멍이 없습니다 (${b.len.toFixed(1)} mm 막힘)` })),
    ...r.overlaps.map((o) => ({ key: `o${o.a}${o.b}`, kind: 'overlap', base: o.base, ids: [o.a, o.b], at: o.at, title: `${nameOf(o.a)} ↔ ${nameOf(o.b)}`, text: `${o.depth.toFixed(2)} mm 겹침` })),
    ...r.tight.map((g) => ({ key: `g${g.a}${g.b}`, kind: 'tight', ids: [g.a, g.b], at: g.at, title: `${nameOf(g.a)} ↔ ${nameOf(g.b)}`, text: `틈 ${g.gap.toFixed(2)} mm (조립 오차로 닿을 수 있음)` })),
  ];
}

// 겹침·틈·나사 구멍 결과. 누르면 그 자리로 간다
export default function CheckPanel({ result, lost = 0, busy, issues, picked, onPick, withBase, onWithBase, hasBase }) {
  const [open, setOpen] = useState(true);
  const bad = issues.filter((i) => i.kind === 'overlap').length, tight = issues.length - bad;
  return (
    <section className="flex max-h-[45%] shrink-0 flex-col border-t">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-2 px-3 py-2.5 text-left">
        {busy ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" /> : bad ? <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" /> : lost || !result ? <AlertTriangle className="h-4 w-4 shrink-0 text-warning-text" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-success-text" />}
        <span className="min-w-0 flex-1 text-caption font-semibold">{!result ? (busy ? '검사 중' : '겹침 검사 전') : bad ? `고칠 곳 ${bad}` : lost ? `검사 못 한 부품 ${lost}` : '겹친 곳 없음'}{tight ? <span className="font-normal text-warning-text"> · 좁은 틈 {tight}</span> : null}</span>
        <ChevronDown className={`h-4 w-4 text-muted-foreground ${open ? '' : '-rotate-90'}`} />
      </button>
      {open && (
        <div className="min-h-0 flex-1 overflow-y-auto pb-2">
          {issues.slice(0, 80).map((i) => (
            <button key={i.key} type="button" onClick={() => onPick(i)} className={`flex w-full items-start gap-2 px-3 py-1.5 text-left hover:bg-secondary/70 ${picked === i.key ? 'bg-primary/10' : ''}`}>
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i.kind === 'overlap' ? 'bg-destructive' : 'bg-warning'}`} />
              <span className="min-w-0"><span className="block truncate text-caption">{i.title}</span><span className={`block text-micro ${i.kind === 'overlap' ? 'text-destructive' : 'text-warning-text'}`}>{i.text}{i.base ? ' · 원본부터' : ''}</span></span>
            </button>
          ))}
          {lost > 0 && <p className="px-3 pb-1 text-caption text-warning-text">형상을 열지 못한 부품 {lost}개는 검사하지 못했습니다. 위의 다시 열기를 눌러 주세요.</p>}
          {result && !issues.length && !lost && <p className="px-3 pb-1 text-caption text-muted-foreground">0.1 mm 넘게 파고든 곳과 0.3 mm 보다 좁은 틈이 없습니다.</p>}
          {hasBase && <label className="flex items-center gap-2 px-3 pt-1.5 text-micro text-muted-foreground"><input type="checkbox" checked={withBase} onChange={(e) => onWithBase(e.target.checked)} />원본 파일 안에서 원래 겹친 곳도 보기</label>}
        </div>
      )}
    </section>
  );
}
