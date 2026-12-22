import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '@/lib/LanguageContext';
import { base44 } from '@/api/base44Client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Plus, FileText, Eye, Copy, Pencil } from 'lucide-react';
import duplicateQuotation from '@/lib/duplicateQuotation';
import { useToast } from '@/components/ui/use-toast';
import QuoteStart from '@/components/quotation/QuoteStart';
import QuotationHistoryButton from '@/components/quotation/QuotationHistoryButton';
import CurrencyPanel from '@/components/quotation/CurrencyPanel';
import MarginRulesPanel from '@/components/quotation/MarginRulesPanel';
import { quotePriceLabel } from '@/components/quotation/quoteCurrency';

const CATEGORY_KEYS = ['DRIP_BAG', 'SLEEVE', 'DESKTOP_LABELER', 'TUBE_SEALER'];

const STATUS_MAP = {
  DRAFT: { label: '초안', className: 'bg-muted text-muted-foreground' },
  REVIEW: { label: '검토중', className: 'bg-chart-3/15 text-chart-3' },
  APPROVED: { label: '승인', className: 'bg-accent/15 text-accent' },
  SENT: { label: '발송', className: 'bg-primary/15 text-primary' },
  ACCEPTED: { label: '수락', className: 'bg-accent/15 text-accent' },
  REJECTED: { label: '거절', className: 'bg-destructive/15 text-destructive' },
};

export default function Quotations() {
  const { t, lang } = useLanguage();
  const [createOpen, setCreateOpen] = useState(false);
  const [detailQuote, setDetailQuote] = useState(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: me } = useQuery({ queryKey: ['me'], queryFn: () => base44.auth.me() });

  const { data: quotations = [] } = useQuery({
    queryKey: ['quotations'],
    queryFn: () => base44.entities.Quotation.list('-created_date', 200),
  });
  const { data: categories = [] } = useQuery({ queryKey: ['machine-categories'], queryFn: () => base44.entities.MachineCategory.list('label_kr', 200) });
  const categoryLabel = (key) => {
    if (!key) return '';
    const c = categories.find((x) => x.key === key);
    return CATEGORY_KEYS.includes(key) ? t(`cat.${key}`) : (lang === 'zh' ? c?.label_cn || c?.label_kr : c?.label_kr) || key;
  };

  const duplicateMutation = useMutation({
    mutationFn: (q) => duplicateQuotation(q),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      setDetailQuote(saved);
      toast({ title: '견적서 복사 완료', description: '업무 카드의 견적 탭에서 이름·가격을 수정할 수 있습니다.' });
    },
    onError: (err) => toast({ title: '견적서 복사 실패', description: err?.message, variant: 'destructive' }),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('quotations.title')}</h1>
          <p className="text-body text-muted-foreground mt-1">{t('quotations.subtitle')}</p>
        </div>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="w-4 h-4 mr-2" />{t('quotations.add')}</Button>
          </DialogTrigger>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{t('quotations.form.title')}</DialogTitle>
            </DialogHeader>
            <QuoteStart user={me} />
          </DialogContent>
        </Dialog>
      </div>

      {/* Quotation List */}
      <div className="space-y-3">
        {quotations.length === 0 ? (
          <Card className="p-12 text-center">
            <FileText className="w-12 h-12 mx-auto text-muted-foreground/40" />
            <p className="mt-4 text-title font-semibold">{t('quotations.empty')}</p>
          </Card>
        ) : (
          quotations.map((q) => {
            const st = STATUS_MAP[q.status] || STATUS_MAP.DRAFT;
            return (
              <Card key={q.id} className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => setDetailQuote(q)}>
                <CardContent className="flex items-center justify-between p-4">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                      <FileText className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <p className="font-semibold text-body">{q.factory_name || t('quotations.unspecified')} → {q.client_name || t('quotations.unspecified')}</p>
                      <p className="text-caption text-muted-foreground">{categoryLabel(q.machine_category) || t('quotations.nocat')}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <Badge className={`${st.className} border-0`}>{t(`qstatus.${q.status}`)}</Badge>
                    {q.final_client_price > 0 && (
                      <p className="text-body font-bold">{quotePriceLabel(q)}</p>
                    )}
                    <Eye className="w-4 h-4 text-muted-foreground" />
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Detail Dialog */}
      {detailQuote && (
        <Dialog open={!!detailQuote} onOpenChange={() => setDetailQuote(null)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>{t('quotations.detail')}</DialogTitle>
              {['master', 'service', 'sub'].includes(me?.account_tier) && <div className="flex items-center gap-2">
                {detailQuote.card_id && <Button asChild size="sm" className="h-7 text-caption"><Link to={`/task-board?card=${detailQuote.card_id}&tab=quote`}><Pencil className="w-3.5 h-3.5" />카드에서 수정</Link></Button>}
                <QuotationHistoryButton quotation={detailQuote} />
                <Button type="button" variant="outline" size="sm" className="h-7 text-caption" disabled={duplicateMutation.isPending} onClick={() => duplicateMutation.mutate(detailQuote)}><Copy className="w-3.5 h-3.5" />견적서 복사</Button>
              </div>}
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div><p className="text-caption text-muted-foreground">{t('quotations.detail.factory')}</p><p className="font-semibold">{detailQuote.factory_name}</p></div>
                <div><p className="text-caption text-muted-foreground">{t('quotations.detail.client')}</p><p className="font-semibold">{detailQuote.client_name}</p></div>
                <div><p className="text-caption text-muted-foreground">{t('quotations.detail.category')}</p><p className="font-semibold">{categoryLabel(detailQuote.machine_category) || '-'}</p></div>
                <div><p className="text-caption text-muted-foreground">{t('quotations.detail.status')}</p><Badge className={`${(STATUS_MAP[detailQuote.status] || STATUS_MAP.DRAFT).className} border-0`}>{t(`qstatus.${detailQuote.status}`)}</Badge></div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-muted">
                  <p className="text-caption text-muted-foreground">{t('quotations.detail.factorycost')}</p>
                  <p className="text-title font-bold">¥{(detailQuote.factory_total_cost || 0).toLocaleString()}</p>
                </div>
                <div className="p-3 rounded-lg bg-muted">
                  <p className="text-caption text-muted-foreground">{t('quotations.detail.logistics')}</p>
                  <p className="text-title font-bold">¥{(detailQuote.logistics_cost || 0).toLocaleString()}</p>
                </div>
                <div className="p-3 rounded-lg bg-primary/10">
                  <p className="text-caption text-primary">{t('quotations.detail.finalprice')}</p>
                  <p className="text-title font-bold text-primary">{quotePriceLabel(detailQuote)}</p>
                </div>
              </div>
              {detailQuote.final_client_price > 0 && <CurrencyPanel {...(detailQuote.rounding_version === 2 && detailQuote.final_total != null ? { total: detailQuote.final_total, currency: detailQuote.final_currency || 'USD', usdToCny: detailQuote.exchange_rate_usd_cny, usdToKrw: detailQuote.exchange_rate_usd } : detailQuote.exchange_rate_usd_cny ? { usd: detailQuote.final_client_price, usdToCny: detailQuote.exchange_rate_usd_cny, usdToKrw: detailQuote.exchange_rate_usd } : { legacyCny: detailQuote.final_client_price, usdToKrw: detailQuote.exchange_rate_usd, legacyCnyToKrw: detailQuote.exchange_rate_krw })} />}
              {detailQuote.line_items?.length > 0 && (
                <div>
                  <p className="text-body font-semibold mb-2">{t('quotations.detail.items')}</p>
                  <div className="border rounded-lg overflow-hidden">
                    <table className="w-full text-caption">
                      <thead><tr className="bg-muted/50">
                        <th className="text-left p-2">{t('quotations.col.item')}</th><th className="text-right p-2">{t('quotations.col.qty')}</th><th className="text-right p-2">{t('quotations.col.unit')}</th><th className="text-right p-2">{t('quotations.col.sub')}</th>
                      </tr></thead>
                      <tbody>
                        {detailQuote.line_items.map((item, i) => (
                          <tr key={i} className="border-t">
                            <td className="p-2">{lang === 'zh' ? (item.item_name_cn || item.item_name_ko) : (item.item_name_ko || item.item_name_cn)}</td>
                            <td className="p-2 text-right">{item.quantity}</td>
                            <td className="p-2 text-right">¥{(item.unit_price_cny || 0).toLocaleString()}</td>
                            <td className="p-2 text-right font-medium">¥{(item.total_cny || 0).toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
      <MarginRulesPanel />
    </div>
  );
}