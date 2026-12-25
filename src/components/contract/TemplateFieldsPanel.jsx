import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Languages, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { itemsText, parseItems, templateMissing, visibleFields } from '@/lib/contractTemplates';
import { translateFieldsToCN } from '@/lib/translate';

// 양식 입력 칸: 당사자·제품·조건. 여기 값으로 본문을 만든다. 두 언어로 된 양식은 한국어본과 중국어본이 같은 값을 쓴다.
export default function TemplateFieldsPanel({ template, fields, onChange, locked }) {
  const [busy, setBusy] = useState(false);
  const set = (k, v) => onChange({ ...fields, [k]: v });
  const missing = templateMissing(template, fields);
  const items = parseItems(fields.items);

  // 중국어 품목명이 빈 줄만 번역해 "한국어 | 中文" 으로 채운다 (이미 적은 중국어는 그대로)
  const fillZh = async () => {
    const todo = items.map((it, i) => [i, it]).filter(([, it]) => it.ko && !it.zh);
    if (!todo.length) return;
    setBusy(true);
    try {
      const res = await translateFieldsToCN(Object.fromEntries(todo.map(([i, it]) => [`i${i}`, it.ko])));
      if (res.__translation_failed) throw new Error('번역을 쓸 수 없습니다. 중국어 이름을 직접 적어 주세요');
      set('items', itemsText(items.map((it, i) => (res[`i${i}`] ? { ...it, zh: res[`i${i}`].trim() } : it))));
      toast({ title: '중국어 품목명을 채웠습니다', description: '공장·견적서에 쓰는 이름과 같은지 확인하세요.' });
    } catch (e) { toast({ title: e.message, variant: 'destructive' }); } finally { setBusy(false); }
  };

  const field = (fl) => {
    const v = fields[fl.key] ?? '';
    if (fl.type === 'items') {
      return (
        <div key={fl.key} className="md:col-span-2 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <Label>{fl.label}</Label>
            {!locked && items.some((it) => it.ko && !it.zh) && (
              <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-caption" disabled={busy} onClick={fillZh}>
                {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Languages className="h-3 w-3" />}중국어 품목명 채우기
              </Button>
            )}
          </div>
          <Textarea value={v} rows={Math.max(2, items.length + 1)} disabled={locked} onChange={(e) => set(fl.key, e.target.value)} placeholder={'휴대용 라벨 부착기 | 手持式贴标机\n증기 수축기 | 蒸汽收缩机'} className="font-mono text-label" aria-label={fl.label} />
        </div>
      );
    }
    if (fl.type === 'select') {
      return (
        <div key={fl.key}>
          <Label>{fl.label}</Label>
          <select value={v} disabled={locked} onChange={(e) => set(fl.key, e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-body" aria-label={fl.label}>
            {fl.options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
          </select>
          {fl.help && <p className="mt-1 text-caption text-muted-foreground">{fl.help}</p>}
        </div>
      );
    }
    if (fl.type === 'checks') {
      const on = Array.isArray(v) ? v : [];
      return (
        <fieldset key={fl.key} className="md:col-span-2" disabled={locked}>
          <legend className="text-label font-medium">{fl.label}{fl.required && <span className="text-destructive"> *</span>}</legend>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-2">
            {fl.options.map(([k, label]) => (
              <label key={k} className="flex items-center gap-1.5 text-body">
                <input type="checkbox" className="h-4 w-4 accent-primary" checked={on.includes(k)} onChange={(e) => set(fl.key, fl.options.map((o) => o[0]).filter((x) => (x === k ? e.target.checked : on.includes(x))))} />{label}
              </label>
            ))}
          </div>
        </fieldset>
      );
    }
    if (fl.type === 'textarea') {
      return (
        <div key={fl.key} className="md:col-span-2">
          <Label>{fl.label}{fl.required && <span className="text-destructive"> *</span>}</Label>
          <Textarea value={v} rows={Math.min(12, Math.max(3, String(v).split('\n').length + 1))} disabled={locked} placeholder={fl.placeholder || ''} aria-label={fl.label} onChange={(e) => set(fl.key, e.target.value)} className="text-body" />
        </div>
      );
    }
    return (
      <div key={fl.key} className={fl.wide ? 'md:col-span-2' : ''}>
        <Label>{fl.label}{fl.required && <span className="text-destructive"> *</span>}</Label>
        <Input type={['number', 'date'].includes(fl.type) ? fl.type : 'text'} value={v} disabled={locked} placeholder={fl.placeholder || ''} aria-label={fl.label}
          onChange={(e) => set(fl.key, fl.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />
        {fl.help && <p className="mt-1 text-caption text-muted-foreground">{fl.help}</p>}
      </div>
    );
  };

  const adv = Number(fields.advance_pct);
  return (
    <div className="space-y-4 rounded-lg border bg-muted/30 p-3">
      <p className="text-caption text-muted-foreground">{template.description}</p>
      {template.groups.filter((g) => visibleFields(g, fields).length).map((g) => (
        <div key={g.title} className="space-y-2">
          <p className="text-label font-semibold">{g.title}</p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{visibleFields(g, fields).map(field)}</div>
        </div>
      ))}
      {Number.isFinite(adv) && fields.advance_pct !== '' && adv >= 0 && adv <= 100 && (
        <p className="text-caption text-muted-foreground">잔금은 자동으로 {Math.round((100 - adv) * 100) / 100}% (공장 출고 전)입니다.</p>
      )}
      {template.note?.(fields) && <p className="text-caption text-muted-foreground">{template.note(fields)}</p>}
      {missing.length
        ? <p className="flex items-start gap-1.5 text-label text-warning-text"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />아직 비어 있음: {missing.join(', ')} — 본문에는 ________ 로 들어가고, 서명 요청 전에 다시 알려 드립니다.</p>
        : <p className="flex items-center gap-1.5 text-label text-muted-foreground"><CheckCircle2 className="h-3.5 w-3.5 text-primary" />모든 칸을 채웠습니다.</p>}
    </div>
  );
}
