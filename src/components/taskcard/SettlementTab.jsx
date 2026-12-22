import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import { Plus, Save, TrendingUp, DollarSign } from 'lucide-react';
import SettlementQuotePicker from './SettlementQuotePicker';
import SettlementQuoteLines from './SettlementQuoteLines';
import { quoteAmount } from '@/lib/quoteAmount';
import { countedProfit, expectedRmb, isReceived, needsMargin, profitOf, sharePercentOf, splitLedger } from '@/lib/settlementRule';
import { afterLedgerSaved, SYNC_FAILED } from '@/lib/accountingApi';

const STATUS_META = {
  PENDING:           { label: '대기 중',         color: 'bg-muted text-muted-foreground' },
  KICKBACK_RECEIVED: { label: '커미션 수금',      color: 'bg-chart-3/15 text-chart-3' },
  SETTLED:           { label: '정산 완료',        color: 'bg-accent/15 text-accent' },
  PAID_OUT:          { label: '지급 완료',        color: 'bg-primary/15 text-primary' },
};

const emptyLedger = {
  project_date: new Date().toISOString().slice(0, 10),
  machine_description: '',
  incoterms: 'EXW',
  client_to_factory_usd: '',
  factory_base_cost_usd: '',
  actual_kickback_rmb: '',
  exchange_rate: '7.2',
  logistics_cost_usd: '',
  masir_fee_type: 'PERCENT',
  masir_fee_value: '',
  actual_margin_rmb: '',
  adjustment_rmb: '',
  adjustment_note: '',
  payout_date: '',
  note_1: '',
  status: 'PENDING',
};

export default function SettlementTab({ card, user }) {
  const [form, setForm] = useState(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: ledgers = [], isLoading } = useQuery({
    queryKey: ['ledger-by-card', card.id],
    queryFn: () => base44.entities.FinancialLedger.filter({ card_id: card.id }, '-project_date'),
  });

  // 원장이 여러 건이면 입금이 확인된 것을 먼저 연다 (나머지는 정산 대시보드에서)
  const activeLedger = ledgers.find(isReceived) || ledgers[0] || null;
  const reflect = async () => {
    const ok = await afterLedgerSaved(queryClient, card.id, card.tenant_id);
    if (!ok) toast({ title: SYNC_FAILED, variant: 'destructive' });
  };
  const failed = (e) => toast({ title: '저장하지 못했습니다', description: e?.message, variant: 'destructive' });

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.FinancialLedger.create(data),
    onSuccess: (saved) => {
      setForm(saved?.id ? { ...saved } : null);
      reflect();
      toast({ title: '정산 원장 생성 완료 — 정산 대시보드에서도 확인하세요' });
    },
    onError: failed,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.FinancialLedger.update(id, data),
    onSuccess: () => {
      reflect();
      toast({ title: '정산 내역 저장 완료' });
    },
    onError: failed,
  });

  useEffect(() => {
    if (activeLedger && !form) {
      setForm({ ...activeLedger });
    }
  }, [activeLedger]);

  if (user?.role !== 'admin') {
    return (
      <div className="flex items-center justify-center h-40 text-muted-foreground text-body">
        🔒 정산 탭은 HQ 전용입니다
      </div>
    );
  }

  const startNew = () => {
    setForm({
      ...emptyLedger,
      factory_name: card.factory_name || '',
      client_name: card.client_name || '',
    });
  };

  const setF = (field, value) => setForm(f => ({ ...f, [field]: value }));

  // 선택한 견적서 금액으로 직송금·원가를 채운다. 실제 마진은 사람이 입력한다 (예상 마진을 자동으로 넣지 않는다)
  const pickQuote = (ids, quotes) => {
    const sum = (k) => quotes.reduce((s, q) => s + (Number(q[k]) || 0), 0);
    const usdSum = quotes.reduce((s, q) => s + (quoteAmount(q).usd || 0), 0);
    const q = quotes[0];
    setForm(f => ({
      ...f,
      quotation_ids: ids,
      quote_lines: quotes.flatMap(x => (x.quote_options || []).filter(o => !o.optional).map(o => ({
        quotation_id: x.id,
        option_name: o.option_name || '',
        quantity: Number(o.quantity) || 0,
        unit_price: Number(o.unit_price ?? o.unit_price_usd) || 0,
        currency: o.currency || 'USD',
        margin_percent: Number(o.margin_percent) || 0,
        exchange_rate: Number(x.exchange_rate_usd_cny) || 0,
        total_usd: Number(o.total_usd) || 0,
      }))),
      quotation_id: ids[0] || '',
      quote_amount_usd: usdSum,
      client_to_factory_usd: usdSum,
      factory_base_cost_usd: sum('options_total_usd'),
      exchange_rate: q?.exchange_rate_usd_cny || f.exchange_rate,
      incoterms: ['EXW', 'FOB_SHANGHAI', 'FOB_GUANGZHOU', 'CIF'].includes(q?.incoterms) ? q.incoterms : f.incoterms,
      machine_description: f.machine_description || quotes.map(x => x.product_name).filter(Boolean).join(' + '),
    }));
  };

  const handleSave = () => {
    if (!form) return;
    const payload = {
      ...form,
      card_id: card.id,
      tenant_id: form.tenant_id || card.tenant_id,
      factory_name: form.factory_name || card.factory_name || '',
      client_name: form.client_name || card.client_name || '',
      client_to_factory_usd: Number(form.client_to_factory_usd) || 0,
      factory_base_cost_usd: Number(form.factory_base_cost_usd) || 0,
      actual_kickback_rmb: Number(form.actual_kickback_rmb) || 0,
      exchange_rate: Number(form.exchange_rate) || 7.2,
      logistics_cost_usd: Number(form.logistics_cost_usd) || 0,
      masir_fee_value: Number(form.masir_fee_value) || 0,
      actual_margin_rmb: Number(form.actual_margin_rmb) || 0,
      adjustment_rmb: Number(form.adjustment_rmb) || 0,
      quote_amount_usd: Number(form.quote_amount_usd) || 0,
      hq_share_percent: sharePct,
      expected_kickback_usd: Number(expectedKickback),
      hq_final_share_rmb: Number(hqShare),
    };
    if (form.id) {
      updateMutation.mutate({ id: form.id, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  // 자동 계산
  const sharePct = sharePercentOf(form);
  const expectedKickback = form
    ? ((Number(form.client_to_factory_usd) || 0) - (Number(form.factory_base_cost_usd) || 0)).toFixed(2)
    : '0.00';
  const hqShare = form ? splitLedger(form).hq : 0;
  const expected = form ? expectedRmb(form) : null;

  if (isLoading) return <div className="h-40 flex items-center justify-center"><div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;

  if (!form) {
    return (
      <div className="flex flex-col items-center justify-center py-10 gap-3">
        <TrendingUp className="w-10 h-10 text-muted-foreground opacity-30" />
        <p className="text-body text-muted-foreground">이 카드에 연결된 정산 원장이 없습니다</p>
        <p className="text-caption text-muted-foreground">생성 즉시 정산 대시보드와 동기화됩니다</p>
        <Button size="sm" className="gap-1.5 mt-1" onClick={startNew}>
          <Plus className="w-4 h-4" />정산 원장 생성
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 헤더 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <p className="text-caption font-semibold">정산 원장</p>
          {activeLedger && (
            <Select value={form.status} onValueChange={v => setF('status', v)}>
              <SelectTrigger className={`h-6 text-micro border-0 px-2 w-auto ${STATUS_META[form.status]?.color}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(STATUS_META).map(([k, v]) => (
                  <SelectItem key={k} value={k} className="text-caption">{v.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <Button size="sm" className="h-7 text-caption gap-1" onClick={handleSave} disabled={createMutation.isPending || updateMutation.isPending}>
          <Save className="w-3 h-3" />저장
        </Button>
      </div>

      {/* 요약 카드 */}
      {activeLedger && (
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-muted/30 rounded-lg p-2 text-center">
            <p className="text-micro text-muted-foreground">예상 마진</p>
            <p className="text-body font-bold">${expectedKickback}</p>
          </div>
          <div className="bg-accent/10 rounded-lg p-2 text-center">
            <p className="text-micro text-muted-foreground">수익 · 실제 마진 (RMB)</p>
            <p className="text-body font-bold text-accent">¥{countedProfit(form).toLocaleString()}</p>
            {!isReceived(form) ? <p className="text-micro text-muted-foreground">입금 전이라 합계에 안 들어갑니다</p> : needsMargin(form) && <p className="text-micro font-semibold text-warning-text">실제 마진 입력 필요</p>}
          </div>
          <div className="bg-primary/10 rounded-lg p-2 text-center">
            <p className="text-micro text-muted-foreground">HQ 몫 (RMB)</p>
            <p className="text-body font-bold text-primary">¥{Number(hqShare).toLocaleString()}</p>
          </div>
        </div>
      )}

      {ledgers.length > 1 && <p className="text-caption text-muted-foreground">이 카드에 정산 원장이 {ledgers.length}건 있습니다. 나머지는 정산 대시보드에서 확인하세요.</p>}

      <SettlementQuotePicker cardId={card.id} value={form.quotation_ids || (form.quotation_id ? [form.quotation_id] : [])} onPick={pickQuote} />
      <SettlementQuoteLines lines={form.quote_lines} />

      {/* STEP 1 */}
      <div className="space-y-2">
        <p className="text-micro font-semibold text-muted-foreground uppercase tracking-wider">Step 1 — 직접 송금</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-caption">프로젝트 일자</Label>
            <Input type="date" value={form.project_date || ''} onChange={e => setF('project_date', e.target.value)} className="h-8 text-caption" />
          </div>
          <div>
            <Label className="text-caption">인코텀즈</Label>
            <Select value={form.incoterms || 'EXW'} onValueChange={v => setF('incoterms', v)}>
              <SelectTrigger className="h-8 text-caption"><SelectValue /></SelectTrigger>
              <SelectContent>
                {['EXW', 'FOB_SHANGHAI', 'FOB_GUANGZHOU', 'CIF'].map(v => <SelectItem key={v} value={v}>{v.replace('_', ' ')}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-caption">고객→공장 직송금 (USD)</Label>
            <Input type="number" value={form.client_to_factory_usd || ''} onChange={e => setF('client_to_factory_usd', e.target.value)} className="h-8 text-caption" />
          </div>
          <div>
            <Label className="text-caption">공장 원가 (USD)</Label>
            <Input type="number" value={form.factory_base_cost_usd || ''} onChange={e => setF('factory_base_cost_usd', e.target.value)} className="h-8 text-caption" />
          </div>
        </div>
        <div className="flex items-center gap-2 px-2 py-1.5 bg-muted/40 rounded-lg text-caption">
          <DollarSign className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="text-muted-foreground">예상 마진:</span>
          <span className="font-bold">${expectedKickback}</span>
        </div>
      </div>

      {/* STEP 2 */}
      <div className="space-y-2">
        <p className="text-micro font-semibold text-muted-foreground uppercase tracking-wider">Step 2 — 커미션 수금</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-caption">실제 커미션 수금 (RMB)</Label>
            <Input type="number" value={form.actual_kickback_rmb || ''} onChange={e => setF('actual_kickback_rmb', e.target.value)} className="h-8 text-caption" />
          </div>
          <div>
            <Label className="text-caption">적용 환율 (USD/RMB)</Label>
            <Input type="number" value={form.exchange_rate || ''} onChange={e => setF('exchange_rate', e.target.value)} className="h-8 text-caption" />
          </div>
        </div>
        <div>
          <Label className="text-caption">물류/통관 비용 (USD)</Label>
          <Input type="number" value={form.logistics_cost_usd || ''} onChange={e => setF('logistics_cost_usd', e.target.value)} className="h-8 text-caption" />
        </div>
      </div>

      {/* STEP 3 */}
      <div className="space-y-2">
        <p className="text-micro font-semibold text-muted-foreground uppercase tracking-wider">Step 3 — HQ 정산</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-caption">실제 마진 총합 (RMB)</Label>
            <Input type="number" value={form.actual_margin_rmb || ''} onChange={e => setF('actual_margin_rmb', e.target.value)} className="h-8 text-caption" />
            {expected > 0 && Number(form.actual_margin_rmb || 0) !== expected && (
              <button type="button" onClick={() => setF('actual_margin_rmb', expected)} className="mt-1 text-micro text-primary hover:underline">예상 ¥{expected.toLocaleString()} 그대로 넣기</button>
            )}
          </div>
          <div>
            <Label className="text-caption">HQ 정산 비율 (%)</Label>
            <Input type="number" min="0" max="100" value={form.hq_share_percent ?? 50} onChange={e => setF('hq_share_percent', e.target.value)} className="h-8 text-caption" />
          </div>
          <div>
            <Label className="text-caption">조율 금액 (RMB, +/-)</Label>
            <Input type="number" value={form.adjustment_rmb || ''} onChange={e => setF('adjustment_rmb', e.target.value)} className="h-8 text-caption" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-caption">정산 전달일</Label>
            <Input type="date" value={form.payout_date || ''} onChange={e => setF('payout_date', e.target.value)} className="h-8 text-caption" />
          </div>
          <div>
            <Label className="text-caption">비고</Label>
            <Input value={form.note_1 || ''} onChange={e => setF('note_1', e.target.value)} className="h-8 text-caption" placeholder="비고" />
          </div>
        </div>
        {profitOf(form) > 0 && (
          <div className="flex items-center gap-2 px-2 py-1.5 bg-primary/10 rounded-lg text-caption">
            <TrendingUp className="w-3.5 h-3.5 text-primary" />
            <span className="text-muted-foreground">HQ 최종 수령 ({sharePct}% + 조율):</span>
            <span className="font-bold text-primary">¥{Number(hqShare).toLocaleString()}</span>
          </div>
        )}
      </div>
    </div>
  );
}