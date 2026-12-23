import React, { useEffect } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import GuideBreadcrumb from '@/components/guides/GuideBreadcrumb';
import GuideRelated from '@/components/guides/GuideRelated';
import GuideAboutAegis from '@/components/guides/GuideAboutAegis';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import useLandingLang from '@/lib/useLandingLang';
import { getHomePath } from '@/lib/menuPermissions';
import { SITE, formatDate, usePageSeo, relatedGuides, guideTextUrl, rememberGuideTouch, GUIDE_INDEX_FIELDS } from '@/lib/guides';
import { mentionsStep, VIEWER_PATH } from '@/lib/stepViewerContent';

const LOGO = 'https://media.base44.com/images/public/6a0c1b56a385588fbd4454f5/6d13f8d25_logo.png';
import LandingHeader from '@/components/landing/LandingHeader';
import LandingFooter from '@/components/landing/LandingFooter';
import GuideBody from '@/components/guides/GuideBody';
import '@/components/landing/landingMinimal.css';

export default function GuideDetail() {
  // /read/<slug>.html 은 네이버·다음용 주소 (scripts/guide-pages.mjs), 화면은 같다
  const { slug: rawSlug = '' } = useParams();
  const isRead = useLocation().pathname.startsWith('/read/');
  const slug = isRead ? rawSlug.replace(/\.html$/, '') : rawSlug;
  const [lang, setLang] = useLandingLang();
  const { isAuthenticated, user, navigateToLogin } = useAuth();

  const { data: guide, isLoading } = useQuery({
    queryKey: ['public-guide', slug],
    queryFn: async () => (await base44.entities.GuideArticle.filter({ slug, status: 'published' }, '-published_at', 1))[0] || null,
  });
  const notFound = !isLoading && !guide;

  useEffect(() => {
    if (!notFound) return undefined;
    const m = document.createElement('meta');
    m.name = 'prerender-status-code';
    m.content = '404';
    document.head.appendChild(m);
    return () => m.remove();
  }, [notFound]);

  // 관련 글 계산용 공개 글 목록 (본문 제외)
  const { data: index = [] } = useQuery({
    queryKey: ['public-guide-index'],
    queryFn: () => base44.entities.GuideArticle.filter({ status: 'published' }, '-published_at', 500, 0, GUIDE_INDEX_FIELDS),
    staleTime: 5 * 60 * 1000,
  });
  const related = guide ? relatedGuides(index, guide) : [];

  const url = isRead ? `${SITE}/read/${slug}.html` : `${SITE}/guides/${slug}`;
  // BreadcrumbList 는 플랫폼이 페이지마다 하나 넣어 주므로 여기서는 Article 하나만 넣는다 (중복 방지)
  usePageSeo({
    title: guide ? `${guide.title} | AEGIS 제조 가이드` : '',
    description: guide?.meta_description || '',
    url,
    type: 'article',
    textUrl: guide ? guideTextUrl(guide.slug) : undefined,
    jsonLd: guide && {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: guide.title,
      description: guide.meta_description || undefined,
      keywords: (guide.keywords || []).join(', ') || undefined,
      articleSection: guide.category || undefined,
      inLanguage: 'ko-KR',
      datePublished: guide.published_at,
      dateModified: guide.updated_date || guide.published_at,
      author: { '@type': 'Organization', name: 'AEGIS Trade', url: SITE },
      publisher: { '@type': 'Organization', name: 'AEGIS Trade', url: SITE, logo: { '@type': 'ImageObject', url: LOGO } },
      image: LOGO,
      url,
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    },
  });

  return (
    <div lang={lang} className="landing-minimal font-landing text-landing-ink antialiased min-h-screen bg-white">
      <LandingHeader lang={lang} setLang={setLang} isAuthenticated={isAuthenticated} homePath={getHomePath(user)} onLogin={navigateToLogin} />
      <main className="max-w-[760px] mx-auto px-5 lg:px-8 py-12">
        <GuideBreadcrumb title={guide?.title} />
        {isLoading ? (
          <div className="flex items-center justify-center py-24 text-landing-muted"><Loader2 className="mr-2 h-5 w-5 animate-spin" />불러오는 중</div>
        ) : notFound ? (
          <p className="py-24 text-center text-landing-muted">글을 찾을 수 없습니다.</p>
        ) : (
          <article className="mt-6">
            {guide.category && <span className="rounded-full bg-landing-tint px-2.5 py-1 text-[12px] font-semibold text-landing-brand">{guide.category}</span>}
            <h1 className="mt-4 text-[30px] md:text-[38px] font-extrabold leading-tight tracking-[-1px]">{guide.title}</h1>
            <p className="mt-3 text-[14px] text-landing-muted2">{guide.author || 'AEGIS'} · <time dateTime={guide.published_at}>{formatDate(guide.published_at)}</time></p>
            <div className="mt-8"><GuideBody guide={guide} isAuthenticated={isAuthenticated} /></div>
            {mentionsStep(guide) && (
              <a href={VIEWER_PATH} onClick={() => rememberGuideTouch(guide.slug)} className="mt-8 block rounded-xl border border-landing-tint-border bg-landing-tint-soft p-5 text-[15px] font-semibold leading-[1.6] text-landing-ink hover:border-landing-brand">
                STEP 도면이 있다면 <span className="text-landing-brand">3D로 열어 크기와 부피를 확인하고 바로 문의</span>할 수 있습니다. 설치와 로그인은 필요 없습니다.
              </a>
            )}
            <GuideRelated guides={related} />
            <GuideAboutAegis slug={guide.slug} />
          </article>
        )}
      </main>
      <LandingFooter lang={lang} />
    </div>
  );
}