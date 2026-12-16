import React, { useState } from 'react';
import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FINISHES, FINISH_GROUPS, MARKS, FACES, costMark } from '@/lib/finish/finishes';

const sel = 'h-9 rounded-md border bg-background px-2 text-label';

// 부품 목록(보이기·고르기) + 고른 부품 직접 고치기 (후처리·색·광택·인쇄/각인)
export default function FinishPartPanel({ state, boxes, selected, visible, onSelect, onVisible, onPatch, onAddMark, onRemoveMark }) {
  const i = selected[0];
  const p = i != null ? state.parts[i] : null;
  const f = p ? FINISHES[p.finish] || FINISHES.raw_matte : null;
  const [mk, setMk] = useState({ kind: 'silk', text: '', face: 'front', size_mm: 5, color: '#FFFFFF' });

  return (
    <div className="space-y-3">
      <ul className="max-h-60 divide-y overflow-auto rounded-lg border">
        {state.parts.map((s, k) => (
          <li key={k} className={`flex items-center gap-2 px-2 py-1.5 ${selected.includes(k) ? 'bg-primary/10' : ''}`}>
            <button type="button" onClick={() => onVisible(k)} aria-label={visible[k] === false ? '보이기' : '숨기기'} className="text-muted-foreground">{visible[k] === false ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
            <span className="h-4 w-4 shrink-0 rounded-full border" style={{ background: s.color }} />
            <button type="button" className="min-w-0 flex-1 truncate text-left text-caption" onClick={(e) => onSelect(k, e.shiftKey)}>
              <b>{k + 1}. {s.name || `부품 ${k + 1}`}</b> <span className="text-muted-foreground">· {FINISHES[s.finish]?.label}{s.marks.length ? ` · 인쇄 ${s.marks.length}` : ''}</span>
            </button>
            <span className="text-micro text-muted-foreground tabular-nums">{Math.round(boxes[k].vol).toLocaleString()} mm³</span>
          </li>
        ))}
      </ul>

      {!p ? <p className="text-caption text-muted-foreground">3D 화면이나 목록에서 부품을 고르면 직접 고칠 수 있습니다.</p> : (
        <div className="space-y-3 rounded-lg border p-3">
          <div className="flex items-center gap-2">
            <Input value={p.name} onChange={(e) => onPatch(i, { name: e.target.value })} className="h-9" aria-label="부품 이름" />
            {selected.length > 1 && <span className="shrink-0 text-micro text-muted-foreground">외 {selected.length - 1}개 함께</span>}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1 text-caption">후처리
              <select className={`${sel} w-full`} value={p.finish} onChange={(e) => onPatch(i, { finish: e.target.value, gloss: null, color: FINISHES[e.target.value].color }, true)}>
                {FINISH_GROUPS.map(([g, gl]) => <optgroup key={g} label={gl}>{Object.entries(FINISHES).filter(([, v]) => v.group === g).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</optgroup>)}
              </select>
            </label>
            <label className="space-y-1 text-caption">색
              <div className="flex gap-2">
                <input type="color" value={p.color} onChange={(e) => onPatch(i, { color: e.target.value.toUpperCase() }, true)} className="h-9 w-12 rounded-md border bg-background" aria-label="색 고르기" />
                <Input value={p.color} onChange={(e) => /^#[0-9a-fA-F]{6}$/.test(e.target.value) && onPatch(i, { color: e.target.value.toUpperCase() }, true)} className="h-9 font-mono" aria-label="색 코드" />
              </div>
            </label>
          </div>
          <label className="flex items-center gap-2 text-caption">광택
            <input type="range" min="0" max="100" value={p.gloss ?? f.gloss} onChange={(e) => onPatch(i, { gloss: Number(e.target.value) }, true)} className="flex-1 accent-primary" aria-label="광택" />
            <span className="w-16 text-right tabular-nums">{p.gloss ?? f.gloss}{p.gloss == null ? ' (기본)' : ''}</span>
          </label>
          <p className="text-micro text-muted-foreground">{f.note} · 비용 {costMark(f.cost)} · 추가 {f.days}일</p>

          <div className="space-y-2">
            <p className="text-caption font-medium">인쇄·각인</p>
            {p.marks.map((m) => (
              <div key={m.id} className="flex items-center gap-2 text-caption">
                <span className="h-3 w-3 rounded-full border" style={{ background: m.color }} />
                <span className="flex-1">{MARKS[m.kind]?.label} "{m.text}" · {FACES[m.face]} · {m.size_mm}mm</span>
                <Button size="sm" variant="ghost" onClick={() => onRemoveMark(i, m.id)} aria-label="인쇄 지우기"><Trash2 className="w-4 h-4" /></Button>
              </div>
            ))}
            <div className="grid grid-cols-3 gap-2">
              <select className={sel} value={mk.kind} onChange={(e) => setMk({ ...mk, kind: e.target.value, color: MARKS[e.target.value].color })} aria-label="인쇄 종류">{Object.entries(MARKS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
              <select className={sel} value={mk.face} onChange={(e) => setMk({ ...mk, face: e.target.value })} aria-label="면">{Object.entries(FACES).map(([k, v]) => <option key={k} value={k}>{v} 면</option>)}</select>
              <label className="flex items-center gap-1 text-caption text-muted-foreground"><Input className="h-9" type="number" min="1" max="60" value={mk.size_mm} onChange={(e) => setMk({ ...mk, size_mm: Number(e.target.value) || 5 })} aria-label="글자 높이 mm" />mm</label>
              <Input className="col-span-2 h-9" value={mk.text} onChange={(e) => setMk({ ...mk, text: e.target.value })} placeholder="글자·로고" aria-label="인쇄 글자" />
              <input type="color" value={mk.color} onChange={(e) => setMk({ ...mk, color: e.target.value.toUpperCase() })} className="h-9 w-full rounded-md border bg-background" aria-label="인쇄 색" />
            </div>
            <Button size="sm" variant="outline" disabled={!mk.text.trim()} onClick={() => { onAddMark(i, { ...mk, text: mk.text.trim(), offset_mm: [0, 0] }); setMk({ ...mk, text: '' }); }}><Plus className="w-4 h-4" />인쇄·각인 넣기</Button>
          </div>
        </div>
      )}
    </div>
  );
}
