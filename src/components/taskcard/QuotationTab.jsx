import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { uploadPrivate, openStoredFile, storedFileUrl } from '@/lib/storedFile';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import { Plus, FileText, Trash2, ExternalLink, Pencil, Download, X, Copy } from 'lucide-react';
import saveQuotationWithHistory from '@/lib/saveQuotationWithHistory';
import duplicateQuotation from '@/lib/duplicateQuotation';
import DropZone from '@/components/ui/drop-zone';
import { generateQuotationPDF } from '@/lib/generateQuotationPDF';
import QuoteOptionsEditor, { optionToUSD } from '@/components/quotation/QuoteOptionsEditor';

// 빈 마진 칸에만 기준 마진 (서버 base44/shared/marginRule.ts fillMargins 와 같은 규칙)
const fillMargins = (options, pct) => (options || []).map((o) => (o.margin_percent === '' || o.margin_percent == null ? { ...o, margin_percent: pct } : o));
import SettlementFields from '@/components/quotation/SettlementFields';
import { INCOTERMS_2020, LEGACY_INCOTERMS } from '@/lib/incoterms';
import LogisticsEstimator from '@/components/quotation/LogisticsEstimator';
import LogisticsSeparateFields from '@/components/quotation/LogisticsSeparateFields';
import { calcCbm } from '@/lib/landedCost';
import QuotationHistoryButton from '@/components/quotation/QuotationHistoryButton';
import ManualExchangeRates from '@/components/quotation/ManualExchangeRates';
import CurrencyPanel from '@/components/quotation/CurrencyPanel';
import { calculateQuote, fromUSD, isUsdQuote, formatMoney } from '@/components/quotation/quoteCurrency';
import ManualTotalField from '@/components/quotation/ManualTotalField';
import { findDailyQuotationRates, getKstDate } from '@/lib/quotationRates';
import QuoteComparisonPanel from '@/components/taskcard/quotecompare/QuoteComparisonPanel';
import createQuotation from '@/lib/createQuotation';
import QuoteTermsFields from '@/components/quotation/QuoteTermsFields';
import QuoteImportDialog from '@/components/quotation/QuoteImportDialog';
import { quoteUsdFields } from '@/lib/quoteAmount';

const STATUS_META = {
  DRAFT:    { label: '초안',     color: 'bg-muted text-muted-foreground' },
  REVIEW:   { label: '검토 중',  color: 'bg-chart-3/15 text-chart-3' },
  APPROVED: { label: '승인됨',   color: 'bg-accent/15 text-accent' },
  SENT:     { label: '발송됨',   color: 'bg-chart-4/15 text-chart-4' },
  ACCEPTED: { label: '수주 완료', color: 'bg-primary/15 text-primary' },
  REJECTED: { label: '거절됨',   color: 'bg-destructive/15 text-destructive' },
};

const emptyForm = {
  factory_name: '',
  incoterms: 'EXW',
  settlement_route: 'CLIENT_TO_AEGIS',
  quote_issuer: 'AEGIS',
  quote_title: '',
  product_name: '',
  model_name: '',
  quote_options: [],
  final_currency: 'USD',
  factory_total_cost: '',
  factory_cost_currency: 'CNY',
  logistics_cost: '',
  logistics_cost_currency: 'CNY',
  masir_fee_type: 'PERCENT',
  masir_fee_value: '',
  exchange_rate_date: '',
  exchange_rate_usd: '',
  exchange_rate_usd_cny: '',
  exchange_rate_krw: '',
  remarks: '',
  advance_payment_percent: '30',
  balance_payment_percent: '70',
  shipping_days: '',
  lead_time_business_days: '',
  validity_days: '30',
  payment_terms_pending: false,
  spec_table: [],
  internal_notes: '',
  factory_quote_date: '',
  product_image_url: '',
  manual_total: '',
  manual_reason: '',
  status: 'DRAFT',
  raw_file_url: '',
  cargo_length_cm: '',
  cargo_width_cm: '',
  cargo_height_cm: '',
  cargo_weight_kg: '',
  cargo_quantity: 1,
  shipping_mode: 'SEA_LCL',
  shipping_term: 'FOB',
  logistics_estimated_usd: '',
  logistics_estimate_lines: [],
  logistics_separate: true,
  logistics_origin: '',
  logistics_destination: '',
};

// autoOpen · initialFile: 견적 관리·견적 업로드 화면(QuoteStart)에서 바로 입력창을 열고 파일을 읽힌다
export default function QuotationTab({ card, user, autoOpen = false, initialFile = null }) {
  const [showForm, setShowForm] = useState(autoOpen);
  const [form, setForm] = useState({ ...emptyForm, factory_name: card.factory_name || '', client_name: card.client_name || '' });
  const [uploading, setUploading] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingQuote, setEditingQuote] = useState(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const canEditIssuer = ['master', 'service', 'sub'].includes(user?.account_tier);

  const { data: quotations = [], isLoading } = useQuery({
    queryKey: ['quotations-by-card', card.id],
    queryFn: () => base44.entities.Quotation.filter({ card_id: card.id }, '-created_date'),
  });
  // 이 카드의 기준·최소 마진 (팀 마진 규칙: 고객사 → 카테고리 → 팀 기본)
  const { data: marginRule } = useQuery({
    queryKey: ['margin-rule', card.id],
    enabled: showForm && canEditIssuer,
    queryFn: async () => (await base44.functions.invoke('quoteApproval', { action: 'margin_rule', card_id: card.id })).data,
    staleTime: 5 * 60000,
  });
  const rateDate = getKstDate();
  const tenantId = user?.tenant_id || card.tenant_id;
  const { data: dailyQuotations = [] } = useQuery({
    queryKey: ['daily-quotation-rates', tenantId, rateDate],
    queryFn: () => base44.entities.Quotation.list('-updated_date', 50),
    enabled: Boolean(tenantId),
  });
  const dailyRates = findDailyQuotationRates(dailyQuotations, rateDate);

  useEffect(() => {
    if (!showForm || editingId || !dailyRates) return;
    setForm((current) => current.exchange_rate_usd_cny || current.exchange_rate_usd
      ? current
      : { ...current, ...dailyRates });
  }, [showForm, editingId, dailyRates]);

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setEditingQuote(null);
    setForm({ ...emptyForm, factory_name: card.factory_name || '', client_name: card.client_name || '' });
  };

  const createMutation = useMutation({
    mutationFn: (data) => createQuotation(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotations-by-card', card.id] });
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['daily-quotation-rates', tenantId, rateDate] });
      resetForm();
      toast({ title: '견적 등록 완료 — 견적관리에서도 확인하세요' });
    },
    onError: (err) => toast({ title: '견적 등록 실패', description: err?.message || '다시 시도해주세요', variant: 'destructive' }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ quote, data }) => saveQuotationWithHistory(quote, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotations-by-card', card.id] });
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['daily-quotation-rates', tenantId, rateDate] });
      queryClient.invalidateQueries({ queryKey: ['card-quotations-publish', card.id] });
      resetForm();
      toast({ title: '견적 수정 완료' });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ['quotations-by-card', card.id] });
      toast({ title: '견적 수정 실패', description: err?.response?.data?.error || err?.message || '다시 시도해주세요', variant: 'destructive' });
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ quote, status }) => saveQuotationWithHistory(quote, { status }, '상태 변경'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quotations-by-card', card.id] }),
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ['quotations-by-card', card.id] });
      toast({ title: '상태 변경 실패', description: err?.response?.data?.error || err?.message, variant: 'destructive' });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (q) => duplicateQuotation(q),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['quotations-by-card', card.id] });
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      toast({ title: '견적서 복사 완료', description: '복사본이 열렸습니다. 이름이나 가격을 수정해 저장하세요.' });
      handleEdit(saved);
    },
    onError: (err) => toast({ title: '견적서 복사 실패', description: err?.message || '다시 시도해주세요', variant: 'destructive' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Quotation.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quotations-by-card', card.id] }),
  });

  // 공장 견적서 파일(엑셀·워드·PDF·이미지)을 서버에서 읽어 우리 양식으로 정리·검산한 뒤, 확인 창에서 적용한다
  const [importResult, setImportResult] = useState(null);
  const handleFileUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    let fileUrl = '';
    try {
      // 공장 원가가 적힌 원본이라 비공개로 둔다. 열 때 서명 주소를 만든다
      fileUrl = await uploadPrivate(file);
      setForm(f => ({ ...f, raw_file_url: fileUrl }));
    } catch (e) {
      toast({ title: '파일을 올리지 못했습니다', description: e.message, variant: 'destructive' });
      return;
    } finally { setUploading(false); }
    setParsing(true);
    try {
      // file_uri(비공개)를 우선 쓰고, 서명 주소도 함께 보내 서버 함수 버전과 상관없이 읽히게 한다
      const res = await base44.functions.invoke('parseQuotationFile', { file_uri: fileUrl, file_url: await storedFileUrl(fileUrl), file_name: file.name });
      if (res.data?.import) setImportResult({ ...res.data.import, kind: res.data.kind, file_name: file.name });
      else throw new Error(res.data?.error || '견적 내용을 읽지 못했습니다');
    } catch (e) {
      toast({ title: '견적서를 읽지 못했습니다', description: e?.response?.data?.error || e.message, variant: 'destructive' });
    } finally { setParsing(false); }
  };
  const startedFile = useRef(false);
  useEffect(() => {
    if (!initialFile || startedFile.current) return;
    startedFile.current = true;
    handleFileUpload(initialFile);
  }, [initialFile]);
  const applyImport = (imp) => {
    const f0 = imp.form;
    setForm(f => ({
      ...f,
      factory_name: f0.factory_name || f.factory_name,
      product_name: f0.product_name || f.product_name,
      model_name: f0.model_name || f.model_name,
      quote_title: f.quote_title || f0.quote_title,
      incoterms: ['EXW', 'FCA', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP', 'FAS', 'FOB', 'CFR', 'CIF'].includes(f0.incoterms) ? f0.incoterms : f.incoterms,
      logistics_cost: f0.logistics_cost || f.logistics_cost,
      quote_options: f0.quote_options.length ? f0.quote_options.map(o => ({ ...o, margin_percent: o.margin_percent || marginRule?.default_pct || '' })) : f.quote_options,
      spec_table: f0.spec_table.length ? f0.spec_table : f.spec_table,
      remarks: [f.remarks, f0.remarks].filter(Boolean).join('\n'),
      internal_notes: [f.internal_notes, f0.internal_notes].filter(Boolean).join('\n'),
      lead_time_business_days: f0.lead_time_business_days || f.lead_time_business_days,
      shipping_days: f0.lead_time_business_days ? '' : (f0.shipping_days || f.shipping_days),
      validity_days: f0.validity_days || f.validity_days,
      payment_terms_pending: f0.payment_terms_pending || f.payment_terms_pending,
      factory_quote_date: f0.factory_quote_date || f.factory_quote_date,
    }));
    setImportResult(null);
    toast({ title: '견적서 내용을 채웠습니다', description: marginRule ? `항목 마진은 기준 ${marginRule.default_pct}%로 채웠습니다. 수수료·환율을 확인하고 저장하세요.` : '마진·수수료·환율을 확인하고 저장하세요.' });
  };


  const handleImageUpload = async (file) => {
    if (!file) return;
    setUploadingImage(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    setForm(f => ({ ...f, product_image_url: file_url }));
    setUploadingImage(false);
  };

  const quoteCalc = useMemo(() => calculateQuote(form), [form]);
  const { factoryCNY, logisticsCNY, optionBaseUSD: optionsTotalUSD, optionMarginUSD: optionsMarginUSD, baseUSD, feeUSD, totalUSD } = quoteCalc;
  const [formError, setFormError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (quoteCalc.manual != null && !String(form.manual_reason || '').trim()) {
      setFormError('최종 금액을 직접 입력했다면 수정 사유를 적어 주세요.');
      return;
    }
    // 과금 방식별 마진 범위 (원가에 얹은 비율). 최종 금액을 직접 고친 견적은 승인 확인에서 본다
    if (marginRule && baseUSD > 0 && quoteCalc.manual == null) {
      const markup = Math.round(((optionsMarginUSD + feeUSD) / baseUSD) * 1000) / 10;
      const monthly = marginRule.billing_mode === 'MONTHLY';
      const msg = monthly
        ? (markup > 0.5 ? `월정액 고객은 공장 가격 그대로 전달합니다. 항목 마진과 수수료를 0으로 맞춰 주세요 (지금 ${markup}%).` : '')
        : markup < marginRule.min_pct ? `마진이 ${markup}%입니다. 최소 ${marginRule.min_pct}% 이상으로 맞춰 주세요 (기준 ${marginRule.default_pct}%).`
          : marginRule.max_pct != null && markup > marginRule.max_pct ? `마진이 ${markup}%입니다. 상한 ${marginRule.max_pct}% 이하로 맞춰 주세요.` : '';
      if (msg) { setFormError(msg); return; }
    }
    setFormError('');
    const usdR = Number(form.exchange_rate_usd) || 0;
    const cnyR = Number(form.exchange_rate_usd_cny) || 0;
    const normalizedOptions = (form.quote_options || [])
      .filter(o => o.option_name || o.unit_price)
      .map(o => ({
        option_name: o.option_name || '',
        specification: o.specification || '',
        quantity: Number(o.quantity) || 0,
        unit_price: Number(o.unit_price) || 0,
        currency: o.currency || 'CNY',
        margin_percent: Number(o.margin_percent) || 0,
        total_usd: (Number(o.quantity) || 0) * optionToUSD(o.unit_price, o.currency, usdR, cnyR),
        unit_label: String(o.unit_label || '').trim(),
        optional: !!o.optional,
        ...(o.option_name_cn ? { option_name_cn: o.option_name_cn } : {}),
        ...(o.specification_cn ? { specification_cn: o.specification_cn } : {}),
        ...(o.lead_time ? { lead_time: o.lead_time } : {}),
      }));
    // 공장 원가 합계에는 선택 사양을 넣지 않는다
    const optTotalUSD = normalizedOptions.filter(o => !o.optional).reduce((s, o) => s + o.total_usd, 0);
    const payload = {
      ...form,
      quote_options: normalizedOptions,
      options_total_usd: optTotalUSD,
      final_price_usd: totalUSD,
      remarks: form.remarks || '',
      advance_payment_percent: Number(form.advance_payment_percent) || 0,
      balance_payment_percent: Number(form.balance_payment_percent) || 0,
      shipping_days: Number(form.shipping_days) || 0,
      lead_time_business_days: Number(form.lead_time_business_days) || 0,
      validity_days: Number(form.validity_days) || 30,
      payment_terms_pending: !!form.payment_terms_pending,
      spec_table: (form.spec_table || []).map(r => ({ label: String(r.label || '').trim(), label_cn: r.label_cn || '', value: String(r.value || '').trim() })).filter(r => r.label && r.value),
      internal_notes: form.internal_notes || '',
      factory_quote_date: form.factory_quote_date || '',
      optional_price_lines: quoteCalc.optionalLines,
      product_image_url: form.product_image_url || '',
      card_id: card.id,
      tenant_id: user?.tenant_id || card.tenant_id,
      client_name: card.client_name || form.client_name,
      machine_category: card.target_machine_category,
      factory_total_cost: factoryCNY,
      factory_cost_currency: form.factory_cost_currency || 'CNY',
      logistics_cost: logisticsCNY,
      logistics_cost_currency: form.logistics_cost_currency || 'CNY',
      masir_fee_value: Number(form.masir_fee_value) || 0,
      masir_fee_amount_cny: feeUSD * cnyR,
      final_client_price: totalUSD,
      final_currency: quoteCalc.currency,
      rounding_version: 2,
      final_total: quoteCalc.total,
      auto_total: quoteCalc.autoTotal,
      manual_total: quoteCalc.manual,
      manual_reason: quoteCalc.manual != null ? String(form.manual_reason || '').trim() : '',
      price_lines: quoteCalc.manual != null
        ? quoteCalc.lines.map(l => ({ option_name: l.option_name, specification: l.specification, quantity: l.quantity, unit_price: null, total: null }))
        : quoteCalc.lines,
      exchange_rate_date: form.exchange_rate_date,
      exchange_rate_usd: usdR,
      exchange_rate_usd_cny: cnyR,
      exchange_rate_krw: Number(form.exchange_rate_krw) || 0,
      cargo_length_cm: Number(form.cargo_length_cm) || 0,
      cargo_width_cm: Number(form.cargo_width_cm) || 0,
      cargo_height_cm: Number(form.cargo_height_cm) || 0,
      cargo_weight_kg: Number(form.cargo_weight_kg) || 0,
      cargo_quantity: Number(form.cargo_quantity) || 1,
      cargo_cbm: calcCbm({
        lengthCm: form.cargo_length_cm,
        widthCm: form.cargo_width_cm,
        heightCm: form.cargo_height_cm,
        quantity: form.cargo_quantity || 1,
      }),
      shipping_mode: form.shipping_mode || 'SEA_LCL',
      shipping_term: form.shipping_term || 'FOB',
      logistics_estimated_usd: Number(form.logistics_estimated_usd) || 0,
      logistics_estimate_lines: form.logistics_estimate_lines || [],
      logistics_separate: !!form.logistics_separate,
      logistics_origin: form.logistics_origin || '',
      logistics_destination: form.logistics_destination || '',
      logistics_total: quoteCalc.logisticsTotal,
    };
    // 보고·정산용 달러 금액을 같은 규칙으로 함께 남긴다 (base44/shared/quoteAmount.ts)
    Object.assign(payload, quoteUsdFields(payload));
    if (editingId) {
      updateMutation.mutate({ quote: editingQuote, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleEdit = (q) => {
    const fCur = q.factory_cost_currency || 'CNY';
    const lCur = q.logistics_cost_currency || 'CNY';
    const usdR = Number(q.exchange_rate_usd) || 0;
    const cnyR = Number(q.exchange_rate_usd_cny) || 0;
    const fDisp = q.factory_total_cost != null ? (fCur === 'CNY' || !cnyR ? q.factory_total_cost : fromUSD(q.factory_total_cost / cnyR, fCur, usdR, cnyR)) : '';
    const lDisp = q.logistics_cost != null ? (lCur === 'CNY' || !cnyR ? q.logistics_cost : fromUSD(q.logistics_cost / cnyR, lCur, usdR, cnyR)) : '';
    setEditingId(q.id);
    setEditingQuote(q);
    updateMutation.reset();
    setForm({
      factory_name: q.factory_name || '',
      incoterms: q.incoterms || 'EXW',
      settlement_route: q.settlement_route || 'CLIENT_TO_AEGIS',
      quote_issuer: q.quote_issuer || 'AEGIS',
      quote_title: q.quote_title || '',
      product_name: q.product_name || '',
      model_name: q.model_name || '',
      quote_options: (q.quote_options || []).map(o => (
        o.unit_price == null && o.unit_price_usd != null
          ? { ...o, unit_price: o.unit_price_usd, currency: 'USD' }
          : o
      )),
      final_currency: q.final_currency || 'USD',
      factory_total_cost: fDisp === 0 ? '' : fDisp,
      factory_cost_currency: fCur,
      logistics_cost: lDisp === 0 ? '' : lDisp,
      logistics_cost_currency: lCur,
      masir_fee_type: q.masir_fee_type || 'PERCENT',
      masir_fee_value: q.masir_fee_value ?? '',
      exchange_rate_date: q.exchange_rate_date || '',
      exchange_rate_usd: q.exchange_rate_usd || '',
      exchange_rate_usd_cny: q.exchange_rate_usd_cny || '',
      exchange_rate_krw: q.exchange_rate_krw || '',
      remarks: q.remarks || '',
      advance_payment_percent: q.advance_payment_percent ?? '30',
      balance_payment_percent: q.balance_payment_percent ?? '70',
      shipping_days: q.shipping_days || '',
      lead_time_business_days: q.lead_time_business_days || '',
      validity_days: q.validity_days || '30',
      payment_terms_pending: !!q.payment_terms_pending,
      spec_table: q.spec_table || [],
      internal_notes: q.internal_notes || '',
      factory_quote_date: q.factory_quote_date || '',
      product_image_url: q.product_image_url || '',
      status: q.status || 'DRAFT',
      raw_file_url: q.raw_file_url || '',
      cargo_length_cm: q.cargo_length_cm || '',
      cargo_width_cm: q.cargo_width_cm || '',
      cargo_height_cm: q.cargo_height_cm || '',
      cargo_weight_kg: q.cargo_weight_kg || '',
      cargo_quantity: q.cargo_quantity || 1,
      shipping_mode: q.shipping_mode || 'SEA_LCL',
      shipping_term: q.shipping_term || 'FOB',
      logistics_estimated_usd: q.logistics_estimated_usd || '',
      logistics_estimate_lines: q.logistics_estimate_lines || [],
      logistics_separate: !!q.logistics_separate,
      logistics_origin: q.logistics_origin || '',
      logistics_destination: q.logistics_destination || '',
      manual_total: q.manual_total ?? '',
      manual_reason: q.manual_reason || '',
    });
    setFormError('');
    setShowForm(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-caption text-muted-foreground">이 카드에 연결된 견적서 — 등록 즉시 견적관리 페이지와 동기화됩니다</p>
        <Button size="sm" className="h-7 text-caption gap-1" onClick={() => { if (showForm) { resetForm(); } else { setShowForm(true); } }}>
          <Plus className="w-3 h-3" />{editingId ? '수정 중' : '견적 추가'}
        </Button>
      </div>

      {/* 견적 추가 폼 */}
      {showForm && (
        <form onSubmit={handleSubmit} className="border rounded-xl p-4 space-y-3 bg-muted/20">
          <p className="text-caption font-semibold">{editingId ? '견적 수정' : '신규 견적 등록'}</p>
          {editingId && updateMutation.isError && <p role="alert" className="text-caption text-destructive">{updateMutation.error?.response?.data?.error || '수정 저장에 실패했습니다. 다시 시도해주세요.'}</p>}

          {/* 파일 업로드 */}
          <div>
            <Label className="text-caption">공장 견적서 파일 (엑셀·워드·PDF·사진 — AI 가 읽어 우리 양식으로 정리)</Label>
            <div className="flex gap-2 mt-1">
              <DropZone
                onFile={handleFileUpload}
                uploading={uploading || parsing}
                accept=".pdf,.xlsx,.xls,.csv,.docx,.jpg,.jpeg,.png,.webp"
                compact
                label={parsing ? 'AI 분석 중...' : '파일 선택'}
              />
              {form.raw_file_url && <span className="text-micro text-accent self-center">✓ 업로드 완료</span>}
            </div>
          </div>
          <QuoteImportDialog result={importResult} onClose={() => setImportResult(null)} onApply={applyImport} />

          <div>
            <Label className="text-caption">견적서 제목</Label>
            <Input value={form.quote_title} onChange={e => setForm(f => ({ ...f, quote_title: e.target.value }))} placeholder="예: 드립백 포장기 공급 견적" className="h-8 text-caption" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-caption">제품명</Label>
              <Input value={form.product_name} onChange={e => setForm(f => ({ ...f, product_name: e.target.value }))} placeholder="예: 드립백 포장기" className="h-8 text-caption" />
            </div>
            <div>
              <Label className="text-caption">모델명</Label>
              <Input value={form.model_name} onChange={e => setForm(f => ({ ...f, model_name: e.target.value }))} placeholder="예: DBM-5000" className="h-8 text-caption" />
            </div>
          </div>

          {/* 옵션 / 세부 항목 (CNY/RMB 기준) */}
          <div className="border rounded-xl p-3 bg-background">
            {marginRule && (
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-muted/40 px-2.5 py-1.5 text-micro">
                {marginRule.billing_mode === 'MONTHLY' ? (
                  <span><b>월정액 고객</b> · 공장 가격 그대로 전달합니다 (마진 0%)</span>
                ) : (<>
                  <span>턴키 납품 · 기준 마진 <b>{marginRule.default_pct}%</b> <span className="text-muted-foreground">({marginRule.default_label})</span></span>
                  <span>조정 범위 <b>{marginRule.min_pct}~{marginRule.max_pct ?? 100}%</b> <span className="text-muted-foreground">(원가에 얹는 비율)</span></span>
                </>)}
                {form.quote_options.some((o) => o.margin_percent === '' || o.margin_percent == null) && (
                  <Button type="button" size="sm" variant="outline" className="ml-auto h-6 px-2 text-micro" onClick={() => setForm((f) => ({ ...f, quote_options: fillMargins(f.quote_options, marginRule.default_pct) }))}>빈 마진에 기준 채우기</Button>
                )}
              </div>
            )}
            <QuoteOptionsEditor
              options={form.quote_options}
              onChange={(opts) => setForm(f => ({ ...f, quote_options: opts }))}
              calc={quoteCalc}
              form={form}
              usdToKrw={Number(form.exchange_rate_usd) || 0}
              usdToCny={Number(form.exchange_rate_usd_cny) || 0}
            />
            <div className="mt-3"><ManualExchangeRates compact values={form} onChange={(field, value) => setForm(f => ({ ...f, [field]: value }))} /></div>
          </div>

          <div className="rounded-lg border bg-primary/5 px-3 py-2 flex items-center justify-between gap-3">
            <div><p className="text-caption font-semibold text-primary">최종 견적 통화 (PDF 표기)</p><p className="text-micro text-muted-foreground">작성 통화와 다르면 입력한 환율로 환산해 표기합니다.</p></div>
            <Select value={form.final_currency || 'USD'} onValueChange={v => setForm(f => ({ ...f, final_currency: v }))}>
              <SelectTrigger className="h-8 w-[110px] text-caption bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="USD" className="text-caption">$ USD</SelectItem>
                <SelectItem value="CNY" className="text-caption">¥ CNY</SelectItem>
                <SelectItem value="KRW" className="text-caption">₩ KRW</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-caption">공장명 *</Label>
              <Input value={form.factory_name} onChange={e => setForm(f => ({ ...f, factory_name: e.target.value }))} placeholder="공장명" required className="h-8 text-caption" />
            </div>
            <div>
              <Label className="text-caption">인코텀즈</Label>
              <Select value={form.incoterms} onValueChange={v => setForm(f => ({ ...f, incoterms: v }))}>
                <SelectTrigger className="h-8 text-caption"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-72">
                  <div className="px-2 py-1 text-micro font-semibold text-muted-foreground">모든 운송 수단 (Incoterms 2020)</div>
                  {INCOTERMS_2020.filter(t => t.group === '모든 운송 수단').map(t => (
                    <SelectItem key={t.value} value={t.value} className="text-caption">{t.label}</SelectItem>
                  ))}
                  <div className="px-2 py-1 text-micro font-semibold text-muted-foreground">해상 운송 전용</div>
                  {INCOTERMS_2020.filter(t => t.group === '해상 운송 전용').map(t => (
                    <SelectItem key={t.value} value={t.value} className="text-caption">{t.label}</SelectItem>
                  ))}
                  <div className="px-2 py-1 text-micro font-semibold text-muted-foreground">항구 지정 (레거시)</div>
                  {LEGACY_INCOTERMS.map(t => (
                    <SelectItem key={t.value} value={t.value} className="text-caption">{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <SettlementFields
            settlementRoute={form.settlement_route}
            quoteIssuer={form.quote_issuer}
            onChange={(field, value) => setForm(f => ({ ...f, [field]: value }))}
            canEditIssuer={canEditIssuer}
            compact
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-caption">공장 원가 {optionsTotalUSD > 0 && <span className="text-micro text-primary font-semibold">(옵션 합산 자동 반영)</span>}</Label>
              {optionsTotalUSD > 0 ? (
                <div className="h-8 flex items-center px-3 rounded-md border bg-muted/40 text-caption font-semibold">
                  ${optionsTotalUSD.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  <span className="text-muted-foreground font-normal ml-2">≈ ¥{Math.round(factoryCNY).toLocaleString()}</span>
                </div>
              ) : (
              <>
              <div className="flex gap-1">
                <Input type="number" value={form.factory_total_cost} onChange={e => setForm(f => ({ ...f, factory_total_cost: e.target.value }))} className="h-8 text-caption flex-1" placeholder={form.factory_cost_currency === 'KRW' ? '₩' : form.factory_cost_currency === 'USD' ? '$' : '¥'} />
                <Select value={form.factory_cost_currency} onValueChange={v => setForm(f => ({ ...f, factory_cost_currency: v }))}>
                  <SelectTrigger className="h-8 w-[78px] text-caption px-2"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CNY" className="text-caption">¥ CNY</SelectItem>
                    <SelectItem value="USD" className="text-caption">$ USD</SelectItem>
                    <SelectItem value="KRW" className="text-caption">₩ KRW</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {form.factory_cost_currency !== 'CNY' && factoryCNY > 0 && (
                <p className="text-micro text-muted-foreground mt-0.5">≈ ¥{Math.round(factoryCNY).toLocaleString()} CNY</p>
              )}
              </>
              )}
            </div>
            <div>
              <Label className="text-caption">물류비</Label>
              <div className="flex gap-1">
                <Input type="number" value={form.logistics_cost} onChange={e => setForm(f => ({ ...f, logistics_cost: e.target.value }))} className="h-8 text-caption flex-1" placeholder={form.logistics_cost_currency === 'KRW' ? '₩' : form.logistics_cost_currency === 'USD' ? '$' : '¥'} />
                <Select value={form.logistics_cost_currency} onValueChange={v => setForm(f => ({ ...f, logistics_cost_currency: v }))}>
                  <SelectTrigger className="h-8 w-[78px] text-caption px-2"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CNY" className="text-caption">¥ CNY</SelectItem>
                    <SelectItem value="USD" className="text-caption">$ USD</SelectItem>
                    <SelectItem value="KRW" className="text-caption">₩ KRW</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {form.logistics_cost_currency !== 'CNY' && logisticsCNY > 0 && (
                <p className="text-micro text-muted-foreground mt-0.5">≈ ¥{Math.round(logisticsCNY).toLocaleString()} CNY</p>
              )}
            </div>
          </div>

          <LogisticsSeparateFields form={form} setForm={setForm} logisticsTotal={quoteCalc.logisticsTotal} currency={quoteCalc.logisticsCurrency} />

          {/* 부피·중량 기반 물류비 자동 추정 */}
          <LogisticsEstimator
            cargo={form}
            onCargoChange={(next) => setForm(next)}
            cargoValueUsd={optionsTotalUSD}
            onApply={(usdTotal, result) => {
              setForm(f => ({
                ...f,
                logistics_cost: usdTotal,
                logistics_cost_currency: 'USD',
                logistics_estimated_usd: usdTotal,
                logistics_estimate_lines: result.lines.map(l => ({ label: l.label, amount: l.amount })),
              }));
              toast({ title: `물류비 $${usdTotal.toLocaleString()} 적용 완료`, description: `${result.cbm} CBM · 과금중량 ${result.chargeableKg}kg 기준 근사치` });
            }}
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-caption">이지스 수수료 유형</Label>
              <Select value={form.masir_fee_type} onValueChange={v => setForm(f => ({ ...f, masir_fee_type: v }))}>
                <SelectTrigger className="h-8 text-caption"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="PERCENT">% (원가+물류비 기준)</SelectItem>
                  <SelectItem value="FIXED">고정 (USD $)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-caption">수수료 {form.masir_fee_type === 'PERCENT' ? '(%)' : '(USD $)'}</Label>
              <Input type="number" value={form.masir_fee_value} onChange={e => setForm(f => ({ ...f, masir_fee_value: e.target.value }))} className="h-8 text-caption" />
            </div>
          </div>

          <QuoteTermsFields form={form} setForm={setForm} />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-caption">제품 사진 (PDF에 표시)</Label>
              <div className="flex items-center gap-2 mt-1">
                <DropZone onFile={handleImageUpload} uploading={uploadingImage} accept="image/*" compact label="사진 업로드" />
                {form.product_image_url && (
                  <div className="relative">
                    <img src={form.product_image_url} alt="제품 사진" className="h-12 w-12 object-cover rounded-md border" />
                    <button
                      type="button"
                      onClick={() => setForm(f => ({ ...f, product_image_url: '' }))}
                      className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow"
                      title="사진 삭제"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div>
              <Label className="text-caption">비고 (PDF에 표시)</Label>
              <Textarea value={form.remarks} onChange={e => setForm(f => ({ ...f, remarks: e.target.value }))} rows={2} className="text-caption" placeholder="특이사항, 포함/불포함 내역 등" />
            </div>
          </div>

          {/* 자동 계산 요약 */}
          {(baseUSD > 0 || feeUSD > 0 || optionsMarginUSD > 0) && (
            <div className="rounded-xl border bg-muted/30 p-3 space-y-2">
              <p className="text-micro font-semibold text-muted-foreground uppercase tracking-wide">고객 제안가 자동 계산 (USD 거래 기준)</p>
              <div className="grid grid-cols-4 gap-2 text-caption">
                <div className="text-center"><p className="text-muted-foreground text-micro">원가 + 물류</p><p className="font-semibold">${baseUSD.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p></div>
                <div className="text-center"><p className="text-muted-foreground text-micro">항목별 마진</p><p className="font-semibold text-accent">${optionsMarginUSD.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p></div>
                <div className="text-center"><p className="text-muted-foreground text-micro">수수료</p><p className="font-semibold text-accent">${feeUSD.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p></div>
                <div className="text-center"><p className="text-muted-foreground text-micro">최종 거래가</p><p className="font-bold text-primary">{formatMoney(quoteCalc.total, quoteCalc.currency)}</p></div>
              </div>
              <CurrencyPanel total={quoteCalc.total} currency={quoteCalc.currency} usdToCny={Number(form.exchange_rate_usd_cny)} usdToKrw={Number(form.exchange_rate_usd)} />
              <ManualTotalField calc={quoteCalc} value={form.manual_total} reason={form.manual_reason} onChange={(field, value) => setForm(f => ({ ...f, [field]: value }))} />
            </div>
          )}
          {formError && <p role="alert" className="text-caption text-destructive">{formError}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" className="h-7 text-caption" onClick={resetForm}>취소</Button>
            <Button type="submit" size="sm" className="h-7 text-caption" disabled={createMutation.isPending || updateMutation.isPending}>{editingId ? '수정 저장' : '등록'}</Button>
          </div>
        </form>
      )}

      {canEditIssuer && <QuoteComparisonPanel card={card} user={user} />}

      {/* 견적 리스트 */}
      {isLoading ? (
        <div className="space-y-2">{[1,2].map(i => <div key={i} className="h-16 rounded-xl bg-muted/60 animate-pulse" />)}</div>
      ) : quotations.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-muted-foreground gap-2">
          <FileText className="w-8 h-8 opacity-30" />
          <p className="text-body">등록된 견적이 없습니다</p>
        </div>
      ) : (
        <div className="space-y-2">
          {quotations.map(q => {
            const st = STATUS_META[q.status] || STATUS_META.DRAFT;
            return (
              <div key={q.id} className="border rounded-xl p-3 space-y-2 hover:bg-muted/20 transition-colors">
                {q.client_accepted_at && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-primary/10 px-2.5 py-1.5 text-caption">
                    <b className="text-primary">고객이 이 견적으로 진행 요청</b>
                    <span className="text-muted-foreground">{q.client_accepted_by_name} · {new Date(q.client_accepted_at).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })}{q.client_accept_note ? ` · ${q.client_accept_note}` : ''}</span>
                    <span className="ml-auto flex gap-1.5">
                      {q.status !== 'ACCEPTED' && <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-micro" disabled={updateStatusMutation.isPending} onClick={() => updateStatusMutation.mutate({ quote: q, status: 'ACCEPTED' })}>수주 완료로 바꾸기</Button>}
                      <Button asChild size="sm" className="h-6 px-2 text-micro"><Link to={`/contracts?quotation=${q.id}`}>계약서 만들기</Link></Button>
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-muted-foreground" />
                    <span className="text-body font-medium">{q.quote_title || q.factory_name}</span>
                    {q.product_name && <span className="text-micro text-muted-foreground">{q.product_name}{q.model_name ? ` · ${q.model_name}` : ''}</span>}
                    {q.incoterms && <Badge variant="outline" className="text-micro h-4 px-1">{q.incoterms.replace('_', ' ')}</Badge>}
                    {q.factory_request_id && <Badge variant="outline" className="text-micro h-4 px-1 border-primary/40 text-primary">공장 업로드</Badge>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Select value={q.status} onValueChange={v => updateStatusMutation.mutate({ quote: q, status: v })}>
                      <SelectTrigger className={`h-6 text-micro border-0 px-2 ${st.color} w-auto min-w-[80px]`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {/* 승인됨·발송됨은 위 '견적 승인 · 고객 발송'에서 팀 관리자가 처리한다 */}
                        {Object.entries(STATUS_META).filter(([k]) => user?.account_tier !== 'sub' || !['APPROVED', 'SENT'].includes(k) || k === q.status).map(([k, v]) => (
                          <SelectItem key={k} value={k} className="text-caption">{v.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <button
                      onClick={() => generateQuotationPDF(q)}
                      className="text-muted-foreground hover:text-primary p-1"
                      title="공식 견적서 PDF 다운로드"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {canEditIssuer && <QuotationHistoryButton quotation={q} />}
                    <button onClick={() => duplicateMutation.mutate(q)} disabled={duplicateMutation.isPending} className="text-muted-foreground hover:text-primary p-1 disabled:opacity-40" title="견적서 복사">
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => handleEdit(q)} className="text-muted-foreground hover:text-primary p-1" title="수정">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => deleteMutation.mutate(q.id)} className="text-muted-foreground hover:text-destructive p-1" title="삭제">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap gap-3 text-micro text-muted-foreground">
                    {q.options_total_usd > 0 && (
                      <span>옵션 합계: <strong className="text-primary">${q.options_total_usd.toLocaleString()}</strong>
                      {q.exchange_rate_usd > 0 && <span className="opacity-70"> (≈₩{Math.round(q.options_total_usd * q.exchange_rate_usd).toLocaleString()})</span>}</span>
                    )}
                    {q.factory_total_cost > 0 && <span>원가: <strong className="text-foreground">¥{q.factory_total_cost?.toLocaleString()}</strong></span>}
                    {q.logistics_cost > 0 && <span>물류비{q.logistics_separate ? ' (별도)' : ''}: <strong className="text-foreground">{q.logistics_separate && q.logistics_total ? formatMoney(q.logistics_total, q.logistics_cost_currency || 'CNY') : `¥${q.logistics_cost?.toLocaleString()}`}</strong>{q.logistics_separate && (q.logistics_origin || q.logistics_destination) ? ` · ${[q.logistics_origin, q.logistics_destination].filter(Boolean).join(' → ')}` : ''}</span>}
                    {q.masir_fee_amount_cny > 0 && <span>수수료: <strong className="text-accent">¥{q.masir_fee_amount_cny?.toLocaleString()} {q.masir_fee_type === 'PERCENT' ? `(${q.masir_fee_value}%)` : '(고정)'}</strong></span>}
                  </div>
                  {q.manual_total > 0 && (
                    <p className="text-micro"><span className="rounded bg-chart-3/15 text-chart-3 px-1.5 py-0.5 font-semibold">수동 수정</span> <span className="text-muted-foreground">자동 {formatMoney(q.auto_total, q.final_currency)} → {formatMoney(q.final_total, q.final_currency)} · {q.manual_reason}</span></p>
                  )}
                  {q.rounding_version === 2 && q.final_total != null
                    ? <CurrencyPanel total={q.final_total} currency={q.final_currency || 'USD'} usdToCny={q.exchange_rate_usd_cny} usdToKrw={q.exchange_rate_usd} />
                    : q.final_client_price > 0 && (isUsdQuote(q)
                    ? <CurrencyPanel usd={q.final_client_price} usdToCny={q.exchange_rate_usd_cny} usdToKrw={q.exchange_rate_usd} selected={q.final_currency} />
                    : <CurrencyPanel legacyCny={q.final_client_price} usdToKrw={q.exchange_rate_usd} legacyCnyToKrw={q.exchange_rate_krw} />
                  )}
                </div>
                {q.factory_request_id && q.status === 'DRAFT' && (
                  <p className="text-micro text-muted-foreground">공장이 업로드 링크로 올린 견적서를 읽어 만든 초안입니다 (공장 원가 그대로). 수정에서 마진·수수료·환율을 확인하고 저장한 뒤 위에서 검토를 요청하세요.{/읽기 확인:/.test(q.internal_notes || '') ? ' 내부 메모에 읽기 확인 항목이 있습니다.' : ''}</p>
                )}
                {q.raw_file_url && (
                  <button type="button" onClick={() => openStoredFile(q.raw_file_url).catch((e) => toast({ title: '파일을 열지 못했습니다', description: e.message, variant: 'destructive' }))} className="flex items-center gap-1 text-micro text-primary hover:underline">
                    <ExternalLink className="w-3 h-3" />원본 파일 보기
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}