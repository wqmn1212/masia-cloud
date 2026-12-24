import React from 'react';

// 서비스 페이지의 표. 휴대폰에서는 한 줄이 카드 하나가 되고 칸마다 항목 이름이 붙는다
export default function ServiceTable({ head, rows }) {
  return (
    <table className="mt-6 block w-full text-left text-[15px] leading-[1.6] sm:table">
      <thead className="sr-only sm:not-sr-only sm:table-header-group">
        <tr className="border-b border-landing-ink">{head.map((h) => <th key={h} scope="col" className="py-3 pr-5 text-[14px] font-semibold text-landing-muted">{h}</th>)}</tr>
      </thead>
      <tbody className="block space-y-3 sm:table-row-group">
        {rows.map((r) => (
          <tr key={r[0]} className="block rounded-xl bg-landing-page p-4 sm:table-row sm:bg-transparent">
            {r.map((c, i) => (i === 0
              ? <th key={head[i]} scope="row" className="block pb-1.5 text-[16px] font-bold sm:table-cell sm:border-b sm:border-landing-line sm:py-3.5 sm:pr-5 sm:align-top sm:text-[15px]">{c}</th>
              : <td key={head[i]} data-label={head[i]} className="flex gap-3 py-0.5 text-landing-ink3 before:w-[6.4em] before:shrink-0 before:text-[13.5px] before:leading-[1.8] before:text-landing-muted before:content-[attr(data-label)] sm:table-cell sm:border-b sm:border-landing-line sm:py-3.5 sm:pr-5 sm:align-top sm:before:content-none">{c}</td>))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
