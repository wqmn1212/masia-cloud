import React from 'react';
import { MapPin } from 'lucide-react';
import { guangdong, regionCities, tx } from '@/lib/landingContent';
import { homeEyebrow } from '@/lib/homeSections';
import { brand } from '@/lib/brandContent';
import SectionHeading from './SectionHeading';
import BrandRoles from './BrandRoles';

// 한국 + 중국 한 팀: 왼쪽은 설명과 팀 구성, 오른쪽은 광둥성 지도. 지키는 네 가지와 회사 이야기는 /about 에 있다
export default function BrandSection({ lang }) {
  return (
    <section id="brand" className="border-t border-landing-line px-5 lg:px-8 py-16 lg:py-[88px]">
      <div className="max-w-[1200px] mx-auto">
        <SectionHeading eyebrow={homeEyebrow('brand')} title={tx(brand.h2, lang)} />
        <div className="mt-6 grid grid-cols-1 gap-7 lg:grid-cols-[1.15fr_1fr] lg:gap-10 lg:items-stretch">
          <div className="min-w-0">
            <p className="text-[15px] text-landing-ink3 leading-[1.8]">{tx(brand.lead, lang)}</p>
            <div className="mt-6"><BrandRoles lang={lang} /></div>
            <a href="/about" className="mt-5 inline-flex min-h-[44px] items-center text-sm font-bold text-landing-brand hover:underline">{tx(brand.more, lang)} →</a>
          </div>
          <figure id="guangdong" className="flex min-w-0 flex-col rounded-xl border border-landing-line bg-white p-4">
            <img src="/home/guangdong-map.webp" alt={tx(guangdong.alt, lang)} loading="lazy" decoding="async" width="1000" height="746" className="mx-auto aspect-[4/3] w-full max-w-[460px] flex-1 object-contain" />
            <figcaption className="mt-3 flex items-start gap-2 border-t border-landing-line pt-3.5 text-[13.5px] font-semibold leading-[1.6] text-landing-ink">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-landing-brand" aria-hidden="true" />
              <span>{tx(regionCities, lang)}</span>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
