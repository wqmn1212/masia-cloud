import React from 'react';
import { Input } from '@/components/ui/input';
import { Search, X } from 'lucide-react';
import { useDistinct } from './useAccounting';

const sel = 'h-9 rounded-md border bg-background px-2 text-label';

// 기간(월) · 고객사 · 프로젝트 검색 · 상태
export default function AccountingFilters({ value, onChange }) {
  const clients = useDistinct('client_name');
  const set = (patch) => onChange({ ...value, ...patch });
  const active = Object.values(value).some(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3">
      <label className="flex min-w-0 max-w-full items-center gap-1 text-caption text-muted-foreground">기간
        <input type="month" value={value.from} onChange={(e) => set({ from: e.target.value })} className={`${sel} min-w-0 flex-1`} aria-label="시작 월" />
        ~
        <input type="month" value={value.to} onChange={(e) => set({ to: e.target.value })} className={`${sel} min-w-0 flex-1`} aria-label="끝 월" />
      </label>
      <select value={value.client} onChange={(e) => set({ client: e.target.value })} className={`${sel} min-w-[150px]`} aria-label="고객사">
        <option value="">전체 고객사</option>
        {(clients.data || []).map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      <select value={value.status} onChange={(e) => set({ status: e.target.value })} className={sel} aria-label="상태">
        <option value="">초안 + 확정</option>
        <option value="CONFIRMED">확정만</option>
        <option value="DRAFT">초안만</option>
        <option value="REJECTED">반려</option>
        <option value="DELETED">삭제됨</option>
      </select>
      <div className="relative min-w-[200px] flex-1">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={value.search} onChange={(e) => set({ search: e.target.value })} placeholder="프로젝트(카드) 이름 검색" className="h-9 pl-8" />
      </div>
      {active && (
        <button onClick={() => onChange({ from: '', to: '', client: '', status: '', search: '', category: '' })} className="flex items-center gap-1 text-caption text-muted-foreground hover:text-foreground">
          <X className="h-3.5 w-3.5" />초기화
        </button>
      )}
    </div>
  );
}