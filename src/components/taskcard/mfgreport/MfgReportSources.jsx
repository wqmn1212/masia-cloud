import React from 'react';
import { Boxes, ScanSearch } from 'lucide-react';

const day = (iso) => String(iso || '').slice(0, 10);

// 이 카드에 연결된 최신 기록 (보고서가 취합할 대상)
export default function MfgReportSources({ sources }) {
  const bom = sources?.bom;
  const molds = sources?.molds || [];
  const empty = !bom && !molds.length;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="flex items-center gap-1.5 text-label font-semibold"><Boxes className="h-4 w-4 text-primary" />BOM · 사출 조건</p>
        {bom ? (
          <p className="mt-1 text-caption text-muted-foreground">{bom.file || '도면'}{bom.revision ? ` · ${bom.revision}` : ''} · 부품 {bom.parts}개 · {day(bom.at)}{bom.sets > 1 ? ` (BOM ${bom.sets}벌 중 최신)` : ''}</p>
        ) : <p className="mt-1 text-caption text-warning-text">저장된 BOM 없음 — 도면 분석에서 이 카드로 저장하세요</p>}
      </div>
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="flex items-center gap-1.5 text-label font-semibold"><ScanSearch className="h-4 w-4 text-primary" />금형 사전 검토 {molds.length ? `${molds.length}건` : ''}</p>
        {molds.length ? (
          <ul className="mt-1 space-y-0.5 text-caption text-muted-foreground">
            {molds.slice(0, 4).map((m) => <li key={m.id}>{m.part} · {m.material || '재질 미정'} · 높음 {m.hi} · 주의 {m.mid} · {day(m.at)}</li>)}
            {molds.length > 4 && <li>외 {molds.length - 4}건</li>}
          </ul>
        ) : <p className="mt-1 text-caption text-warning-text">저장된 금형 검토 없음 — 금형 사전 검토에서 이 카드로 저장하세요</p>}
      </div>
      {empty && <p className="sm:col-span-2 text-caption text-muted-foreground">연결된 기록이 없어도 초안을 만들 수 있지만, 기준 자료가 비어 있다고 표시됩니다.</p>}
    </div>
  );
}