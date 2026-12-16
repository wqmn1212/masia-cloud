import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Sparkles, Globe, Plus, Trash2, PackagePlus, Save, ExternalLink, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import { CATEGORIES, SOURCE_LABEL, newExtra, mergeOffboard, offboardParts, needPrice, normKey, featureBrief } from '@/lib/devkit/partPricing';
import { circuitInterview, errorText, savePriceBook } from '@/lib/prototypeApi';

const won = (v) => (v == null ? '—' : `${Math.round(v).toLocaleString('ko-KR')}원`);
const SRC_CLS = { typed: 'bg-primary/10 text-primary', book: 'bg-success/15 text-success-text', table: 'bg-secondary text-muted-foreground', ai: 'bg-warning/15 text-warning-text', web: 'bg-chart-2/15 text-foreground', none: 'bg-destructive/10 text-destructive' };
const Src = ({ r }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-micro ${SRC_CLS[r.source] || ''}`}>
    {r.source === 'book' && r.book_source === 'web' ? '팀 단가표·웹' : SOURCE_LABEL[r.source]}
    {r.url && <a href={r.url} target="_blank" rel="noreferrer noopener" aria-label="근거 링크"><ExternalLink className="w-3 h-3" /></a>}
  </span>
);

// 원가 카드 안의 부품 단가: 회로 부품표 + 추가 부품(기판 밖·기구·포장), AI 부품 제안, 웹 단가 찾기, 팀 단가표 저장
export default function PartsCostPanel({ project, dev, change, user, pricing, hw, book }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState({ circuit: false, extras: true });
  const [busy, setBusy] = useState('');
  const [aiList, setAiList] = useState(null);
  const [webList, setWebList] = useState(null);
  const extras = dev.extra_parts || [];
  const setExtras = (fn) => change((d) => ({ extra_parts: fn(d.extra_parts || []) }));
  const upd = (id, patch) => setExtras((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const setTyped = (key, v) => change((d) => ({ cost_parts: { ...(d.cost_parts || {}), [key]: v === '' ? '' : Number(v) } }));
  const purpose = (dev.interview?.purpose || project?.description || project?.title || '').trim();

  const importOffboard = () => {
    const cands = offboardParts(hw, dev.features);
    if (!cands.length) { toast({ title: '기판 밖 부품이 없습니다 (기능에 배터리·모터·전극·LCD 등이 없음)' }); return; }
    setExtras((l) => mergeOffboard(l, cands));
    toast({ title: `기판 밖 부품 ${cands.length}종을 확인했습니다`, description: '이미 있는 이름은 건너뜁니다.' });
  };
  const suggest = async () => {
    if (purpose.length < 5) { toast({ title: '제품 용도가 없습니다. 기능 단계의 질의 설계에서 용도를 적어 주세요.' }); return; }
    setBusy('ai');
    try {
      const r = await circuitInterview({ action: 'parts', project_id: project.id, purpose, features: featureBrief(dev.features), have: extras.map((x) => x.name), board_mm: dev.hw?.board_mm || null });
      setAiList(r.parts.map((p) => ({ ...p, pick: true })));
      if (!r.parts.length) toast({ title: '더 넣을 부품을 찾지 못했습니다' });
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };
  const addAi = () => {
    const pick = aiList.filter((p) => p.pick);
    change((d) => {
      const est = { ...(d.cost_est || {}) };
      const added = pick.map((p) => {
        const x = newExtra({ name: p.name, part_no: p.part_no, qty: p.qty, category: p.category, from: 'ai', note: p.reason });
        if (p.unit_krw) est[normKey(p.part_no || p.name)] = { unit_krw: p.unit_krw, source: 'ai', note: p.unit_krw_low && p.unit_krw_high ? `${p.unit_krw_low}~${p.unit_krw_high}원` : '' };
        return x;
      });
      return { extra_parts: [...(d.extra_parts || []), ...added], cost_est: est };
    });
    toast({ title: `부품 ${pick.length}종을 넣었습니다`, description: '단가는 AI 추정입니다. 웹에서 단가 찾기로 확인하세요.' });
    setAiList(null);
  };
  const findWeb = async () => {
    const items = needPrice(pricing, { includeTable: true });
    if (!items.length) { toast({ title: '단가를 찾을 부품이 없습니다 (모두 직접·팀 단가표 값)' }); return; }
    setBusy('web');
    try {
      const r = await circuitInterview({ action: 'prices', project_id: project.id, items });
      const names = new Map(items.map((i) => [i.key, i]));
      setWebList({ fx: r.fx, fx_date: r.fx_date, asked: r.asked, rows: r.prices.map((p) => ({ ...p, name: names.get(p.key)?.name || p.key, part_no: names.get(p.key)?.part_no || '', pick: p.confidence !== 'LOW' })) });
      toast({ title: `${r.asked}종 중 ${r.prices.length}종의 단가를 찾았습니다`, description: '확인하고 적용하면 팀 단가표에 근거 링크와 함께 저장됩니다.' });
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };
  const applyWeb = async () => {
    const pick = webList.rows.filter((p) => p.pick);
    // 이 시제품에도 바로 반영 (팀 단가표 저장이 막혀도 원가에 들어가게)
    change((d) => ({ cost_est: { ...(d.cost_est || {}), ...Object.fromEntries(pick.map((p) => [p.key, { unit_krw: p.unit_krw, source: 'web', url: p.url, note: `${p.supplier} ${p.unit_orig} ${p.currency}${p.qty_basis ? ` (${p.qty_basis}개 기준)` : ''}` }])) } }));
    setBusy('save');
    try {
      const n = await savePriceBook(pick.map((p) => ({ ...p, source: 'web' })), user, book);
      qc.invalidateQueries({ queryKey: ['partPrices'] });
      toast({ title: `웹 단가 ${n}종을 팀 단가표에 저장했습니다` });
      setWebList(null);
    } catch (e) { toast({ title: `팀 단가표 저장 실패 — 이 시제품에만 반영했습니다: ${errorText(e)}`, variant: 'destructive' }); }
    setBusy('');
  };
  const saveTyped = async () => {
    const rows = [...pricing.circuit, ...pricing.extras].filter((r) => r.source === 'typed');
    const uniq = [...new Map(rows.map((r) => [r.key, r])).values()];
    if (!uniq.length) { toast({ title: '직접 넣은 단가가 없습니다' }); return; }
    setBusy('save');
    try {
      const n = await savePriceBook(uniq.map((r) => ({ key: r.key, name: r.name, part_no: r.part_no, unit_krw: r.unit, source: 'typed' })), user, book);
      qc.invalidateQueries({ queryKey: ['partPrices'] });
      toast({ title: `직접 넣은 단가 ${n}종을 팀 단가표에 저장했습니다`, description: '다른 시제품에서도 같은 부품에 이 단가를 씁니다.' });
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };

  const counts = pricing.bySource || {};
  return (
    <div className="rounded-lg border p-3 space-y-3" data-testid="parts-cost">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-caption font-semibold">부품 단가 · 추가 부품</p>
        <span className="text-micro text-muted-foreground">{Object.entries(counts).map(([k, n]) => `${SOURCE_LABEL[k]} ${n}`).join(' · ')}</span>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" className="h-7" onClick={importOffboard}><PackagePlus className="w-3.5 h-3.5" />기판 밖 부품 가져오기</Button>
          <Button size="sm" variant="outline" className="h-7" onClick={suggest} disabled={!!busy}>{busy === 'ai' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}AI 부품 제안</Button>
          <Button size="sm" variant="outline" className="h-7" onClick={findWeb} disabled={!!busy}>{busy === 'web' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}웹에서 단가 찾기</Button>
          <Button size="sm" variant="outline" className="h-7" onClick={saveTyped} disabled={!!busy}><Save className="w-3.5 h-3.5" />직접 단가 → 팀 단가표</Button>
        </div>
      </div>
      <p className="text-micro text-muted-foreground">단가는 직접 넣은 값 → 팀 단가표 → 기본 단가표(대략) → AI 추정 순으로 씁니다. 웹에서 찾은 단가는 근거 링크와 함께 팀 단가표에 남아 다른 제품에도 쓰입니다.</p>

      {aiList && (
        <div className="space-y-2 rounded-lg bg-secondary p-3">
          <p className="text-caption font-medium">AI 가 제안한 추가 부품 — 넣을 것만 고르세요</p>
          <ul className="space-y-1">{aiList.map((p, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 text-caption">
              <input type="checkbox" checked={p.pick} onChange={(e) => setAiList((l) => l.map((x, j) => (j === i ? { ...x, pick: e.target.checked } : x)))} aria-label={`${p.name} 넣기`} />
              <span className="font-medium">{p.name}</span>{p.part_no && <span className="text-muted-foreground">{p.part_no}</span>}
              <span className="text-muted-foreground">× {p.qty} · {CATEGORIES[p.category]} · {p.unit_krw_low && p.unit_krw_high ? `${p.unit_krw_low.toLocaleString()}~${p.unit_krw_high.toLocaleString()}원` : won(p.unit_krw)}</span>
              {p.reason && <span className="basis-full pl-5 text-micro text-muted-foreground">{p.reason}</span>}
            </li>))}</ul>
          <div className="flex gap-2"><Button size="sm" onClick={addAi} disabled={!aiList.some((p) => p.pick)}><Check className="w-3.5 h-3.5" />고른 {aiList.filter((p) => p.pick).length}종 넣기</Button><Button size="sm" variant="ghost" onClick={() => setAiList(null)}>닫기</Button></div>
        </div>
      )}

      {webList && (
        <div className="space-y-2 rounded-lg bg-secondary p-3">
          <p className="text-caption font-medium">웹에서 찾은 단가 ({webList.asked}종 중 {webList.rows.length}종) — 환율 USD {webList.fx.USD.toLocaleString()} · CNY {webList.fx.CNY}{webList.fx_date ? ` (${webList.fx_date})` : ' (기본값)'}</p>
          {webList.rows.length === 0 ? <p className="text-caption text-muted-foreground">찾지 못했습니다. 부품 번호를 더 정확히 적거나 직접 넣으세요.</p> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-caption">
              <thead className="text-left text-muted-foreground"><tr><th className="py-1 pr-2" /><th className="py-1 pr-2 font-medium">부품</th><th className="py-1 pr-2 font-medium">찾은 상품</th><th className="py-1 pr-2 text-right font-medium">단가</th><th className="py-1 pr-2 text-right font-medium">원화</th><th className="py-1 font-medium">판매처</th></tr></thead>
              <tbody>{webList.rows.map((p, i) => (
                <tr key={p.key} className="border-t align-top">
                  <td className="py-1 pr-2"><input type="checkbox" checked={p.pick} onChange={(e) => setWebList((w) => ({ ...w, rows: w.rows.map((x, j) => (j === i ? { ...x, pick: e.target.checked } : x)) }))} aria-label={`${p.name} 적용`} /></td>
                  <td className="py-1 pr-2">{p.name}</td>
                  <td className="py-1 pr-2">{p.matched_part || '—'}{p.confidence === 'LOW' && <span className="ml-1 text-warning-text">(대체품·불확실)</span>}{p.note && <span className="block text-micro text-muted-foreground">{p.note}</span>}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">{p.unit_orig} {p.currency}{p.qty_basis ? <span className="block text-micro text-muted-foreground">{p.qty_basis.toLocaleString()}개 기준</span> : null}</td>
                  <td className="py-1 pr-2 text-right tabular-nums font-medium">{won(p.unit_krw)}</td>
                  <td className="py-1">{p.url ? <a className="inline-flex items-center gap-1 text-primary underline" href={p.url} target="_blank" rel="noreferrer noopener">{p.supplier || '링크'}<ExternalLink className="w-3 h-3" /></a> : p.supplier}</td>
                </tr>))}</tbody>
            </table></div>
          )}
          <div className="flex gap-2"><Button size="sm" onClick={applyWeb} disabled={!webList.rows.some((p) => p.pick) || busy === 'save'}>{busy === 'save' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}고른 단가 적용 · 팀 단가표 저장</Button><Button size="sm" variant="ghost" onClick={() => setWebList(null)}>닫기</Button></div>
        </div>
      )}

      <Section title={`추가 부품 (기판 밖·기구·포장) ${extras.length}종 · ${won(pricing.extrasTotal)}`} open={open.extras} onToggle={() => setOpen((o) => ({ ...o, extras: !o.extras }))}>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-caption">
          <thead className="text-left text-muted-foreground"><tr><th className="py-1 pr-2 font-medium">부품</th><th className="py-1 pr-2 font-medium">부품 번호·규격</th><th className="py-1 pr-2 font-medium">구분</th><th className="py-1 pr-2 font-medium">수량</th><th className="py-1 pr-2 font-medium">개당 (원)</th><th className="py-1 pr-2 font-medium">근거</th><th className="py-1 text-right font-medium">합계</th><th /></tr></thead>
          <tbody>{pricing.extras.map((r) => (
            <tr key={r.id} className="border-t">
              <td className="py-1 pr-2"><Input value={r.name} onChange={(e) => upd(r.id, { name: e.target.value })} className="h-7 text-micro" aria-label="부품 이름" />{(r.note || r.est_note) && <span className="text-micro text-muted-foreground">{[r.note, r.est_note && `추정 ${r.est_note}`].filter(Boolean).join(' · ')}</span>}</td>
              <td className="py-1 pr-2"><Input value={r.part_no || ''} onChange={(e) => upd(r.id, { part_no: e.target.value })} className="h-7 w-32 text-micro" aria-label="부품 번호" /></td>
              <td className="py-1 pr-2"><select value={r.category} onChange={(e) => upd(r.id, { category: e.target.value })} className="h-7 rounded-md border bg-background px-1 text-micro" aria-label="구분">{Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
              <td className="py-1 pr-2"><Input type="number" min="1" value={r.qty} onChange={(e) => upd(r.id, { qty: Math.max(1, Number(e.target.value) || 1) })} className="h-7 w-16 text-micro" aria-label="수량" /></td>
              <td className="py-1 pr-2"><Input type="number" min="0" value={extras.find((x) => x.id === r.id)?.unit_krw ?? ''} placeholder={r.unit != null ? String(r.unit) : '단가 없음'} onChange={(e) => upd(r.id, { unit_krw: e.target.value === '' ? '' : Number(e.target.value) })} className={`h-7 w-24 text-micro ${r.unit == null ? 'border-warning' : ''}`} aria-label={`${r.name} 단가`} /></td>
              <td className="py-1 pr-2"><Src r={r} /></td>
              <td className="py-1 text-right tabular-nums">{won(r.unit == null ? null : r.total)}</td>
              <td className="py-1 pl-1"><Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setExtras((l) => l.filter((x) => x.id !== r.id))} aria-label="빼기"><Trash2 className="w-3.5 h-3.5" /></Button></td>
            </tr>))}</tbody>
        </table></div>
        <Button size="sm" variant="ghost" className="h-7" onClick={() => setExtras((l) => [...l, newExtra()])}><Plus className="w-3.5 h-3.5" />부품 추가</Button>
      </Section>

      <Section title={`회로 부품 ${pricing.circuit.length}줄 · ${won(pricing.circuitTotal)}`} open={open.circuit} onToggle={() => setOpen((o) => ({ ...o, circuit: !o.circuit }))}>
        <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-caption">
          <thead className="text-left text-muted-foreground"><tr><th className="py-1 pr-2 font-medium">기호</th><th className="py-1 pr-2 font-medium">부품</th><th className="py-1 pr-2 text-right font-medium">수량</th><th className="py-1 pr-2 font-medium">개당 (원)</th><th className="py-1 pr-2 font-medium">근거</th><th className="py-1 text-right font-medium">합계</th></tr></thead>
          <tbody>{pricing.circuit.map((r) => (
            <tr key={`${r.board}-${r.refs.join(',')}`} className="border-t tabular-nums">
              <td className="py-1 pr-2">{r.refs.length > 3 ? `${r.refs.slice(0, 3).join(',')}…` : r.refs.join(',')}</td>
              <td className="py-1 pr-2">{r.name}{r.part_no ? <span className="text-muted-foreground"> · {r.part_no}</span> : null}</td>
              <td className="py-1 pr-2 text-right">{r.qty}</td>
              <td className="py-1 pr-2"><Input type="number" min="0" value={dev.cost_parts?.[r.key] ?? ''} placeholder={r.unit != null ? String(r.unit) : '단가 없음'} onChange={(e) => setTyped(r.key, e.target.value)} className={`h-7 w-24 text-micro ${r.unit == null ? 'border-warning' : ''}`} aria-label={`${r.name} 단가`} /></td>
              <td className="py-1 pr-2"><Src r={r} /></td>
              <td className="py-1 text-right">{won(r.unit == null ? null : r.total)}</td>
            </tr>))}</tbody>
        </table></div>
      </Section>
    </div>
  );
}

const Section = ({ title, open, onToggle, children }) => (
  <div className="space-y-2">
    <button type="button" className="text-caption font-medium hover:underline" onClick={onToggle}>{open ? '▾' : '▸'} {title}</button>
    {open && children}
  </div>
);
