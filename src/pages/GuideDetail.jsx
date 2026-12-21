import React, { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import useLandingLang from '@/lib/useLandingLang';
import { getHomePath } from '@/lib/menuPermissions';
import { SITE, formatDate, usePageSeo } from '@/lib/guides';
import LandingHeader from '@/components/landing/LandingHeader';
import LandingFooter from '@/components/landing/LandingFooter';
import GuideBody from '@/components/guides/GuideBody';
import '@/components/landing/landingMinimal.css';

export default function GuideDetail() {
  const { slug } = useParams();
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

  const url = `${SITE}/guides/${slug}`;
  usePageSeo({
    title: guide ? `${guide.title} | AEGIS 제조 가이드` : '',
    description: guide?.meta_description || '',
    url,
    type: 'article',
    jsonLd: guide && {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: guide.title,
      description: guide.meta_description || undefined,
      keywords: (guide.keywords || []).join(', ') || undefined,
      datePublished: guide.published_at,
      dateModified: guide.updated_date || guide.published_at,
      author: { '@type': 'Organization', name: guide.author || 'AEGIS' },
      publisher: { '@type': 'Organization', name: 'AEGIS Trade', url: SITE },
      mainEntityOfPage: url,
    },
  });

  return (
    <div lang={lang} className="landing-minimal font-landing text-landing-ink antialiased min-h-screen bg-white">
      <LandingHeader lang={lang} setLang={setLang} isAuthenticated={isAuthenticated} homePath={getHomePath(user)} onLogin={navigateToLogin} />
      <main className="max-w-[760px] mx-auto px-5 lg:px-8 py-12">
        <Link to="/guides" className="inline-flex items-center gap-1 text-[14px] font-semibold text-landing-muted hover:text-landing-brand">
          <ArrowLeft className="h-4 w-4" />제조 가이드
        </Link>
        {isLoading ? (
          <div className="flex items-center justify-center py-24 text-landing-muted"><Loader2 className="mr-2 h-5 w-5 animate-spin" />불러오는 중</div>
        ) : notFound ? (
          <p className="py-24 text-center text-landing-muted">글을 찾을 수 없습니다.</p>
        ) : (
          <article className="mt-6">
            {guide.category && <span className="rounded-full bg-landing-tint px-2.5 py-1 text-[12px] font-semibold text-landing-brand">{guide.category}</span>}
            <h1 className="mt-4 text-[30px] md:text-[38px] font-extrabold leading-tight tracking-[-1px]">{guide.title}</h1>
            <p className="mt-3 text-[14px] text-landing-muted2">{guide.author || 'AEGIS'} · {formatDate(guide.published_at)}</p>
            <div className="mt-8"><GuideBody guide={guide} isAuthenticated={isAuthenticated} /></div>
          </article>
        )}
      </main>
      <LandingFooter lang={lang} />
    </div>
  );
}