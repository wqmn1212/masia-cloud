import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import useLandingLang from '@/lib/useLandingLang';
import { getHomePath } from '@/lib/menuPermissions';
import { cn } from '@/lib/utils';
import { GUIDE_CATEGORIES, SITE, usePageSeo, guideTextUrl, GUIDE_INDEX_FIELDS } from '@/lib/guides';
import LandingHeader from '@/components/landing/LandingHeader';
import LandingFooter from '@/components/landing/LandingFooter';
import GuideCard from '@/components/guides/GuideCard';
import '@/components/landing/landingMinimal.css';

export default function Guides() {
  const [lang, setLang] = useLandingLang();
  const [params, setParams] = useSearchParams();
  const cat = params.get('category') || '';
  const { isAuthenticated, user, navigateToLogin } = useAuth();

  const { data: guides = [], isLoading } = useQuery({
    queryKey: ['public-guides', cat],
    queryFn: () => base44.entities.GuideArticle.filter({ status: 'published', ...(cat ? { category: cat } : {}) }, '-published_at', 500, 0, GUIDE_INDEX_FIELDS),
  });

  usePageSeo({
    title: '제조 가이드 | AEGIS',
    description: '금형·사출, MOQ·견적, KC인증, QC·불량, 공장 선정, 물류·통관까지 중국 제조를 준비하는 분을 위한 실무 가이드.',
    url: `${SITE}/guides`,
    textUrl: guideTextUrl(),
  });

  const pick = (c) => setParams(c ? { category: c } : {}, { replace: true });

  return (
    <div lang={lang} className="landing-minimal font-landing text-landing-ink antialiased min-h-screen bg-landing-page">
      <LandingHeader lang={lang} setLang={setLang} isAuthenticated={isAuthenticated} homePath={getHomePath(user)} onLogin={navigateToLogin} />
      <main className="max-w-[1200px] mx-auto px-5 lg:px-8 py-14">
        <h1 className="text-[32px] md:text-[40px] font-extrabold tracking-[-1px]">제조 가이드</h1>
        <p className="mt-3 text-[16px] text-landing-muted">제품 개발과 중국 제조를 준비할 때 알아 두면 좋은 실무 정보를 정리했습니다. AEGIS 한국 본사와 중국 동관 지사가 제품 개발·양산·QC 현장에서 확인하는 내용을 바탕으로 씁니다.</p>
        <p className="mt-2 text-[13.5px]"><a href={guideTextUrl()} type="text/markdown" className="text-landing-muted hover:underline">전체 목록 텍스트로 읽기</a></p>
        <div className="mt-8 flex flex-wrap gap-2">
          {['', ...GUIDE_CATEGORIES].map((c) => (
            <button key={c || 'all'} type="button" onClick={() => pick(c)}
              className={cn('rounded-full border px-4 py-2 text-[14px] font-semibold', cat === c ? 'border-landing-ink bg-landing-ink text-white' : 'border-landing-line bg-white text-landing-ink2')}>
              {c || '전체'}
            </button>
          ))}
        </div>
        {isLoading ? (
          <div className="flex items-center justify-center py-24 text-landing-muted"><Loader2 className="mr-2 h-5 w-5 animate-spin" />불러오는 중</div>
        ) : guides.length === 0 ? (
          <p className="py-24 text-center text-landing-muted">{cat ? '이 카테고리에는 아직 글이 없습니다.' : '아직 공개된 가이드가 없습니다.'}</p>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {guides.map((g) => <GuideCard key={g.id} guide={g} />)}
          </div>
        )}
      </main>
      <LandingFooter lang={lang} />
    </div>
  );
}