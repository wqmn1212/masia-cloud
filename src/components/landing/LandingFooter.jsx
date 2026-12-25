import React from 'react';
import { footer, tx } from '@/lib/landingContent';
import { SERVICE_LIST, servicePath } from '@/lib/serviceList';
import { CONTACT_EMAIL, PRIVACY_PATH, homeForm } from '@/lib/homeInquiry';

export default function LandingFooter({ lang }) {
  return (
    <footer className="border-t border-landing-line bg-white px-5 lg:px-8 py-10">
      <div className="max-w-[1200px] mx-auto flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-6">
        <span className="text-[19px] font-extrabold tracking-[-0.5px] text-landing-ink leading-none">AEGIS</span>
        <div className="text-[13px] text-landing-muted2">{tx(footer.tagline, lang)}</div>
        <div className="flex-1" />
        <a href="/guides" className="text-[13px] font-semibold text-landing-ink2 hover:text-landing-brand">{tx(['제조 가이드', 'Guides', '制造指南'], lang)}</a>
        <a href="/cloud" className="text-[13px] font-semibold text-landing-ink2 hover:text-landing-brand">AEGIS Cloud</a>
        <div className="text-[12.5px] text-landing-muted3 font-mono">{footer.copyright}</div>
      </div>
      {/* 서비스 소개 글은 한국어뿐이라 한국어 화면에서만 보인다 */}
      {lang === 'ko' && (
        <nav aria-label="서비스" className="mx-auto mt-6 flex max-w-[1200px] flex-wrap gap-x-5 gap-y-2.5 text-[13px]">
          {SERVICE_LIST.map((s) => <a key={s.slug} href={servicePath(s.slug)} className="font-semibold text-landing-ink2 hover:text-landing-brand">{s.name}</a>)}
        </nav>
      )}
      <address className="max-w-[1200px] mx-auto mt-5 pt-5 border-t border-landing-line not-italic flex flex-col lg:flex-row gap-1.5 lg:gap-8 text-[12.5px] text-landing-muted2">
        {footer.addresses.map((a) => (
          <p key={a.address} className="flex flex-col sm:flex-row sm:gap-2"><span className="font-semibold text-landing-ink2 whitespace-nowrap">{tx(a.label, lang)}</span><span>{a.address}</span></p>
        ))}
      </address>
      <p className="mx-auto mt-4 flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-1 text-[13px] font-semibold">
        <a href={`mailto:${CONTACT_EMAIL}`} className="inline-flex min-h-[44px] items-center text-landing-ink2 hover:text-landing-brand">{CONTACT_EMAIL}</a>
        <a href={PRIVACY_PATH} className="inline-flex min-h-[44px] items-center text-landing-ink2 hover:text-landing-brand">{tx(homeForm.policy, lang)}</a>
      </p>
    </footer>
  );
}