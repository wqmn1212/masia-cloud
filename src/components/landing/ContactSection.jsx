import React from 'react';
import { contact, tx } from '@/lib/landingContent';
import { homeEyebrow } from '@/lib/homeSections';
import SectionHeading from './SectionHeading';
import ShortInquiryForm from './ShortInquiryForm';
import ContactEmail from './ContactEmail';
import { VIEWER_PATH } from '@/lib/stepViewerContent';

// 홈 문의: 세 칸 양식과 이메일. 휴대폰에서는 제목 → 양식 → 이메일 순서다. 수량·단가까지 적는 양식은 /inquiry 로 옮겼다
export default function ContactSection({ lang }) {
  return (
    <section id="contact" className="px-5 lg:px-8 py-16 lg:py-[88px]">
      <div className="mx-auto max-w-[1200px] lg:grid-rows-[auto_1fr] lg:!gap-y-7">
        <div className="min-w-0">
          <SectionHeading eyebrow={homeEyebrow('contact')} title={tx(contact.h2, lang)} maxWidth="" />
          <p className="mt-4 text-base leading-[1.68] text-landing-ink3 max-w-[440px]">{tx(contact.short, lang)}</p>
        </div>
        <ShortInquiryForm lang={lang} className="lg:col-start-2 lg:row-span-2 lg:row-start-1" />
        <div className="min-w-0">
          <ContactEmail lang={lang} />
          {lang === 'ko' && <a href={VIEWER_PATH} className="mt-4 inline-flex min-h-[44px] items-center text-[14px] font-semibold text-landing-brand hover:underline">STEP 도면이 있으세요? 3D로 확인하고 문의하기</a>}
        </div>
      </div>
    </section>
  );
}
