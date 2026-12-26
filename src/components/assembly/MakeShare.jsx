import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import ClientView from '@/components/assembly/ClientView';
import { boxCls } from '@/components/assembly/MakeMold';
import { buildView } from '@/lib/assembly/clientView';
import { shareLink } from '@/lib/devkit/meetingShare';
import { errorText } from '@/lib/prototypeApi';
import { uploadPrivate } from '@/lib/storedFile';

const call = async (body) => { const { data } = await base44.functions.invoke('protoShare', body); if (data?.error) throw new Error(data.error); return data; };
const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const invite = ({ title, link, pin, expires_at }) => `[${title}] 제품 3D 보기 링크입니다. 휴대폰에서도 돌려 보실 수 있습니다.\n${link}\nPIN ${pin}\n(${String(expires_at || '').slice(0, 10)} 까지 열립니다)`;
const STATE = { ACTIVE: '열림', EXPIRED: '기한 지남', REVOKED: '닫음' };
const Tick = ({ label, sub, on, onChange, disabled }) => <label className={`flex items-start gap-2 text-caption ${disabled ? 'opacity-50' : ''}`}><input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" /><span>{label}{sub && <span className="block text-micro text-muted-foreground">{sub}</span>}</span></label>;

// 고객 보기: 고객에게 보일 것만 담은 3D 파일을 만들어 링크와 PIN 으로 준다. 왼쪽 미리 보기가 고객이 볼 화면 그대로다
export default function MakeShare({ asm, store, project, plan, busy, setBusy }) {
  const qc = useQueryClient(), can = plan.src?.ok && plan.outs.some((o) => o.ready), lids = asm.run?.moves?.length || 0;
  const [opt, setOpt] = useState({ title: project.title, note: '', deep: false, live: !!can, moves: true, plain: false }), [days, setDays] = useState(14);
  const [view, setView] = useState(null), [error, setError] = useState(''), [made, setMade] = useState(null), alive = useRef(true);
  const set = (patch) => { setOpt((o) => ({ ...o, ...patch })); setMade(null); };
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    setView(null); setError('');
    const t = setTimeout(() => { try { setView(buildView(asm, store.of, plan, { ...opt, live: opt.live && can, date: today() })); } catch (e) { console.error('buildView', e); setError(errorText(e)); } }, 350);
    return () => clearTimeout(t);
  }, [asm, store, plan, opt, can]);
  const key = ['view-shares', project.id], { data: shares = [], isLoading } = useQuery({ queryKey: key, queryFn: async () => (await call({ action: 'list', project_id: project.id, kind: 'view3d' })).shares || [] });
  const create = async () => {
    setBusy('고객 보기 링크 만드는 중');
    try {
      const uri = await uploadPrivate(new File([view.bytes], 'view.agv', { type: 'application/octet-stream' }));
      const r = await call({ action: 'create', project_id: project.id, days, view: { uri } });
      if (alive.current) setMade({ title: view.head.title, link: shareLink(window.location.origin, r.token), pin: r.pin, expires_at: r.expires_at });
      qc.invalidateQueries({ queryKey: key });
    } catch (e) { toast({ title: '링크를 만들지 못했습니다', description: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };
  const close = async (s) => { if (!window.confirm(`“${s.title}” 링크를 닫을까요? 고객이 더는 열 수 없습니다.`)) return; try { await call({ action: 'revoke', id: s.id }); qc.invalidateQueries({ queryKey: key }); } catch (e) { toast({ title: '닫지 못했습니다', description: errorText(e), variant: 'destructive' }); } };
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast({ title: '복사했습니다' }); } catch { toast({ title: '복사하지 못했습니다', variant: 'destructive' }); } };
  const head = view?.head, quiet = opt.live && can && head && !head.acts.length && !head.always.length;
  return (
    <div className="flex h-full min-h-0">
      <section className="relative flex min-w-0 flex-1 flex-col" aria-label="고객이 볼 화면">
        <p className="shrink-0 border-b bg-card px-3 py-2 text-caption text-muted-foreground">고객이 볼 화면입니다. 돌려 보고 버튼도 눌러 보세요.</p>
        {view ? <ClientView bytes={view.bytes} className="flex-1" /> : <p role={error ? 'alert' : 'status'} className="flex flex-1 items-center justify-center gap-2 p-8 text-center text-body text-muted-foreground">{error || <><Loader2 className="h-4 w-4 animate-spin" />보기용 파일 만드는 중</>}</p>}
      </section>
      <aside className="w-[340px] shrink-0 space-y-4 overflow-y-auto border-l bg-card p-3" aria-label="링크 만들기">
        <div className="space-y-2">
          <label className="block text-micro text-muted-foreground">제목<input value={opt.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} className={boxCls} /></label>
          <label className="block text-micro text-muted-foreground">고객에게 한마디 (선택)<textarea value={opt.note} maxLength={500} rows={2} onChange={(e) => set({ note: e.target.value })} placeholder="예: 버튼을 눌러 밝기를 확인해 주세요" className="w-full rounded-md border bg-background px-2 py-1.5 text-caption text-foreground" /></label>
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-caption font-semibold">어디까지 보여 줄까요?</legend>
          <div className="grid grid-cols-2 gap-1.5">{[[false, '겉모습만'], [true, '속까지']].map(([v, l]) => <button key={l} type="button" aria-pressed={opt.deep === v} onClick={() => set({ deep: v })} className={`rounded-md border py-2 text-caption ${opt.deep === v ? 'border-primary bg-primary/10 font-semibold text-primary' : 'hover:bg-secondary'}`}>{l}</button>)}</div>
          <p className="text-micro text-muted-foreground">{opt.deep ? '속 부품까지 담고, 고객이 잘라 보거나 펼쳐 볼 수 있습니다.' : lids > 0 && opt.moves ? '밖에서 보이는 부품과 뚜껑을 열면 보이는 부품만 담습니다. 나머지는 파일에 들어가지 않습니다.' : '밖에서 보이는 부품만 담습니다. 속 부품은 파일에 들어가지 않습니다.'}</p>
          <Tick label="버튼 눌러 켜 보기" sub={can ? '' : '작동에서 전원과 부품을 정하면 쓸 수 있습니다'} on={opt.live && can} disabled={!can} onChange={(live) => set({ live })} />
          {lids > 0 && <Tick label="뚜껑 여닫기" on={opt.moves} onChange={(moves) => set({ moves })} />}
          <Tick label="부품 이름 빼기" on={opt.plain} onChange={(plain) => set({ plain })} />
          {quiet && <p role="status" className="rounded-lg bg-warning/10 px-2.5 py-2 text-caption">켜지는 부품이 밖에서 보이지 않아 버튼이 나오지 않습니다. 속까지로 바꾸면 나옵니다.</p>}
        </fieldset>
        <div className="space-y-2 border-t pt-3">
          <label className="block text-micro text-muted-foreground">열어 둘 기간<select value={days} onChange={(e) => { setDays(Number(e.target.value)); setMade(null); }} className={boxCls}>{[7, 14, 30].map((d) => <option key={d} value={d}>{d}일</option>)}</select></label>
          <Button className="w-full" disabled={!view || !!busy || !opt.title.trim()} onClick={create}><Link2 className="h-4 w-4" />링크 만들기</Button>
          {view && <p className="text-micro text-muted-foreground">부품 {head.items.length}개, {(view.bytes.length / 1048576).toFixed(1)} MB. 단가, 제조사, 부품 번호, 전기값, 원본 STEP 은 담지 않습니다.{view.off.length ? ` 모양을 열지 못한 ${view.off.length}개는 빠졌습니다.` : ''}</p>}
          {made && (
            <div role="status" className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-caption">
              <p className="font-semibold">링크를 만들었습니다</p>
              <p className="break-all">{made.link}</p><p className="tabular-nums">PIN {made.pin}</p>
              <Button size="sm" variant="outline" className="w-full" onClick={() => copy(invite(made))}><Copy className="h-4 w-4" />보낼 문구 복사</Button>
              <p className="text-micro text-muted-foreground">PIN 은 지금만 볼 수 있습니다. 보내기 전에 복사해 두세요.</p>
            </div>
          )}
        </div>
        <div className="border-t pt-3">
          <h3 className="text-caption font-semibold">만든 링크</h3>
          {isLoading ? <Loader2 className="mt-2 h-4 w-4 animate-spin text-muted-foreground" /> : !shares.length ? <p className="mt-1 text-micro text-muted-foreground">아직 없습니다.</p> : (
            <ul className="mt-1 divide-y">{shares.map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-2 text-caption">
                <span className="min-w-0 flex-1"><span className="block truncate">{s.title}</span><span className="block text-micro text-muted-foreground">{s.deep ? '속까지' : '겉모습만'} · {STATE[s.status]}{s.status === 'ACTIVE' ? ` (${String(s.expires_at).slice(0, 10)} 까지)` : ''} · {s.last_opened_at ? `${String(s.last_opened_at).slice(0, 10)} 에 열어 봄` : '아직 열지 않음'}</span></span>
                {s.status === 'ACTIVE' && <button type="button" onClick={() => close(s)} className="shrink-0 text-destructive">닫기</button>}
              </li>
            ))}</ul>
          )}
        </div>
      </aside>
    </div>
  );
}
