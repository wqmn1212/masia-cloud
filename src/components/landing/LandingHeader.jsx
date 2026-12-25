import React from 'react';
import { Link } from 'react-router-dom';
import { nav, header, tx, LANDING_LANGS } from '@/lib/landingContent';
import { cn } from '@/lib/utils';
import LandingMobileMenu from '@/components/landing/LandingMobileMenu';

const LANG_LABEL = { ko: 'KO', en: 'EN', zh: '中' };

export default function LandingHeader({ lang, setLang, isAuthenticated, homePath, onLogin }) {
  // 하위 페이지에서는 앵커를 메인 기준 절대 경로로 연결
  const onHome = ['/', '/main'].includes(window.location.pathname);
  const home = isAuthenticated ? '/main' : '/';
  const link = (h) => (h.startsWith('/') || onHome ? h : `${home}${h}`);
  return (
    <header className="sticky top-0 z-50 bg-landing-page/90 backdrop-blur-[14px] border-b border-landing-line">
      <div className="max-w-[1200px] mx-auto px-5 lg:px-8 h-[66px] flex items-center gap-9">
        <a href={link('#top')} className="flex items-center flex-none">
          <img src="https://media.base44.com/images/public/6a0c1b56a385588fbd4454f5/2cd63c7e3___2x__2__3-removebg-preview.png" alt="AEGIS" className="h-7 w-auto" />
        </a>
        <nav className="lm-desktop-nav hidden lg:flex items-center gap-7 text-sm font-semibold">
          {nav.map((n) => (
            <a key={n.href} href={link(n.href)} className="text-landing-ink2 hover:text-landing-brand transition-colors">
              {tx(n.label, lang)}
            </a>
          ))}
        </nav>
        <div className="flex-1" />
        <div className="lm-languages flex items-center gap-0.5 p-[3px] bg-landing-toggle rounded-lg flex-none">
          {LANDING_LANGS.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLang(l)}
              aria-pressed={lang === l}
              className={cn(
                'text-xs font-bold px-2.5 py-[5px] rounded-md transition-colors',
                lang === l ? 'bg-white text-landing-ink shadow-[0_1px_2px_rgba(0,0,0,.08)]' : 'bg-transparent text-landing-muted'
              )}
            >
              {LANG_LABEL[l]}
            </button>
          ))}
        </div>
        {isAuthenticated ? (
          <div className="lm-header-actions flex-none">
            <Link to={homePath} className="bg-landing-ink hover:bg-landing-brand-hover text-white text-sm font-bold px-[18px] py-2.5 rounded-[9px] transition-colors">
              <span className="lm-long">{tx(header.dashboard, lang)}</span><span className="lm-short">{tx(header.dashboardShort, lang)}</span>
            </Link>
          </div>
        ) : (
          <div className="lm-header-actions flex items-center gap-2 flex-none">
            <button
              type="button"
              onClick={onLogin}
              className="lm-login border border-landing-line3 bg-white hover:border-landing-brand hover:text-landing-brand text-landing-ink2 text-sm font-bold px-[16px] py-2.5 rounded-[9px] transition-colors"
            >
              {tx(header.login, lang)}
            </button>
            <a href={link('#contact')} className="bg-landing-ink hover:bg-landing-brand-hover text-white text-sm font-bold px-[18px] py-2.5 rounded-[9px] transition-colors">
              <span className="lm-long">{tx(header.cta, lang)}</span><span className="lm-short">{tx(header.ctaShort, lang)}</span>
            </a>
          </div>
        )}
        <LandingMobileMenu lang={lang} onLogin={isAuthenticated ? null : onLogin} />
      </div>
    </header>
  );
}