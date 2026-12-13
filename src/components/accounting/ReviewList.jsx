import React from 'react';
import { AlertTriangle, FileWarning, ChevronRight } from 'lucide-react';
import { TXN_TYPES, money, hasEvidence } from './accountingMeta';

// 증빙 미비 · 검토 필요 항목
export default function ReviewList({ rows, total, onOpen }) {
  return (
    <div className="rounded-2xl border bg-card">
      <div className="flex items-center justify-between border-b px-5 py-4">
        <div>
          <h2 className="text-title font-semibold">확인이 필요한 기록</h2>
          <p className="text-caption text-muted-foreground">증빙이 없거나 자동 계산 근거를 확인해야 하는 거래</p>
        </div>
        <span className="rounded-full bg-warning/15 px-3 py-1 text-caption font-semibold text-warning-text">{total ?? rows.length}건</span>
      </div>
      {rows.length === 0
        ? <p className="px-5 py-10 text-center text-body text-muted-foreground">모든 기록에 증빙이 연결되어 있습니다</p>
        : (
          <ul className="max-h-[360px] divide-y overflow-y-auto">
            {rows.map((r) => (
              <li key={r.id}>
                <button onClick={() => onOpen?.(r)} className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-muted/30">
                  {r.needs_review ? <AlertTriangle className="h-4 w-4 shrink-0 text-warning" /> : <FileWarning className="h-4 w-4 shrink-0 text-muted-foreground" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-label font-medium">{r.card_title || r.category || '프로젝트 미연결'} · {TXN_TYPES[r.transaction_type]?.label}</p>
                    <p className="truncate text-caption text-muted-foreground">
                      {r.needs_review ? r.review_reason : !hasEvidence(r) ? (r.status === 'CONFIRMED' ? '확정됐지만 송금증 · 계산서가 없습니다' : '증빙이 연결되지 않았습니다') : ''}
                    </p>
                  </div>
                  <span className="font-mono text-label">{money(r.signed_usd)}</span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}