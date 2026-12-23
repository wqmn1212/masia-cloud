import React, { useEffect, useRef, useState } from 'react';
import LandingFooter from '@/components/landing/LandingFooter';
import ViewerInquiryForm from '@/components/tools/ViewerInquiryForm';
import { useAuth } from '@/lib/AuthContext';
import { SITE, usePageSeo } from '@/lib/guides';
import { QC_CASES, QC_FAQ, QC_FREE, QC_H1, QC_LEAD, QC_PATH, QC_POINTS, QC_PRICE, QC_RESULT, QC_SAMPLE, QC_SEO, QC_STEPS } from '@/lib/quoteCheckContent';
import '@/components/landing/landingMinimal.css';

// 견적 검증 신청 (/quote-check.html) — 인스타 광고·소개서에서 로그인 없이 연다.
// 광고를 보고 온 사람이 옆길로 새지 않게 위쪽 메뉴는 두지 않고, 신청 양식을 첫 화면 가까이에 둔다.
const H2 = 'text-[23px] font-extrabold leading-[1.35] tracking-[-.6px] sm:text-[27px]';

export default function QuoteCheck() {
  const { isAuthenticated } = useAuth();
  const formRef = useRef(null);
  const [formSeen, setFormSeen] = useState(true);
  usePageSeo({ ...QC_SEO, url: `${SITE}${QC_PATH}` });

  // 신청 양식이 화면에 없을 때만 아래 고정 단추를 보인다
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setFormSeen(e.isIntersecting));
    io.observe(formRef.current);
    return () => io.disconnect();
  }, []);

  return (
    <div lang="ko" className="landing-minimal min-h-screen bg-landing-page font-landing text-landing-ink antialiased" style={{ wordBreak: 'keep-all', overflowWrap: 'break-word' }}>
      <div className="border-b border-landing-line bg-white">
        <div className="mx-auto flex h-[60px] max-w-[1120px] items-center px-5 lg:px-8">
          <a href="/" aria-label="AEGIS 홈페이지"><img src="/brochure/img/logo.png" alt="AEGIS" width="96" height="22" className="h-[22px] w-auto" /></a>
        </div>
      </div>
      <main className="pb-24 lg:pb-0">
        <div className="mx-auto grid max-w-[1120px] items-start gap-8 px-5 py-9 lg:grid-cols-[minmax(0,1fr)_430px] lg:gap-14 lg:px-8 lg:py-16">
          <div>
            <h1 className="text-[31px] font-extrabold leading-[1.26] tracking-[-1.2px] sm:text-[46px] sm:tracking-[-2px]">{QC_H1.map((t) => <span key={t} className="block">{t}</span>)}</h1>
            <p className="mt-4 max-w-[34em] text-[16px] leading-[1.7] text-landing-ink3 sm:text-[17.5px]">{QC_LEAD}</p>
            <p className="mt-6 text-[30px] font-extrabold tracking-[-1px]">1건 {QC_PRICE} <span className="text-[15px] font-semibold tracking-normal text-landing-muted">부가세 별도</span></p>
            <p className="mt-1 text-[14.5px] leading-[1.6] text-landing-ink3">{QC_FREE}</p>
            <div className="mt-10 hidden lg:block"><Sample /></div>
          </div>
          <div ref={formRef} id="apply" className="scroll-mt-4"><ViewerInquiryForm kind="quote" isTeam={isAuthenticated} /></div>
          <div className="lg:hidden"><Sample /></div>
        </div>

        <div className="border-t border-landing-line bg-white">
          <div className="mx-auto max-w-[1120px] px-5 py-14 lg:px-8 lg:py-20">
            <h2 className={H2}>견적서에서 이 네 가지를 봅니다</h2>
            <dl className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2">
              {QC_POINTS.map(([h, d]) => <div key={h}><dt className="text-[17.5px] font-bold">{h}</dt><dd className="mt-1.5 text-[15.5px] leading-[1.7] text-landing-ink3">{d}</dd></div>)}
            </dl>
            <h2 className={`mt-16 ${H2}`}>실제 업무에서 찾아낸 문제입니다</h2>
            <div className="mt-7 grid gap-4 sm:grid-cols-2">
              {QC_CASES.map(([h, d]) => <div key={h} className="rounded-2xl bg-landing-page p-6"><p className="text-[17px] font-bold leading-[1.5]">{h}</p><p className="mt-2 text-[15px] leading-[1.7] text-landing-ink3">{d}</p></div>)}
            </div>
            <p className="mt-3 text-[13.5px] text-landing-muted">고객 보호를 위해 회사와 제품은 밝히지 않습니다.</p>
          </div>
        </div>

        <div className="mx-auto max-w-[1120px] px-5 py-14 lg:px-8 lg:py-20">
          <h2 className={H2}>이렇게 진행합니다</h2>
          <ol className="mt-7 grid gap-6 sm:grid-cols-3 sm:gap-8">
            {QC_STEPS.map(([h, d], i) => (
              <li key={h}><span className="flex h-9 w-9 items-center justify-center rounded-full bg-landing-brand text-[15px] font-bold text-white">{i + 1}</span><p className="mt-3 text-[17px] font-bold">{h}</p><p className="mt-1 text-[15px] leading-[1.7] text-landing-ink3">{d}</p></li>
            ))}
          </ol>
          <h2 className={`mt-16 ${H2}`}>자주 묻는 질문</h2>
          <div className="mt-5 divide-y divide-landing-line rounded-2xl border border-landing-line bg-white px-5">
            {QC_FAQ.map(([q, a]) => <details key={q} className="py-4"><summary className="cursor-pointer text-[16px] font-bold">{q}</summary><p className="mt-2 text-[15px] leading-[1.75] text-landing-ink3">{a}</p></details>)}
          </div>
          <p className="mt-6 text-[14.5px] text-landing-ink3">이지스가 하는 일은 <a href="/brochure/service.html" className="font-bold text-landing-brand underline underline-offset-4">서비스 소개서</a>에서 볼 수 있습니다.</p>
        </div>
      </main>
      {!formSeen && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-landing-line bg-white p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="mx-auto block min-h-[50px] w-full max-w-[460px] rounded-[11px] bg-landing-brand text-[16px] font-bold text-white hover:bg-landing-brand-hover">견적 검증 신청하기</button>
        </div>
      )}
      <LandingFooter lang="ko" />
    </div>
  );
}

// 받게 될 결과물의 모양 (가상의 제품)
function Sample() {
  return (
    <figure className="m-0">
      <div className="overflow-hidden rounded-2xl border border-landing-line bg-white">
        <div className="flex items-baseline justify-between gap-3 px-5 pb-3 pt-5"><p className="text-[17px] font-extrabold">{QC_SAMPLE.title}</p><p className="shrink-0 text-[13.5px] font-semibold text-landing-muted">검토 의견서</p></div>
        <table className="w-full text-left text-[14px] leading-[1.55] sm:text-[14.5px]">
          <thead><tr className="border-y border-landing-line text-[13px] text-landing-muted"><th scope="col" className="w-[23%] py-2 pl-5 font-semibold">항목</th><th scope="col" className="w-[27%] py-2 pr-3 font-semibold">받은 견적서</th><th scope="col" className="bg-landing-tint-soft px-3 py-2 font-semibold text-landing-brand">확인할 점</th></tr></thead>
          <tbody>{QC_SAMPLE.rows.map(([a, b, c]) => <tr key={a} className="border-b border-landing-line align-top"><th scope="row" className="py-3 pl-5 font-bold">{a}</th><td className="py-3 pr-3 text-landing-ink3">{b}</td><td className="bg-landing-tint-soft px-3 py-3 font-semibold">{c}</td></tr>)}</tbody>
        </table>
        <p className="px-5 py-4 text-[14.5px] leading-[1.6]"><b>협상 포인트</b> {QC_SAMPLE.ask}</p>
      </div>
      <figcaption className="mt-2 text-[13px] text-landing-muted">의견서 모양을 보여 드리는 가상의 예입니다. 결과물: {QC_RESULT}</figcaption>
    </figure>
  );
}
