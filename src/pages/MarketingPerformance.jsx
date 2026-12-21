import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import PerfKpis from '@/components/growth/PerfKpis';
import LeadTrendChart from '@/components/growth/LeadTrendChart';
import GuideLeadsChart from '@/components/growth/GuideLeadsChart';
import GuideCategoryChart from '@/components/growth/GuideCategoryChart';
import CampaignTable from '@/components/growth/CampaignTable';
import OutreachTable from '@/components/growth/OutreachTable';

export default function MarketingPerformance() {
  const [days, setDays] = useState('30');
  const { data, isLoading } = useQuery({
    queryKey: ['marketing-performance', days],
    queryFn: async () => (await base44.functions.invoke('getMarketingPerformance', { days: Number(days) })).data,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">마케팅 성과</h1>
          <p className="mt-1 text-body text-muted-foreground">가이드 글과 캠페인이 문의를 얼마나 만들었는지 한눈에 봅니다. 전환은 문의 상태가 ‘전환 완료’인 건입니다.</p>
        </div>
        <Tabs value={days} onValueChange={setDays}>
          <TabsList>
            <TabsTrigger value="7">7일</TabsTrigger>
            <TabsTrigger value="30">30일</TabsTrigger>
            <TabsTrigger value="90">90일</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {isLoading || !data ? (
        <div className="flex items-center justify-center py-24 text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> 불러오는 중
        </div>
      ) : (
        <>
          {data.truncated && <p className="text-caption text-warning-text">문의가 많아 최근 5,000건까지만 집계했습니다.</p>}
          <PerfKpis totals={data.totals} />
          <LeadTrendChart daily={data.daily} />
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <GuideCategoryChart rows={data.by_guide} />
            <GuideLeadsChart rows={data.by_guide} />
          </div>
          <CampaignTable rows={data.by_campaign} />
          <OutreachTable rows={data.outreach} />
        </>
      )}
    </div>
  );
}