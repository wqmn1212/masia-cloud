import React, { useState } from 'react';
import { Check, ChevronDown, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CONTRACT_TEMPLATES, FORM_STAGES, QUOTE_FORMS, templateOf } from '@/lib/contractTemplates';

const WHO = (parties) => (parties.length > 1 ? '고객 · 이지스 · 공장' : parties[0] === 'FACTORY' ? '이지스 · 공장' : '고객 · 이지스');

// 계약서 양식 고르기: 거래가 나아가는 순서대로 묶고, 양식마다 언제 쓰는지·누가 서명하는지·가격이 들어가는지 보여 준다
export default function ContractFormPicker({ templateKey, contractType, onTemplate, onQuoteForm, disabled, startOpen = false }) {
  const [open, setOpen] = useState(startOpen);
  const template = templateOf(templateKey);
  const quoteForm = QUOTE_FORMS.find((f) => f.type === contractType);
  const current = template || quoteForm;
  const pick = (f) => { if (f.type) onQuoteForm(f.type); else onTemplate(f.key); setOpen(false); };

  return (
    <div className="rounded-lg border">
      <button type="button" disabled={disabled} onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-3 px-3 py-2.5 text-left disabled:opacity-70">
        <FileText className="h-4 w-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-caption text-muted-foreground">계약서 양식</span>
          <span className="block text-body font-medium">{current?.name || '양식을 고르세요'}</span>
        </span>
        {!disabled && <span className="flex shrink-0 items-center gap-1 text-label text-primary">{open ? '닫기' : '양식 고르기'}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} /></span>}
      </button>
      {open && !disabled && (
        <div className="space-y-4 border-t p-3">
          {FORM_STAGES.map((st) => {
            const forms = [...Object.values(CONTRACT_TEMPLATES).filter((t) => t.stage === st.key), ...QUOTE_FORMS.filter((f) => f.stage === st.key)];
            return (
              <section key={st.key} aria-label={st.title}>
                <p className="text-label font-semibold">{st.title}{st.note && <span className="ml-1.5 font-normal text-muted-foreground">{st.note}</span>}</p>
                <div className="mt-1.5 grid gap-2 md:grid-cols-2">
                  {forms.map((f) => {
                    const on = f.key ? f.key === templateKey : !templateKey && f.type === contractType;
                    return (
                      <button key={f.key || f.type} type="button" onClick={() => pick(f)} aria-pressed={on}
                        className={`flex flex-col gap-1.5 rounded-lg border p-3 text-left transition-colors hover:border-primary/50 hover:bg-muted/40 ${on ? 'border-primary bg-primary/5' : ''}`}>
                        <span className="flex items-start gap-1.5 text-body font-medium">{on && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />}{f.name}</span>
                        <span className="text-label text-muted-foreground">{f.when}</span>
                        <span className="mt-auto flex flex-wrap gap-1">
                          <Badge variant="secondary" className="text-micro">서명: {f.partiesFrom ? '원래 계약의 당사자' : WHO(f.parties)}</Badge>
                          <Badge variant="outline" className="text-micro">{f.languages}</Badge>
                          <Badge variant="outline" className="text-micro">{f.price}</Badge>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
          <p className="text-caption text-muted-foreground">
            3자 계약에는 가격을 적지 않습니다. 고객에게 받는 개발비와 금형비는 개발·금형 계약서에, 제품 가격은 공급 계약서에, 공장에 주는 가격은 이지스–공장 생산 계약서에 따로 적습니다.
            {' '}표준 양식은 초안이므로 큰 금액의 계약에 쓰기 전에 변호사 검토를 받으세요.
          </p>
          <Button type="button" variant="ghost" size="sm" className="h-7 text-caption text-muted-foreground" onClick={() => { onQuoteForm('TRIPARTITE'); setOpen(false); }}>예전 3자 양식 쓰기 (한국어, 견적서로 만들기)</Button>
        </div>
      )}
    </div>
  );
}
