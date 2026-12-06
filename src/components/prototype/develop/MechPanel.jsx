import React, { useEffect, useMemo, useState } from 'react';
import { Cog, Wand2, Plus, Trash2, ChevronDown, ChevronUp, AlertTriangle, ShieldCheck, Scale, Check, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Card, Field } from '@/components/prototype/develop/DevBits';
import {
  JOINT_TYPES, normalizeJoint, suggestJoints, makeChecker, describeSweep, fixSuggestions, driveText, driveFeatures,
  tipStability, massModel, homeValue, partAxis, worldBox, DEFAULTS,
} from '@/lib/devkit/mechanism';

const AXES = [['x', [1, 0, 0], '좌우(X)'], ['-x', [-1, 0, 0], '좌우 반대(−X)'], ['y', [0, 1, 0], '위아래(Y)'], ['-y', [0, -1, 0], '위아래 반대(−Y)'], ['z', [0, 0, 1], '앞뒤(Z)'], ['-z', [0, 0, -1], '앞뒤 반대(−Z)']];
const axisKey = (a) => AXES.find(([, v]) => v.every((x, i) => Math.abs(x - (a?.[i] || 0)) < 1e-3))?.[0] || 'custom';
const round1 = (v) => Math.round(v * 10) / 10;
const ID = () => Math.random().toString(36).slice(2, 9);
const SEL = 'h-9 w-full rounded-md border bg-background px-2 text-label';
const fmt = (v, u) => `${round1(v)}${u}`;

/**
 * 기구 관절: 부품을 실제 축으로 움직이고(직접·뚜껑·서보·모터·릴레이·버튼), 움직이는 범위 동안 다른 부품과 닿는지 검사한다.
 * joints: 지금 쓰는 관절 (저장된 것 또는 자동 추정), auto: 아직 저장 안 된 자동 추정, onChange(next): 관절 저장 (보기 전용이면 없음)
 * s: 시뮬레이터 상태 (직접 조작 값 s.input.joints), onValue(id, v): 직접 조작 값 바꾸기, hits: 지금 닿는 부품 (3D 에서 계산)
 */
export default function MechPanel({ parts, features, links, lidPartId, joints, auto, onChange, s, onValue, hits = [], mass = {}, onMass, wall = DEFAULTS.wall }) {
  const editable = !!onChange;
  const [open, setOpen] = useState(null);
  const names = useMemo(() => new Map(parts.map((p) => [p.id, p.name || p.id])), [parts]);
  const nameOf = (id) => names.get(id) || id;
  const list = useMemo(() => joints.map(normalizeJoint), [joints]);

  // 움직임 검사 (관절을 고치면 잠깐 뒤에 다시 계산)
  const [sweeps, setSweeps] = useState({});
  const [checker, setChecker] = useState(null);
  const key = useMemo(() => JSON.stringify([list, parts.map((p) => [p.id, p.size, p.position, p.rotation_deg, p.shape])]), [list, parts]); // 시뮬레이션은 0.1초마다 다시 그리므로 미리 계산
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const c = makeChecker(parts, list, { wall });
        const out = {};
        c.joints.forEach((j) => { const r = c.sweep(j.id); out[j.id] = { r, fixes: editable ? fixSuggestions(c, j.id, r) : [] }; });
        setChecker(c); setSweeps(out);
      } catch { setSweeps({}); }
    }, 350);
    return () => clearTimeout(t);
  }, [key, wall]);

  const save = (next) => onChange?.(next.map(normalizeJoint));
  const patch = (id, p) => save(list.map((j) => (j.id === id ? { ...j, ...p } : j)));
  const remove = (id) => save(list.filter((j) => j.id !== id).map((j) => (j.parent === id ? { ...j, parent: null } : j)));
  // 한 부품은 한 관절에만: 다른 관절에서 빼고 넣는다
  const addPart = (id, pid) => save(list.map((j) => (j.id === id ? { ...j, part_ids: [...new Set([...j.part_ids, pid])] } : { ...j, part_ids: j.part_ids.filter((x) => x !== pid) })).filter((j) => j.part_ids.length));
  const autoFind = () => {
    const more = suggestJoints(parts, features, { links, lidPartId, existing: list });
    save([...list, ...more]);
  };
  const addJoint = () => {
    const used = new Set(list.flatMap((j) => j.part_ids));
    const p = parts.find((x) => !used.has(x.id) && x.layer !== 'SHELL') || parts.find((x) => !used.has(x.id));
    if (!p) return;
    const b = worldBox(p);
    const j = normalizeJoint({ id: ID(), name: `${p.name || '부품'} 움직임`, type: 'hinge', part_ids: [p.id], axis: partAxis(p), origin: b.min.map((v, i) => round1((v + b.max[i]) / 2)), min: 0, max: 90 });
    save([...list, j]);
    setOpen(j.id);
  };

  const current = (j) => {
    if (!s) return homeValue(j);
    const d = String(j.drive || 'manual');
    if (d === 'manual') return s.input.joints?.[j.id] ?? homeValue(j);
    if (d === 'lid') return j.min + (j.max - j.min) * (s.input.lid || 0);
    return null;
  };
  const used = new Set(list.flatMap((j) => j.part_ids));

  return (
    <Card title="기구 관절" icon={Cog} tag={auto ? '자동 추정' : list.length ? `${list.length}개` : null}
      actions={editable && <>
        <Button size="sm" variant="outline" onClick={autoFind} title="이름·위치로 뚜껑·문·서랍·팬·노브·버튼을 찾아 관절을 붙입니다"><Wand2 className="w-4 h-4" />자동으로 찾기</Button>
        <Button size="sm" variant="outline" onClick={addJoint}><Plus className="w-4 h-4" />관절 추가</Button>
      </>}>
      <p className="text-caption text-muted-foreground">뚜껑·문·서랍·팬·노브·버튼이 실제 축대로 움직입니다. 움직이는 동안 다른 부품과 겹치면 3D 에서 빨갛게 깜빡이고, 아래에 처음 닿는 각도·거리와 고치는 방법이 나옵니다.</p>
      <div className={`flex items-start gap-2 rounded-lg px-3 py-2 text-caption ${hits.length ? 'bg-destructive/10 text-destructive' : 'bg-secondary text-muted-foreground'}`} role="status">
        {hits.length ? <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" /> : <ShieldCheck className="mt-0.5 w-4 h-4 shrink-0" />}
        <span>{hits.length ? `지금 닿는 부품: ${hits.slice(0, 3).map((h) => `${nameOf(h.a)} ↔ ${nameOf(h.b)} ${h.depth} mm`).join(', ')}` : '지금 자세에서 닿는 부품 없음'}</span>
      </div>
      {auto && list.length > 0 && editable && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-caption">
          <span className="flex-1 min-w-[12rem]">부품 이름·위치로 찾은 관절입니다. 맞으면 저장하고, 고치면 바로 저장됩니다.</span>
          <Button size="sm" onClick={() => save(list)}><Save className="w-4 h-4" />이대로 저장</Button>
        </div>
      )}
      {!list.length && <p className="rounded-lg border border-dashed px-3 py-4 text-center text-caption text-muted-foreground">움직이는 부품을 찾지 못했습니다. {editable ? '"관절 추가"로 부품과 축을 정하세요.' : ''}</p>}

      <div className="space-y-2">
        {list.map((j) => {
          const T = JOINT_TYPES[j.type];
          const sw = sweeps[j.id];
          const cur = current(j);
          const manual = (j.drive || 'manual') === 'manual';
          const isOpen = open === j.id;
          const bad = sw && !sw.r.clear;
          return (
            <div key={j.id} className={`rounded-lg border p-3 space-y-2 ${bad ? 'border-destructive/40' : ''}`}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-label font-semibold">{j.name}</span>
                <span className="rounded bg-secondary px-1.5 py-0.5 text-micro text-muted-foreground">{T.label}</span>
                {j.parent && <span className="text-micro text-muted-foreground">↳ {list.find((x) => x.id === j.parent)?.name} 위</span>}
                <span className="ml-auto text-micro text-muted-foreground">{driveText(j, features)}{cur != null && j.type !== 'spin' ? ` · 지금 ${fmt(cur, T.unit)}` : ''}</span>
                {editable && <button type="button" onClick={() => setOpen(isOpen ? null : j.id)} className="rounded p-1 text-muted-foreground hover:bg-secondary" aria-label={isOpen ? '접기' : '고치기'} aria-expanded={isOpen}>{isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}</button>}
              </div>
              <p className="text-micro text-muted-foreground">움직이는 부품: {j.part_ids.map(nameOf).join(', ')}</p>
              {manual && s && onValue && (j.type === 'spin'
                ? <Field group label={`돌리는 속도 ${Math.round(s.input.joints?.[j.id] || 0)} %`}><Slider min={0} max={100} step={5} value={[Number(s.input.joints?.[j.id] || 0)]} onValueChange={([v]) => onValue(j.id, v)} aria-label={`${j.name} 속도`} /></Field>
                : <Slider min={j.min} max={j.max} step={j.type === 'press' ? 0.1 : j.type === 'slide' ? 0.5 : 1} value={[Number(cur ?? homeValue(j))]} onValueChange={([v]) => onValue(j.id, v)} aria-label={`${j.name} 움직이기`} />)}
              {sw && (
                <p className={`flex items-start gap-1.5 text-caption ${bad ? 'text-destructive' : sw.r.closest && sw.r.closest.gap < DEFAULTS.gapWarn ? 'text-warning-text' : 'text-success-text'}`}>
                  {bad ? <AlertTriangle className="mt-0.5 w-3.5 h-3.5 shrink-0" /> : <Check className="mt-0.5 w-3.5 h-3.5 shrink-0" />}
                  <span>{describeSweep(sw.r, nameOf)}</span>
                </p>
              )}
              {sw?.fixes?.length > 0 && (
                <ul className="space-y-1">
                  {sw.fixes.map((f) => (
                    <li key={f.text} className="flex flex-wrap items-center gap-2 rounded-md bg-warning/10 px-2.5 py-1.5 text-caption text-warning-text">
                      <span className="flex-1 min-w-[10rem]">{f.text}</span>
                      {f.patch && <Button size="sm" variant="outline" onClick={() => patch(j.id, f.patch)}>적용</Button>}
                    </li>
                  ))}
                </ul>
              )}
              {isOpen && editable && <JointEditor j={j} list={list} parts={parts} features={features} used={used} nameOf={nameOf} onPatch={(p) => patch(j.id, p)} onAddPart={(pid) => addPart(j.id, pid)} onRemove={() => remove(j.id)} />}
            </div>
          );
        })}
      </div>
      {checker?.ignored?.length > 0 && (() => {
        const list = (arr) => `${arr.slice(0, 4).map((x) => `${nameOf(x.a)}·${nameOf(x.b)}`).join(', ')}${arr.length > 4 ? ` 외 ${arr.length - 4}쌍` : ''}`;
        const holes = checker.ignored.filter((x) => x.opening), over = checker.ignored.filter((x) => !x.opening);
        return (
          <div className="space-y-0.5 text-micro text-muted-foreground">
            {holes.length > 0 && <p>외장에 지나갈 구멍이 있다고 보고 벽은 검사하지 않음: {list(holes)}. 구멍 크기는 3D 도면에서 확인하세요.</p>}
            {over.length > 0 && <p>검사 제외 (컨셉에서 원래 겹쳐 놓인 부품): {list(over)}. 일부러 겹친 것이 아니면 컨셉 3D 에서 위치를 고치세요.</p>}
          </div>
        );
      })()}
      <Stability parts={parts} joints={list} mass={mass} onMass={onMass} wall={wall} s={s} />
    </Card>
  );
}

function JointEditor({ j, list, parts, features, used, nameOf, onPatch, onAddPart, onRemove }) {
  const T = JOINT_TYPES[j.type];
  const drives = driveFeatures(features);
  const ak = axisKey(j.axis);
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  return (
    <div className="space-y-3 border-t pt-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="이름"><Input value={j.name} onChange={(e) => onPatch({ name: e.target.value })} className="h-9" /></Field>
        <Field label="종류" hint={T.note}>
          <select value={j.type} onChange={(e) => { const t = e.target.value; const d = JOINT_TYPES[t]; onPatch({ type: t, min: d.min, max: d.max }); }} className={SEL}>
            {Object.entries(JOINT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </Field>
        <Field label="움직이게 하는 것">
          <select value={j.drive || 'manual'} onChange={(e) => onPatch({ drive: e.target.value })} className={SEL}>
            <option value="manual">직접 움직이기 (슬라이더·3D 클릭)</option>
            <option value="lid">뚜껑 조작 (뚜껑 열림 감지와 같이)</option>
            {drives.map((f) => <option key={f.id} value={`f:${f.id}`}>{f.name} ({f.kind === 'servo' ? '각도' : f.kind === 'motor' ? '모터' : f.kind === 'relay' ? '릴레이·솔레노이드' : '누르는 동안'})</option>)}
          </select>
        </Field>
        <Field label="함께 붙어 움직이는 관절 (부모)">
          <select value={j.parent || ''} onChange={(e) => onPatch({ parent: e.target.value || null })} className={SEL}>
            <option value="">없음 (본체에 고정)</option>
            {list.filter((x) => x.id !== j.id && x.parent !== j.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
      </div>
      <Field group label="움직이는 부품 (한 부품은 한 관절에만)">
        <div className="flex flex-wrap items-center gap-1.5">
          {j.part_ids.map((pid) => (
            <span key={pid} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-caption">{nameOf(pid)}
              {j.part_ids.length > 1 && <button type="button" onClick={() => onPatch({ part_ids: j.part_ids.filter((x) => x !== pid) })} className="text-muted-foreground hover:text-destructive" aria-label={`${nameOf(pid)} 빼기`}>×</button>}
            </span>
          ))}
          <select value="" onChange={(e) => e.target.value && onAddPart(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-caption" aria-label="부품 더하기">
            <option value="">+ 부품 더하기</option>
            {parts.filter((p) => !j.part_ids.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}{used.has(p.id) ? ' (다른 관절에서 옮김)' : ''}</option>)}
          </select>
        </div>
      </Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={j.type === 'slide' || j.type === 'press' ? '움직이는 방향' : '회전축 방향'} hint="힌지는 오른손 법칙: 엄지가 축 방향일 때 손가락이 감기는 쪽이 + 입니다">
          <select value={ak} onChange={(e) => { const a = AXES.find(([k]) => k === e.target.value); if (a) onPatch({ axis: a[1] }); if (e.target.value === 'part') onPatch({ axis: partAxis(parts.find((p) => p.id === j.part_ids[0]) || {}) }); }} className={SEL}>
            {AXES.map(([k, , l]) => <option key={k} value={k}>{l}</option>)}
            <option value="part">첫 부품의 축 (원통·노브)</option>
            {ak === 'custom' && <option value="custom">부품 축 ({j.axis.map((x) => x.toFixed(2)).join(', ')})</option>}
          </select>
        </Field>
        {j.type !== 'slide' && j.type !== 'press' && (
          <Field group label="축이 지나는 점 (mm)">
            <div className="grid grid-cols-3 gap-1.5">
              {['X', 'Y', 'Z'].map((l, i) => <Input key={l} type="number" step="0.5" value={round1(j.origin[i])} onChange={(e) => onPatch({ origin: j.origin.map((v, k) => (k === i ? num(e.target.value, v) : v)) })} className="h-9 tabular-nums" aria-label={`축 ${l}`} />)}
            </div>
          </Field>
        )}
      </div>
      {j.type !== 'spin' && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Field label={`처음 (${T.unit})`}><Input type="number" step={j.type === 'press' ? 0.1 : 1} value={j.min} onChange={(e) => onPatch({ min: num(e.target.value, j.min) })} className="h-9 tabular-nums" /></Field>
          <Field label={`끝 (${T.unit})`}><Input type="number" step={j.type === 'press' ? 0.1 : 1} value={j.max} onChange={(e) => onPatch({ max: num(e.target.value, j.max) })} className="h-9 tabular-nums" /></Field>
          {String(j.drive || '').startsWith('f:') && !['servo', 'button', 'encoder', 'switch'].includes(features.find((f) => `f:${f.id}` === j.drive)?.kind) && (
            <Field label="끝까지 가는 시간 (초)"><Input type="number" step="0.1" min={0.1} value={j.travel_s} onChange={(e) => onPatch({ travel_s: Math.max(0.1, num(e.target.value, 1.5)) })} className="h-9 tabular-nums" /></Field>
          )}
        </div>
      )}
      <div className="flex justify-end"><Button size="sm" variant="ghost" className="text-destructive" onClick={onRemove}><Trash2 className="w-4 h-4" />관절 지우기</Button></div>
    </div>
  );
}

// 무게·넘어짐: 닫힌 자세와 지금 자세(뚜껑을 연 상태 등)로 몇 도에서 넘어지는지, 부품별 추정 무게(고칠 수 있음)
function Stability({ parts, joints, mass, onMass, wall, s }) {
  const [show, setShow] = useState(false);
  const closed = useMemo(() => tipStability(parts, joints, {}, { mass, wall }), [parts, joints, mass, wall]);
  const openVals = useMemo(() => Object.fromEntries(joints.filter((j) => j.type === 'hinge' || j.type === 'slide').map((j) => [j.id, j.max])), [joints]);
  const open = useMemo(() => (Object.keys(openVals).length ? tipStability(parts, joints, openVals, { mass, wall }) : null), [parts, joints, openVals, mass, wall]);
  const masses = useMemo(() => massModel(parts, mass, wall).sort((a, b) => b.g - a.g), [parts, mass, wall]);
  if (!closed) return null;
  const lim = DEFAULTS.tipMin;
  const tone = (a) => (a == null ? 'text-muted-foreground' : a < lim ? 'text-destructive' : a < lim + 5 ? 'text-warning-text' : 'text-success-text');
  const tiltNow = s ? Math.max(Math.abs(s.input.tilt.pitch), Math.abs(s.input.tilt.roll)) : 0;
  return (
    <div className="space-y-2 border-t pt-3">
      <p className="flex items-center gap-1.5 text-label font-semibold"><Scale className="w-4 h-4 text-primary" />무게·넘어짐</p>
      <div className="grid grid-cols-2 gap-2 text-caption sm:grid-cols-4">
        <div className="rounded-lg bg-secondary px-3 py-2"><p className="text-micro text-muted-foreground">추정 무게</p><p className="text-label font-semibold tabular-nums">{closed.mass_g} g</p></div>
        <div className="rounded-lg bg-secondary px-3 py-2"><p className="text-micro text-muted-foreground">무게중심 높이</p><p className="text-label font-semibold tabular-nums">{closed.height} mm</p></div>
        <div className="rounded-lg bg-secondary px-3 py-2"><p className="text-micro text-muted-foreground">닫힌 상태 넘어짐</p><p className={`text-label font-semibold tabular-nums ${tone(closed.angle)}`}>{closed.angle == null ? '—' : `${closed.side} ${closed.angle}°`}</p></div>
        <div className="rounded-lg bg-secondary px-3 py-2"><p className="text-micro text-muted-foreground">다 연 상태 넘어짐</p><p className={`text-label font-semibold tabular-nums ${tone(open?.angle)}`}>{open?.angle == null ? '—' : `${open.side} ${open.angle}°`}</p></div>
      </div>
      <p className="text-micro text-muted-foreground">가전 안전 기준(IEC 60335-1 20.1)은 10° 경사에서 넘어지지 않아야 합니다.{closed.rounded ? ' 바닥이 둥글어 닿는 면을 넓혀 잡은 근사입니다.' : ''}{tiltNow > 0 && closed.angle != null ? ` 지금 기울기 ${Math.round(tiltNow)}°: ${tiltNow >= closed.angle ? '이 각도면 실제로는 넘어집니다.' : '아직 버팁니다.'}` : ''}</p>
      <button type="button" onClick={() => setShow(!show)} className="flex items-center gap-1 text-caption text-primary" aria-expanded={show}>{show ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}부품별 무게 {onMass ? '보기·고치기' : '보기'}</button>
      {show && (
        <div className="max-h-72 overflow-y-auto rounded-lg border divide-y">
          {masses.map((m) => (
            <div key={m.id} className="flex items-center gap-2 px-3 py-1.5 text-caption">
              <span className="flex-1 min-w-0 truncate">{m.name}</span>
              <span className="hidden text-micro text-muted-foreground sm:inline">{m.override ? `추정 ${m.est} g` : m.how}</span>
              {onMass
                ? <Input type="number" min={0} step="1" value={m.override ? m.g : ''} placeholder={String(m.est)} onChange={(e) => onMass(m.id, e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0))} className="h-8 w-24 tabular-nums" aria-label={`${m.name} 무게 g`} />
                : <span className="w-20 text-right tabular-nums">{m.g} g</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
