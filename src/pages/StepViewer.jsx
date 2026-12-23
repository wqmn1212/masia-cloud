import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { FileBox, Loader2, ShieldCheck, Upload } from 'lucide-react';
import LandingHeader from '@/components/landing/LandingHeader';
import LandingFooter from '@/components/landing/LandingFooter';
import FileDropArea from '@/components/files/FileDropArea';
import ViewerInquiryForm from '@/components/tools/ViewerInquiryForm';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import useLandingLang from '@/lib/useLandingLang';
import { getHomePath } from '@/lib/menuPermissions';
import { SITE, refDomain, usePageSeo } from '@/lib/guides';
import { parseStepFile } from '@/lib/stepParser';
import { VIEWER_FAQ, VIEWER_H1, VIEWER_LEAD, VIEWER_PATH, VIEWER_PRIVACY, VIEWER_SECTIONS, VIEWER_SEO } from '@/lib/stepViewerContent';
import { drawingFacts, fmtMb, fmtSize, fmtVolume, fmtWeight, openPlan, summarize, toViewerParts, weightOf, PC_LIMIT_MB, PHONE_LIMIT_MB, VIEWER_MATERIALS } from '@/lib/stepViewer';
import '@/components/landing/landingMinimal.css';

const CadViewer = lazy(() => import('@/components/prototype/develop/CadViewer'));

// 공개 도면 뷰어 — 로그인 없이 STEP 을 브라우저 안에서 열어 보고 그 도면으로 제조 문의를 보낸다.
// 문의를 보내기 전에는 도면 내용·파일 이름·치수를 어디로도 보내지 않는다 (방문 기록에도 넣지 않는다).
const SAMPLE = { url: '/samples/speaker-case.step.gz', name: '예시 도면: 휴대용 스피커 케이스' };
const VIEWS = [['iso', '입체'], ['front', '앞'], ['top', '위'], ['right', '옆']];
const SECTIONS = [['none', '없음'], ['y', '앞뒤'], ['x', '좌우']];
const isPhone = () => /Mobi/i.test(navigator.userAgent) || window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 700;

const chip = (on) => `min-h-[38px] rounded-lg border px-3 text-[13px] font-semibold ${on ? 'border-landing-brand bg-landing-tint text-landing-brand' : 'border-landing-line2 bg-white text-landing-ink2 hover:border-landing-brand'}`;

export default function StepViewer() {
  const [lang, setLang] = useLandingLang();
  const { isAuthenticated, user, navigateToLogin } = useAuth();
  const [st, setSt] = useState({ kind: 'idle' }); // idle · loading · ready · attach · error
  const [file, setFile] = useState(null); // 문의에 붙일 원본. 예시 도면이면 null
  const [dropped, setDropped] = useState(null); // 여는 중 취소한 도면은 문의에서도 뺀다
  const [explode, setExplode] = useState(0);
  const [section, setSection] = useState('none');
  const [selected, setSelected] = useState(null);
  const [material, setMaterial] = useState('');
  const [sec, setSec] = useState(0);
  const abort = useRef(null);
  const view = useRef(null);
  const formRef = useRef(null);
  const pickRef = useRef(null);

  usePageSeo({
    ...VIEWER_SEO, url: `${SITE}${VIEWER_PATH}`,
    jsonLd: { '@context': 'https://schema.org', '@type': 'WebApplication', name: 'AEGIS STEP 도면 뷰어', url: `${SITE}${VIEWER_PATH}`, description: VIEWER_SEO.description, applicationCategory: 'DesignApplication', operatingSystem: 'Web', inLanguage: 'ko-KR', offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' }, provider: { '@type': 'Organization', name: 'AEGIS Trade', url: SITE } },
  });
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (st.kind !== 'loading') return undefined;
    setSec(0);
    const t0 = Date.now();
    const id = setInterval(() => setSec(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => clearInterval(id);
  }, [st.kind]);

  // 문의 칸이 보이는 동안에는 아래 고정 단추를 숨긴다 (입력 칸을 가리지 않게)
  const [formSeen, setFormSeen] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setFormSeen(e.isIntersecting), { rootMargin: '0px 0px -120px 0px' });
    io.observe(formRef.current);
    return () => io.disconnect();
  }, []);

  const track = (result, sample) => base44.analytics.track({ eventName: 'step_viewer_open', properties: { result, sample, team: isAuthenticated, ref_domain: refDomain() } });

  const load = async (getBuffer, { name, slow = false, sample = false, original = null }) => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setFile(original); setSelected(null); setExplode(0); setSection('none');
    setSt({ kind: 'loading', name, slow });
    try {
      const buffer = await getBuffer(ctl.signal);
      const { parts: raw } = await parseStepFile(buffer, { signal: ctl.signal, ...(slow ? { deflection: 0.5, angular: 0.5 } : {}) });
      if (ctl.signal.aborted) return;
      const parts = toViewerParts(raw);
      setSt({ kind: 'ready', name, sample, parts, sum: summarize(parts) });
      track('ok', sample);
    } catch (e) {
      if (ctl.signal.aborted || abort.current !== ctl) return;
      setSt({ kind: 'error', name, message: e?.message || '도면을 열지 못했습니다.' });
      track('failed', sample);
    }
  };

  const openFile = (list) => {
    const f = Array.from(list || [])[0];
    if (!f) return;
    const plan = openPlan(f, isPhone());
    if (plan === 'open' || plan === 'slow') { load(() => f.arrayBuffer(), { name: f.name, slow: plan === 'slow', original: f }); return; }
    abort.current?.abort();
    setFile(plan === 'attach' ? f : null);
    setSt(plan === 'attach' ? { kind: 'attach', name: f.name } : {
      kind: 'error', name: f.name,
      message: { type: 'STEP(.step, .stp) 파일만 3D로 열 수 있습니다. 다른 형식은 아래 문의 칸에 붙여 보내 주세요.', empty: '빈 파일입니다. 원본 도면을 다시 골라 주세요.', big: `${PC_LIMIT_MB}MB 가 넘는 파일은 열 수 없습니다 (${fmtMb(f.size)}). 도면을 나누거나, 아래에 연락처를 남겨 주시면 받을 방법을 안내드립니다.` }[plan],
    });
  };
  const openSample = () => load(async (signal) => {
    const res = await fetch(SAMPLE.url, { signal });
    if (!res.ok) throw new Error('예시 도면을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
    return res.arrayBuffer();
  }, { name: SAMPLE.name, sample: true });
  const cancel = () => { abort.current?.abort(); setDropped(file); setFile(null); setSt({ kind: 'idle' }); };
  const goForm = () => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const ready = st.kind === 'ready';
  const weight = ready ? weightOf(st.sum.volume, material) : null;
  const facts = useMemo(() => (ready && file ? drawingFacts(file.name, st.sum, material, st.parts) : null), [ready, file, st, material]);
  const many = ready && st.parts.length > 1;

  return (
    <div lang="ko" className="landing-minimal min-h-screen bg-landing-page font-landing text-landing-ink antialiased">
      <LandingHeader lang={lang} setLang={setLang} isAuthenticated={isAuthenticated} homePath={getHomePath(user)} onLogin={navigateToLogin} />
      <main className="mx-auto max-w-[1200px] px-4 pb-28 pt-8 sm:px-6 lg:px-8 lg:pb-16 lg:pt-10">
        <h1 className="text-[27px] font-extrabold leading-[1.3] tracking-[-.8px] sm:text-[36px]">{VIEWER_H1}</h1>
        <p className="mt-2 text-[15px] leading-[1.7] text-landing-ink3 sm:text-[16px]">{VIEWER_LEAD}</p>
        <p className="mt-3 flex items-start gap-2 text-[13.5px] leading-[1.6] text-landing-ink3"><ShieldCheck className="mt-[2px] h-[18px] w-[18px] shrink-0 text-landing-brand" />{VIEWER_PRIVACY}</p>

        <input ref={pickRef} type="file" accept=".step,.stp" className="hidden" aria-label="STEP 파일 고르기" onChange={(e) => { openFile(e.target.files); e.target.value = ''; }} />
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0 space-y-4">
            <FileDropArea onFiles={openFile}>
              <div className="relative overflow-hidden rounded-2xl border border-landing-line bg-white">
                {ready ? (
                  <>
                    <div className="flex items-center gap-2 border-b border-landing-line px-4 py-2.5">
                      <FileBox className="h-4 w-4 shrink-0 text-landing-brand" />
                      <span className="min-w-0 flex-1 truncate text-[14px] font-bold">{st.name}</span>
                      <button type="button" onClick={() => pickRef.current.click()} className="shrink-0 rounded-lg px-2 py-1.5 text-[13px] font-bold text-landing-brand hover:bg-landing-tint">{st.sample ? '내 도면 열기' : '다른 도면'}</button>
                    </div>
                    <Suspense fallback={<div className="flex h-[340px] items-center justify-center lg:h-[520px]"><Loader2 className="h-6 w-6 animate-spin text-landing-muted" /></div>}>
                      <CadViewer key={st.name + st.sum.count + st.sum.size.join()} parts={st.parts} explode={explode} section={section} selected={selected} onSelect={setSelected} apiRef={view} className="h-[340px] !rounded-none !border-0 lg:h-[520px]" />
                    </Suspense>
                    <div className="space-y-3 border-t border-landing-line p-3 sm:p-4">
                      <div className="flex flex-wrap items-center gap-1.5"><span className="w-12 text-[12.5px] font-bold text-landing-muted">방향</span>{VIEWS.map(([k, t]) => <button key={k} type="button" className={chip(false)} onClick={() => view.current?.view(k)}>{t}</button>)}</div>
                      <div className="flex flex-wrap items-center gap-1.5"><span className="w-12 text-[12.5px] font-bold text-landing-muted">단면</span>{SECTIONS.map(([k, t]) => <button key={k} type="button" aria-pressed={section === k} className={chip(section === k)} onClick={() => setSection(k)}>{t}</button>)}</div>
                      {many && <label className="flex items-center gap-1.5"><span className="w-12 shrink-0 text-[12.5px] font-bold text-landing-muted">분해</span><input type="range" min="0" max="1" step="0.02" value={explode} onChange={(e) => setExplode(Number(e.target.value))} className="h-8 w-full max-w-[320px] accent-[#0066FF]" aria-label="부품 벌리기" /></label>}
                    </div>
                  </>
                ) : (
                  <div className="flex min-h-[340px] flex-col items-center justify-center gap-4 p-6 text-center lg:min-h-[480px]" aria-live="polite">
                    {st.kind === 'loading' ? (
                      <>
                        <Loader2 className="h-8 w-8 animate-spin text-landing-brand" />
                        <div><p className="max-w-[420px] truncate text-[15px] font-bold">{st.name}</p><p className="mt-1 text-[14px] text-landing-ink3">도면을 여는 중입니다 · {sec}초</p></div>
                        {st.slow && <p className="max-w-[360px] text-[13.5px] leading-[1.6] text-landing-muted">10MB가 넘는 도면은 컴퓨터에 따라 수십 초가 걸립니다. 이 화면을 닫지 말고 기다려 주세요.</p>}
                        <button type="button" onClick={cancel} className="rounded-[9px] border border-landing-line3 px-5 py-2.5 text-[14px] font-bold hover:border-landing-brand">취소</button>
                      </>
                    ) : (
                      <>
                        {st.kind === 'error' && <div role="alert" className="max-w-[480px] rounded-lg bg-landing-danger-bg px-4 py-3 text-[14px] leading-[1.6] text-landing-danger"><p className="break-all font-bold">{st.name}</p><p className="mt-1">{st.message}</p></div>}
                        {st.kind === 'attach' && <div className="max-w-[440px] rounded-lg bg-landing-tint-soft px-4 py-3 text-[14px] leading-[1.6] text-landing-ink2"><p className="break-all font-bold">{st.name}</p><p className="mt-1">휴대폰에서는 {PHONE_LIMIT_MB}MB까지 3D로 엽니다. 이 도면은 문의 칸에 붙여 두었습니다. 3D로 보려면 PC에서 열어 주세요.</p></div>}
                        {st.kind === 'idle' && <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-landing-tint"><Upload className="h-6 w-6 text-landing-brand" /></div>}
                        <div><p className="text-[17px] font-extrabold">STEP 파일을 여기에 놓으세요</p><p className="mt-1 text-[13.5px] text-landing-muted">.step, .stp · PC {PC_LIMIT_MB}MB, 휴대폰 {PHONE_LIMIT_MB}MB까지</p></div>
                        <div className="flex flex-col-reverse gap-2 sm:flex-row">
                          <button type="button" onClick={() => pickRef.current.click()} className="min-h-[46px] rounded-[10px] bg-landing-ink px-6 text-[15px] font-bold text-white hover:bg-landing-brand-hover">내 도면 열기</button>
                          <button type="button" onClick={openSample} className="min-h-[46px] rounded-[10px] border border-landing-line3 bg-white px-6 text-[15px] font-bold hover:border-landing-brand hover:text-landing-brand">예시 도면 보기</button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </FileDropArea>

            {ready && (
              <div className="rounded-2xl border border-landing-line bg-white p-4 sm:p-5">
                <h2 className="text-[17px] font-extrabold">도면 정보</h2>
                {st.sum.unitWarning && <p className="mt-3 rounded-lg bg-warning/10 px-3 py-2 text-[13.5px] leading-[1.6] text-warning-text">{st.sum.unitWarning}</p>}
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-[14.5px] sm:grid-cols-4">
                  <div className="col-span-2"><dt className="text-[12.5px] font-semibold text-landing-muted">전체 크기</dt><dd className="mt-0.5 font-bold">{fmtSize(st.sum.size)}</dd></div>
                  <div><dt className="text-[12.5px] font-semibold text-landing-muted">부품</dt><dd className="mt-0.5 font-bold">{st.sum.count}개</dd></div>
                  <div><dt className="text-[12.5px] font-semibold text-landing-muted">부피</dt><dd className="mt-0.5 font-bold">{st.sum.volume == null ? '계산 안 함' : fmtVolume(st.sum.volume)}</dd></div>
                </dl>
                {st.sum.volume == null ? (
                  <p className="mt-3 rounded-lg bg-landing-page px-3 py-2 text-[13.5px] leading-[1.6] text-landing-ink3">면이 열려 있는 부품이 {st.sum.open}개 있어 부피와 무게를 계산하지 않았습니다. CAD에서 속이 찬 솔리드로 다시 내보내면 계산할 수 있습니다. 문의는 이대로 보내셔도 됩니다.</p>
                ) : (
                  <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-landing-line pt-4">
                    <label className="flex items-center gap-2 text-[13.5px] font-semibold text-landing-ink2">재질
                      <select value={material} onChange={(e) => setMaterial(e.target.value)} className="h-10 rounded-lg border border-landing-line3 bg-white px-2.5 text-[14px] font-normal">
                        <option value="">고르기</option>{VIEWER_MATERIALS.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}
                      </select>
                    </label>
                    <p className="text-[14.5px]">{weight == null ? <span className="text-landing-muted">재질을 고르면 예상 무게가 나옵니다</span> : <>전체를 {material}로 만들면 약 <strong>{fmtWeight(weight)}</strong></>}</p>
                  </div>
                )}
                {many && (
                  <details className="mt-4 border-t border-landing-line pt-3">
                    <summary className="cursor-pointer text-[14px] font-bold">부품 목록 ({st.parts.length})</summary>
                    <ul className="mt-2 max-h-[280px] overflow-y-auto">
                      {st.parts.map((p) => (
                        <li key={p.id}><button type="button" aria-pressed={selected === p.id} onClick={() => setSelected(selected === p.id ? null : p.id)} className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-[13.5px] ${selected === p.id ? 'bg-landing-tint' : 'hover:bg-landing-page'}`}>
                          <span className="h-3 w-3 shrink-0 rounded-[3px] border border-black/10" style={{ background: p.color }} />
                          <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.name}</span><span className="block text-[12.5px] text-landing-muted">{fmtSize(p.size)}{p.closed ? ` · ${fmtVolume(p.volume)}` : ' · 열린 면'}</span></span>
                        </button></li>
                      ))}
                    </ul>
                  </details>
                )}
                <p className="mt-3 text-[12.5px] leading-[1.6] text-landing-muted">곡면을 어림해 계산한 참고용 값이라 실제와 0.5~2%쯤 다를 수 있습니다.</p>
              </div>
            )}
          </div>
          <div ref={formRef} className="scroll-mt-[150px] lg:scroll-mt-24">
            {ready && st.sample && <p className="mb-2 text-[13px] leading-[1.6] text-landing-muted">예시 도면은 문의에 붙지 않습니다. 내 도면을 열거나 파일을 붙여 주세요.</p>}
            <ViewerInquiryForm drawingFile={file} droppedFile={dropped} facts={facts} isTeam={isAuthenticated} />
          </div>
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-2">
          {VIEWER_SECTIONS.map((s) => (
            <div key={s.h}><h2 className="text-[20px] font-extrabold tracking-[-.4px]">{s.h}</h2><ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-[1.7] text-landing-ink3">{s.items.map((t) => <li key={t}>{t}</li>)}</ul></div>
          ))}
        </div>
        <h2 className="mt-12 text-[20px] font-extrabold tracking-[-.4px]">자주 묻는 질문</h2>
        <div className="mt-3 divide-y divide-landing-line rounded-2xl border border-landing-line bg-white px-5">
          {VIEWER_FAQ.map(([q, a]) => <details key={q} className="py-4"><summary className="cursor-pointer text-[15.5px] font-bold">{q}</summary><p className="mt-2 text-[14.5px] leading-[1.75] text-landing-ink3">{a}</p></details>)}
        </div>
        <p className="mt-6 text-[12.5px] leading-[1.6] text-landing-muted">도면 읽기: <a className="underline" href="https://github.com/kovacsv/occt-import-js" target="_blank" rel="noreferrer">occt-import-js</a>와 Open CASCADE Technology (<a className="underline" href="https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html" target="_blank" rel="noreferrer">LGPL 2.1</a>)</p>
      </main>
      {(ready || st.kind === 'attach') && !formSeen && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-landing-line bg-white/95 p-3 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
          <button type="button" onClick={goForm} className="min-h-[48px] w-full rounded-[11px] bg-landing-brand text-[15.5px] font-bold text-white">{st.sample ? '제조 문의하기' : '이 도면으로 제조 문의'}</button>
        </div>
      )}
      <LandingFooter lang={lang} />
    </div>
  );
}
