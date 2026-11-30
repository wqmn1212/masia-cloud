import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Languages, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { itemsText, parseItems, templateMissing } from '@/lib/contractTemplates';
import { translateFieldsToCN } from '@/lib/translate';

// 양식 입력 칸: 당사자·품목·금액·결제 조건. 여기 값으로 한국어본·중국어본 본문을 같이 만든다.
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
            {fl.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
      );
    }
    return (
      <div key={fl.key}>
        <Label>{fl.label}{fl.required && <span className="text-destructive"> *</span>}</Label>
        <Input type={fl.type === 'number' ? 'number' : 'text'} value={v} disabled={locked} placeholder={fl.placeholder || ''} aria-label={fl.label}
          onChange={(e) => set(fl.key, fl.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />
      </div>
    );
  };

  const adv = Number(fields.advance_pct);
  return (
    <div className="space-y-4 rounded-lg border bg-muted/30 p-3">
      <p className="text-caption text-muted-foreground">{template.description}</p>
      {template.groups.map((g) => (
        <div key={g.title} className="space-y-2">
          <p className="text-label font-semibold">{g.title}</p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{g.fields.map(field)}</div>
        </div>
      ))}
      {Number.isFinite(adv) && fields.advance_pct !== '' && adv >= 0 && adv <= 100 && (
        <p className="text-caption text-muted-foreground">잔금은 자동으로 {Math.round((100 - adv) * 100) / 100}% (공장 출고 전)입니다.</p>
      )}
      {missing.length
        ? <p className="flex items-start gap-1.5 text-label text-warning-text"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />아직 비어 있음: {missing.join(', ')} — 본문에는 ________ 로 들어가고, 서명 요청 전에 다시 알려 드립니다.</p>
        : <p className="flex items-center gap-1.5 text-label text-muted-foreground"><CheckCircle2 className="h-3.5 w-3.5 text-primary" />모든 칸을 채웠습니다.</p>}
    </div>
  );
}
