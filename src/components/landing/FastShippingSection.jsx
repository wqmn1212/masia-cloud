import React from 'react';
import { Factory, Warehouse, Truck, Ship } from 'lucide-react';
import SectionHeading from '@/components/landing/SectionHeading';
import ShippingVideo from '@/components/landing/ShippingVideo';
import { homeEyebrow } from '@/lib/homeSections';
import { fastShipping, tx } from '@/lib/landingContent';

const icons = [Factory, Warehouse, Truck, Ship];

// 왼쪽은 경로 영상, 오른쪽은 네 단계. 기간 기준(※)은 영상 아래에 그대로 둔다
export default function FastShippingSection({ lang }) {
  return (
    <section id="shipping" aria-labelledby="shipping-label">
      <div>
        <div id="shipping-label"><SectionHeading eyebrow={homeEyebrow('shipping')} title={tx(fastShipping.title, lang)} /></div>
        <p>{tx(fastShipping.body, lang)}</p>
        <div className="mt-7 grid gap-3.5 lg:grid-cols-[1.45fr_1fr] lg:items-stretch">
          <ShippingVideo lang={lang} />
          <ol className="lm-route">
            {fastShipping.steps.map((step, i) => {
              const Icon = icons[i];
              return (
                <li key={i}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-landing-tint text-landing-brand"><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <h3 className="font-bold text-landing-ink">{tx(step.title, lang)}</h3>
                    <p className="text-landing-muted">{tx(step.body, lang)}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="mt-4 text-[13px] leading-relaxed text-landing-muted">{tx(fastShipping.note, lang)}</div>
      </div>
    </section>
  );
}
