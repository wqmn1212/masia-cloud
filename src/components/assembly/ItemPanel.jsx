import React, { useEffect, useState } from 'react';
import { Check, Copy, CopyPlus, DraftingCompass, Eye, EyeOff, FileText, Lock, LockOpen, Pencil, PencilRuler, RefreshCw, RotateCw, Trash2, Unlink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { STD_PARTS } from '@/lib/cad/stdParts';
import { templateOf } from '@/lib/cad/catalog';
import { BLOCKS, itemColor } from '@/lib/assembly/model';
import { boxCenter, boxSize } from '@/lib/assembly/math';
import { isLocal, SIZE_FROM } from '@/lib/assembly/partData';
import { recipeSize } from '@/lib/cad/partRecipe';
import { ELEC, PART_KINDS } from '../../../base44/shared/datasheet.ts';

const f1 = (v) => (Math.round(v * 100) / 100).toLocaleString('ko-KR');
const FROM = { std: '표준 부품', block: '치수로 만든 부품', step: '올린 STEP', design: '기본 케이스', part: '팀 부품', draw: '그린 부품', group: '묶음' };

/** 숫자 칸: 엔터나 칸을 벗어날 때 반영한다 */
export function Num({ label, value, onChange, unit = 'mm', step = 0.1, min, max, disabled }) {
  const [v, setV] = useState('');
  const shown = Math.round(value * 100) / 100;
  useEffect(() => { setV(String(shown)); }, [shown]);
  const done = () => { const n = Number(v); if (v === '' || !Number.isFinite(n)) { setV(String(shown)); return; } if (n !== shown) onChange(n); };
  return (
    <label className="min-w-0 flex-1 text-micro text-muted-foreground">{label}{unit ? ` (${unit})` : ''}
      <input type="number" value={v} step={step} min={min} max={max} disabled={disabled} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className="mt-0.5 h-8 w-full rounded-md border bg-background px-2 text-caption tabular-nums text-foreground disabled:opacity-60" />
    </label>
  );
}
const Act = ({ icon: Icon, label, title, onClick, danger }) => <button type="button" title={title} onClick={onClick} className={`flex flex-col items-center gap-1 rounded-md border py-1.5 text-micro hover:bg-secondary ${danger ? 'text-destructive' : ''}`}><Icon className="h-4 w-4" />{label}</button>;
const Row = ({ title, children }) => <section className="space-y-1.5 border-b px-3 py-3"><h3 className="text-caption font-semibold">{title}</h3>{children}</section>;

/** 기본 케이스 치수: 바꾸면 케이스를 다시 만들고, 넣어 둔 부품 자리는 그대로 둔다 */
function DesignParams({ design, state, onParam, editable }) {
  const T = templateOf(design), list = T?.params || [];
  const groups = [...new Set(list.map((p) => p.group || '치수'))];
  return (
    <Row title={`케이스 치수 · ${T?.label || '형상'}`}>
      {state?.state === 'error' && <p className="text-caption text-destructive">{state.error}</p>}
      {groups.map((g, gi) => (
        <details key={g} open={gi === 0} className="rounded-md border px-2 py-1.5">
          <summary className="cursor-pointer text-caption text-muted-foreground">{g}</summary>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {list.filter((p) => (p.group || '치수') === g).map((p) => (p.type === 'select' ? (
              <label key={p.key} className="col-span-2 text-micro text-muted-foreground">{p.label}
                <select disabled={!editable} value={String(design.params[p.key] ?? p.def)} onChange={(e) => onParam(p.key, typeof p.def === 'number' ? Number(e.target.value) : e.target.value)} className="mt-0.5 h-8 w-full rounded-md border bg-background px-1.5 text-caption text-foreground">
                  {p.options.map(([v, l]) => <option key={String(v)} value={String(v)}>{l}</option>)}
                </select>
              </label>
            ) : <Num key={p.key} label={p.label} unit={p.unit} step={p.step} min={p.min} max={p.max} disabled={!editable} value={Number(design.params[p.key] ?? p.def)} onChange={(v) => onParam(p.key, v)} />))}
          </div>
        </details>
      ))}
    </Row>
  );
}

/** 데이터시트로 만든 부품: 전기값, 원본 쪽 보기, 값 고치기 */
function SheetInfo({ part, latest, pins, editable, onSheet, onEdit, onSwap }) {
  const unsure = part.elec.filter((e) => !e.ok).length;
  return (
    <Row title={`데이터시트 값${unsure ? ` · 확인 필요 ${unsure}` : ''}`}>
      {latest && (
        <div className="rounded-md bg-warning/10 px-2.5 py-2 text-caption">부품함에서 값이 바뀌었습니다. 이 조립은 넣을 때의 값을 쓰고 있습니다.
          {editable && <Button size="sm" variant="outline" className="mt-1.5 w-full" onClick={onSwap}><RefreshCw className="h-4 w-4" />새 값으로 바꾸기</Button>}
        </div>
      )}
      {part.elec.length ? <dl className="space-y-1">{part.elec.map((e) => { const d = ELEC.find((x) => x.key === e.key); return <div key={e.key} className="flex items-baseline gap-2 text-caption"><dt className="min-w-0 flex-1 text-muted-foreground">{d.label}{e.cond ? <span className="block truncate text-micro">{e.cond}</span> : null}</dt><dd className="shrink-0 text-right tabular-nums">{f1(e.v)} {d.unit}{!e.ok && <span className="block text-micro text-warning-text">확인 필요</span>}</dd></div>; })}</dl> : <p className="text-caption text-muted-foreground">적어 둔 전기값이 없습니다.</p>}
      {pins && <p className="text-micro text-muted-foreground">핀은 붙은 부품에 꽂힌 것으로 보고, 둘 사이 겹침은 본체로만 봅니다.</p>}
      <div className="flex gap-1.5 pt-1">
        {part.source && <Button size="sm" variant="outline" className="min-w-0 flex-1 px-2" onClick={onSheet}><FileText className="h-4 w-4" />원본 {part.source.page ? `${part.source.page}쪽` : ''}</Button>}
        {editable && onEdit && <Button size="sm" variant="outline" className="min-w-0 flex-1 px-2" onClick={onEdit}><Pencil className="h-4 w-4" />값 고치기</Button>}
      </div>
    </Row>
  );
}

/** 면 위에 그려 더하거나 파낸 것들 */
function Feats({ item, feats, info, editable, onDraw, onEdit, onOff, onDrop }) {
  const text = (f) => { const { t, d, deg } = f.ext, r = f.rep ? f.rep.nx * f.rep.ny : 1; return [t === 'all' ? '끝까지 뚫음' : `${f1(d)} mm ${f.op === 'cut' ? '파냄' : '더함'}${t === 'mid' ? ' (양쪽)' : ''}`, deg ? `구배 ${f1(deg)}°` : '', r > 1 ? `${r}개` : ''].filter(Boolean).join(' · '); };
  return (
    <Row title={`그린 모양${feats.length ? ` ${feats.length}` : ''}`}>
      {info?.state === 'loading' && <p role="status" className="text-caption text-muted-foreground">모양 다시 만드는 중</p>}
      {info?.state === 'error' && <p role="alert" className="text-caption text-destructive">{info.error}</p>}
      <ul className="space-y-1.5">
        {feats.map((f) => {
          const m = info?.info?.[f.id];
          return (
            <li key={f.id} className={`rounded-md border px-2 py-1.5 ${f.off ? 'opacity-60' : ''}`}>
              <p className="truncate text-caption font-medium">{f.name}{f.off ? ' (꺼 둠)' : ''}</p>
              <p className="text-micro tabular-nums text-muted-foreground">{text(f)}</p>
              {!f.off && (m?.error || m?.note) && <p className={`text-micro ${m.error ? 'text-destructive' : 'text-warning-text'}`}>{m.error || m.note}</p>}
              {editable && <div className="mt-1 flex gap-2 text-micro">{[['두께', () => onEdit(f, 'depth')], ['그림', () => onEdit(f, 'draw')], [f.off ? '켜기' : '끄기', () => onOff(f)], ['지우기', () => onDrop(f)]].map(([l, fn]) => <button key={l} type="button" aria-label={`${f.name} ${l}`} onClick={fn} className={`rounded px-1 py-0.5 hover:bg-secondary ${l === '지우기' ? 'text-destructive' : 'text-primary'}`}>{l}</button>)}</div>}
            </li>
          );
        })}
      </ul>
      {editable && <Button size="sm" variant="outline" className="w-full" onClick={onDraw}><PencilRuler className="h-4 w-4" />면에 그리기</Button>}
      {item.src.kind === 'step' && <p className="text-micro text-muted-foreground">올린 STEP 원본은 그대로 두고, 바꾼 내용만 이 조립안에 저장합니다.</p>}
    </Row>
  );
}

// 고른 부품의 크기·자리·붙은 곳
export default function ItemPanel({ item, part, latest, pins, onSheet, onEditPart, onSwapPart, parentItem, box, childCount, design, designState, holes, editable, onName, onCenter, onSpin, onSize, onColor, onFlag, onCopy, onRemove, onDetach, onFill, onParam, feats = [], featInfo, onDrawFace, onFeat, onFeatOff, onFeatDrop, onPrint, onPartSize, onKeepPart, keeping }) {
  const [name, setName] = useState(item.name);
  useEffect(() => { setName(item.name); }, [item.id, item.name]);
  const c = box && boxCenter(box), s = box && boxSize(box), std = item.src.kind === 'std' ? STD_PARTS[item.src.std] : null, locked = item.locked || !editable, own = isLocal(item.src) && !!part, from = SIZE_FROM[part?.from];
  return (
    <div>
      <section className="space-y-2 border-b px-3 py-3">
        <div className="flex items-center gap-2">
          {item.src.kind !== 'group' && <input type="color" value={itemColor(item)} disabled={!editable} onChange={(e) => onColor(e.target.value)} aria-label="색" className="h-7 w-7 shrink-0 cursor-pointer rounded border bg-transparent p-0.5" />}
          <input value={name} disabled={!editable} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim() && name !== item.name) onName(name.trim()); else setName(item.name); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} aria-label="부품 이름" className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 text-body font-semibold hover:border-border focus:border-border" />
        </div>
        <p className="text-micro text-muted-foreground">{own ? '부품표·채팅으로 넣은 부품' : FROM[item.src.kind]}{part ? [PART_KINDS[part.recipe.kind].label, part.maker, part.part_no].filter(Boolean).map((t) => ` · ${t}`).join('') : ''}{std ? ` · ${std.dims} · ${std.material}` : ''}{childCount ? ` · 붙은 부품 ${childCount}개` : ''}</p>
        <div className="grid grid-cols-5 gap-1">
          <Act icon={item.hidden ? Eye : EyeOff} label={item.hidden ? '보이기' : '숨기기'} onClick={() => onFlag({ hidden: !item.hidden, ghost: false })} />
          {editable && <Act icon={item.locked ? LockOpen : Lock} label={item.locked ? '풀기' : '고정'} title="고정하면 마우스로 움직이지 않습니다" onClick={() => onFlag({ locked: !item.locked })} />}
          {editable && <Act icon={Copy} label="복사" title="복사 (Ctrl+D)" onClick={onCopy} />}
          {editable && onPrint && <Act icon={DraftingCompass} label="도면" title="이 부품 도면 만들기" onClick={onPrint} />}
          {editable && <Act icon={Trash2} label="빼기" title="빼기 (Delete)" onClick={onRemove} danger />}
        </div>
      </section>
      {!!holes && editable && (
        <section className="border-b px-3 py-3"><Button size="sm" className="w-full" onClick={onFill}><CopyPlus className="h-4 w-4" />같은 구멍 {holes}곳에도 넣기</Button><p className="mt-1 text-micro text-muted-foreground">같은 부품에 있는 같은 크기, 같은 높이의 빈 구멍입니다.</p></section>
      )}
      {s && (
        <Row title="크기">
          {item.src.kind === 'block' ? (
            <div className="flex gap-2">
              <Num label={item.src.shape === 'cyl' ? '지름' : '가로'} value={item.src.size[0]} min={0.2} disabled={locked} onChange={(v) => onSize([v, item.src.shape === 'cyl' ? v : item.src.size[1], item.src.size[2]])} />
              {item.src.shape !== 'cyl' && <Num label="세로" value={item.src.size[1]} min={0.2} disabled={locked} onChange={(v) => onSize([item.src.size[0], v, item.src.size[2]])} />}
              <Num label={item.src.shape === 'board' ? '두께' : '높이'} value={item.src.size[2]} min={0.2} disabled={locked} onChange={(v) => onSize([item.src.size[0], item.src.size[1], v])} />
            </div>
          ) : own ? <>
            <div className="flex gap-2">
              {part.recipe.shape === 'cyl' ? <Num label="지름" value={part.recipe.dims.d} min={0.1} disabled={!editable} onChange={(v) => onPartSize({ x: v })} /> : <><Num label="가로" value={part.recipe.dims.l} min={0.1} disabled={!editable} onChange={(v) => onPartSize({ x: v })} /><Num label="세로" value={part.recipe.dims.w} min={0.1} disabled={!editable} onChange={(v) => onPartSize({ y: v })} /></>}
              <Num label={part.recipe.shape === 'board' ? '두께' : '높이'} value={part.recipe.dims.h} min={0.1} disabled={!editable} onChange={(v) => onPartSize({ z: v })} />
            </div>
            <p className={`text-micro ${from?.rough ? 'text-warning-text' : 'text-muted-foreground'}`}>{from ? `${from.ko}입니다${from.rough ? '. 실제 부품과 같은지 확인하고 다르면 고쳐 주세요' : ''}.` : '직접 적은 크기입니다.'} 고치면 같은 부품이 모두 바뀝니다.</p>
            {editable && <Button size="sm" variant="outline" className="w-full" disabled={keeping} onClick={onKeepPart}><Check className="h-4 w-4" />크기 맞음, 부품함에 저장</Button>}
          </> : part ? <><p className="text-body tabular-nums">{recipeSize(part.recipe).map(f1).join(' × ')} mm</p><p className="text-micro text-muted-foreground">{part.source ? '데이터시트의 겉 크기입니다' : '부품함에 저장한 크기입니다'}{pins ? '. 핀은 뺐습니다' : ''}.</p></>
            : <p className="text-body tabular-nums">{s.map(f1).join(' × ')} mm</p>}
          {item.src.kind === 'block' && <p className="text-micro text-muted-foreground">{BLOCKS[item.src.shape].label} · 바꾸면 바로 다시 그리고 겹침을 다시 봅니다.</p>}
        </Row>
      )}
      {onDrawFace && (editable || feats.length > 0) && <Feats item={item} feats={feats} info={featInfo} editable={editable} onDraw={onDrawFace} onEdit={onFeat} onOff={onFeatOff} onDrop={onFeatDrop} />}
      {part && (part.elec.length > 0 || part.source || latest || onEditPart) && <SheetInfo part={part} latest={latest} pins={pins} editable={editable} onSheet={onSheet} onEdit={onEditPart} onSwap={onSwapPart} />}
      {c && (
        <Row title="자리 (부품 가운데)">
          <div className="flex gap-2">{['X', 'Y', 'Z'].map((a, k) => <Num key={a} label={a} value={c[k]} disabled={locked} onChange={(v) => onCenter(k, v - c[k])} />)}</div>
          <p className="pt-1 text-micro text-muted-foreground">90° 돌리기</p>
          <div className="flex gap-1.5">
            {[['X', [1, 0, 0]], ['Y', [0, 1, 0]], ['Z', [0, 0, 1]]].map(([l, ax]) => <Button key={l} size="sm" variant="outline" className="min-w-0 flex-1 px-1" disabled={locked} onClick={() => onSpin(ax)}><RotateCw className="h-3.5 w-3.5" />{l}</Button>)}
          </div>
        </Row>
      )}
      <Row title="붙은 곳">
        {parentItem ? (
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 text-caption"><span className="font-medium">{parentItem.name}</span><span className="block text-micro text-muted-foreground">{parentItem.src.kind === 'group' ? '이 묶음에 들어 있습니다.' : '이 부품을 옮기면 같이 움직입니다.'}</span></p>
            {editable && parentItem.src.kind !== 'group' && <Button size="sm" variant="ghost" onClick={onDetach}><Unlink className="h-4 w-4" />떼기</Button>}
          </div>
        ) : <p className="text-caption text-muted-foreground">어디에도 붙어 있지 않습니다.</p>}
      </Row>
      {design && <DesignParams design={design} state={designState} onParam={onParam} editable={editable} />}
    </div>
  );
}
