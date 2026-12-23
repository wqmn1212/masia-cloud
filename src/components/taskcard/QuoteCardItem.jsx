import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Copy, Download, ExternalLink, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import QuotationHistoryButton from '@/components/quotation/QuotationHistoryButton';
import CurrencyPanel from '@/components/quotation/CurrencyPanel';
import { isUsdQuote, formatMoney } from '@/components/quotation/quoteCurrency';

const num = (v) => Number(v).toLocaleString();

// 고객에게 나가는 항목: 저장된 고객 단가(price_lines)를 그대로 쓰고, 없으면(예전 견적·총액 수동 수정) 이름과 수량만 보여 준다
function quoteLines(q) {
  const saved = Array.isArray(q.price_lines) ? q.price_lines : [];
  const rows = saved.length ? saved : (q.quote_options || []).filter((o) => !o.optional).map((o) => ({ option_name: o.option_name, specification: o.specification, quantity: o.quantity }));
  return rows.filter((l) => l.option_name || l.specification);
}

const terms = (q) => [
  q.payment_terms_pending ? '결제 조건 협의 중' : q.advance_payment_percent != null && q.balance_payment_percent != null ? `선금 ${q.advance_payment_percent}% · 잔금 ${q.balance_payment_percent}%` : '',
  q.lead_time_business_days ? `납기 영업일 ${q.lead_time_business_days}일` : '',
  q.validity_days ? `유효기간 ${q.validity_days}일` : '',
].filter(Boolean).join(' · ');

const Cost = ({ label, children }) => (
  <div className="flex items-baseline justify-between gap-3 sm:justify-start sm:gap-1.5">
    <dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right font-semibold sm:text-left">{children}</dd>
  </div>
);

// 업무 카드의 견적서 한 장: 제목·상태 → 최종 금액 → 항목(접힘) → 내부 원가 → 단추. 휴대폰에서도 옆으로 밀리지 않게 세로로 쌓는다
export default function QuoteCardItem({ q, statusMeta, statusOptions, canSeeHistory, busy, onStatus, onPdf, onEdit, onDuplicate, onDelete, onOpenFile }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const st = statusMeta[q.status] || statusMeta.DRAFT;
  const lines = quoteLines(q);
  const term = terms(q);
  return (
    <article className="min-w-0 space-y-3 rounded-xl border p-3 sm:p-4" aria-label={q.quote_title || q.factory_name || '견적서'}>
      {q.client_accepted_at && (
        <div className="space-y-2 rounded-lg bg-primary/10 px-3 py-2 text-caption">
          <p><b className="text-primary">고객이 이 견적으로 진행 요청</b> <span className="text-muted-foreground">{q.client_accepted_by_name} · {new Date(q.client_accepted_at).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })}</span></p>
          {q.client_accept_note && <p className="break-words text-muted-foreground">{q.client_accept_note}</p>}
          <div className="flex gap-2">
            {q.status !== 'ACCEPTED' && <Button type="button" size="sm" variant="outline" className="h-9 flex-1 text-caption sm:h-8 sm:flex-none" disabled={busy.status} onClick={() => onStatus('ACCEPTED')}>수주 완료로 바꾸기</Button>}
            <Button asChild size="sm" className="h-9 flex-1 text-caption sm:h-8 sm:flex-none"><Link to={`/contracts?quotation=${q.id}`}>계약서 만들기</Link></Button>
          </div>
        </div>
      )}

      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <h4 className="break-words text-body font-semibold">{q.quote_title || q.factory_name}</h4>
          <div className="flex flex-wrap items-center gap-1.5 text-caption text-muted-foreground">
            {q.product_name && <span className="break-words">{q.product_name}{q.model_name ? ` · ${q.model_name}` : ''}</span>}
            {q.incoterms && <Badge variant="outline" className="h-5 px-1.5 text-micro">{q.incoterms.replace('_', ' ')}</Badge>}
            {q.factory_request_id && <Badge variant="outline" className="h-5 border-primary/40 px-1.5 text-micro text-primary">공장 업로드</Badge>}
          </div>
        </div>
        <Select value={q.status} onValueChange={onStatus}>
          <SelectTrigger aria-label="견적 상태" className={`h-9 w-auto shrink-0 gap-1 border-0 px-2.5 !text-caption sm:h-7 ${st.color}`}><SelectValue /></SelectTrigger>
          <SelectContent>{statusOptions(q).map(([k, v]) => <SelectItem key={k} value={k} className="text-caption">{v.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {q.rounding_version === 2 && q.final_total != null
        ? <CurrencyPanel total={q.final_total} currency={q.final_currency || 'USD'} usdToCny={q.exchange_rate_usd_cny} usdToKrw={q.exchange_rate_usd} />
        : q.final_client_price > 0 && (isUsdQuote(q)
          ? <CurrencyPanel usd={q.final_client_price} usdToCny={q.exchange_rate_usd_cny} usdToKrw={q.exchange_rate_usd} selected={q.final_currency} />
          : <CurrencyPanel legacyCny={q.final_client_price} usdToKrw={q.exchange_rate_usd} legacyCnyToKrw={q.exchange_rate_krw} />)}
      {q.manual_total > 0 && (
        <p className="text-caption"><span className="rounded bg-chart-3/15 px-1.5 py-0.5 font-semibold text-chart-3">수동 수정</span> <span className="text-muted-foreground">자동 {formatMoney(q.auto_total, q.final_currency)} → {formatMoney(q.final_total, q.final_currency)} · {q.manual_reason}</span></p>
      )}

      {(lines.length > 0 || term) && (
        <div className="rounded-lg border">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[40px] w-full items-center gap-2 px-3 text-left text-caption font-medium">
            <span className="flex-1">견적 내용{lines.length > 0 && ` · 항목 ${lines.length}개`}</span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && (
            <div className="border-t px-3 pb-3">
              <ul className="divide-y">
                {lines.map((l, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 py-2 text-caption">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{l.option_name || '항목'}</p>
                      {l.specification && <p className="whitespace-pre-wrap break-words text-muted-foreground">{l.specification}</p>}
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      {l.total != null && <p className="font-semibold">{formatMoney(l.total, q.final_currency || 'USD')}</p>}
                      <p className="text-muted-foreground">{l.unit_price != null && `${formatMoney(l.unit_price, q.final_currency || 'USD')} × `}{num(l.quantity || 0)}{l.unit_price == null && '개'}</p>
                    </div>
                  </li>
                ))}
              </ul>
              {term && <p className="border-t pt-2 text-caption text-muted-foreground">{term}</p>}
            </div>
          )}
        </div>
      )}

      <dl className="space-y-1 text-caption sm:flex sm:flex-wrap sm:gap-x-4 sm:gap-y-1 sm:space-y-0">
        {q.options_total_usd > 0 && <Cost label="옵션 합계"><span className="text-primary">${num(q.options_total_usd)}</span>{q.exchange_rate_usd > 0 && <span className="font-normal text-muted-foreground"> ≈₩{num(Math.round(q.options_total_usd * q.exchange_rate_usd))}</span>}</Cost>}
        {q.factory_total_cost > 0 && <Cost label="원가">¥{num(q.factory_total_cost)}</Cost>}
        {q.logistics_cost > 0 && <Cost label={`물류비${q.logistics_separate ? ' (별도)' : ''}`}>{q.logistics_separate && q.logistics_total ? formatMoney(q.logistics_total, q.logistics_cost_currency || 'CNY') : `¥${num(q.logistics_cost)}`}{q.logistics_separate && (q.logistics_origin || q.logistics_destination) && <span className="font-normal text-muted-foreground"> {[q.logistics_origin, q.logistics_destination].filter(Boolean).join(' → ')}</span>}</Cost>}
        {q.masir_fee_amount_cny > 0 && <Cost label="수수료"><span className="text-accent">¥{num(q.masir_fee_amount_cny)} {q.masir_fee_type === 'PERCENT' ? `(${q.masir_fee_value}%)` : '(고정)'}</span></Cost>}
      </dl>

      {q.factory_request_id && q.status === 'DRAFT' && (
        <p className="text-caption text-muted-foreground">공장이 업로드 링크로 올린 견적서를 읽어 만든 초안입니다 (공장 원가 그대로). 수정에서 마진·수수료·환율을 확인하고 저장한 뒤 ‘견적 승인 · 고객 발송’에서 검토를 요청하세요.{/읽기 확인:/.test(q.internal_notes || '') ? ' 내부 메모에 읽기 확인 항목이 있습니다.' : ''}</p>
      )}

      <div className="flex items-center gap-2 border-t pt-3">
        <Button type="button" size="sm" className="h-10 flex-1 gap-1.5 text-caption sm:h-8 sm:flex-none" onClick={onPdf}><Download className="h-4 w-4" />PDF</Button>
        <Button type="button" size="sm" variant="outline" className="h-10 flex-1 gap-1.5 text-caption sm:h-8 sm:flex-none" onClick={onEdit}><Pencil className="h-4 w-4" />수정</Button>
        {canSeeHistory && <QuotationHistoryButton quotation={q} />}
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="ghost" className="h-10 w-10 shrink-0 p-0 sm:ml-auto sm:h-8 sm:w-8" aria-label="견적서 더보기"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem className="min-h-[40px] gap-2 text-caption" disabled={busy.duplicate} onSelect={onDuplicate}><Copy className="h-4 w-4" />견적서 복사</DropdownMenuItem>
            {q.raw_file_url && <DropdownMenuItem className="min-h-[40px] gap-2 text-caption" onSelect={onOpenFile}><ExternalLink className="h-4 w-4" />원본 파일 보기</DropdownMenuItem>}
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-[40px] gap-2 text-caption text-destructive" onSelect={() => setConfirm(true)}><Trash2 className="h-4 w-4" />삭제</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent className="w-[92vw] max-w-md rounded-xl">
          <AlertDialogHeader><AlertDialogTitle>이 견적서를 삭제할까요?</AlertDialogTitle><AlertDialogDescription>{q.quote_title || q.factory_name} · 삭제하면 되돌릴 수 없습니다.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={onDelete}>삭제</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}
