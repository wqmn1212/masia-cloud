import React from 'react';

const MARK = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧'];
export const dimMark = (i) => MARK[i] || String(i + 1);

// 사진 위 치수선: AI 가 잡은 두 끝점(0~1000)을 사진 크기에 맞춰 그린다. 선을 누르면 그 치수 입력칸으로 간다
export default function DimOverlay({ image, dims, active, onPick, values = {} }) {
  if (!image) return null;
  const W = 1000, H = 1000 * (image.h / image.w);
  const sy = H / 1000;
  return (
    <div className="relative overflow-hidden rounded-xl border bg-white">
      <img src={image.url} alt={image.name} className="block w-full" />
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
        {dims.map(({ d, i }) => {
          if (!d.a || !d.b) return null;
          const [x1, y1, x2, y2] = [d.a[0], d.a[1] * sy, d.b[0], d.b[1] * sy];
          const len = Math.hypot(x2 - x1, y2 - y1) || 1;
          const nx = (-(y2 - y1) / len) * 9, ny = ((x2 - x1) / len) * 9;
          const on = active === d.key;
          const col = values[d.key] > 0 ? '#16a34a' : on ? '#2563eb' : '#f97316';
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          return (
            <g key={d.key} onClick={() => onPick?.(d.key)} style={{ cursor: 'pointer', pointerEvents: 'all' }}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fff" strokeWidth={on ? 9 : 7} strokeLinecap="round" opacity="0.85" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={col} strokeWidth={on ? 4.5 : 3} strokeLinecap="round" />
              <line x1={x1 - nx} y1={y1 - ny} x2={x1 + nx} y2={y1 + ny} stroke={col} strokeWidth="3" />
              <line x1={x2 - nx} y1={y2 - ny} x2={x2 + nx} y2={y2 + ny} stroke={col} strokeWidth="3" />
              <circle cx={mx} cy={my} r={on ? 20 : 17} fill={col} stroke="#fff" strokeWidth="3" />
              <text x={mx} y={my + 7} textAnchor="middle" fontSize="20" fontWeight="800" fill="#fff">{i + 1}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
