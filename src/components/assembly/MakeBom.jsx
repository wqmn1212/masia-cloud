import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Download, FileArchive, FileSpreadsheet, Lock } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import { boxCls } from '@/components/assembly/MakeMold';
import QuotationTab from '@/components/taskcard/QuotationTab';
import { AS, FINISH, FIT_KRW, PACK_KRW, bomParts, costOf, quoteDraft, usedRows, withMake, withRow } from '@/lib/assembly/make';
import { bookMap, SOURCE_LABEL } from '@/lib/devkit/partPricing';
import { MATERIAL_OPTIONS } from '@/lib/materialGuess';
import { bomFile } from '@/lib/protoSave';
import { errorText, usePriceBook } from '@/lib/prototypeApi';

const won = (v) => `${Math.round(v).toLocaleString('ko-KR')}원`, yuan = (v) => `¥${Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}`;
const save2 = (file) => { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

/** 숫자 칸: 다 적고 나가거나 엔터를 누를 때 반영한다 */
function Num({ label, value, onDone, hint = '' }) {
  const shown = value == null ? '' : String(value), [v, setV] = useState(shown);
  useEffect(() => { setV(shown); }, [shown]);
  const done = () => { if (v === shown) return; const n = Number(v); if (v === '') onDone(null); else if (Number.isFinite(n) && n >= 0) onDone(n); else setV(shown); };
  return <input type="number" inputMode="decimal" min={0} step="any" aria-label={label} value={v} placeholder={hint} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={`${boxCls} text-right tabular-nums`} />;
}
const Line = ({ label, sub, value, strong }) => <div className={`flex items-baseline justify-between gap-3 ${strong ? 'border-t pt-2 text-label font-semibold' : 'text-caption'}`}><span>{label}{sub && <span className="ml-1 text-micro font-normal text-muted-foreground">{sub}</span>}</span><span className="tabular-nums">{value}</span></div>;

// 부품표와 견적: 부품마다 만드는 방법, 재질, 단가를 정하고 원가를 어림한다. 직원만 보는 화면이고, 합계는 저장하지 않는다
export default function MakeBom({ asm, title, project, user, card, apply, rows, molds, make, setBusy, busy, keepFile }) {
  const qc = useQueryClient(), qty = make.qty ?? 1000, [quote, setQuote] = useState(null), [saved, setSaved] = useState(false);
  const allowed = ['master', 'service'].includes(user?.account_tier), parts = useMemo(() => bomParts(rows), [rows]), sig = JSON.stringify(parts);
  const { data: bookRows } = usePriceBook(), book = useMemo(() => bookMap(bookRows), [bookRows]);
  const { data: rate } = useQuery({ queryKey: ['latest-exchange-rate'], queryFn: async () => (await base44.entities.ExchangeRate.list('-rate_date', 1))[0] || {} });
  // 사출 원가는 서버가 팀 원가 기준으로 계산한다. 권한이 없으면 아무 값도 오지 않는다
  const est = useQuery({
    queryKey: ['studio-cost', sig, qty], enabled: allowed && molds.length > 0, staleTime: 5 * 60_000, retry: 1, placeholderData: (p) => p,
    queryFn: async () => { try { return (await base44.functions.invoke('estimateInjectionCost', { parts, order_qty: qty })).data; } catch (e) { if (e?.response?.status === 403) return { denied: true }; throw e; } },
  });
  const denied = !allowed || !!est.data?.denied, fx = Number(rate?.cny_krw) || 0, cost = useMemo(() => costOf(rows, { est: est.data?.result || null, book, fx, make, qty }), [rows, est.data, book, fx, make, qty]);
  useEffect(() => { setSaved(false); }, [sig]);
  const setRow = (r, patch) => apply((a) => withRow(a, r.base, patch)), setMake = (patch) => apply((a) => withMake(a, patch));
  const file = () => bomFile(parts, `${project.title}_${title}`);
  const work = async (label, fn) => { setBusy(label); try { await fn(); } catch (e) { toast({ title: '마치지 못했습니다', description: errorText(e), variant: 'destructive' }); } setBusy(''); };
  const store = () => work('자료함에 저장하는 중', async () => { await keepFile(file(), 'BOM_FILE', '통합 설계실 부품표'); toast({ title: '시제품 자료함에 저장했습니다' }); });
  const toCard = () => work('업무 카드에 저장하는 중', async () => {
    const set = `studio-${Date.now().toString(36)}`, name = `통합 설계실 · ${title}`;
    await base44.entities.BomItem.bulkCreate(parts.map(({ slide_count: _, ...p }) => ({ tenant_id: user?.tenant_id || project.tenant_id, card_id: project.card_id, project_id: project.id, bom_set_id: set, source_file_name: name, ...p })));
    await Promise.all([qc.invalidateQueries({ queryKey: ['bom-items', project.card_id] }), qc.invalidateQueries({ queryKey: ['proto-step-bom', project.id] })]);
    setSaved(true); toast({ title: '업무 카드 부품표 탭에 저장했습니다', description: '저장할 때마다 새 묶음으로 쌓이고, 앞서 저장한 것은 그대로 있습니다.' });
  });
  const openQuote = () => { const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10); setQuote({ ...quoteDraft({ title: project.title, rows, cost, qty, day }), rates: rate?.usd_krw && rate?.usd_cny ? { exchange_rate_date: day, exchange_rate_usd: rate.usd_krw, exchange_rate_usd_cny: rate.usd_cny } : null }); };
  const buyOf = (r) => cost.buys.find((b) => b.key === r.key), shotOf = (r) => cost.shot.find((s) => s.key === r.key), noMat = molds.filter((r) => !r.matOk).length;
  const why = !project.card_id ? '이 시제품에 업무 카드를 먼저 연결해 주세요' : !allowed ? '원가 권한이 있는 사람만 쓸 수 있습니다' : '';
  return (
    <div className="flex h-full min-h-0">
      <section className="min-w-0 flex-1 overflow-auto p-3" aria-label="부품표">
        <table className="w-full min-w-[820px] text-caption">
          <thead className="sticky top-0 z-10 bg-background"><tr className="border-b text-left text-micro text-muted-foreground">{['부품', '개수', '만드는 방법', '재질', '후처리', '한 금형에', '단가', '1대분'].map((h, i) => <th key={h} className={`whitespace-nowrap px-2 py-2 font-medium ${i === 1 || i > 5 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => {
              const b = buyOf(r), s = shotOf(r), off = r.as === 'skip', shaped = r.as === 'mold' || r.as === 'metal';
              return (
                <tr key={r.key} className={`border-b align-top ${off ? 'opacity-50' : ''}`}>
                  <td className="max-w-[220px] px-2 py-2"><span className="block truncate font-medium">{r.name}</span><span className="block truncate text-micro text-muted-foreground">{r.size.join(' × ')} mm{r.weight ? ` · ${r.weight} g` : ''}{r.partNo ? ` · ${r.partNo}` : ''}</span></td>
                  <td className="px-2 py-3 text-right tabular-nums">{r.qty}</td>
                  <td className="px-2 py-1.5"><select value={r.as} onChange={(e) => setRow(r, { as: e.target.value })} aria-label={`${r.name} 만드는 방법`} className={`${boxCls} max-w-[112px]`}>{Object.entries(AS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>{!r.sure && <span className="block text-micro text-warning-text">{r.guess.why} <button type="button" onClick={() => setRow(r, { as: r.as })} className="text-primary">맞음</button></span>}</td>
                  <td className="px-2 py-1.5">{r.as === 'mold' ? <><select value={r.mat} onChange={(e) => setRow(r, { mat: e.target.value })} aria-label={`${r.name} 재질`} className={`${boxCls} max-w-[96px]`}>{MATERIAL_OPTIONS.map((m) => <option key={m.material} value={m.material}>{m.material}</option>)}</select>{!r.matOk && <span className="block text-micro text-warning-text">짐작 <button type="button" onClick={() => setRow(r, { mat: r.mat })} className="text-primary">맞음</button></span>}</> : <span className="block py-1.5 text-muted-foreground">-</span>}</td>
                  <td className="px-2 py-1.5">{shaped ? <select value={r.fin} onChange={(e) => setRow(r, { fin: e.target.value })} aria-label={`${r.name} 후처리`} className={`${boxCls} max-w-[80px]`}>{Object.entries(FINISH).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select> : <span className="block py-1.5 text-muted-foreground">-</span>}</td>
                  <td className="px-2 py-1.5">{r.as === 'mold' ? <select value={r.cav} onChange={(e) => setRow(r, { cav: Number(e.target.value) })} aria-label={`${r.name} 한 금형에서 나오는 개수`} className={`${boxCls} max-w-[80px]`}>{[...new Set([1, 2, 4, 8, 16, 32, r.cav])].sort((x, y) => x - y).map((n) => <option key={n} value={n}>{n}개</option>)}</select> : <span className="block py-1.5 text-muted-foreground">-</span>}</td>
                  <td className="px-2 py-1.5 text-right">{off ? '-' : r.as === 'mold' ? <span className="block py-1.5 tabular-nums">{s?.unit != null ? yuan(s.unit) : denied ? '권한 필요' : est.isError ? '계산 못 함' : '계산 중'}</span> : <><div className="ml-auto w-24"><Num label={`${r.name} 단가(원)`} value={r.unit} hint={b?.unit ? String(b.unit) : '원'} onDone={(v) => setRow(r, { unit: v })} /></div><span className={`block text-micro ${b?.unit == null ? 'text-warning-text' : 'text-muted-foreground'}`}>{b?.unit == null ? '단가 없음' : r.unit ? '직접 넣음' : SOURCE_LABEL[b.source]}</span></>}</td>
                  <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums">{off ? '-' : r.as === 'mold' ? (s?.unit != null ? (fx ? won(s.unit * r.qty * fx) : yuan(s.unit * r.qty)) : '-') : b?.unit != null ? won(b.total) : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-micro text-muted-foreground">모양이 같은 부품은 한 줄로 묶습니다. 조립에서 숨긴 부품은 넣지 않습니다.</p>
      </section>
      <aside className="w-[320px] shrink-0 space-y-4 overflow-y-auto border-l bg-card p-3" aria-label="원가와 저장">
        <div className="grid grid-cols-3 gap-2">
          <label className="text-micro text-muted-foreground">주문 수량<Num label="주문 수량" value={qty} onDone={(v) => setMake({ qty: v || null })} /></label>
          <label className="text-micro text-muted-foreground">조립비 (원)<Num label="조립비" value={make.fit ?? FIT_KRW} onDone={(v) => setMake({ fit: v })} /></label>
          <label className="text-micro text-muted-foreground">포장비 (원)<Num label="포장비" value={make.pack ?? PACK_KRW} onDone={(v) => setMake({ pack: v })} /></label>
        </div>
        {molds.length > 0 && denied ? <p className="flex items-start gap-2 rounded-lg border p-3 text-caption text-muted-foreground"><Lock className="mt-0.5 h-4 w-4 shrink-0" />사출 원가와 합계는 원가 권한이 있는 사람만 봅니다.</p> : (
          <div className="space-y-1.5 rounded-lg border p-3">
            {molds.length > 0 && <Line label="사출 부품" sub={yuan(cost.cny)} value={est.isError ? '계산 못 함' : !est.data ? '계산 중' : fx ? won(cost.cny * fx) : '환율 없음'} />}
            <Line label="구매·가공 부품" value={won(cost.buys.reduce((n, b) => n + b.total, 0))} />
            <Line label="조립·포장" value={won(cost.fit + cost.pack)} />
            <Line strong label="1대 원가" value={cost.each != null ? won(cost.each) : '-'} />
            {molds.length > 0 && <Line label="금형비" sub={cost.known ? yuan(cost.moldCny) : ''} value={cost.mold != null ? won(cost.mold) : '-'} />}
            {est.isError && <p className="text-micro text-destructive">{errorText(est.error)} <button type="button" onClick={() => est.refetch()} className="text-primary">다시 계산</button></p>}
            {cost.by.length > 0 && (
              <table className="mt-2 w-full text-micro">
                <thead><tr className="border-b text-muted-foreground"><th className="py-1 text-left font-normal">수량</th><th className="py-1 text-right font-normal">금형 나눈 값</th><th className="py-1 text-right font-normal">더한 1대 원가</th></tr></thead>
                <tbody>{cost.by.map((b) => <tr key={b.qty} className={b.qty === qty ? 'font-semibold' : ''}><td className="py-1">{b.qty.toLocaleString('ko-KR')}대</td><td className="py-1 text-right tabular-nums">{won(b.tool)}</td><td className="py-1 text-right tabular-nums">{won(b.total)}</td></tr>)}</tbody>
              </table>
            )}
          </div>
        )}
        {(cost.unpriced.length > 0 || noMat > 0) && <div role="status" className="space-y-1 rounded-lg bg-warning/10 px-3 py-2 text-caption">{cost.unpriced.length > 0 && <p>단가가 없는 부품 {cost.unpriced.length}종은 0원으로 들어갔습니다: {cost.unpriced.slice(0, 3).join(', ')}{cost.unpriced.length > 3 ? ' 외' : ''}</p>}{noMat > 0 && <p>재질을 확인하지 않은 사출 부품이 {noMat}종 있습니다.</p>}</div>}
        <p className="text-micro text-muted-foreground">팀 원가 기준과 단가표로 어림한 값입니다{fx ? ` (1위안 ${fx}원, ${rate.rate_date})` : ''}. 물류비, 인증비, 마진은 들어 있지 않습니다. 고객에게는 보이지 않습니다.</p>
        <div className="space-y-2 border-t pt-3">
          <Button className="w-full" disabled={!!why || !cost.known || !!busy || !usedRows(rows).length} onClick={openQuote}><FileSpreadsheet className="h-4 w-4" />견적 초안 만들기</Button>
          <Button variant="outline" className="w-full" disabled={!!why || !!busy || saved} onClick={toCard}><ClipboardList className="h-4 w-4" />{saved ? '업무 카드에 저장했습니다' : '업무 카드에 부품표 저장'}</Button>
          {why ? <p className="text-micro text-muted-foreground">{why}{!project.card_id && <> <Link to={`/prototypes/${project.id}/develop`} className="text-primary">개발 화면에서 연결</Link></>}</p> : card && <p className="truncate text-micro text-muted-foreground">연결된 카드: {card.title}</p>}
          <div className="grid grid-cols-2 gap-2"><Button size="sm" variant="outline" disabled={!!busy || !parts.length} onClick={() => save2(file())}><Download className="h-4 w-4" />엑셀</Button><Button size="sm" variant="outline" disabled={!!busy || !parts.length} onClick={store}><FileArchive className="h-4 w-4" />자료함에 저장</Button></div>
        </div>
      </aside>
      <Dialog open={!!quote} onOpenChange={(o) => !o && setQuote(null)}>
        <DialogContent className="max-h-[92dvh] max-w-5xl overflow-y-auto">
          <DialogHeader><DialogTitle>견적 초안</DialogTitle><DialogDescription>어림한 원가를 채웠습니다. 단가, 환율, 마진을 확인하고 저장하세요. 저장해도 공개하기 전에는 고객에게 보이지 않습니다.</DialogDescription></DialogHeader>
          {quote && (card ? <QuotationTab card={card} user={user} autoOpen initialDraft={quote} /> : <p className="py-8 text-center text-caption text-muted-foreground">업무 카드를 불러오는 중입니다.</p>)}
        </DialogContent>
      </Dialog>
    </div>
  );
}
