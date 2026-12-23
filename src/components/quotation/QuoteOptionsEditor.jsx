import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2 } from 'lucide-react';
import { toUSD, formatMoney, formatPercent, CURRENCY_DIGITS, CURRENCY_SYMBOL, solveOptionMargin, solveTotalMargin } from '@/components/quotation/quoteCurrency';

const fmtUSD = (v) => '$' + Number(v || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const optionToUSD = toUSD;
// 좁은 숫자 칸: 화살표 버튼을 숨기고 여백을 줄여 숫자가 잘리지 않게
const NUM = 'h-7 text-caption px-1.5 tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

// 숫자 칸: 보고 있을 때는 정리된 값(display), 입력하는 동안은 친 글자 그대로 보여 준다.
// 마진%·최종 금액처럼 다른 칸에서 거꾸로 계산돼 바뀌는 값을 쓸 때 커서가 튀지 않게 한다
function DraftNumber({ display, onValue, ...props }) {
  const [draft, setDraft] = useState(null);
  return (
    <Input
      type="number"
      {...props}
      value={draft ?? display ?? ''}
      onFocus={(e) => { setDraft(String(display ?? '')); props.onFocus?.(e); }}
      onChange={(e) => { setDraft(e.target.value); onValue(e.target.value); }}
      onBlur={(e) => { setDraft(null); props.onBlur?.(e); }}
    />
  );
}

// 휴대폰에서는 칸 이름을 위에 붙이고, 넓은 화면에서는 표 머리글이 있으니 칸만 보인다
const Cell = ({ label, wide, children }) => <div className={`min-w-0 space-y-0.5 sm:contents ${wide ? 'col-span-2' : ''}`}><span className="block text-micro text-muted-foreground sm:hidden">{label}</span>{children}</div>;

export default function QuoteOptionsEditor({ options = [], onChange, usdToKrw = 0, usdToCny = 0, calc, form }) {
  const [bulkMargin, setBulkMargin] = useState('');

  const update = (i, field, value) => {
    onChange(options.map((o, idx) => (idx === i ? { ...o, [field]: value } : o)));
  };
  // 공급가 + 마진% = 최종 단가. 최종 단가를 고치면 마진%를 거꾸로 계산해 넣는다
  const baseForm = { ...(form || {}), quote_options: options };
  const setFinalUnit = (i, value) => {
    if (value === '' || !(Number(value) > 0)) return;
    const m = solveOptionMargin(baseForm, i, Number(value));
    if (m != null) update(i, 'margin_percent', m);
  };
  const setFinalTotal = (value) => {
    if (value === '' || !(Number(value) > 0)) return;
    const next = solveTotalMargin(baseForm, Number(value));
    if (next) onChange(next);
  };
  const add = () => onChange([...options, { option_name: '', specification: '', quantity: 1, unit_price: '', currency: 'CNY', margin_percent: '' }]);
  const remove = (i) => onChange(options.filter((_, idx) => idx !== i));
  const applyBulkMargin = () => {
    if (bulkMargin === '') return;
    onChange(options.map(o => ({ ...o, margin_percent: bulkMargin })));
  };

  const lineBaseUSD = (o) => (Number(o.quantity) || 0) * toUSD(o.unit_price, o.currency || 'CNY', usdToKrw, usdToCny);
  const lineClientUSD = (o) => lineBaseUSD(o) * (1 + (Number(o.margin_percent) || 0) / 100);
  // 선택 사양은 합계에서 뺀다
  const included = options.filter((o) => !o.optional);
  const baseTotalUSD = included.reduce((s, o) => s + lineBaseUSD(o), 0);
  const clientTotalUSD = included.reduce((s, o) => s + lineClientUSD(o), 0);
  // 고객 금액은 calculateQuote 결과(견적 통화, 품목별 올림)를 그대로 표시
  const cur = calc?.currency || 'USD';
  const rateOk = (o) => usdToCny > 0 || o.currency !== 'CNY';
  const showLine = (o, i) => {
    if (!rateOk(o)) return '환율 필요';
    const l = calc?.optionLine?.[i];
    return l ? formatMoney(l.total, cur) : fmtUSD(lineClientUSD(o));
  };
  // 최종 단가 칸을 쓸 수 있는지: 공급가·환율이 있어 고객 단가가 계산된 줄만
  const finalLine = (o, i) => (rateOk(o) && Number(o.unit_price) > 0 ? calc?.optionLine?.[i] : null);
  const sumLines = (rows) => rows.reduce((s, l) => s + Math.round(l.total * 10 ** CURRENCY_DIGITS[cur]), 0) / 10 ** CURRENCY_DIGITS[cur];
  const optionsClientTotal = calc ? sumLines(options.map((_, i) => calc.optionLine?.[i]).filter((l) => l && !l.optional)) : null;
  const optionalCount = options.filter((o) => o.optional).length;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <p className="text-caption font-semibold">옵션 / 세부 항목 (공장 견적 기본 통화: CNY/RMB)</p>
          <p className="text-micro text-muted-foreground">공급가 + 마진 % = 최종 단가 · 마진 %를 고치면 최종 단가가, 최종 단가(또는 합산 총액)를 고치면 마진 %가 따라 바뀝니다</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Input type="number" min="0" step="0.1" value={bulkMargin} onChange={(e) => setBulkMargin(e.target.value)}
            placeholder="마진 %" className="h-8 text-micro w-20 px-2 sm:h-6 sm:w-16" />
          <Button type="button" size="sm" variant="outline" className="h-10 text-micro px-2 sm:h-6" onClick={applyBulkMargin}>
            전체 적용
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-10 text-micro gap-1 px-2 sm:h-6" onClick={add}>
            <Plus className="w-3 h-3" />옵션 추가
          </Button>
        </div>
      </div>

      {options.length === 0 ? (
        <p className="text-micro text-muted-foreground border border-dashed rounded-lg p-3 text-center">
          옵션을 추가하면 항목별 금액과 합산 금액이 자동 계산됩니다
        </p>
      ) : (
        <div className="space-y-1.5">
          <div className="hidden sm:grid grid-cols-[1fr_1fr_56px_36px_80px_68px_56px_92px_96px_30px_20px] gap-1.5 px-1 text-micro text-muted-foreground font-medium">
            <span>항목명</span><span>세부 사양</span><span>수량</span><span>단위</span><span>공급가 (단가)</span><span>통화</span><span title="공급가에 얹는 비율. 최종 단가를 고치면 자동으로 바뀝니다">마진 %</span><span title="고객에게 제시할 단가. 고치면 마진 %가 거꾸로 계산됩니다">최종 단가 ({CURRENCY_SYMBOL[cur] || cur})</span><span className="text-right">금액 ({cur})</span><span className="text-center" title="합계에 넣지 않고 견적서에 선택 사양으로 따로 표시">선택</span><span />
          </div>
          {options.map((o, i) => (
            <div key={i} className={`grid grid-cols-2 sm:grid-cols-[1fr_1fr_56px_36px_80px_68px_56px_92px_96px_30px_20px] gap-2 rounded-lg border p-2.5 sm:gap-1.5 sm:rounded-md sm:border-0 sm:p-0 items-center ${o.optional ? 'bg-muted/50 opacity-80' : ''}`}>
              <Cell label="항목명" wide><Input value={o.option_name || ''} onChange={(e) => update(i, 'option_name', e.target.value)} placeholder="옵션명" className="h-7 text-caption" title={o.option_name_cn ? `공장 원문: ${o.option_name_cn}` : undefined} /></Cell>
              <Cell label="세부 사양" wide><Input value={o.specification || ''} onChange={(e) => update(i, 'specification', e.target.value)} placeholder="사양" className="h-7 text-caption" title={o.specification || undefined} /></Cell>
              <Cell label="수량"><Input type="number" min="0" value={o.quantity} onChange={(e) => update(i, 'quantity', e.target.value)} placeholder="수량" className={NUM} /></Cell>
              <Cell label="단위"><Input value={o.unit_label || ''} onChange={(e) => update(i, 'unit_label', e.target.value)} placeholder="개" className="h-7 text-caption px-1.5" aria-label="단위" /></Cell>
              <Cell label="공급가 (단가)"><Input type="number" min="0" step="0.00001" value={o.unit_price} onChange={(e) => update(i, 'unit_price', e.target.value)}
                placeholder={o.currency === 'KRW' ? '₩' : o.currency === 'CNY' ? '¥' : '$'} className={NUM} /></Cell>
              <Cell label="통화"><Select value={o.currency || 'CNY'} onValueChange={(v) => update(i, 'currency', v)}>
                <SelectTrigger className="h-7 text-caption px-2"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="USD" className="text-caption">$ USD</SelectItem>
                  <SelectItem value="CNY" className="text-caption">¥ CNY</SelectItem>
                  <SelectItem value="KRW" className="text-caption">₩ KRW</SelectItem>
                </SelectContent>
              </Select></Cell>
              <Cell label="마진 %"><DraftNumber step="0.1" display={formatPercent(o.margin_percent)} onValue={(v) => update(i, 'margin_percent', v)} placeholder="%" className={NUM} aria-label="마진 %" title={o.margin_percent !== '' && o.margin_percent != null ? `마진 ${o.margin_percent}%` : undefined} /></Cell>
              <Cell label="최종 단가"><DraftNumber min="0" step={10 ** -(CURRENCY_DIGITS[cur] ?? 2)} display={finalLine(o, i)?.unit_price ?? ''} onValue={(v) => setFinalUnit(i, v)}
                disabled={!finalLine(o, i)} placeholder={rateOk(o) ? '최종 단가' : '환율 필요'} className={`${NUM} font-semibold`} aria-label="최종 단가" /></Cell>
              <span className={`col-span-2 border-t pt-2 text-caption font-semibold text-right tabular-nums pr-1 sm:col-span-1 sm:whitespace-nowrap sm:border-0 sm:pt-0 ${o.optional ? 'text-muted-foreground' : ''}`} title={`원가 ${fmtUSD(lineBaseUSD(o))}`}><span className="mr-2 font-normal text-muted-foreground sm:hidden">고객 금액</span>{o.optional ? '선택 시 ' : ''}{showLine(o, i)}</span>
              <label className="flex min-h-[36px] items-center gap-2 text-caption sm:min-h-0 sm:justify-center" title="선택 사양 (합계 미포함)"><input type="checkbox" checked={!!o.optional} onChange={(e) => update(i, 'optional', e.target.checked)} aria-label="선택 사양" /><span className="sm:hidden">선택 사양</span></label>
              <button type="button" onClick={() => remove(i)} aria-label="항목 삭제" className="flex min-h-[36px] items-center gap-1 justify-self-end text-caption text-muted-foreground hover:text-destructive sm:min-h-0 sm:justify-self-center">
                <Trash2 className="w-3.5 h-3.5" /><span className="sm:hidden">항목 삭제</span>
              </button>
            </div>
          ))}
          <div className="flex items-center justify-end gap-3 border-t pt-2 mt-1 flex-wrap">
            {optionalCount > 0 && <span className="text-micro text-muted-foreground">선택 사양 {optionalCount}개는 합계 미포함</span>}
            <span className="text-micro text-muted-foreground">원가 합계 {fmtUSD(baseTotalUSD)}</span>
            <span className="text-micro text-muted-foreground">합산 총액 (마진 포함)</span>
            {!(usdToCny > 0 || options.every(o => o.currency !== 'CNY')) ? (
              <span className="text-body font-bold text-primary">직접 환율 입력 필요</span>
            ) : optionsClientTotal != null && optionsClientTotal > 0 ? (
              <span className="flex items-center gap-1" title="합계를 고치면 모든 품목에 같은 마진 %를 넣어 맞춥니다">
                <span className="text-body font-bold text-primary">{CURRENCY_SYMBOL[cur] || ''}</span>
                <DraftNumber min="0" step={10 ** -(CURRENCY_DIGITS[cur] ?? 2)} display={optionsClientTotal} onValue={setFinalTotal}
                  className={`${NUM} w-36 font-bold sm:w-32 sm:!text-body text-primary text-right`} aria-label="합산 총액" />
              </span>
            ) : (
              <span className="text-body font-bold text-primary">{optionsClientTotal != null ? formatMoney(optionsClientTotal, cur) : fmtUSD(clientTotalUSD)}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}