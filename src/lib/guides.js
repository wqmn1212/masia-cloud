import { useEffect } from 'react';
import { rememberTouch } from '@/lib/utmTracking';

export const GUIDE_CATEGORIES = ['금형·사출', 'MOQ·견적', 'KC인증', 'QC·불량', '공장선정', '물류·통관'];
export const SITE = 'https://aegistrade.biz';

export const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }) : '');

// 가이드 → 기존 문의 폼 (출처가 문의 기록에 남도록 UTM 을 붙이고 세션에도 남긴다)
export function guideCtaHref(slug, isAuthenticated) {
  const q = new URLSearchParams({ utm_source: 'guide', utm_medium: 'seo', utm_campaign: slug || 'guides' });
  return `${isAuthenticated ? '/main' : '/'}?${q.toString()}#contact`;
}
export const rememberGuideTouch = (slug) => rememberTouch({ utm_source: 'guide', utm_medium: 'seo', utm_campaign: slug || 'guides' });

const setMeta = (attr, key, content) => {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  const created = !el;
  if (created) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
  const prev = el.getAttribute('content');
  el.setAttribute('content', content || '');
  return () => (created ? el.remove() : el.setAttribute('content', prev || ''));
};

// 페이지별 title · description · OG · JSON-LD
export function usePageSeo({ title, description, url, type = 'website', jsonLd }) {
  useEffect(() => {
    if (!title) return undefined;
    const prevTitle = document.title;
    document.title = title;
    const undo = [
      setMeta('name', 'description', description),
      setMeta('property', 'og:title', title),
      setMeta('property', 'og:description', description),
      setMeta('property', 'og:type', type),
      setMeta('property', 'og:url', url),
    ];
    let script;
    if (jsonLd) {
      script = document.createElement('script');
      script.type = 'application/ld+json';
      script.text = JSON.stringify(jsonLd);
      document.head.appendChild(script);
    }
    return () => { document.title = prevTitle; undo.forEach((f) => f()); script?.remove(); };
  }, [title, description, url, type, JSON.stringify(jsonLd || null)]);
}