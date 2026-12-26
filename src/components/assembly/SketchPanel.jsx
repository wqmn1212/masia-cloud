import React from 'react';
import { ArrowLeft, ArrowRight, Check, FlipVertical2, Loader2, RotateCw, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Num } from '@/components/assembly/ItemPanel';
import { DIMS, GEO, isDim, isRound } from '@/lib/sketch/model';
import { conOptions } from '@/lib/sketch/tools';

const Row = ({ title, children }) => <section className="space-y-2 border-b px-3 py-3"><h3 className="text-caption font-semibold">{title}</h3>{children}</section>;
const chip = (on) => `rounded-md border px-2 py-1.5 text-caption ${on ? 'border-primary bg-primary/10 font-semibold text-primary' : 'hover:bg-secondary'}`;
const Seg = ({ value, options, onChange }) => <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>{options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={chip(value === v)}>{l}</button>)}</div>;
const nameOfEnt = (sk, id) => { const e = sk.ents[id]; return !e ? '' : e.ref ? '기준선' : e.k === 'line' ? '선' : e.k === 'arc' ? '호' : '원'; };
const conText = (sk, c) => (isDim(c) ? `${DIMS[c.k]} ${c.v}` : `${GEO[c.k]}${c.e?.length ? ` (${[...new Set(c.e.map((i) => nameOfEnt(sk, i)))].join('·')})` : ''}`);

/** 따라 그릴 도면 깔기 */
function UnderRow({ drawings, under, sheet, state, onFile, onChange, onTool, tool, onImport, onUpload }) {
  return (
    <Row title="도면 깔고 따라 그리기">
      <select value={under?.file || ''} onChange={(e) => onFile(e.target.value)} aria-label="깔아 둘 도면" className="h-8 w-full rounded-md border bg-background px-2 text-caption">
        <option value="">깔지 않음</option>
        {drawings.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      {!under && <p className="text-micro text-muted-foreground">{drawings.length ? '새 도면이나 손그림 사진은 ' : '이 시제품에 올린 도면이 없습니다. '}<label className="cursor-pointer text-primary">도면 올리기<input type="file" accept=".pdf,.dxf,.dwg,.png,.jpg,.jpeg,.webp" className="sr-only" onChange={(e) => { if (e.target.files[0]) onUpload([e.target.files[0]]); e.target.value = ''; }} /></label></p>}
      {state.loading && <p role="status" className="flex items-center gap-1.5 text-caption text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />도면 여는 중</p>}
      {state.error && <p role="alert" className="text-caption text-destructive">{state.error}</p>}
      {sheet && under && <>
        {sheet.count > 1 && <div className="flex items-center gap-2 text-caption"><Button size="sm" variant="outline" disabled={under.page <= 1} onClick={() => onChange({ page: under.page - 1 })}>앞쪽</Button><span className="flex-1 text-center tabular-nums">{under.page} / {sheet.count}쪽</span><Button size="sm" variant="outline" disabled={under.page >= sheet.count} onClick={() => onChange({ page: under.page + 1 })}>뒤쪽</Button></div>}
        <div className="grid grid-cols-2 gap-1">
          {[['u-scale', '크기 맞추기'], ['u-move', '자리 맞추기'], ['u-level', '기울기 맞추기']].map(([t, l]) => <button key={t} type="button" aria-pressed={tool === t} onClick={() => onTool(t)} className={chip(tool === t)}>{l}</button>)}
          <button type="button" onClick={() => onChange({ rot: ((under.rot + 270) % 360) - 180 })} className={chip(false)}><RotateCw className="mr-1 inline h-3.5 w-3.5" />90°</button>
        </div>
        <label className="flex items-center gap-2 text-micro text-muted-foreground">진하기<input type="range" min={0.1} max={1} step={0.05} value={under.op} onChange={(e) => onChange({ op: Number(e.target.value) })} className="min-w-0 flex-1 accent-primary" /></label>
        <p className="text-micro text-muted-foreground">{sheet.known ? '도면에 적힌 단위로 크기를 맞췄습니다. 다르면 크기 맞추기를 쓰세요.' : '크기 맞추기: 도면에서 치수를 아는 두 점을 누르고 실제 길이를 넣으세요.'}</p>
        {sheet.kind === 'dxf' && <div className="flex gap-1.5"><button type="button" aria-pressed={tool === 'u-take'} onClick={() => onTool('u-take')} className={`${chip(tool === 'u-take')} flex-1`}>끌어서 선 가져오기</button><button type="button" onClick={onImport} className={`${chip(false)} flex-1`}>선 전부 가져오기</button></div>}
        {sheet.skipped?.length > 0 && <p className="text-micro text-warning-text">{sheet.skipped.join(', ')}은 선으로 바꾸지 못해 뺐습니다.</p>}
      </>}
    </Row>
  );
}

// 그리는 동안 오른쪽에 나오는 칸: 그림의 상태·구속·치수, 그다음 두께 단계
export default function SketchPanel({ phase, host, sk, info, regions, open, sel, problem, onOption, onRemove, onAux, onDim, onPickDim, onNext, onBack, onCancel, onDone, under, feat, onFeat, target, canHost, onTarget, name, onName, editing }) {
  if (phase === 'depth') {
    const { ext, op, rep } = feat, set = (e) => onFeat({ ...feat, ext: { ...ext, ...e } }), setRep = (r) => onFeat({ ...feat, rep: { nx: 1, dx: 10, ny: 1, dy: 10, ...rep, ...r } });
    return (
      <div>
        <section className="border-b px-3 py-3"><h2 className="text-body font-semibold">두께 정하기</h2><p className="text-micro text-muted-foreground">화면의 투명한 덩어리가 {op === 'cut' ? '파낼 곳입니다' : '더할 살입니다'}. 왼쪽 단추로 끌면 돌려 볼 수 있습니다.</p></section>
        <Row title="무엇을 할까요"><Seg value={op} options={canHost ? [['add', '살 더하기'], ['cut', '파내기']] : [['add', '새 부품 만들기']]} onChange={(v) => onFeat({ ...feat, op: v, ext: { ...ext, t: v === 'add' && ext.t === 'all' ? 'd' : ext.t, rev: false } })} />
          {op === 'add' && canHost && !editing && <Seg value={target} options={[['host', '이 부품에 붙이기'], ['new', '새 부품으로']]} onChange={onTarget} />}
          {!canHost && host && <p className="text-micro text-muted-foreground">모양을 고칠 수 없는 부품({host.name})이라, 그 면 위에 새 부품으로 만듭니다.</p>}
        </Row>
        <Row title={op === 'cut' ? '깊이' : '두께'}>
          <Seg value={ext.t} options={[['d', '값으로'], ...(op === 'cut' ? [['all', '끝까지']] : []), ['mid', '양쪽으로']]} onChange={(t) => set({ t })} />
          {ext.t !== 'all' && <Num label={op === 'cut' ? '깊이' : '두께'} value={ext.d} min={0.05} onChange={(d) => set({ d: Math.min(2000, Math.max(0.05, d)) })} />}
          {ext.t !== 'mid' && <Button size="sm" variant="outline" className="w-full" onClick={() => set({ rev: !ext.rev })}><FlipVertical2 className="h-4 w-4" />반대쪽으로</Button>}
          <Num label="빼기 구배" unit="도" step={0.5} min={0} max={30} value={ext.deg || 0} onChange={(deg) => set({ deg: Math.min(30, Math.max(0, deg)) })} />
          <p className="text-micro text-muted-foreground">사출은 옆면을 1~2도 기울여야 금형에서 잘 빠집니다. 0 이면 곧은 벽입니다.</p>
        </Row>
        <Row title="같은 모양 반복">
          <div className="flex gap-2"><Num label="가로 개수" unit="" step={1} min={1} max={100} value={rep?.nx || 1} onChange={(nx) => setRep({ nx: Math.max(1, Math.round(nx)) })} /><Num label="가로 간격" value={rep?.dx ?? 10} onChange={(dx) => setRep({ dx })} /></div>
          <div className="flex gap-2"><Num label="세로 개수" unit="" step={1} min={1} max={100} value={rep?.ny || 1} onChange={(ny) => setRep({ ny: Math.max(1, Math.round(ny)) })} /><Num label="세로 간격" value={rep?.dy ?? 10} onChange={(dy) => setRep({ dy })} /></div>
        </Row>
        <Row title="이름"><input value={name} onChange={(e) => onName(e.target.value.slice(0, 40))} aria-label="그린 모양 이름" className="h-8 w-full rounded-md border bg-background px-2 text-caption" /></Row>
        <div className="space-y-1.5 p-3">
          {problem && <p role="alert" className="text-caption text-destructive">{problem}</p>}
          <Button className="w-full" disabled={!!problem} onClick={onDone}><Check className="h-4 w-4" />{editing ? '고친 대로 만들기' : '만들기'}</Button>
          <div className="flex gap-1.5"><Button variant="outline" size="sm" className="flex-1" onClick={onBack}><ArrowLeft className="h-4 w-4" />그림 고치기</Button><Button variant="ghost" size="sm" className="flex-1" onClick={onCancel}>그만두기</Button></div>
        </div>
      </div>
    );
  }
  const opts = conOptions(sk, sel), ents = sel.filter((i) => sk.ents[i]), picked = sk.cons.filter((c) => sel.includes(c.id) || c.e?.some((i) => sel.includes(i)) || c.p?.some((i) => sel.includes(i))), dims = sk.cons.filter(isDim), on = regions.filter((r) => r.on).length, any = Object.values(sk.ents).some((e) => !e.ref);
  return (
    <div>
      <section className="space-y-1 border-b px-3 py-3">
        <h2 className="text-body font-semibold">{editing ? '그림 고치기' : '그리기'}</h2>
        <p className="text-micro text-muted-foreground">{host ? `${host.name}의 면 위` : '새 부품의 바탕 그림'}</p>
        {any && <p className="text-caption" role="status">{info.dof ? <span className="text-primary">아직 정해지지 않은 치수 {info.dof}개. 파란 선은 끌면 움직입니다.</span> : <span className="text-success-text">치수가 모두 정해졌습니다.</span>}</p>}
        {any && <p className="text-caption text-muted-foreground">칠한 칸 {on}개{open.length ? <span className="text-destructive"> · 끊긴 곳 {open.length}</span> : ''}</p>}
        <Button size="sm" className="mt-1 w-full" disabled={!!problem} onClick={onNext}>두께 정하기<ArrowRight className="h-4 w-4" /></Button>
        {any && problem && <p className="text-micro text-destructive">{problem}</p>}
        <Button size="sm" variant="ghost" className="w-full" onClick={onCancel}>그만두기</Button>
      </section>
      {/* 치수만 골랐을 때는 아래 치수 칸에서 고친다. 누르는 순간 칸이 밀리면 단추가 듣지 않는다 */}
      {sel.some((i) => sk.pts[i] || sk.ents[i]) && (
        <Row title={`고른 것 ${sel.length}개`}>
          <div className="flex flex-wrap gap-1">{opts.map((o) => <button key={o.k} type="button" onClick={() => onOption(o)} className={chip(false)}>{o.t}</button>)}</div>
          <div className="flex gap-1.5">
            {ents.length > 0 && <Button size="sm" variant="outline" className="flex-1" onClick={onAux}>{ents.every((i) => sk.ents[i].aux) ? '보조선 풀기' : '보조선으로'}</Button>}
            <Button size="sm" variant="outline" className="flex-1 text-destructive" onClick={() => onRemove(sel)}><Trash2 className="h-4 w-4" />지우기</Button>
          </div>
          {picked.length > 0 && <ul className="space-y-0.5">{picked.slice(0, 14).map((c) => <li key={c.id} className="flex items-center gap-1 text-caption"><span className="min-w-0 flex-1 truncate">{conText(sk, c)}</span><button type="button" aria-label={`${conText(sk, c)} 풀기`} onClick={() => onRemove([c.id])} className="rounded p-1 text-muted-foreground hover:bg-secondary"><X className="h-3.5 w-3.5" /></button></li>)}</ul>}
          {!opts.length && ents.some((i) => isRound(sk.ents[i])) && <p className="text-micro text-muted-foreground">Shift 를 누르고 하나 더 고르면 같은 크기, 접하게 같은 조건을 걸 수 있습니다.</p>}
        </Row>
      )}
      {dims.length > 0 && (
        <Row title={`치수 ${dims.length}개`}>
          <ul className="space-y-1.5">{dims.map((c) => <li key={c.id} className="flex items-end gap-1" onFocus={(e) => e.target.tagName === 'INPUT' && onPickDim(c.id)}>
            <Num label={`${DIMS[c.k]}${c.drv ? ' · 참고' : ''}`} unit={c.k === 'ang' ? '도' : 'mm'} value={c.v} disabled={c.drv} onChange={(v) => onDim(c.id, v)} />
            <button type="button" aria-label={`${DIMS[c.k]} 치수 지우기`} onClick={() => onRemove([c.id])} className="mb-1 rounded p-1 text-muted-foreground hover:bg-secondary"><X className="h-3.5 w-3.5" /></button>
          </li>)}</ul>
        </Row>
      )}
      <UnderRow {...under} />
    </div>
  );
}
