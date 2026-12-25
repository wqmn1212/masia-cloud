import React, { useEffect } from 'react';
import { useAuth } from '@/lib/AuthContext';
import useLandingLang from '@/lib/useLandingLang';
import { getHomePath } from '@/lib/menuPermissions';
import { contact, tx } from '@/lib/landingContent';
import { SITE, usePageSeo } from '@/lib/guides';
import { INQUIRY_PATH, PRIVACY_PATH, homeForm } from '@/lib/homeInquiry';
import LandingHeader from '@/components/landing/LandingHeader';
import LandingFooter from '@/components/landing/LandingFooter';
import SectionHeading from '@/components/landing/SectionHeading';
import InquiryForm from '@/components/landing/InquiryForm';
import ContactEmail from '@/components/landing/ContactEmail';
import '@/components/landing/landingMinimal.css';

const T = {
  title: ['제조 문의 자세히 적기 | AEGIS', 'Detailed manufacturing request | AEGIS', '详细制造咨询 | AEGIS'],
  desc: ['품목, 수량, 희망 단가와 도면까지 적어 제조 견적을 요청하세요. 영업일 기준 1일 안에 답변드립니다.', 'Send your category, quantity, target price and drawings for a manufacturing quote. We reply within one business day.', '填写品类、数量、目标单价并上传图纸，索取制造报价。我们将在一个工作日内回复。'],
  eyebrow: ['자세히 적기', 'DETAILED REQUEST', '详细咨询'],
};

// 품목·수량·단가까지 적는 양식. 홈에 있던 양식(InquiryForm)을 그대로 옮겨 쓴다
export default function InquiryPage() {
  const [lang, setLang] = useLandingLang();
  const { isAuthenticated, user, navigateToLogin } = useAuth();
  usePageSeo({ title: tx(T.title, lang), description: tx(T.desc, lang), url: `${SITE}${INQUIRY_PATH}` });
  // 홈에서 고른 상담 종류(구독·단건)를 이어받는다. 엔터프라이즈는 양식이 주소에서 직접 읽는다
  useEffect(() => {
    const type = new URLSearchParams(window.location.search).get('type');
    if (['monthly', 'sourcing'].includes(type)) window.dispatchEvent(new CustomEvent('aegis:inquiry-type', { detail: type }));
  }, []);

  return (
    <div lang={lang} className="landing-minimal font-landing text-landing-ink antialiased min-h-screen" style={{ wordBreak: lang === 'zh' ? 'normal' : 'keep-all' }}>
      <LandingHeader lang={lang} setLang={setLang} isAuthenticated={isAuthenticated} homePath={getHomePath(user)} onLogin={navigateToLogin} />
      <main>
        <section id="contact" className="px-5 lg:px-8 py-16">
          <div className="max-w-[1200px] mx-auto flex flex-col lg:flex-row gap-10 lg:gap-14 items-stretch lg:items-start">
            <div className="flex-1 min-w-0">
              <SectionHeading eyebrow={tx(T.eyebrow, lang)} title={tx(contact.h2, lang)} maxWidth="" />
              <p className="mt-4 text-base leading-[1.68] text-landing-ink3 max-w-[440px]">{tx(contact.body, lang)}</p>
              <ContactEmail lang={lang} className="mt-7" />
              <a href={PRIVACY_PATH} className="mt-4 inline-flex min-h-[44px] items-center text-body font-semibold text-landing-ink2 underline hover:text-landing-brand">{tx(homeForm.policy, lang)}</a>
            </div>
            <InquiryForm lang={lang} />
          </div>
        </section>
      </main>
      <LandingFooter lang={lang} />
    </div>
  );
}
