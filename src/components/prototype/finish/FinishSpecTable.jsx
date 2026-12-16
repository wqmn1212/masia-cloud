import React from 'react';
import { FileDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { specRows, specCsv } from '@/lib/finish/finishSpec';

// 후처리 사양표 (공장 전달용) + CSV 내려받기
export default function FinishSpecTable({ state, boxes, fileName }) {
  const rows = specRows(state, boxes);
  const download = () => {
    const blob = new Blob([specCsv(state, boxes)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `${(fileName || '도면').replace(/\.(stp|step|stl)$/i, '')}_후처리사양.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-label font-semibold">후처리 사양표</p>
        <Button size="sm" variant="outline" onClick={download}><FileDown className="w-4 h-4" />CSV</Button>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-caption">
          <thead className="bg-secondary text-left">
            <tr>{['번호', '부품', '크기(mm)', '후처리', '색', '광택', '인쇄·각인', '비용', '추가 일수'].map((h) => <th key={h} className="whitespace-nowrap px-2 py-1.5 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.no}>
                <td className="px-2 py-1.5 tabular-nums">{r.no}</td>
                <td className="px-2 py-1.5">{r.name}</td>
                <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{r.size}</td>
                <td className="px-2 py-1.5">{r.finish}</td>
                <td className="whitespace-nowrap px-2 py-1.5"><span className="mr-1 inline-block h-3 w-3 rounded-full border align-middle" style={{ background: r.color }} />{r.color}</td>
                <td className="px-2 py-1.5 tabular-nums">{r.gloss}</td>
                <td className="px-2 py-1.5">{r.marks || '—'}</td>
                <td className="px-2 py-1.5">{r.cost}</td>
                <td className="px-2 py-1.5 tabular-nums">{r.days}일</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-micro text-muted-foreground">비용은 상대 정도(₩ 1~5)입니다. 실제 단가는 후처리 업체 견적으로 정합니다.</p>
    </div>
  );
}
