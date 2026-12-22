import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useLanguage } from '@/lib/LanguageContext';
import { Card, CardContent } from '@/components/ui/card';
import QuoteStart from '@/components/quotation/QuoteStart';

// 공장 견적서 올리기. 견적 관리의 '신규 견적', 업무 카드의 견적 탭과 같은 편집기를 쓴다
export default function AgentQuotes() {
  const { t } = useLanguage();
  const { data: me } = useQuery({ queryKey: ['me'], queryFn: () => base44.auth.me() });
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('agentquotes.title')}</h1>
        <p className="mt-1 text-body text-muted-foreground">{t('agentquotes.subtitle')}</p>
      </div>
      <Card><CardContent className="p-5 sm:p-6"><QuoteStart user={me} /></CardContent></Card>
    </div>
  );
}
