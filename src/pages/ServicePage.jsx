import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import useLandingLang from '@/lib/useLandingLang';
import { getHomePath } from '@/lib/menuPermissions';
import LandingHeader from '@/components/landing/LandingHeader';
import LandingFooter from '@/components/landing/LandingFooter';
import ServiceTable from '@/components/services/ServiceTable';
import ViewerInquiryForm from '@/components/tools/ViewerInquiryForm';
import { usePageSeo } from '@/lib/guides';
import { serviceBySlug, serviceJsonLd } from '@/lib/serviceContent';
import { SERVICE_LIST, servicePath, serviceUrl } from '@/lib/serviceList';
import { VIEWER_PATH } from '@/lib/stepViewerContent';
import '@/components/landing/landingMinimal.css';

// 서비스 소개 (/services/<slug>.html) — 검색과 AI 답변에서 바로 들어오는 페이지. 글은 serviceContent.js 하나로 정적 HTML 과 같이 쓴다.
const WRAP = 'mx-auto max-w-[1120px] px-5 lg:px-8';
const H2 = 'text-[23px] font-extrabold leading-[1.35] tracking-[-.6px] sm:text-[28px]';
const LINK = 'font-bold text-landing-brand underline underline-offset-4';

export default function ServicePage({ slug }) {
  const s = serviceBySlug(slug);
  const [lang, setLang] = useLandingLang();
  const { isAuthenticated, user, navigateToLogin } = useAuth();
  const formRef = useRef(null);
  const [formSeen, setFormSeen] = useState(false);
  usePageSeo({ title: s.title, description: s.description, url: serviceUrl(s.slug), jsonLd: serviceJsonLd(s) });

  // 신청 양식이 화면에 없을 때만 휴대폰 아래 고정 단추를 보인다
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setFormSeen(e.isIntersecting));
    io.observe(formRef.current);
    return () => io.disconnect();
  }, []);
  const toForm = () => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const cta = `${s.formTitle || '제조 문의'}하기`;

  return (
    <div lang="ko" className="landing-minimal min-h-screen bg-landing-page font-landing text-landing-ink antialiased" style={{ wordBreak: 'keep-all', overflowWrap: 'break-word' }}>
      <LandingHeader lang={lang} setLang={setLang} isAuthenticated={isAuthenticated} homePath={getHomePath(user)} onLogin={navigateToLogin} />
      <main className="pb-24 lg:pb-0">
        <div className="border-b border-landing-line bg-white">
          <div className={`${WRAP} grid items-center gap-9 py-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-14 lg:py-16`}>
            <div>
              <p className="text-[14px] font-bold text-landing-brand">{s.name}</p>
              <h1 className="mt-3 text-[31px] font-extrabold leading-[1.26] tracking-[-1.2px] sm:text-[44px] sm:tracking-[-1.8px]">{s.h1.map((t) => <span key={t} className="block">{t}</span>)}</h1>
              <p className="mt-5 max-w-[36em] text-[16px] leading-[1.75] text-landing-ink3 sm:text-[17px]">{s.lead}</p>
              <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
                <button type="button" onClick={toForm} className="min-h-[50px] rounded-[11px] bg-landing-brand px-6 text-[16px] font-bold text-white hover:bg-landing-brand-hover">{cta}</button>
                {s.viewer && <a href={VIEWER_PATH} className={`text-[15px] ${LINK}`}>STEP 도면 먼저 열어 보기</a>}
              </div>
            </div>
            <figure className="m-0">
              <img src={s.image.src} width={s.image.w} height={s.image.h} alt={s.image.alt} className="h-auto w-full rounded-2xl border border-landing-line bg-white" />
              <figcaption className="mt-2.5 text-[13.5px] leading-[1.6] text-landing-muted">{s.image.caption}</figcaption>
            </figure>
          </div>
          <dl className={`${WRAP} grid grid-cols-2 gap-x-6 gap-y-5 pb-10 lg:grid-cols-4 lg:pb-14`}>
            {s.facts.map(([k, v]) => <div key={k}><dt className="text-[13.5px] text-landing-muted">{k}</dt><dd className="mt-1 text-[15.5px] font-bold leading-[1.5]">{v}</dd></div>)}
          </dl>
        </div>

        <div className={`${WRAP} py-14 lg:py-20`}>
          <h2 className={H2}>{s.scopeTitle}</h2>
          <dl className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {s.scope.map(([h, d]) => <div key={h}><dt className="text-[17px] font-bold">{h}</dt><dd className="mt-1.5 text-[15px] leading-[1.75] text-landing-ink3">{d}</dd></div>)}
          </dl>
        </div>

        <div className="border-y border-landing-line bg-white">
          <div className={`${WRAP} space-y-14 py-14 lg:py-20`}>
            {s.tables.map((t) => (
              <div key={t.title}>
                <h2 className={H2}>{t.title}</h2>
                <ServiceTable head={t.head} rows={t.rows} />
                {t.note && <p className="mt-3 text-[13.5px] leading-[1.7] text-landing-muted">{t.note}</p>}
                {t.link && <p className="mt-3 text-[15px]"><a href={t.link[1]} className={LINK}>{t.link[0]}</a></p>}
              </div>
            ))}
            <div>
              <h2 className={H2}>{s.fitTitle}</h2>
              <ul className="mt-5 max-w-[46em] list-disc space-y-2.5 pl-5 text-[15.5px] leading-[1.75] text-landing-ink3">{s.fit.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          </div>
        </div>

        <div className={`${WRAP} py-14 lg:py-20`}>
          <h2 className={H2}>{s.stepsTitle}</h2>
          <ol className="mt-7 grid gap-6 sm:grid-cols-2 sm:gap-8 lg:grid-cols-4">
            {s.steps.map(([h, d], i) => (
              <li key={h}><span className="flex h-9 w-9 items-center justify-center rounded-full bg-landing-brand text-[15px] font-bold text-white">{i + 1}</span><p className="mt-3 text-[17px] font-bold">{h}</p><p className="mt-1 text-[15px] leading-[1.7] text-landing-ink3">{d}</p></li>
            ))}
          </ol>
          <h2 className={`mt-16 ${H2}`}>자주 묻는 질문</h2>
          <div className="mt-5 divide-y divide-landing-line rounded-2xl border border-landing-line bg-white px-5">
            {s.faq.map(([q, a]) => <details key={q} className="py-4"><summary className="cursor-pointer text-[16px] font-bold">{q}</summary><p className="mt-2 max-w-[52em] text-[15px] leading-[1.75] text-landing-ink3">{a}</p></details>)}
          </div>
        </div>

        <div className="border-t border-landing-line bg-white">
          <div className={`${WRAP} grid items-start gap-8 py-14 lg:grid-cols-[minmax(0,1fr)_460px] lg:grid-rows-[auto_1fr] lg:gap-x-14 lg:gap-y-10 lg:py-20`}>
            <div>
              <h2 className={H2}>필요한 내용만 적어 보내 주세요</h2>
              <p className="mt-3 max-w-[34em] text-[15.5px] leading-[1.75] text-landing-ink3">영업일 기준 1일 안에 담당자가 답변드립니다. 상담은 무료이며, 보내 주신 도면과 파일은 비공개로 보관합니다.</p>
            </div>
            <div ref={formRef} id="apply" className="scroll-mt-24 lg:col-start-2 lg:row-span-2 lg:row-start-1"><ViewerInquiryForm service={s} isTeam={isAuthenticated} /></div>
            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-1">
              <LinkList title="함께 읽으면 좋은 글" items={s.guides.map(([t, g]) => [t, `/guides/${g}`])} />
              <LinkList title="다른 서비스" items={SERVICE_LIST.filter((x) => x.slug !== s.slug).map((x) => [x.name, servicePath(x.slug)])} />
            </div>
          </div>
        </div>
      </main>
      {!formSeen && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-landing-line bg-white p-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:hidden">
          <button type="button" onClick={toForm} className="mx-auto block min-h-[50px] w-full max-w-[460px] rounded-[11px] bg-landing-brand text-[16px] font-bold text-white hover:bg-landing-brand-hover">{cta}</button>
        </div>
      )}
      <LandingFooter lang={lang} />
    </div>
  );
}

function LinkList({ title, items }) {
  return (
    <div>
      <h3 className="text-[16px] font-bold">{title}</h3>
      <ul className="mt-3 space-y-2.5 text-[15px]">{items.map(([t, href]) => <li key={href}><a href={href} className="text-landing-ink2 underline underline-offset-4 hover:text-landing-brand">{t}</a></li>)}</ul>
    </div>
  );
}
