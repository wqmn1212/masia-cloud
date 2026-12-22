import React from 'react';
import { guideCtaHref, rememberGuideTouch, trackGuideCta } from '@/lib/guides';

export default function GuideCta({ slug, text, isAuthenticated, compact = false }) {
  return (
    <div className={compact ? 'my-8 rounded-xl border border-landing-tint-border bg-landing-tint-soft p-5 flex flex-col sm:flex-row sm:items-center gap-3' : 'mt-12 rounded-2xl bg-landing-ink p-8 text-center'}>
      <p className={compact ? 'flex-1 text-[15px] font-semibold text-landing-ink' : 'text-[20px] font-bold text-white'}>
        {compact ? '이 내용, 우리 제품에도 적용해 볼까요?' : '제품 개발·제조, AEGIS와 상의해 보세요'}
      </p>
      <a
        href={guideCtaHref(slug, isAuthenticated)}
        onClick={() => { rememberGuideTouch(slug); trackGuideCta(slug, compact ? 'middle' : 'bottom'); }}
        className={compact
          ? 'inline-flex justify-center bg-landing-brand hover:bg-landing-brand-hover text-white text-[14px] font-bold px-5 py-3 rounded-[10px]'
          : 'mt-5 inline-flex bg-landing-brand hover:bg-landing-brand-hover text-white text-[15px] font-bold px-6 py-3.5 rounded-[10px]'}
      >
        {text || '무료로 문의하기'}
      </a>
    </div>
  );
}