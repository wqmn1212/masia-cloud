import React, { useState } from 'react';
import { Input } from '@/components/ui/input';
import { templateOf } from '@/lib/contractTemplates';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { FileSignature, Trash2 } from 'lucide-react';
import { partiesOf } from '../../../base44/shared/contractParties.ts';
import { STATUS_LABELS } from './ContractEditor';

const FILTERS = [['ALL', '전체'], ['DRAFT', '작성 중'], ['SENT', '서명 대기'], ['SIGNED', '체결'], ['CANCELLED', '취소']];

// 저장된 계약서: 상태·검색으로 찾고, 눌러서 열면 서명 기록·완료본을 본다
export default function ContractList({ contracts, onSelect, onDelete }) {
  const [filter, setFilter] = useState('ALL');
  const [q, setQ] = useState('');
  const count = (k) => contracts.filter((c) => (k === 'ALL' ? true : k === 'DRAFT' ? ['DRAFT', 'REVIEW'].includes(c.status || 'DRAFT') : c.status === k)).length;
  const shown = contracts.filter((c) => (filter === 'ALL' ? true : filter === 'DRAFT' ? ['DRAFT', 'REVIEW'].includes(c.status || 'DRAFT') : c.status === filter))
    .filter((c) => !q.trim() || `${c.contract_title || ''} ${c.client_name || ''} ${c.factory_name || ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  if (contracts.length === 0) {
    return (
      <Card className="p-8 text-center">
        <FileSignature className="w-10 h-10 mx-auto text-muted-foreground/40" />
        <p className="mt-3 text-body text-muted-foreground">저장된 계약서가 없습니다.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setFilter(k)}
            className={`rounded-full border px-2.5 py-0.5 text-caption ${filter === k ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'}`}>
            {label} {count(k)}
          </button>
        ))}
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="계약서·고객사·공장 찾기" className="ml-auto h-8 w-full sm:w-48 text-label" aria-label="계약서 찾기" />
      </div>
      {!shown.length && <p className="py-4 text-center text-label text-muted-foreground">조건에 맞는 계약서가 없습니다.</p>}
      {shown.map(c => (
        <Card key={c.id} className="hover:shadow-md transition-shadow">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onSelect(c)}>
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className="text-micro">{STATUS_LABELS[c.status] || '초안'}</Badge>
                <p className="text-body font-semibold truncate">{c.contract_title}</p>
                {templateOf(c.template_key) && <Badge variant="outline" className="shrink-0 text-micro">{templateOf(c.template_key).short}</Badge>}
              </div>
              <p className="text-caption text-muted-foreground mt-0.5">
                {[c.client_name, partiesOf(c).includes('FACTORY') ? c.factory_name : ''].filter(Boolean).join(' · ') || '-'} · {c.contract_date || '-'}
                {c.amount_usd ? ` · $${Number(c.amount_usd).toLocaleString()}` : ''}
                {c.status === 'SIGNED' && c.signed_at ? ` · ${String(c.signed_at).slice(0, 10)} 체결${c.signed_offline ? ' (종이)' : ''}` : ''}
              </p>
            </div>
            {/* 서명 대기·체결 계약서는 보관 문서라 지우지 않는다 (취소는 상태로) */}
            {!['SENT', 'SIGNED'].includes(c.status) && !c.current_request_id && (
              <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label="계약서 삭제" onClick={() => window.confirm(`'${c.contract_title}' 계약서를 삭제할까요? 되돌릴 수 없습니다.`) && onDelete(c.id)}>
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}