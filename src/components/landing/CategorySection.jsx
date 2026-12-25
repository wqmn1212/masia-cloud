import React from 'react';
import { categories, portfolio, tx } from '@/lib/landingContent';
import { homeEyebrow, homePicks } from '@/lib/homeSections';
import { made } from '@/lib/madeProducts';
import SectionHeading from './SectionHeading';
import PortfolioCard from './PortfolioCard';
import { cn } from '@/lib/utils';

// 만든 제품(사진 2, 글 1)을 먼저 보여 주고, 그 아래에 다루는 품목을 둔다. '전체' 탭은 대표 여섯 가지만 보여 준다
export default function CategorySection({ lang, cat, setCat, source }) {
  const all = source?.length ? source : portfolio;
  const items = cat === 'all' ? homePicks(all) : all.filter((p) => p.cat === cat || (cat === 'chem' && p.cat === 'material'));
  return (
    <section id="category" className="border-t border-landing-line bg-white px-5 lg:px-8 py-16 lg:py-[88px]">
      <div className="max-w-[1200px] mx-auto">
        <SectionHeading eyebrow={homeEyebrow('category')} title={tx(categories.h2, lang)} />
        <p>{tx(categories.sub, lang)}</p>

        <div className="lm-made">
          {made.photos.map((m) => (
            <article key={m.src}>
              <img src={m.src} width={m.w} height={m.h} alt={tx(m.alt, lang)} loading="lazy" decoding="async" />
              <div>
                <span className="font-mono text-[11px] font-bold text-landing-brand">{tx(made.tag, lang)}</span>
                <h3 className="font-bold text-landing-ink">{tx(m.t, lang)}</h3>
                <p className="text-landing-muted">{tx(m.d, lang)}</p>
              </div>
            </article>
          ))}
        </div>
        {made.texts.map((m) => (
          <div key={m.t[0]} className="mt-3.5 flex flex-col gap-1 rounded-[10px] border border-landing-line bg-white px-5 py-4 sm:flex-row sm:items-baseline sm:gap-4">
            <strong className="shrink-0 text-[15px] font-bold text-landing-ink">{tx(m.t, lang)}</strong>
            <p className="text-[14px] leading-[1.7] text-landing-muted">{tx(m.d, lang)}</p>
          </div>
        ))}

        <h3 className="mt-10 text-[18px] font-bold text-landing-ink">{tx(categories.listTitle, lang)}</h3>
        <div className="lm-tabs">
          {categories.tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={cat === t.id}
              onClick={() => setCat(t.id)}
              className={cn(
                'flex-none whitespace-nowrap text-[13.5px] font-bold px-[15px] py-[9px] rounded-full border transition-colors',
                cat === t.id
                  ? 'bg-landing-brand border-landing-brand text-white'
                  : 'bg-white border-landing-line2 text-landing-ink2 hover:border-landing-brand hover:text-landing-brand'
              )}
            >
              {tx(t.label, lang)}
            </button>
          ))}
        </div>

        <div className="lm-cases">
          {items.map((p, i) => <PortfolioCard key={`${p.cat}-${i}`} item={p} lang={lang} />)}
        </div>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13.5px] text-landing-muted2">{tx(categories.footnote, lang)}</p>
          <a href="/portfolio" className="shrink-0 text-[14px] font-bold text-landing-brand hover:underline">{tx(['포트폴리오 전체 보기 →', 'View full portfolio →', '查看全部案例 →'], lang)}</a>
        </div>
      </div>
    </section>
  );
}
