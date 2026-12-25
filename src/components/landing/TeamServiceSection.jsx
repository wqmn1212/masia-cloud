import React from 'react';
import { ways } from '@/lib/landingTeamContent';
import { homeEyebrow } from '@/lib/homeSections';
import { tx } from '@/lib/landingContent';
import { cn } from '@/lib/utils';
import SectionHeading from './SectionHeading';
import TeamPricing from './TeamPricing';

// 비용: 맡기는 방법 세 가지와 구독 요금. 팀 구성·제공 범위·산출물 기준은 /pricing 에 있다
export default function TeamServiceSection({ lang }) {
  return (
    <section id="team" className="border-t border-landing-line px-5 lg:px-8 py-16 lg:py-[88px]">
      <div className="max-w-[1200px] mx-auto">
        <SectionHeading eyebrow={homeEyebrow('team')} title={tx(ways.h2, lang)} maxWidth="max-w-[640px]" />
        <p className="mt-3.5 text-base text-landing-ink3 max-w-[760px] leading-[1.6]">{tx(ways.sub, lang)}</p>
        <div className="mt-7 grid grid-cols-1 gap-3.5 md:grid-cols-3">
          {ways.items.map((m) => (
            <div key={m.t[0]} className={cn('rounded-[10px] p-5', m.highlight ? 'bg-landing-tint-soft border-[1.5px] border-landing-brand' : 'bg-white border border-landing-line')}>
              <div className="text-[13px] text-landing-muted">{tx(m.k, lang)}</div>
              <h3 className={cn('mt-1.5 text-[18px] font-bold', m.highlight ? 'text-landing-brand-deep' : 'text-landing-ink')}>{tx(m.t, lang)}</h3>
              <div className="mt-1 text-[15px] font-bold text-landing-brand">{tx(m.p, lang)}</div>
              <p className="mt-2.5 text-sm leading-[1.7] text-landing-muted">{tx(m.d, lang)}</p>
            </div>
          ))}
        </div>
        <TeamPricing lang={lang} />
        <p className="mt-4 !text-[13px] !text-landing-muted">{tx(ways.vat, lang)}</p>
      </div>
    </section>
  );
}
