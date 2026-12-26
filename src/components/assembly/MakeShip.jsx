import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, Download, FileArchive } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { boxCls } from '@/components/assembly/MakeMold';
import { factorySheet, leaksIn, readyList, usedRows, withMake } from '@/lib/assembly/make';
import { cadCall } from '@/lib/cad/cadClient';
import { moldReviewText } from '@/lib/protoSave';
import { errorText, signProtoFile } from '@/lib/prototypeApi';
import { translateFieldsToCN } from '@/lib/translate';
import { writeXlsx } from '@/lib/xlsxLite';
import { makeDeflatedZip, makeZip, safeName, uniquePaths } from '@/lib/zipStore';

const MINE = '통합 설계실 도면', MAX_EACH = 40;
const save2 = (file) => { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const Tick = ({ label, sub, on, onChange, disabled }) => <label className={`flex items-start gap-2 text-caption ${disabled ? 'opacity-50' : ''}`}><input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-primary" /><span className="min-w-0"><span className="block break-words">{label}</span>{sub && <span className="block text-micro text-muted-foreground">{sub}</span>}</span></label>;

// 확인과 공장 전달: 빠진 것을 살펴보고, 공장에 보낼 묶음(STEP, 한중 부품표, 금형 검토, 도면)을 만든다. 보내는 것은 사람이 한다
export default function MakeShip({ asm, title, project, card, apply, rows, molds, make, busy, setBusy, setTab, issues, checked, lost, live, unsure, review, solidData, keepFile, onDraw, onClose }) {
  const drawings = useMemo(() => (project.files || []).filter((f) => f.uri && ['DRAWING', 'MOLD_DRAWING'].includes(f.category) && /\.(pdf|dxf|dwg)$/i.test(f.name)), [project.files]);
  const [want, setWant] = useState({ step: true, each: true, bom: true, mold: true }), [picked, setPicked] = useState(null), chosen = picked || new Set(drawings.filter((f) => f.note === MINE).map((f) => f.id));
  const [cn, setCn] = useState({});
  const client = [card?.client_name].filter(Boolean), used = usedRows(rows), own = !leaksIn([project.title], client).length, name = make.name || (own ? project.title : ''), files = drawings.filter((f) => chosen.has(f.id));
  const leaks = leaksIn([name, ...used.map((r) => r.name), ...files.map((f) => f.name)], client);
  const list = readyList({ rows, issues, checked, lost, live, unsure, drawn: drawings.some((f) => f.note === MINE) }), bad = list.filter((l) => l.ok === false).length;
  const go = { fit: [onClose, '조립에서 보기'], run: [onClose, '조립에서 보기'], sheet: [onClose, '조립에서 보기'], mat: [() => setTab('bom'), '부품표에서 정하기'], mold: [() => setTab('mold'), '금형 검사 열기'], draw: [onDraw, '도면 만들기'] };
  const pick = (id, on) => { const next = new Set(chosen); if (on) next.add(id); else next.delete(id); setPicked(next); };

  const pack = async () => {
    const out = [], dir = safeName(name || '제품'), put = (path, data) => out.push({ name: `${dir}/${path}`, data }), missed = [];
    let zh = cn;
    if (want.bom && used.some((r) => !zh[r.key])) {
      setBusy('부품 이름을 중국어로 옮기는 중');
      const got = await translateFieldsToCN(Object.fromEntries(used.map((r, i) => [`n${i}`, r.name])));
      if (got.__translation_failed) missed.push('부품 이름 번역'); else { zh = Object.fromEntries(used.map((r, i) => [r.key, got[`n${i}`] || ''])); setCn(zh); }
    }
    if (want.step) {
      const r = await cadCall('assemblyStep', solidData(used.flatMap((x) => x.ids)), setBusy);
      put('01_조립_装配图.step', new Uint8Array(r.buffer)); missed.push(...r.missing.map((n) => `${n} 솔리드`));
    }
    if (want.each) for (const [i, m] of molds.slice(0, MAX_EACH).entries()) {
      setBusy(`${m.name} STEP 만드는 중`);
      const d = solidData([m.id]);
      try { const r = await cadCall('assemblyStep', { ...d, items: d.items.map((x) => ({ ...x, p: [0, 0, 0], q: [0, 0, 0, 1] })) }); if (r.count) put(`02_사출부품_注塑件/${String(i + 1).padStart(2, '0')}_${safeName(m.name)}.step`, new Uint8Array(r.buffer)); } catch (e) { console.error('part step', e); missed.push(`${m.name} STEP`); }
    }
    if (want.bom) put('03_부품표_零件表.xlsx', writeXlsx([{ name: '부품표 零件表', rows: factorySheet(rows, zh), widths: [8, 24, 22, 8, 16, 18, 14, 18, 16, 22, 12, 14, 10] }]));
    if (want.mold && molds.length) {
      const records = [];
      for (const m of molds) { setBusy(`${m.name} 금형 검사 중`); records.push({ ...(await review(m)).record, source_file_name: `${m.name}.step` }); }
      put('04_금형검토_模具审查.txt', new TextEncoder().encode(`\ufeff${moldReviewText(records)}`));
    }
    const paths = uniquePaths(files.map((f) => safeName(f.name)));
    for (const [i, f] of files.entries()) {
      setBusy(`${f.name} 담는 중`);
      const res = await fetch(await signProtoFile(project.id, f.id));
      if (!res.ok) { missed.push(f.name); continue; }
      put(`05_도면_图纸/${paths[i]}`, new Uint8Array(await res.arrayBuffer()));
    }
    if (!out.length) throw new Error('담을 것을 하나 이상 골라 주세요');
    setBusy('압축하는 중');
    return { file: new File([(await makeDeflatedZip(out)) || makeZip(out)], `${dir.replace(/ /g, '_')}_공장전달_${new Date(Date.now() + 9 * 3600_000).toISOString().slice(2, 10).replace(/-/g, '')}.zip`, { type: 'application/zip' }), n: out.length, missed };
  };
  const run = async (keep) => {
    try {
      const { file, n, missed } = await pack();
      if (keep) { setBusy('자료함에 저장하는 중'); await keepFile(file, 'MFG', '통합 설계실 공장 전달 묶음'); } else save2(file);
      toast({ title: keep ? `시제품 자료함에 저장했습니다 (파일 ${n}개)` : `파일 ${n}개를 묶어 내려받았습니다`, description: missed.length ? `들어가지 못한 것: ${missed.slice(0, 4).join(', ')}` : '열어서 확인한 다음 공장에 보내세요.' });
    } catch (e) { if (!e.cancelled) toast({ title: '묶음을 만들지 못했습니다', description: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_400px]">
      <section className="min-h-0 overflow-y-auto p-6" aria-label="보내기 전 확인">
        <div className="mx-auto max-w-2xl">
          <h3 className="text-title font-semibold">{bad ? `고칠 것이 ${bad}가지 있습니다` : list.some((l) => l.ok === null) ? '아직 확인하지 않은 것이 있습니다' : '보낼 준비가 됐습니다'}</h3>
          <p className="mt-1 text-caption text-muted-foreground">{title} · 부품 {used.reduce((n, r) => n + r.qty, 0)}개, {used.length}종 (사출 {molds.length}종)</p>
          <ul className="mt-4 divide-y rounded-xl border bg-card">
            {list.map((l) => (
              <li key={l.key} className="flex items-center gap-3 px-4 py-3">
                {l.ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success-text" aria-label="됨" /> : l.ok === false ? <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-label="고쳐야 함" /> : <CircleDashed className="h-5 w-5 shrink-0 text-muted-foreground" aria-label="아직" />}
                <span className="min-w-0 flex-1"><span className="block text-label font-medium">{l.label}</span><span className="block text-caption text-muted-foreground">{l.text}</span></span>
                {!l.ok && <Button size="sm" variant="outline" disabled={!!busy} onClick={go[l.key][0]}>{go[l.key][1]}</Button>}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-micro text-muted-foreground">겹침과 금형 검사는 모양만 보고 하는 사전 확인이고, 작동은 어림 계산입니다. 강도, 정밀 공차, 최종 금형 도면은 공장과 따로 확인해야 합니다.</p>
        </div>
      </section>
      <aside className="min-h-0 space-y-4 overflow-y-auto border-l bg-card p-4" aria-label="공장에 보낼 묶음">
        <div><h3 className="text-label font-semibold">공장에 보낼 묶음</h3><p className="text-micro text-muted-foreground">파일 하나(ZIP)로 묶습니다. 단가와 고객사 이름은 넣지 않습니다.</p></div>
        <label className="block text-micro text-muted-foreground">공장에 보일 제품 이름<input value={make.name ?? ''} maxLength={60} placeholder={name || '예: 탁상 조명'} onChange={(e) => apply((a) => withMake(a, { name: e.target.value }), 'makename')} className={boxCls} /></label>
        <div className="space-y-2.5">
          <Tick label="조립 STEP" sub="지금 놓은 자리 그대로" on={want.step} onChange={(step) => setWant({ ...want, step })} />
          <Tick label={`사출 부품 STEP 따로 (${molds.length}종)`} on={want.each && molds.length > 0} disabled={!molds.length} onChange={(each) => setWant({ ...want, each })} />
          <Tick label="부품표 엑셀" sub="한국어와 중국어. 단가 없음" on={want.bom} onChange={(bom) => setWant({ ...want, bom })} />
          <Tick label="금형 검토 글" sub="한국어와 중국어. 검사하지 않은 부품은 지금 검사합니다" on={want.mold && molds.length > 0} disabled={!molds.length} onChange={(mold) => setWant({ ...want, mold })} />
        </div>
        <div role="group" aria-label="같이 넣을 도면" className="space-y-2 border-t pt-3"><p className="text-caption font-semibold">같이 넣을 도면</p>
          {drawings.length ? drawings.map((f) => <Tick key={f.id} label={f.name} sub={f.note || ''} on={chosen.has(f.id)} onChange={(on) => pick(f.id, on)} />) : <p className="text-caption text-muted-foreground">자료함에 도면이 없습니다. <button type="button" onClick={onDraw} className="text-primary">도면 만들기</button></p>}
        </div>
        {leaks.length > 0 && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-caption text-destructive">고객사 이름이 들어 있습니다: {leaks.slice(0, 3).join(', ')}. 이름을 바꾸거나 빼야 묶을 수 있습니다.</p>}
        {!client.length && <p className="rounded-lg bg-warning/10 px-3 py-2 text-caption">연결된 업무 카드에서 고객사 이름을 찾지 못해 확인하지 못했습니다. 이름에 고객사가 들어 있는지 직접 봐 주세요.</p>}
        {files.length > 0 && <p className="text-micro text-muted-foreground">도면 안에 적힌 글자는 확인하지 못합니다. 고객사 이름이 없는지 열어 보세요.</p>}
        <div className="space-y-2 border-t pt-3">
          <Button className="w-full" disabled={!!busy || leaks.length > 0 || !used.length} onClick={() => run(false)}><Download className="h-4 w-4" />묶어서 내려받기</Button>
          <Button variant="outline" className="w-full" disabled={!!busy || leaks.length > 0 || !used.length} onClick={() => run(true)}><FileArchive className="h-4 w-4" />묶어서 시제품 자료함에 저장</Button>
          <p className="text-micro text-muted-foreground">공장에 보내는 것은 직접 하셔야 합니다. 여기서 자동으로 나가지 않습니다.</p>
        </div>
      </aside>
    </div>
  );
}
