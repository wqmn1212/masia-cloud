import React from 'react';
import { RotateCw, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PKG_NAMES } from '@/lib/pcbPhoto';

const won = (v) => (v == null ? '단가 없음' : `₩${Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}`);

// 고른 부품 정보 + 편집 (패키지·회전·추정·미실장·단가·공급사)
export default function PartInfoPanel({ item, boardName, onPatch, onEdit, onUnplace, onClose }) {
  if (!item) return null;
  const input = 'h-8 w-full rounded-md border bg-transparent px-2 text-label';
  return (
    <div className="rounded-xl border bg-card p-4 space-y-3 text-label">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-title font-semibold">{item.ref} <span className="text-caption font-normal text-muted-foreground">{item.kind}</span></p>
          <p className="text-caption text-muted-foreground">{item.placed ? `${boardName || ''} · X ${item.x}mm · Y ${item.y}mm` : '사진에 아직 놓지 않음'}</p>
        </div>
        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onClose} aria-label="닫기"><X className="w-4 h-4" /></Button>
      </div>
      <dl className="grid grid-cols-[72px_1fr] gap-x-2 gap-y-1">
        <dt className="text-muted-foreground">품번</dt><dd className="font-medium break-all">{item.current || '-'}</dd>
        {item.changed ? <><dt className="text-muted-foreground">변경 이력</dt><dd className="text-caption break-all">{item.part}</dd></> : null}
        {item.note ? <><dt className="text-muted-foreground">비고</dt><dd>{item.note}</dd></> : null}
        <dt className="text-muted-foreground">단가 근거</dt><dd className="text-caption">{item.price_src || '-'}</dd>
      </dl>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1"><span className="text-caption text-muted-foreground">단가(원)</span>
          <input className={input} type="number" step="0.01" value={item.price ?? ''} placeholder="단가 없음" onChange={(e) => onEdit(item.current, { price: e.target.value === '' ? null : Number(e.target.value) })} />
        </label>
        <label className="space-y-1"><span className="text-caption text-muted-foreground">공급사</span>
          <input className={input} value={item.supplier || ''} placeholder="예: 디바이스마트" onChange={(e) => onEdit(item.current, { supplier: e.target.value })} />
        </label>
        <label className="col-span-2 space-y-1"><span className="text-caption text-muted-foreground">제조사</span>
          <input className={input} value={item.maker || ''} placeholder="예: Texas Instruments" onChange={(e) => onEdit(item.current, { maker: e.target.value })} />
        </label>
      </div>
      <p className="text-micro text-muted-foreground">단가·공급사·제조사는 같은 품번({item.current}) 모든 부품에 함께 적용됩니다. 현재 {won(item.price)}</p>
      {item.placed ? (
        <div className="space-y-2 border-t pt-3">
          <div className="flex items-center gap-2">
            <label className="flex-1 space-y-1"><span className="text-caption text-muted-foreground">패키지 (그림 크기)</span>
              <select className={input} value={item.pkg} onChange={(e) => onPatch(item.ref, { pkg: e.target.value })}>
                {PKG_NAMES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <Button size="sm" variant="outline" className="mt-5" onClick={() => onPatch(item.ref, { rot: ((item.rot || 0) + 90) % 360 })}><RotateCw className="w-4 h-4" />{item.rot || 0}°</Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1"><span className="text-caption text-muted-foreground">X (mm)</span>
              <input className={input} type="number" step="0.1" value={item.x} onChange={(e) => onPatch(item.ref, { x: Number(e.target.value) || 0 })} /></label>
            <label className="space-y-1"><span className="text-caption text-muted-foreground">Y (mm)</span>
              <input className={input} type="number" step="0.1" value={item.y} onChange={(e) => onPatch(item.ref, { y: Number(e.target.value) || 0 })} /></label>
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-primary" checked={!!item.est} onChange={(e) => onPatch(item.ref, { est: e.target.checked })} />위치 추정 (사진에서 글자를 못 읽음 · 점선 표시)</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-primary" checked={!!item.dnp} onChange={(e) => onPatch(item.ref, { dnp: e.target.checked })} />미실장 (패드만 있음 · 원가에서 뺌)</label>
          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => onUnplace(item.ref)}><Trash2 className="w-4 h-4" />사진에서 빼기 (BOM 정보는 유지)</Button>
        </div>
      ) : null}
    </div>
  );
}
