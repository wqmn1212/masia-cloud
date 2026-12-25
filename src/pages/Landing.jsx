import React, { useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import useLandingLang from '@/lib/useLandingLang';
import { getHomePath } from '@/lib/menuPermissions';
import usePublicPortfolio from '@/lib/usePublicPortfolio';
import useHashTarget from '@/lib/useHashTarget';
import LandingHeader from '@/components/landing/LandingHeader';
import HeroSection from '@/components/landing/HeroSection';
import SketchTrySection from '@/components/landing/SketchTrySection';
import CapabilitySection from '@/components/landing/CapabilitySection';
import ValueSection from '@/components/landing/ValueSection';
import CloudFeatureSection from '@/components/landing/CloudFeatureSection';
import BrandSection from '@/components/landing/BrandSection';
import ProcessSection from '@/components/landing/ProcessSection';
import FastShippingSection from '@/components/landing/FastShippingSection';
import CategorySection from '@/components/landing/CategorySection';
import TeamServiceSection from '@/components/landing/TeamServiceSection';
import FitSection from '@/components/landing/FitSection';
import TrustSection from '@/components/landing/TrustSection';
import ContactSection from '@/components/landing/ContactSection';
import LandingFooter from '@/components/landing/LandingFooter';
import '@/components/landing/landingMinimal.css';

export default function Landing() {
  const [lang, setLang] = useLandingLang();
  const [cat, setCat] = useState('all');
  const { isAuthenticated, user, navigateToLogin } = useAuth();
  const { items: portfolioItems } = usePublicPortfolio();
  useHashTarget();

  return (
    <div
      lang={lang}
      className="landing-minimal font-landing text-landing-ink antialiased min-h-screen"
      style={{ wordBreak: lang === 'zh' ? 'normal' : 'keep-all', overflowWrap: 'break-word' }}
    >
      <LandingHeader
        lang={lang}
        setLang={setLang}
        isAuthenticated={isAuthenticated}
        homePath={getHomePath(user)}
        onLogin={navigateToLogin}
      />
      <main>
      {/* 순서: 무엇을 만드나 → 누구에게 맞나 → 어떻게 만드나 → 왜 믿나 → 비용 → 시작. 번호는 lib/homeSections.js 에서 나온다 */}
      <HeroSection lang={lang} />
      <CategorySection lang={lang} cat={cat} setCat={setCat} source={portfolioItems} />
      <FitSection lang={lang} />
      <CapabilitySection lang={lang} />
      <ProcessSection lang={lang} />
      <CloudFeatureSection lang={lang} />
      <ValueSection lang={lang} />
      <BrandSection lang={lang} />
      <FastShippingSection lang={lang} />
      <TrustSection lang={lang} />
      <TeamServiceSection lang={lang} />
      <SketchTrySection lang={lang} />
      <ContactSection lang={lang} />
      </main>
      <LandingFooter lang={lang} />
    </div>
  );
}