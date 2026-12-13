import React from 'react';
import { money } from './accountingMeta';

const LABEL = { create: '입력', edit: '수정', confirm: '확정', reject: '반려', evidence: '증빙', auto: '자동 계산', recalc: '재계산', import: '가져오기' };

// 변경 · 확정 · 반려 이력 (누가 · 언제 · 전후 금액)
export default function EntryHistory({ history = [] }) {
  if (!history.length) return null;
  return (
    <div className="rounded-xl border p-4">
      <p className="mb-2 text-label font-semibold">이력</p>
      <ol className="max-h-44 space-y-1.5 overflow-y-auto">
        {[...history].reverse().map((h, i) => (
          <li key={i} className="flex flex-wrap gap-x-2 text-caption">
            <span className="font-medium">{LABEL[h.action] || h.action}</span>
            <span className="text-muted-foreground">{h.by} · {h.at?.slice(0, 16).replace('T', ' ')}</span>
            {h.before_usd !== h.after_usd && h.after_usd != null && <span className="font-mono">{h.before_usd == null ? '' : `${money(h.before_usd)} → `}{money(h.after_usd)}</span>}
            {h.note && <span className="w-full text-muted-foreground">{h.note}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}