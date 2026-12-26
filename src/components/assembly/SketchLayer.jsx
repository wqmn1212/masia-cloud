import React, { memo, useMemo } from 'react';
import { geoOf, isDim, isRound, mid2, arcMid } from '@/lib/sketch/model';
import { dimShape } from '@/lib/sketch/tools';

const n = (v) => Math.round(v * 1e4) / 1e4;
/** 도형 → SVG 길 (그림 좌표). 크기는 바깥 그룹의 행렬이 맞춘다 */
export function pathOf(g) {
  if (g.k === 'line') return `M${n(g.a[0])} ${n(g.a[1])}L${n(g.b[0])} ${n(g.b[1])}`;
  if (g.k === 'circle') return `M${n(g.c[0] - g.r)} ${n(g.c[1])}a${n(g.r)} ${n(g.r)} 0 1 0 ${n(2 * g.r)} 0a${n(g.r)} ${n(g.r)} 0 1 0 ${n(-2 * g.r)} 0`;
  const a0 = Math.atan2(g.a[1] - g.c[1], g.a[0] - g.c[0]); let s = Math.atan2(g.b[1] - g.c[1], g.b[0] - g.c[0]) - a0;
  while (s <= 0) s += 2 * Math.PI;
  return `M${n(g.a[0])} ${n(g.a[1])}A${n(g.r)} ${n(g.r)} 0 ${s > Math.PI ? 1 : 0} 1 ${n(g.b[0])} ${n(g.b[1])}`;
}
const ring = (l) => `M${l.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}Z`;
const NS = { vectorEffect: 'non-scaling-stroke' };
const GLYPH = { h: '─', v: '│', par: '∥', perp: '⊥', eq: '=', tan: '⌒', mid: '◇', sym: '⋈', on: '•' };

const Refs = memo(function Refs({ geo }) {
  const [own, deep, other] = useMemo(() => [geo.filter((g) => g.own && !g.deep), geo.filter((g) => g.deep), geo.filter((g) => !g.own)].map((l) => l.map(pathOf).join('')), [geo]);
  return <>
    <path d={other} {...NS} fill="none" strokeWidth={1} strokeDasharray="2 3" className="stroke-muted-foreground" opacity={0.7} />
    <path d={deep} {...NS} fill="none" strokeWidth={1} strokeDasharray="5 3" className="stroke-muted-foreground" />
    <path d={own} {...NS} fill="none" strokeWidth={1.5} className="stroke-muted-foreground" />
  </>;
});
const Under = memo(function Under({ sheet, under, t }) {
  const d = useMemo(() => (sheet.kind === 'dxf' ? sheet.geo.map(pathOf).join('') : ''), [sheet]);
  const r = (under.rot * Math.PI) / 180, c = Math.cos(r) * under.s, s = Math.sin(r) * under.s, m = `matrix(${c} ${s} ${-s} ${c} ${under.at[0]} ${under.at[1]})`;
  return <g transform={t}><g transform={m} opacity={under.op}>{sheet.kind === 'dxf' ? <path d={d} {...NS} fill="none" strokeWidth={1.2} className="stroke-foreground" /> : <image href={sheet.url} x={-sheet.w / 2} y={-sheet.h / 2} width={sheet.w} height={sheet.h} transform="scale(1 -1)" preserveAspectRatio="none" />}</g></g>;
});

function Arrow({ at, dir, m }) { // dir: 화살촉이 가리키는 쪽 (그림 좌표)
  const p = m.px(at), q = m.px([at[0] + dir[0], at[1] + dir[1]]), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], w = [-u[1], u[0]];
  return <path d={`M${p[0]} ${p[1]}L${p[0] - u[0] * 8 + w[0] * 2.8} ${p[1] - u[1] * 8 + w[1] * 2.8}L${p[0] - u[0] * 8 - w[0] * 2.8} ${p[1] - u[1] * 8 - w[1] * 2.8}Z`} stroke="none" fill="currentColor" />;
}
function Dim({ sk, c, m, on, live, onDown }) {
  const s = dimShape(sk, c, 26 / m.k), t = m.px(s.at), w = s.text.length * 7.2 + 8, seg = ([a, b], i) => { const p = m.px(a), q = m.px(b); return <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} />; };
  return (
    <g className={c.drv ? 'text-muted-foreground' : on || live ? 'text-primary' : 'text-foreground'} stroke="currentColor" strokeWidth={1}>
      {s.lines.map(seg)}
      {s.arc && <polyline points={s.arc.map((p) => m.px(p).join()).join(' ')} fill="none" />}
      {s.arrows.map(([at, d], i) => <Arrow key={i} at={at} dir={d} m={m} />)}
      <g data-dim={c.id} style={{ pointerEvents: onDown ? 'auto' : 'none', cursor: 'pointer' }} onPointerDown={onDown}>
        <rect x={t[0] - w / 2} y={t[1] - 9} width={w} height={18} rx={3} className="fill-card" stroke={on ? 'currentColor' : 'none'} opacity={0.94} />
        <text x={t[0]} y={t[1] + 4} textAnchor="middle" stroke="none" fill="currentColor" style={{ fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums', userSelect: 'none' }}>{s.text}</text>
      </g>
    </g>
  );
}

/**
 * 그림 평면 위의 그림. 3D 화면에 겹쳐 놓는다
 * @param m { t: SVG 행렬, k: 1mm 가 몇 화소, px(q) } 그림 좌표 → 화면
 */
export default function SketchLayer({ m, sk, refs, regions, open, info, sel, hot, under, sheet, preview, snap, dim, marquee, showCons, extra, onDim, onCon }) {
  const ents = Object.entries(sk.ents), fixed = useMemo(() => ents.filter(([, e]) => e.fix).map(([, e]) => pathOf(geoOf(sk, e))).join(''), [sk]);
  const usedPts = useMemo(() => { const s = new Set(); for (const [, e] of ents) if (!e.fix && !e.ref) for (const p of [e.a, e.b, e.c]) if (p) s.add(p); return s; }, [sk]);
  const glyphs = useMemo(() => {
    const out = [], stack = new Map();
    const near = new Set([...sel, hot?.id]); // 켜 두지 않으면 고르거나 가리킨 것에 걸린 조건만
    for (const c of sk.cons) {
      if (isDim(c) || !GLYPH[c.k] || (!showCons && !near.has(c.id) && !c.e?.some((i) => near.has(i)) && !c.p?.some((i) => near.has(i)))) continue;
      for (const id of c.e?.length ? (c.k === 'on' || c.k === 'mid' || c.k === 'sym' ? [] : c.e) : []) { const g = geoOf(sk, sk.ents[id]); if (sk.ents[id].ref) continue; const at = g.k === 'line' ? mid2(g.a, g.b) : g.k === 'arc' ? arcMid(g.c, g.a, g.b, g.r) : [g.c[0], g.c[1] + g.r], i = stack.get(id) || 0; stack.set(id, i + 1); out.push({ c, at, i }); }
      if (['on', 'mid', 'sym'].includes(c.k) || !c.e?.length) for (const id of (c.p || []).slice(0, 2)) { const i = stack.get(id) || 0; stack.set(id, i + 1); out.push({ c, at: sk.pts[id], i }); }
    }
    return out;
  }, [sk, showCons, sel, hot]);
  const S = new Set(sel), near = m.k > 0;
  if (!near) return null;
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden" data-sketch="" aria-label="그림">
      {under && sheet && <Under sheet={sheet} under={under} t={m.t} />}
      <g transform={m.t}>
        <Refs geo={refs.geo} />
        {regions.map((r) => <path key={r.key} d={ring(r.poly) + r.hpoly.map(ring).join('')} fillRule="evenodd" stroke="none" className={r.on ? 'fill-primary' : 'fill-muted-foreground'} opacity={hot?.region === r.key ? 0.32 : r.on ? 0.16 : 0.05} />)}
        {fixed && <path d={fixed} {...NS} fill="none" strokeWidth={1.6} className="stroke-foreground" />}
        {ents.filter(([, e]) => !e.fix).map(([id, e]) => {
          const on = S.has(id), over = hot?.id === id, loose = !e.ref && info.free && [e.a, e.b, isRound(e) ? id : null, e.c].some((x) => x && info.free.has(x));
          return <path key={id} d={pathOf(geoOf(sk, e))} {...NS} fill="none" strokeWidth={on ? 3 : over ? 2.6 : e.ref ? 1.2 : 2} strokeDasharray={e.aux ? '7 4' : undefined} className={on ? 'stroke-warning' : e.ref ? 'stroke-success' : loose ? 'stroke-primary' : 'stroke-foreground'} opacity={e.aux && !on ? 0.75 : 1} />;
        })}
        {S.size > 0 && ents.filter(([id, e]) => e.fix && S.has(id)).map(([id, e]) => <path key={id} d={pathOf(geoOf(sk, e))} {...NS} fill="none" strokeWidth={3} className="stroke-warning" />)}
        {hot?.g && <path d={pathOf(hot.g)} {...NS} fill="none" strokeWidth={2.6} className="stroke-success" />}
        {preview && Object.values(preview.ents).map((e, i) => <path key={i} d={pathOf(geoOf(preview, e))} {...NS} fill="none" strokeWidth={2} strokeDasharray={e.aux ? '7 4' : undefined} className="stroke-primary" />)}
        {extra?.map((l, i) => <path key={i} d={pathOf({ k: 'line', a: l[0], b: l[1] })} {...NS} fill="none" strokeWidth={1.5} strokeDasharray="6 4" className="stroke-destructive" />)}
        {snap?.guides?.map((l, i) => <path key={i} d={pathOf({ k: 'line', a: l[0], b: l[1] })} {...NS} fill="none" strokeWidth={1} strokeDasharray="3 3" className="stroke-success" />)}
      </g>
      {[...usedPts].map((id) => { const p = m.px(sk.pts[id]), on = S.has(id), over = hot?.id === id; return <circle key={id} cx={p[0]} cy={p[1]} r={on || over ? 4.5 : 2.6} className={on ? 'fill-warning' : info.free?.has(id) ? 'fill-primary' : 'fill-foreground'} />; })}
      {open.map((q, i) => { const p = m.px(q); return <circle key={i} cx={p[0]} cy={p[1]} r={8} fill="none" strokeWidth={2} className="stroke-destructive" />; })}
      {glyphs.map(({ c, at, i }, k) => { const p = m.px(at), on = S.has(c.id); return <g key={k} style={{ pointerEvents: 'auto', cursor: 'pointer' }} onPointerDown={(e) => { e.stopPropagation(); if (e.button === 0) onCon(c.id, e.shiftKey); }}><rect x={p[0] + 6 + i * 15} y={p[1] - 20} width={14} height={14} rx={2} className={on ? 'fill-warning' : 'fill-card'} strokeWidth={0.8} stroke="currentColor" opacity={0.92} /><text x={p[0] + 13 + i * 15} y={p[1] - 9.5} textAnchor="middle" className="fill-foreground" style={{ fontSize: 10, userSelect: 'none' }}>{GLYPH[c.k]}</text></g>; })}
      {sk.cons.filter(isDim).map((c) => <Dim key={c.id} sk={sk} c={c} m={m} on={S.has(c.id)} onDown={(e) => onDim(e, c)} />)}
      {dim && <Dim sk={dim.sk} c={dim.con} m={m} live />}
      {snap && (() => { const p = m.px(snap.p); return <g className="text-success"><circle cx={p[0]} cy={p[1]} r={snap.t ? 6 : 3} fill="none" stroke="currentColor" strokeWidth={2} />{snap.t && <text x={p[0] + 11} y={p[1] - 9} fill="currentColor" className="stroke-card" strokeWidth={3} paintOrder="stroke" style={{ fontSize: 11, fontWeight: 600 }}>{snap.t}</text>}</g>; })()}
      {marquee && (() => { const a = m.px(marquee[0]), b = m.px(marquee[1]); return <rect x={Math.min(a[0], b[0])} y={Math.min(a[1], b[1])} width={Math.abs(a[0] - b[0])} height={Math.abs(a[1] - b[1])} className="fill-primary/10 stroke-primary" strokeDasharray="4 3" />; })()}
    </svg>
  );
}
