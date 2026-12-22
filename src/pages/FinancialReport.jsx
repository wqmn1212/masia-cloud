import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import FinancialSummaryCards from '@/components/reports/FinancialSummaryCards';
import RevenueTrendChart from '@/components/reports/RevenueTrendChart';
import { dealReport, openQuotes } from '@/lib/financialReport';
import { isReceived } from '@/lib/settlementRule';

// 실제 거래(정산 원장)의 매출·마진 + 진행 중인 견적. 마진은 정산 대시보드·회계 정산과 같은 금액
export default function FinancialReport() {
  const [currency, setCurrency] = useState('CNY');
  const { data: me } = useQuery({ queryKey: ['me'], queryFn: () => base44.auth.me() });
  const { data: ledgers = [], isLoading } = useQuery({ queryKey: ['ledgers'], queryFn: () => base44.entities.FinancialLedger.list('-project_date', 500) });
  const { data: quotations = [] } = useQuery({ queryKey: ['financial-report-quotations'], queryFn: () => base44.entities.Quotation.list('-created_date', 500) });
  const { data: rates } = useQuery({ queryKey: ['latest-exchange-rate'], queryFn: async () => (await base44.entities.ExchangeRate.list('-rate_date', 1))[0] || {} });

  const report = useMemo(() => dealReport(ledgers, currency, rates), [ledgers, currency, rates]);
  const quotes = useMemo(() => openQuotes(quotations, ledgers.filter(isReceived).map((l) => l.card_id).filter(Boolean)), [quotations, ledgers]);

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-primary/10 p-3 text-primary"><BarChart3 className="h-5 w-5" /></div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">재무 리포트</h1>
          <p className="text-body text-muted-foreground">선금을 받은 실제 거래의 매출과 마진입니다. 정산 대시보드·회계 정산과 같은 금액을 씁니다.</p>
        </div>
      </div>
      <Select value={currency} onValueChange={setCurrency}><SelectTrigger className="w-40" aria-label="통화"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="CNY">CNY · 위안</SelectItem><SelectItem value="USD">USD · 달러</SelectItem><SelectItem value="KRW">KRW · 원</SelectItem></SelectContent></Select>
    </div>
    {isLoading ? <div className="py-24 text-center text-body text-muted-foreground">재무 데이터를 집계하는 중...</div> : <>
      {me?.account_tier === 'sub' && <p className="rounded-lg bg-muted px-4 py-3 text-body text-muted-foreground">정산 원장은 대표·팀 관리자만 볼 수 있어, 이 계정에는 실제 거래 금액이 보이지 않습니다.</p>}
      <FinancialSummaryCards count={report.count} revenue={report.revenue} margin={report.margin} currency={currency} />
      {report.missing > 0 && <p className="rounded-lg bg-warning/10 px-4 py-3 text-body text-warning-text">실제 마진을 입력하지 않은 거래 {report.missing}건은 마진 0원으로 계산했습니다. <Link to="/settlement" className="font-semibold underline">정산 대시보드에서 입력</Link></p>}
      {report.unconverted > 0 && <p className="text-caption text-muted-foreground">환율이 없어 환산하지 못한 거래 {report.unconverted}건은 합계에서 빠졌습니다.</p>}
      <RevenueTrendChart data={report.trend} currency={currency} />
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-title">진행 중인 견적</CardTitle>
          <p className="text-caption text-muted-foreground">아직 입금되지 않은 견적입니다. 위 매출·마진에는 넣지 않습니다. 거절한 견적과 초안은 뺐습니다.</p>
        </CardHeader>
        <CardContent>
          {quotes.length === 0 ? <p className="py-6 text-center text-body text-muted-foreground">진행 중인 견적이 없습니다</p> : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{quotes.map((q) => (
              <div key={q.status} className="rounded-xl border p-4">
                <p className="text-caption text-muted-foreground">{q.label} · {q.count}건</p>
                <p className="mt-1 text-title font-bold tabular-nums">${Math.round(q.usd).toLocaleString()}</p>
              </div>))}
            </div>)}
        </CardContent>
      </Card>
    </>}
  </div>;
}
