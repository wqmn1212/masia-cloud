import React from 'react';
import { tx } from '@/lib/landingContent';
import { made } from '@/lib/madeProducts';

// 실제로 만든 제품. 가상 예시(DevCaseSection)는 /portfolio 에만 남겨 두었다
export default function MadeProductsSection({ lang }) {
  return (
    <section id="made" className="px-5 lg:px-8 py-16 lg:py-[88px]">
      <div className="max-w-[1200px] mx-auto">
        <div className="lm-section-heading">
          <h2 className="font-extrabold text-landing-ink">{tx(made.h2, lang)}</h2>
        </div>
        <p className="text-landing-ink3">{tx(made.sub, lang)}</p>
        <div className="mt-7 grid gap-x-5 gap-y-8 md:grid-cols-2">
          {made.photos.map((m) => (
            <div key={m.src}>
              <img src={m.src} width={m.w} height={m.h} alt={tx(m.alt, lang)} loading="lazy" className="aspect-[4/3] h-auto w-full rounded-xl bg-landing-page object-cover" />
              <h3 className="mt-4 text-[19px] font-bold text-landing-ink">{tx(m.t, lang)}</h3>
              <p className="mt-1 text-[15px] leading-[1.7] text-landing-ink3">{tx(m.d, lang)}</p>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-col gap-5 border-t border-landing-line pt-6 md:flex-row md:items-end md:justify-between">
          {made.texts.map((m) => (
            <div key={m.t[0]} className="min-w-0">
              <h3 className="text-[19px] font-bold text-landing-ink">{tx(m.t, lang)}</h3>
              <p className="mt-1 text-[15px] leading-[1.7] text-landing-ink3">{tx(m.d, lang)}</p>
            </div>
          ))}
          <a href="/portfolio" className="inline-flex min-h-[44px] shrink-0 items-center text-[15px] font-bold text-landing-brand hover:underline">{tx(made.more, lang)}</a>
        </div>
      </div>
    </section>
  );
}
