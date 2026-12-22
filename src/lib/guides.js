import { useEffect } from 'react';
import { rememberTouch } from '@/lib/utmTracking';
import { base44 } from '@/api/base44Client';

export const GUIDE_CATEGORIES = ['금형·사출', 'MOQ·견적', 'KC인증', 'QC·불량', '공장선정', '물류·통관'];
export const SITE = 'https://aegistrade.biz';

export const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }) : '');

// 가이드 → 기존 문의 폼 (출처가 문의 기록에 남도록 UTM 을 붙이고 세션에도 남긴다)
export function guideCtaHref(slug, isAuthenticated) {
  const q = new URLSearchParams({ utm_source: 'guide', utm_medium: 'seo', utm_campaign: slug || 'guides' });
  return `${isAuthenticated ? '/main' : '/'}?${q.toString()}#contact`;
}
export const rememberGuideTouch = (slug) => rememberTouch({ utm_source: 'guide', utm_medium: 'seo', utm_campaign: slug || 'guides' });

export const GUIDE_INDEX_FIELDS = ['id', 'slug', 'title', 'category', 'keywords', 'meta_description', 'published_at'];
export const guideTextUrl = (slug) => `${SITE}/functions/guideText${slug ? `?slug=${encodeURIComponent(slug)}` : ''}`;

// 관련 글: 같은 분류 +2, 겹치는 키워드 하나당 +3, 동점이면 최신 글 (guideText 함수와 같은 규칙)
export function relatedGuides(all, g, n = 3) {
  const kw = new Set((g.keywords || []).map((k) => k.trim()));
  return all
    .filter((x) => x.slug && x.slug !== g.slug)
    .map((x) => ({ x, s: (x.category && x.category === g.category ? 2 : 0) + 3 * (x.keywords || []).filter((k) => kw.has(k.trim())).length }))
    .sort((a, b) => b.s - a.s || String(b.x.published_at).localeCompare(String(a.x.published_at)))
    .slice(0, n)
    .map((r) => r.x);
}

// 유입 도메인 (첫 방문 때 남긴 외부 referrer 의 도메인만, 개인정보 없음)
export function refDomain() {
  try { return sessionStorage.getItem('aegis_ref_domain') || 'direct'; } catch { return 'direct'; }
}

// 가이드 문의 버튼 클릭: 세션에서 글마다 한 번만 기록
export function trackGuideCta(slug, position) {
  try {
    const key = `aegis_guide_cta:${slug}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch { /* 저장소가 막혀 있으면 그대로 기록 */ }
  base44.analytics.track({ eventName: 'guide_cta_click', properties: { guide_slug: slug || '', position, ref_domain: refDomain() } });
}

const setLink = (rel, href, type) => {
  const sel = type ? `link[rel="${rel}"][type="${type}"]` : `link[rel="${rel}"]`;
  let el = document.head.querySelector(sel);
  const created = !el;
  if (created) { el = document.createElement('link'); el.setAttribute('rel', rel); if (type) el.setAttribute('type', type); document.head.appendChild(el); }
  const prev = el.getAttribute('href');
  el.setAttribute('href', href || '');
  return () => (created ? el.remove() : el.setAttribute('href', prev || ''));
};

const setMeta = (attr, key, content) => {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  const created = !el;
  if (created) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
  const prev = el.getAttribute('content');
  el.setAttribute('content', content || '');
  return () => (created ? el.remove() : el.setAttribute('content', prev || ''));
};

// 페이지별 title · description · OG · JSON-LD
export function usePageSeo({ title, description, url, type = 'website', jsonLd, textUrl }) {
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
      setMeta('property', 'og:locale', 'ko_KR'),
      setMeta('name', 'twitter:title', title),
      setMeta('name', 'twitter:description', description),
      setMeta('name', 'twitter:url', url),
      setLink('canonical', url),
      ...(textUrl ? [setLink('alternate', textUrl, 'text/markdown')] : []),
    ];
    let script;
    if (jsonLd) {
      document.head.querySelectorAll('script[data-guide-ld]').forEach((s) => s.remove());
      script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-guide-ld', '1');
      script.text = JSON.stringify(jsonLd);
      document.head.appendChild(script);
    }
    return () => { document.title = prevTitle; undo.forEach((f) => f()); script?.remove(); };
  }, [title, description, url, type, textUrl, JSON.stringify(jsonLd || null)]);
}