import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle
} from '@/components/ui/dialog';
import { Plus, Edit2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import Step1DirectPayment from '@/components/settlement/Step1DirectPayment';
import Step2KickbackInput from '@/components/settlement/Step2KickbackInput';
import Step3HQShare from '@/components/settlement/Step3HQShare';
import LedgerSummaryCards from '@/components/settlement/LedgerSummaryCards';
import MonthlySettlement from '@/components/settlement/MonthlySettlement';
import MissingLedgers from '@/components/settlement/MissingLedgers';
import { afterLedgerSaved, SYNC_FAILED } from '@/lib/accountingApi';
import { countedProfit, isReceived, needsMargin, profitOf, splitLedger } from '@/lib/settlementRule';

const STATUS_MAP = {
  PENDING: { label: '대기', className: 'bg-muted text-muted-foreground' },
  KICKBACK_RECEIVED: { label: '수금완료', className: 'bg-chart-3/15 text-chart-3' },
  SETTLED: { label: '정산완료', className: 'bg-accent/15 text-accent' },
  PAID_OUT: { label: '지급완료', className: 'bg-primary/15 text-primary' },
};

const emptyForm = {
  project_date: new Date().toISOString().slice(0, 10),
  factory_name: '', client_name: '', machine_description: '',
  incoterms: 'EXW',
  client_to_factory_usd: 0, factory_base_cost_usd: 0, expected_kickback_usd: 0,
  actual_kickback_rmb: 0, exchange_rate: 7.2, logistics_cost_usd: 0,
  masir_fee_type: 'PERCENT', masir_fee_value: 0,
  actual_margin_rmb: 0, hq_final_share_rmb: 0,
  adjustment_rmb: 0, adjustment_note: '',
  payout_date: '', note_1: '', note_2: '',
  status: 'PENDING',
};

export default function Settlement() {
  const [createOpen, setCreateOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: me } = useQuery({ queryKey: ['me'], queryFn: () => base44.auth.me() });
  const { data: ledgers = [], isSuccess: ledgersReady } = useQuery({
    queryKey: ['ledgers'],
    queryFn: () => base44.entities.FinancialLedger.list('-project_date', 500),
  });

  const { data: cards = [] } = useQuery({
    queryKey: ['settlement-cards'],
    queryFn: () => base44.entities.TaskCard.list('-updated_date', 500),
  });
  const cardTitles = React.useMemo(() => Object.fromEntries(cards.map(c => [c.id, c.title])), [cards]);

  const { data: factories = [] } = useQuery({
    queryKey: ['factories'],
    queryFn: () => base44.entities.Company.filter({ company_type: 'FACTORY' }),
  });
  const { data: clients = [] } = useQuery({
    queryKey: ['clients'],
    queryFn: () => base44.entities.Company.filter({ company_type: 'CLIENT' }),
  });

  // Recalculate derived fields whenever inputs change
  const computedForm = React.useMemo(() => {
    const expectedKickback = (Number(form.client_to_factory_usd) || 0) - (Number(form.factory_base_cost_usd) || 0);
    // 카드에서 확정한 마진이 있으면 그대로 두고, 이 화면에서 실수금을 고쳤을 때만 실수금을 수익으로 쓴다
    const kickback = Number(form.actual_kickback_rmb) || 0;
    const kept = editItem && kickback === (Number(editItem.actual_kickback_rmb) || 0);
    const actualMargin = kept ? profitOf(editItem) : kickback;
    const { hq: hqShare } = splitLedger({ ...form, actual_margin_rmb: actualMargin });
    return {
      ...form,
      expected_kickback_usd: expectedKickback,
      actual_margin_rmb: actualMargin,
      hq_final_share_rmb: hqShare,
    };
  }, [form, editItem]);

  // 저장한 금액을 회계 정산·재무 리포트에도 바로 반영한다
  const reflect = async (saved) => {
    const ok = await afterLedgerSaved(queryClient, saved?.card_id, saved?.tenant_id);
    if (!ok) toast({ title: SYNC_FAILED, variant: 'destructive' });
  };
  const failed = (e) => toast({ title: '저장하지 못했습니다', description: e?.message, variant: 'destructive' });

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.FinancialLedger.create({ ...data, tenant_id: data.tenant_id || me?.tenant_id }),
    onSuccess: (saved) => {
      reflect(saved);
      setCreateOpen(false);
      setForm(emptyForm);
      toast({ title: '정산 원장 등록 완료' });
    },
    onError: failed,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.FinancialLedger.update(id, data),
    onSuccess: (saved) => {
      reflect(saved);
      setCreateOpen(false);
      setEditItem(null);
      toast({ title: '정산 원장 업데이트 완료' });
    },
    onError: failed,
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (editItem) {
      updateMutation.mutate({ id: editItem.id, data: computedForm });
    } else {
      createMutation.mutate(computedForm);
    }
  };

  const openEdit = (item) => {
    setEditItem(item);
    setForm({ ...emptyForm, ...item });
    setCreateOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">정산 대시보드</h1>
          <p className="text-body text-muted-foreground mt-1">선금을 받은 거래의 실제 마진을 본사와 지사가 50%씩 나눕니다. 회계 정산·재무 리포트도 같은 금액을 씁니다</p>
        </div>
        <Button onClick={() => { setEditItem(null); setForm(emptyForm); setCreateOpen(true); }}>
          <Plus className="w-4 h-4 mr-2" />신규 정산 등록
        </Button>
      </div>

      <LedgerSummaryCards ledgers={ledgers} />

      {ledgersReady && <MissingLedgers ledgers={ledgers} cards={cards} />}

      <MonthlySettlement ledgers={ledgers} />

      {/* Ledger Table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-title">정산 원장</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-body">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-3 font-medium text-caption">날짜</th>
                  <th className="text-left p-3 font-medium text-caption">공장 → 고객사</th>
                  <th className="text-right p-3 font-medium text-caption">직송금 (USD)</th>
                  <th className="text-right p-3 font-medium text-caption">원가 (USD)</th>
                  <th className="text-right p-3 font-medium text-caption text-warning-text">예상마진 (USD)</th>
                  <th className="text-right p-3 font-medium text-caption text-accent">수익 · 실제 마진 (RMB)</th>
                  <th className="text-right p-3 font-medium text-caption text-primary">본사몫 (RMB)</th>
                  <th className="text-center p-3 font-medium text-caption">상태</th>
                  <th className="p-3 w-12"></th>
                </tr>
              </thead>
              <tbody>
                {ledgers.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-12 text-muted-foreground">
                      등록된 정산 원장이 없습니다
                    </td>
                  </tr>
                ) : (
                  ledgers.map((l) => {
                    const st = STATUS_MAP[l.status] || STATUS_MAP.PENDING;
                    return (
                      <tr key={l.id} className="border-b hover:bg-muted/30 transition-colors">
                        <td className="p-3 text-caption text-muted-foreground whitespace-nowrap">{l.project_date}</td>
                        <td className="p-3">
                          <p className="font-medium text-caption truncate max-w-[160px]">{l.factory_name}</p>
                          <p className="text-micro text-muted-foreground truncate max-w-[160px]">{l.client_name}</p>
                          {l.card_id && (
                            <Badge variant="outline" className="mt-1 max-w-[160px] truncate text-micro font-normal" title={l.note_2 || ''}>
                              카드 연동 · {cardTitles[l.card_id] || '카드'}
                            </Badge>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono text-caption">
                          ${(Number(l.client_to_factory_usd) || 0).toLocaleString()}
                        </td>
                        <td className="p-3 text-right font-mono text-caption">
                          ${(Number(l.factory_base_cost_usd) || 0).toLocaleString()}
                        </td>
                        <td className="p-3 text-right font-mono text-caption font-bold text-warning-text">
                          ${(Number(l.expected_kickback_usd) || 0).toLocaleString()}
                        </td>
                        <td className="p-3 text-right font-mono text-caption font-bold text-accent">
                          {needsMargin(l)
                            ? <button type="button" onClick={() => openEdit(l)} className="rounded bg-warning/15 px-1.5 py-0.5 font-sans text-micro font-semibold text-warning-text hover:underline">실제 마진 입력 필요</button>
                            : isReceived(l) ? `¥${countedProfit(l).toLocaleString()}` : <span className="font-sans text-micro font-normal text-muted-foreground">입금 전</span>}
                        </td>
                        <td className="p-3 text-right font-mono text-caption font-bold text-primary">
                          ¥{splitLedger(l).hq.toLocaleString()}
                        </td>
                        <td className="p-3 text-center">
                          <Badge className={`${st.className} border-0 text-micro`}>{st.label}</Badge>
                        </td>
                        <td className="p-3">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(l)}>
                            <Edit2 className="w-3 h-3" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Create / Edit Dialog */}
      <Dialog open={createOpen} onOpenChange={(o) => { setCreateOpen(o); if (!o) setEditItem(null); }}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editItem ? '정산 원장 수정' : '신규 정산 등록'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Header info */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <Label className="text-caption">프로젝트 날짜 *</Label>
                <Input type="date" value={form.project_date} onChange={(e) => setForm(p => ({ ...p, project_date: e.target.value }))} required />
              </div>
              <div>
                <Label className="text-caption">공장 선택</Label>
                <Select value={form.factory_name} onValueChange={(v) => setForm(p => ({ ...p, factory_name: v }))}>
                  <SelectTrigger><SelectValue placeholder="공장 선택" /></SelectTrigger>
                  <SelectContent>
                    {factories.map(f => <SelectItem key={f.id} value={f.company_name}>{f.company_name}</SelectItem>)}
                    <SelectItem value="__custom">직접 입력</SelectItem>
                  </SelectContent>
                </Select>
                {(!form.factory_name || form.factory_name === '__custom') && (
                  <Input className="mt-1 text-caption h-8" placeholder="공장명 직접 입력" value={form.factory_name === '__custom' ? '' : form.factory_name} onChange={(e) => setForm(p => ({ ...p, factory_name: e.target.value }))} />
                )}
              </div>
              <div>
                <Label className="text-caption">고객사 선택</Label>
                <Select value={form.client_name} onValueChange={(v) => setForm(p => ({ ...p, client_name: v }))}>
                  <SelectTrigger><SelectValue placeholder="고객사 선택" /></SelectTrigger>
                  <SelectContent>
                    {clients.map(c => <SelectItem key={c.id} value={c.company_name}>{c.company_name}</SelectItem>)}
                    <SelectItem value="__custom">직접 입력</SelectItem>
                  </SelectContent>
                </Select>
                {(!form.client_name || form.client_name === '__custom') && (
                  <Input className="mt-1 text-caption h-8" placeholder="고객사명 직접 입력" value={form.client_name === '__custom' ? '' : form.client_name} onChange={(e) => setForm(p => ({ ...p, client_name: e.target.value }))} />
                )}
              </div>
              <div>
                <Label className="text-caption">상태</Label>
                <Select value={form.status} onValueChange={(v) => setForm(p => ({ ...p, status: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS_MAP).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label className="text-caption">장비 설명</Label>
              <Input value={form.machine_description || ''} onChange={(e) => setForm(p => ({ ...p, machine_description: e.target.value }))} placeholder="예: 드립백 포장기 DBM-5000" />
            </div>

            {/* 3-step columns */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-4 rounded-xl border bg-warning/5 border-warning/30">
                <Step1DirectPayment data={computedForm} onChange={(updated) => setForm(prev => ({ ...prev, ...updated }))} />
              </div>
              <div className="p-4 rounded-xl border bg-accent/5 border-accent/20">
                <Step2KickbackInput data={form} onChange={(updated) => setForm(prev => ({ ...prev, ...updated }))} />
              </div>
              <div className="p-4 rounded-xl border bg-primary/5 border-primary/20">
                <Step3HQShare
                  data={form}
                  onChange={(updated) => setForm(prev => ({ ...prev, ...updated }))}
                  totalMarginRmb={computedForm.actual_margin_rmb}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => { setCreateOpen(false); setEditItem(null); }}>취소</Button>
              <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
                {editItem ? '수정 저장' : '정산 등록'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}