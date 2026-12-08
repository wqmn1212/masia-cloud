import React, { useEffect, useMemo, useState } from 'react';
import { Download, Layers, Loader2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import MeasureCanvas from '@/components/prototype/measure/MeasureCanvas';
import { partsBounds } from '@/lib/measure3d';
import { splitCall } from '@/lib/realMold/splitClient';
import { axisKey, partingHeight, defaultMargin, splitChecks, steelKg } from '@/lib/realMold/splitPlan';
import { errorText } from '@/lib/prototypeApi';
import { mergeMeshes } from '@/lib/protoModel';
import RealMoldMech from './RealMoldMech';
import RealMoldFeed from './RealMoldFeed';
import RealMoldPartEdit from './RealMoldPartEdit';

const boxOf = (pos) => {
  const mn = [Infinity, Infinity, Infinity]; const mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  return [mn, mx];
};
const move = (mesh, [dx, dy, dz]) => {
  if (!dx && !dy && !dz) return mesh;
  const p = mesh.positions.slice();
  for (let i = 0; i < p.length; i += 3) { p[i] += dx; p[i + 1] += dy; p[i + 2] += dz; }
  return { positions: p, indices: mesh.indices };
};
const lift = (mesh, dz) => move(mesh, [0, 0, dz]);
const NumField = ({ label, value, onChange, step = 1 }) => (
  <label className="space-y-1 text-caption"><span className="font-medium">{label}</span><Input type="number" step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-8" /></label>
);

// 2차: 1차를 통과한 실제 STEP 솔리드로 코어(가동측) · 캐비티(고정측)를 만들고 STEP 으로 내려받는다
export default function RealMoldSplit({ file, blob, part, result, shrinkPct, ucPlan, materialKey, saved, onSaved, productVersion = 0, onAssembly, autoStart = false }) {
  const [partOps, setPartOps] = useState(saved?.part_edits?.ops || []);
  const [partEdit, setPartEdit] = useState(null);
  const [margin, setMargin] = useState(saved?.margin || defaultMargin(result.summary.size, result.pull.dir));
  const [offset, setOffset] = useState(saved?.offset || 0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [out, setOut] = useState(null);
  const [open, setOpen] = useState(true);
  const [hidden, setHidden] = useState([]);
  const [mech, setMech] = useState(null);
  const [feed, setFeed] = useState(null);
  const [lastSaved, setLastSaved] = useState(saved || {});
  const [view, setView] = useState({ rotX: 0.35, rotY: 0.7, zoom: 1 });
  const checks = splitChecks(result, margin);
  const isStep = /\.(stp|step)$/i.test(file.name);

  const make = async () => {
    setBusy('준비 중'); setError(''); setOut(null); setMech(null); setFeed(null); setPartEdit(null);
    try {
      const buffer = await blob.arrayBuffer();
      const r = await splitCall('split', { buffer, target: boxOf(part.mesh.positions), axis: axisKey(result.pull.dir), shrinkPct, partingH: partingHeight(result), offset, margin }, setBusy, [buffer]);
      setOut(r); setHidden([]);
      const s = { margin, offset, block_mm: r.block_mm, cavity_h: r.cavity_h, core_h: r.core_h, cavity_kg: steelKg(r.vol.cavity), core_kg: steelKg(r.vol.core), product_mm: r.product_mm, shrink_pct: shrinkPct, product_version: productVersion, file_name: file.name, part_name: part.part_name, at: new Date().toISOString() };
      setLastSaved(s); onSaved(s);
    } catch (e) { setError(errorText(e)); } finally { setBusy(''); }
  };
  const download = async () => {
    setBusy('STEP 만드는 중');
    try {
      const buf = await splitCall('step');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([buf], { type: 'application/step' }));
      a.download = `${part.part_name}_core_cavity.step`; a.click(); URL.revokeObjectURL(a.href);
    } catch (e) { setError(errorText(e)); } finally { setBusy(''); }
  };

  // 새 제품 버전(수정본)이 금형 기준이 되면 같은 강재 여유로 코어 · 캐비티를 바로 다시 만든다
  useEffect(() => {
    if (autoStart && isStep && blob && !checks.block.length) make();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const parts = useMemo(() => {
    if (!out) return null;
    const gap = open ? Math.max(30, out.block_mm[2] * 0.6) : 0;
    const base = { ...(feed?.meshes || mech?.meshes || out.meshes), ...(partEdit?.meshes || {}) };
    const list = [
      { part_name: '캐비티 (고정측)', mesh: lift(base.cavity, gap) },
      { part_name: '코어 (가동측)', mesh: base.core },
    ];
    for (const m of mech?.mechs || []) {
      const mv = [0, 0, 0];
      if (open && m.kind === 'slide') mv[m.axis] = m.sign * (m.stroke + 3);
      list.push({ part_name: `${m.kind === 'slide' ? '슬라이드' : '리프터'} ${m.no}`, mesh: move(m.mesh, mv) });
    }
    if (mech?.pins.length) list.push({ part_name: `이젝터 핀 ${mech.pins.length}개`, mesh: mergeMeshes(mech.pins) });
    if (feed) {
      list.push({ part_name: '스프루 · 러너 · 게이트', mesh: lift(feed.meshes.feed, gap / 2) });
      if (feed.meshes.coolCavity) list.push({ part_name: '냉각 회로 (캐비티)', mesh: lift(feed.meshes.coolCavity, gap) });
      if (feed.meshes.coolCore) list.push({ part_name: '냉각 회로 (코어)', mesh: feed.meshes.coolCore });
    }
    list.push({ part_name: '제품 (수축 보정)', mesh: lift(out.meshes.product, gap / 2) });
    return list;
  }, [out, mech, feed, open, partEdit]);
  // 3단계 시뮬레이션 · 4단계 내보내기가 쓰는 금형 조립 (3차 배치가 있어야 작동을 돌릴 수 있다)
  useEffect(() => {
    if (!onAssembly) return;
    if (!out || !mech) { onAssembly(null); return; }
    const m = { ...(feed?.meshes || mech.meshes), ...(partEdit?.meshes || {}), product: out.meshes.product };
    onAssembly({ meshes: m, mechs: mech.mechs, pins: mech.pins.length ? mergeMeshes(mech.pins) : null, eject_stroke: mech.eject_stroke, parting_z: out.parting_z, product_mm: out.product_mm, block_mm: out.block_mm });
  }, [out, mech, feed, partEdit]); // eslint-disable-line react-hooks/exhaustive-deps
  const bounds = useMemo(() => (parts ? partsBounds(parts) : null), [parts]);
  const visible = useMemo(() => (parts ? parts.map((p) => !hidden.includes(p.part_name)) : []), [parts, hidden]);
  const save = (patch) => { const s = { ...lastSaved, ...patch }; setLastSaved(s); onSaved(s); };
  const partBuilt = (r, ops) => { setPartEdit(r); save({ part_edits: { ops, at: new Date().toISOString() } }); };
  const built = (m) => {
    setMech(m); setFeed(null); setPartEdit(null);
    save({ feed: null, mech: {
      slides: m.mechs.map((x) => ({ kind: x.kind, no: x.no, stroke: x.stroke, angle: x.angle || null, blocked: !!x.blocked })),
      pins: m.pins.map((p) => ({ x: p.x, y: p.y, d: p.d })), eject_stroke: m.eject_stroke, at: new Date().toISOString(),
    } });
  };
  const cycled = (c) => {
    if (!lastSaved.feed) return;
    const { notes, ...rest } = c;
    if (JSON.stringify(lastSaved.feed.cycle) !== JSON.stringify(rest)) save({ feed: { ...lastSaved.feed, cycle: rest } });
  };
  const fed = (r) => {
    setFeed(r); setPartEdit(null);
    const { notes: fn, ...fsum } = r.feed;
    const { notes: cn, lines, bubblers, ...csum } = r.cool;
    save({ feed: { ...fsum, weight_g: r.weight_g, cool: { ...csum, lines: lines.length, bubblers: bubblers.length }, notes: [...fn, ...cn], at: new Date().toISOString() } });
  };

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <p className="flex items-center gap-2 text-label font-semibold"><Layers className="h-4 w-4 text-primary" />2차 · 코어 · 캐비티 분할</p>
      {!isStep && <p className="text-caption text-destructive">STL 은 면만 있어 금형 블록을 만들 수 없습니다. 같은 부품을 STEP(STP)으로 올려 주세요.</p>}
      {checks.block.map((t) => <p key={t} className="rounded-lg bg-destructive/5 px-3 py-2 text-caption text-destructive">막힘: {t}</p>)}
      {checks.warn.map((t) => <p key={t} className="rounded-lg bg-warning/10 px-3 py-2 text-caption text-warning-text">주의: {t}</p>)}
      <div className="grid gap-2 sm:grid-cols-4">
        <NumField label="옆 강재 여유 (mm)" value={margin.side} onChange={(v) => setMargin({ ...margin, side: v })} />
        <NumField label="캐비티 위 여유 (mm)" value={margin.top} onChange={(v) => setMargin({ ...margin, top: v })} />
        <NumField label="코어 아래 여유 (mm)" value={margin.bottom} onChange={(v) => setMargin({ ...margin, bottom: v })} />
        <NumField label="파팅 높이 조정 (mm)" value={offset} step={0.1} onChange={setOffset} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={make} disabled={!!busy || !isStep || !blob || checks.block.length > 0}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}{busy || '코어 · 캐비티 만들기'}</Button>
        {out && <Button variant="outline" onClick={download} disabled={!!busy}><Download className="h-4 w-4" />{feed ? 'STEP 내려받기 (금형 전체 · 러너 · 냉각 회로 · 제품)' : mech ? 'STEP 내려받기 (코어 · 캐비티 · 슬라이드 · 핀 · 제품)' : 'STEP 내려받기 (코어 · 캐비티 · 제품)'}</Button>}
        {out && <Button variant="ghost" onClick={() => setOpen(!open)}>{open ? '금형 닫기' : '금형 열기'}</Button>}
        {out && <Button variant="ghost" onClick={() => setView({ rotX: 0.35, rotY: 0.7, zoom: 1 })}><RotateCcw className="h-4 w-4" />시점</Button>}
      </div>
      {error && <p className="text-caption text-destructive">{error}</p>}
      {parts && (
        <>
          <div className="flex flex-wrap gap-3 text-caption">
            {parts.map((p, i) => <label key={p.part_name} className="flex items-center gap-1"><input type="checkbox" checked={visible[i]} onChange={() => setHidden(visible[i] ? [...hidden, p.part_name] : hidden.filter((n) => n !== p.part_name))} />{p.part_name}</label>)}
          </div>
          <div className="relative h-[460px] overflow-hidden rounded-lg stage-bg">
            <MeasureCanvas parts={parts} bounds={bounds} visible={visible} selectedPart={-1} view={view} setView={setView} />
          </div>
          <div className="grid gap-2 rounded-lg bg-muted/40 px-3 py-2 text-caption sm:grid-cols-2">
            <p>금형 블록 {out.block_mm.join(' × ')} mm</p>
            <p>제품(수축 보정) {out.product_mm.join(' × ')} mm</p>
            <p>캐비티 두께 {out.cavity_h}mm · 강재 약 {steelKg(out.vol.cavity)}kg</p>
            <p>코어 두께 {out.core_h}mm · 강재 약 {steelKg(out.vol.core)}kg</p>
          </div>
          <RealMoldMech result={result} ucPlan={ucPlan} mech={mech} onBuilt={built} disabled={!!busy} />
          {mech
            ? <RealMoldFeed result={result} materialKey={materialKey} feed={feed} mechs={mech.mechs} onBuilt={fed} onCycle={cycled} disabled={!!busy} />
            : <p className="rounded-lg border border-dashed px-3 py-2 text-caption text-muted-foreground">4차 게이트 · 러너 · 냉각 회로는 3차 슬라이드 · 이젝터 배치를 마치면 열립니다 (냉각 회로가 핀 · 슬라이드를 피해 가야 하므로).</p>}
          {mech && <RealMoldPartEdit center={[bounds.center[0], bounds.center[1], out.parting_z]} ops={partOps} setOps={setPartOps} onBuilt={partBuilt} disabled={!!busy} />}
        </>
      )}
      <p className="text-micro text-muted-foreground">빼기 방향을 +Z(위)로 돌린 좌표로 만듭니다. 제품 바깥은 파팅 평면, 제품 안쪽(컵 · 하우징 안쪽 등)은 제품 살 속을 따라 나누므로 안쪽 강재는 코어로 갑니다. 단일 캐비티 기준 초안입니다. 가공 전에 금형 업체 설계자가 확인해야 합니다.</p>
    </section>
  );
}