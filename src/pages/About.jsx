import React from 'react';
import { useAuth } from '@/lib/AuthContext';
import useLandingLang from '@/lib/useLandingLang';
import { getHomePath } from '@/lib/menuPermissions';
import { tx, footer, guangdong, LANDING_LANGS } from '@/lib/landingContent';
import { COMPANY_FAQ, FAQ_TITLE, companyJsonLd } from '@/lib/companyFacts';
import { SITE, usePageSeo } from '@/lib/guides';
import { about } from '@/lib/aboutContent';
import { brand } from '@/lib/brandContent';
import BrandGuards from '@/components/landing/BrandGuards';
import LandingHeader from '@/components/landing/LandingHeader';
import LandingFooter from '@/components/landing/LandingFooter';
import '@/components/landing/landingMinimal.css';

export default function About() {
  const [lang, setLang] = useLandingLang();
  const { isAuthenticated, user, navigateToLogin } = useAuth();

  usePageSeo({ title: tx(about.title, lang), description: tx(about.desc, lang), url: `${SITE}/about`, jsonLd: companyJsonLd(LANDING_LANGS.indexOf(lang)) });

  return (
    <div lang={lang} className="landing-minimal font-landing text-landing-ink antialiased min-h-screen" style={{ wordBreak: lang === 'zh' ? 'normal' : 'keep-all' }}>
      <LandingHeader lang={lang} setLang={setLang} isAuthenticated={isAuthenticated} homePath={getHomePath(user)} onLogin={navigateToLogin} />
      <main className="max-w-[1200px] mx-auto px-5 lg:px-8 py-14">
        <div className="text-[12px] font-bold tracking-[.08em] text-landing-brand">{tx(about.eyebrow, lang)}</div>
        <h1 className="mt-3 text-[32px] md:text-[44px] font-extrabold tracking-[-1px] leading-[1.25]">{tx(brand.h2, lang)}</h1>
        <p className="mt-4 text-[20px] font-bold text-landing-ink2">{tx(about.sub, lang)}</p>
        <p className="mt-4 max-w-[820px] text-[16px] leading-[1.85] text-landing-muted">{tx(about.lead, lang)}</p>

        <h2 className="mt-14 text-[24px] font-extrabold tracking-[-.5px]">{tx(about.nameTitle, lang)}</h2>
        <div className="mt-5 max-w-[820px] space-y-3 text-[15.5px] leading-[1.85] text-landing-muted">
          {brand.story.map((s) => <p key={s[0]}>{tx(s, lang)}</p>)}
        </div>

        <h2 className="mt-14 text-[24px] font-extrabold tracking-[-.5px]">{tx(brand.guardsTitle, lang)}</h2>
        <div className="mt-6"><BrandGuards lang={lang} /></div>

        <h2 className="mt-14 text-[24px] font-extrabold tracking-[-.5px]">{tx(about.diffTitle, lang)}</h2>
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {about.diffs.map((d) => (
            <div key={d.t[0]} className="border border-landing-line rounded-[13px] p-6 bg-white">
              <h3 className="text-[17px] font-bold">{tx(d.t, lang)}</h3>
              <p className="mt-2 text-[14.5px] leading-[1.75] text-landing-muted">{tx(d.d, lang)}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-14 text-[24px] font-extrabold tracking-[-.5px]">{tx(about.teamTitle, lang)}</h2>
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          {about.team.map((m) => (
            <div key={m.t[0]} className="border border-landing-line rounded-[13px] p-6 bg-white">
              <h3 className="text-[17px] font-bold">{tx(m.t, lang)}</h3>
              <p className="mt-2 text-[14.5px] leading-[1.75] text-landing-muted">{tx(m.d, lang)}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-14 text-[24px] font-extrabold tracking-[-.5px]">{tx(about.locationTitle, lang)}</h2>
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          {footer.addresses.map((a) => (
            <div key={a.address} className="border border-landing-line rounded-[13px] p-6 bg-white">
              <h3 className="text-[17px] font-bold">{tx(a.label, lang)}</h3>
              <p className="mt-2 text-[14.5px] leading-[1.75] text-landing-ink2">{a.address}</p>
              {about.locationNotes[a.label[0]] && <p className="mt-2 text-[13.5px] leading-[1.7] text-landing-muted">{tx(about.locationNotes[a.label[0]], lang)}</p>}
            </div>
          ))}
        </div>

        <h2 className="mt-14 text-[24px] font-extrabold tracking-[-.5px]">{tx(about.areaTitle, lang)}</h2>
        <p className="mt-3 text-[16px] text-landing-muted">{tx(about.area, lang)}</p>
        <p className="mt-3 max-w-[820px] text-[15.5px] leading-[1.85] text-landing-muted">{tx(guangdong.body, lang)}</p>

        <h2 className="mt-14 text-[24px] font-extrabold tracking-[-.5px]">{tx(about.infoTitle, lang)}</h2>
        <dl className="mt-5 border border-landing-line rounded-[13px] bg-white divide-y divide-landing-line">
          {about.info.map((r) => (
            <div key={r.k[0]} className="flex flex-col sm:flex-row gap-1 sm:gap-6 px-6 py-3.5">
              <dt className="sm:w-32 shrink-0 text-[13px] font-bold text-landing-muted">{tx(r.k, lang)}</dt>
              <dd className="text-[14.5px] text-landing-ink">{tx(r.v, lang)}</dd>
            </div>
          ))}
        </dl>

        <h2 className="mt-14 text-[24px] font-extrabold tracking-[-.5px]">{tx(FAQ_TITLE, lang)}</h2>
        <div className="mt-5 border border-landing-line rounded-[13px] bg-white divide-y divide-landing-line">
          {COMPANY_FAQ.map(({ q, a }) => (
            <details key={q[0]} className="px-6 py-4">
              <summary className="cursor-pointer text-[15.5px] font-bold">{tx(q, lang)}</summary>
              <p className="mt-2 max-w-[820px] text-[14.5px] leading-[1.8] text-landing-muted">{tx(a, lang)}</p>
            </details>
          ))}
        </div>

        <div className="mt-14 rounded-[13px] bg-landing-tint p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <p className="text-[18px] font-bold">{tx(about.cta, lang)}</p>
          <div className="flex gap-2">
            <a href="/portfolio" className="border border-landing-line3 bg-white text-landing-ink2 text-sm font-bold px-5 py-3 rounded-[9px]">{tx(about.portfolioBtn, lang)}</a>
            <a href="/#contact" className="bg-landing-ink hover:bg-landing-brand-hover text-white text-sm font-bold px-5 py-3 rounded-[9px]">{tx(about.ctaBtn, lang)}</a>
          </div>
        </div>
      </main>
      <LandingFooter lang={lang} />
    </div>
  );
}