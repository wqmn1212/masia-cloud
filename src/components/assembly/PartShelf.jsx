import React, { useEffect, useMemo, useState } from 'react';
import { CircuitBoard, FileBox, FileText, Loader2, Pencil, ScanText, Search, Upload } from 'lucide-react';
import { STD_PARTS, STD_KEYS } from '@/lib/cad/stdParts';
import { recipeSize } from '@/lib/cad/partRecipe';
import { PART_KINDS } from '../../../base44/shared/datasheet.ts';
import { BLOCKS, cleanSize } from '@/lib/assembly/model';
import { accuracyOf, unsureOf } from '@/lib/assembly/partData';
import { drawThumbs } from '@/components/assembly/thumbs';

const GROUPS = ['전체', '팀 부품', '치수로', '체결', '전자', '전원', '기구', '내 파일'];
const mine = 'col-span-full flex items-center gap-2 rounded-lg border bg-card px-2 py-2 text-left text-caption hover:border-primary disabled:opacity-60';
/** 이름에 없는 말로 찾아도 나오게 */
const ALSO = [[/나사|screw/, '볼트 피스'], [/전지|리튬/, '배터리 건전지 전지'], [/택트/, '버튼 스위치 tact'], [/usb/, '충전 포트 단자 type-c 타입씨'], [/led/, '램프 조명 엘이디'], [/인서트/, '인써트 너트'], [/모터/, '진동 바이브'], [/스피커/, '소리']];
const words = (k) => { const t = `${STD_PARTS[k].label} ${STD_PARTS[k].dims} ${k}`.toLowerCase(); return ALSO.reduce((a, [re, w]) => (re.test(t) ? `${a} ${w}` : a), t); };
const teamWords = (r) => { const t = `${r.name} ${r.maker || ''} ${r.part_no || ''} ${PART_KINDS[r.kind]?.label || ''}`.toLowerCase(); return ALSO.reduce((a, [re, w]) => (re.test(t) ? `${a} ${w}` : a), t); };
const short = (l) => l.replace(/ \(.*\)$/, '');

const drags = 'cursor-grab touch-none active:cursor-grabbing';
/** 치수만 넣어 만드는 부품: 기판·상자·원통 */
const BOX = { box: '상자', cyl: '원통', board: '기판' };
function BlockCard({ hold, tap }) {
  const [shape, setShape] = useState('board'), [sizes, setSizes] = useState(() => Object.fromEntries(Object.entries(BLOCKS).map(([k, b]) => [k, b.size])));
  const b = BLOCKS[shape], size = sizes[shape];
  const labels = shape === 'cyl' ? [['지름', 0], ['높이', 2]] : shape === 'board' ? [['가로', 0], ['세로', 1], ['두께', 2]] : [['가로', 0], ['세로', 1], ['높이', 2]];
  const src = () => ({ kind: 'block', shape, size: cleanSize(shape, size) });
  return (
    <div className="col-span-full rounded-lg border bg-card p-2">
      <div className="flex gap-1" role="tablist" aria-label="모양">
        {Object.entries(BOX).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={shape === k} onClick={() => setShape(k)} className={`flex-1 rounded px-1.5 py-0.5 text-micro ${shape === k ? 'bg-primary/10 font-semibold text-primary' : 'text-muted-foreground hover:bg-secondary'}`}>{l}</button>)}
      </div>
      <div className="mt-1 flex gap-1.5">
        {labels.map(([l, k]) => (
          <label key={l} className="min-w-0 flex-1 text-micro text-muted-foreground">{l}
            <input type="number" min={0.2} step={0.1} value={size[k]} onChange={(e) => setSizes((all) => ({ ...all, [shape]: all[shape].map((v, i) => (i === k ? e.target.value : v)) }))} className="mt-0.5 h-7 w-full rounded border bg-background px-1.5 text-caption tabular-nums text-foreground" />
          </label>
        ))}
      </div>
      <button type="button" aria-label={tap ? undefined : `${b.label} 끌어다 놓기`} {...hold(src, b.label)} className={`mt-1.5 flex w-full items-center justify-center gap-2 rounded-md border border-dashed py-1.5 text-caption font-medium hover:border-primary ${tap ? '' : drags}`}>
        <span className={`h-4 w-4 shrink-0 border ${shape === 'cyl' ? 'rounded-full' : 'rounded-sm'}`} style={{ background: b.color }} />{tap ? '이 크기로 넣기' : '이 크기로 끌어다 놓기'}
      </button>
    </div>
  );
}

// 부품함: 카드를 끌어다 화면에 놓는다. 누르기만 하면 커서를 따라다니다가 화면을 누를 때 놓인다
// tap(휴대폰): 누르면 바로 화면 가운데에 놓인다. 손가락으로 목록을 밀 수 있게 끌기는 받지 않는다
export default function PartShelf({ store, version, team, group, onGroup: setGroup, onGrab, onKeyAdd, onGrabTeam, onKeyTeam, onEditTeam, onSheet, onFiles, uploading, models, drawings, onModel, onDrawing, tap = false }) {
  const [q, setQ] = useState(''), [thumbs, setThumbs] = useState({}), [over, setOver] = useState(false);
  const count = STD_KEYS.filter((k) => store.get(`std:${k}`)).length;
  useEffect(() => { if (count === STD_KEYS.length) setThumbs(drawThumbs(store, STD_KEYS)); }, [count, store]);
  const keys = useMemo(() => STD_KEYS.filter((k) => (group === '전체' || STD_PARTS[k].group === group) && (!q.trim() || words(k).includes(q.trim().toLowerCase()))), [q, group, version]);
  const mates = useMemo(() => (group === '전체' || group === '팀 부품' ? team.filter((r) => !q.trim() || teamWords(r).includes(q.trim().toLowerCase())).slice(0, group === '전체' && !q.trim() ? 6 : 200) : []), [team, q, group]);
  const score = useMemo(() => accuracyOf(team), [team]);
  const blocks = group === '치수로' || (group === '전체' && !q.trim());
  const grab = (e, src, name) => { if (e.button !== 0) return; e.preventDefault(); onGrab(src, name, e); };
  const key = (e, src, name) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onKeyAdd(src, name); } };
  const hold = (src, name) => (tap ? { onClick: () => onKeyAdd(src(), name) } : { onPointerDown: (e) => grab(e, src(), name), onKeyDown: (e) => key(e, src(), name) });
  const holdTeam = (r) => (tap ? { onClick: () => onKeyTeam(r) } : { onPointerDown: (e) => { if (e.button !== 0) return; e.preventDefault(); onGrabTeam(r, e); }, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onKeyTeam(r); } } });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); onFiles([...e.dataTransfer.files]); }}
        className={`mx-2.5 flex cursor-pointer items-center gap-2.5 rounded-lg border border-dashed px-3 py-2 ${over ? 'border-primary bg-primary/10' : 'hover:bg-secondary/60'}`}>
        {uploading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" /> : <Upload className="h-4 w-4 shrink-0 text-primary" />}
        <span className="min-w-0"><span className="block text-caption font-semibold">{uploading || 'STEP·도면·부품표 넣기'}</span><span className="block text-micro text-muted-foreground">STEP, STL, PDF, DXF, DWG, 사진, 엑셀</span></span>
        <input type="file" multiple className="sr-only" accept=".step,.stp,.stl,.pdf,.dxf,.dwg,.png,.jpg,.jpeg,.webp,.xlsx,.csv" onChange={(e) => { onFiles([...e.target.files]); e.target.value = ''; }} />
      </label>
      {!tap && <label className={`mx-2.5 mt-1.5 flex items-center gap-2.5 rounded-lg border px-3 py-1.5 ${uploading ? 'opacity-60' : 'cursor-pointer hover:border-primary'}`}>
        <ScanText className="h-4 w-4 shrink-0 text-primary" /><span className="text-caption font-semibold">데이터시트로 부품 만들기</span>
        <input type="file" className="sr-only" aria-label="데이터시트로 부품 만들기" disabled={!!uploading} accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => { if (e.target.files[0]) onSheet(e.target.files[0]); e.target.value = ''; }} />
      </label>}
      <div className="relative mx-2.5 mt-1.5"><Search className="absolute left-2 top-1.5 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="부품 찾기 (M3, 전지, LED)" aria-label="부품 찾기" className="h-7 w-full rounded-md border bg-background pl-7 pr-2 text-caption" /></div>
      <div className={`mt-1.5 flex shrink-0 gap-1 px-2.5 ${tap ? 'overflow-x-auto' : 'flex-wrap'}`} role="tablist" aria-label="부품 종류">
        {GROUPS.map((g) => <button key={g} type="button" role="tab" aria-selected={group === g} onClick={() => setGroup(g)} className={`shrink-0 rounded-full py-0.5 ${tap ? 'px-3.5 text-caption' : 'px-2 text-micro'} ${group === g ? 'bg-foreground text-background' : 'bg-secondary text-muted-foreground hover:text-foreground'}`}>{g}</button>)}
      </div>
      <div className={`mt-1.5 grid min-h-0 flex-1 auto-rows-min gap-1.5 overflow-y-auto px-2.5 pb-3 ${tap ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-2'}`}>
        {blocks && <BlockCard hold={hold} tap={tap} />}
        {mates.map((r) => {
          const unsure = unsureOf(r), size = recipeSize(r.recipe).map((v) => Math.round(v * 100) / 100).join('×');
          return (
            <div key={r.id} className="group relative">
              <button type="button" {...holdTeam(r)} title={[r.name, r.maker, r.part_no, `${size} mm`].filter(Boolean).join(' · ')} className={`flex h-full w-full flex-col items-center rounded-lg border border-primary/40 bg-card p-1.5 text-center hover:border-primary ${tap ? '' : drags}`}>
                {r.thumb ? <img src={r.thumb} alt="" draggable={false} className="h-12 w-12" /> : <CircuitBoard className="m-3 h-6 w-6 text-muted-foreground" />}
                <span className="line-clamp-2 text-micro font-medium leading-tight">{r.name}</span>
                <span className="w-full truncate text-micro text-muted-foreground">{size}</span>
                {unsure > 0 && <span className="text-micro text-warning-text">확인 필요 {unsure}</span>}
              </button>
              {!tap && <button type="button" aria-label={`${r.name} 값 고치기`} onClick={() => onEditTeam(r)} className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md border bg-card text-muted-foreground opacity-0 hover:text-primary focus:opacity-100 group-hover:opacity-100"><Pencil className="h-3 w-3" /></button>}
            </div>
          );
        })}
        {group === '팀 부품' && !!score.read && <p className="col-span-full rounded-md bg-secondary px-2.5 py-2 text-micro text-muted-foreground">AI가 읽은 치수 {score.read}개 가운데 {score.right}개가 직원이 확인한 값과 같았습니다{score.split ? `. 두 번 읽은 값이 달라 직접 고른 치수는 ${score.split}개입니다` : ''}. (부품 {score.parts}종)</p>}
        {group === '팀 부품' && !mates.length && <p className="col-span-full py-4 text-center text-caption text-muted-foreground">{q.trim() ? '맞는 부품이 없습니다.' : `아직 만든 부품이 없습니다. ${tap ? '컴퓨터에서 ' : ''}살 부품의 데이터시트를 넣으면 값을 확인하고 3D 부품으로 만들어 여기에 모읍니다.`}</p>}
        {keys.map((k) => {
          const p = STD_PARTS[k], src = { kind: 'std', std: k }, name = short(p.label);
          return (
            <button key={k} type="button" disabled={tap && !store.get(`std:${k}`)} {...hold(() => src, name)} title={`${p.label} · ${p.dims} mm`} className={`flex flex-col items-center rounded-lg border bg-card p-1.5 text-center hover:border-primary ${tap ? '' : drags}`}>
              {thumbs[k] ? <img src={thumbs[k]} alt="" draggable={false} className="h-12 w-12" /> : <span className="flex h-12 w-12 items-center justify-center"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></span>}
              <span className="line-clamp-2 text-micro font-medium leading-tight">{name}</span>
              <span className="truncate text-micro text-muted-foreground">{p.dims}</span>
            </button>
          );
        })}
        {group === '내 파일' && models.map((f) => <button key={f.id} type="button" disabled={!!uploading} onClick={() => onModel(f)} className={mine}><FileBox className="h-4 w-4 shrink-0 text-primary" /><span className="min-w-0 flex-1 truncate">{f.name}</span><span className="shrink-0 text-micro text-primary">넣기</span></button>)}
        {group === '내 파일' && drawings.map((f) => <button key={f.id} type="button" onClick={() => onDrawing(f.id)} className={mine}><FileText className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{f.name}</span><span className="shrink-0 text-micro text-primary">{tap ? '보기' : '옆에 보기'}</span></button>)}
        {group === '내 파일' && !models.length && !drawings.length && <p className="col-span-full py-4 text-center text-caption text-muted-foreground">이 시제품에 올린 STEP·도면이 없습니다.</p>}
        {!['내 파일', '팀 부품'].includes(group) && !keys.length && !mates.length && !blocks && <p className="col-span-full py-4 text-center text-caption text-muted-foreground">맞는 부품이 없습니다. ‘치수로’에서 크기만 적어 넣을 수 있습니다.</p>}
      </div>
    </div>
  );
}
