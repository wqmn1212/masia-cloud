import React from 'react';
import { AlignCenterHorizontal, AlignCenterVertical, Copy, Eye, EyeOff, FlipHorizontal2, FlipVertical2, Maximize2, Minimize2, Plus, Redo2, Trash2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PART_PRESETS, PART_TYPE_LABEL, FACE_LABEL, FINISHES, FINISH_LABEL, copiesOf } from '../../../base44/shared/threeView.ts';

// 3면도·3D 편집 도구: 부품 추가 줄 · 고른 부품 작업 단추 · 색과 마감 · 부품 목록
const SWATCHES = [['', '기본'], ['#f8f9fa', '흰색'], ['#212529', '검정'], ['#868e96', '회색'], ['#c0c4c9', '은색'], ['#1c7ed6', '파랑'], ['#e03131', '빨강'], ['#f08c4a', '주황'], ['#2f9e44', '초록'], ['#e8c9a0', '베이지']];

export function PartToolbar({ placing, onPick, step, onStep, canUndo, canRedo, onUndo, onRedo, full, onFull }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-muted/40 p-2 text-caption">
      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={!canUndo} onClick={onUndo} aria-label="되돌리기" title="되돌리기 (Ctrl+Z)"><Undo2 className="h-4 w-4" /></Button>
      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={!canRedo} onClick={onRedo} aria-label="다시 하기" title="다시 하기 (Ctrl+Y)"><Redo2 className="h-4 w-4" /></Button>
      <span className="ml-1 flex items-center gap-1 font-semibold"><Plus className="h-3.5 w-3.5" />부품 추가</span>
      {Object.entries(PART_PRESETS).map(([k, p]) => (
        <Button key={k} type="button" size="sm" variant={placing === k ? 'default' : 'outline'} className="h-7 px-2" aria-pressed={placing === k} onClick={() => onPick(k)}>{p.label}</Button>
      ))}
      <label className="ml-auto flex items-center gap-1 text-muted-foreground">움직이는 단위
        <select value={step} onChange={(e) => onStep(Number(e.target.value))} className="h-7 rounded-md border bg-background px-1" aria-label="움직이는 단위">{[0.1, 0.5, 1, 5].map((s) => <option key={s} value={s}>{s} mm</option>)}</select></label>
      <Button type="button" size="sm" variant="outline" className="h-7 px-2" onClick={onFull} aria-pressed={full}>{full ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}{full ? '원래 크기' : '크게 보기'}</Button>
    </div>
  );
}

export function PartActions({ count, onDuplicate, onMirror, onAlign, onSpread, onRemove }) {
  const b = 'h-7 justify-start px-2';
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <Button type="button" size="sm" variant="outline" className={b} onClick={onDuplicate} title="Ctrl+D"><Copy className="h-3.5 w-3.5" />복제</Button>
      <Button type="button" size="sm" variant="outline" className={`${b} text-destructive`} onClick={onRemove} title="Delete"><Trash2 className="h-3.5 w-3.5" />지우기</Button>
      <Button type="button" size="sm" variant="outline" className={b} onClick={() => onMirror('x')}><FlipHorizontal2 className="h-3.5 w-3.5" />좌우 대칭 복사</Button>
      <Button type="button" size="sm" variant="outline" className={b} onClick={() => onMirror('y')}><FlipVertical2 className="h-3.5 w-3.5" />앞뒤 대칭 복사</Button>
      <Button type="button" size="sm" variant="outline" className={b} onClick={() => onAlign('u')}><AlignCenterVertical className="h-3.5 w-3.5" />{count > 1 ? '세로 줄 맞춤' : '가로 한가운데'}</Button>
      <Button type="button" size="sm" variant="outline" className={b} onClick={() => onAlign('v')}><AlignCenterHorizontal className="h-3.5 w-3.5" />{count > 1 ? '가로 줄 맞춤' : '세로 한가운데'}</Button>
      {count > 2 && <><Button type="button" size="sm" variant="outline" className={b} onClick={() => onSpread('u')}>가로 같은 간격</Button><Button type="button" size="sm" variant="outline" className={b} onClick={() => onSpread('v')}>세로 같은 간격</Button></>}
    </div>
  );
}

export function LookPicker({ color, finish, onChange }) {
  return (
    <div className="space-y-1">
      <span className="text-micro text-muted-foreground">색 · 마감 (3D 보기용, 도면 선에는 영향 없음)</span>
      <div className="flex flex-wrap items-center gap-1">
        {SWATCHES.map(([c, l]) => <button key={l} type="button" title={l} aria-label={`색 ${l}`} aria-pressed={(color || '') === c} onClick={() => onChange({ color: c })} className={`h-6 w-6 rounded-full border text-micro ${(color || '') === c ? 'ring-2 ring-primary' : ''}`} style={c ? { background: c } : undefined}>{c ? '' : '—'}</button>)}
        <input key={color} type="color" defaultValue={color || '#e3e7ec'} onBlur={(e) => { if (e.target.value !== (color || '#e3e7ec')) onChange({ color: e.target.value }); }} className="h-6 w-8 rounded border bg-background" aria-label="다른 색 고르기" />
        <select value={finish || ''} onChange={(e) => onChange({ finish: e.target.value })} className="h-7 flex-1 rounded-md border bg-background px-1.5" aria-label="마감"><option value="">기본 마감</option>{FINISHES.map((f) => <option key={f} value={f}>{FINISH_LABEL[f]}</option>)}</select>
      </div>
    </div>
  );
}

export function PartList({ brief, picked, selected, hidden, onSelect, onHidden }) {
  const all = ['body', ...brief.features.map((f) => f.id)];
  const flip = (id) => onHidden(hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id]);
  const row = (id, name, sub) => (
    <li key={id} className={`flex items-center gap-1 rounded-md px-1 ${selected === id || picked.includes(id) ? 'bg-primary/10' : ''}`}>
      <button type="button" className="min-w-0 flex-1 truncate py-1 text-left" onClick={(e) => onSelect(id, e.shiftKey || e.ctrlKey || e.metaKey)}><span className="font-medium">{name}</span> <span className="text-micro text-muted-foreground">{sub}</span></button>
      <Button type="button" size="icon" variant="ghost" className="h-6 w-6" onClick={() => flip(id)} aria-label={`${name} ${hidden.includes(id) ? '보이기' : '숨기기'}`}>{hidden.includes(id) ? <EyeOff className="h-3.5 w-3.5 text-muted-foreground" /> : <Eye className="h-3.5 w-3.5" />}</Button>
    </li>
  );
  return (
    <div className="rounded-lg border p-2">
      <div className="flex items-center gap-1 px-1 pb-1">
        <p className="flex-1 font-semibold">부품 목록 <span className="font-normal text-muted-foreground">{brief.features.length}/24</span></p>
        {selected && <Button type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-micro" onClick={() => onHidden(all.filter((x) => x !== selected && !picked.includes(x)))}>고른 것만</Button>}
        {hidden.length > 0 && <Button type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-micro" onClick={() => onHidden([])}>모두 보이기</Button>}
      </div>
      <ul className="max-h-56 overflow-auto">
        {row('body', '몸통', brief.shape === 'cylinder' ? `Ø${brief.width}×${brief.height}` : `${brief.width}×${brief.depth}×${brief.height}`)}
        {brief.features.map((f) => row(f.id, f.name, `${PART_TYPE_LABEL[f.type] || ''} · ${FACE_LABEL[f.face]}${copiesOf(f) > 1 ? ` · ${copiesOf(f)}개` : ''}`))}
      </ul>
    </div>
  );
}
