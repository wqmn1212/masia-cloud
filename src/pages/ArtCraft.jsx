import React, { Suspense, lazy } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';

const DesignEditor = lazy(() => import('@/components/artcraft/DesignEditor'));
const VideoEditor = lazy(() => import('@/components/artcraft/VideoEditor'));
const ArtCraftInfo = lazy(() => import('@/components/artcraft/ArtCraftInfo'));
const TABS = [['vector', '일러스트', '로고·아이콘·패키지 그림을 벡터로 그립니다'], ['photo', '포토샵', '사진을 보정하고 합성합니다'], ['video', '프리미어', '영상을 자르고 잇고 자막과 음악을 넣습니다'], ['info', '설치형 ArtCraft', 'PC 에 설치해 쓰는 AI 제작 프로그램 안내입니다']];

// ArtCraft: 일러스트레이터·포토샵·프리미어에서 자주 쓰는 기능을 브라우저에서 바로 쓴다 (어도비 프로그램이 아니라 이지스가 만든 편집기)
export default function ArtCraft() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const tab = TABS.find(([k]) => k === params.get('tab')) || TABS[0];
  return (
    <div className="mx-auto max-w-[1700px] space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">ArtCraft</h1>
        <p className="text-caption text-muted-foreground">{tab[2]}{tab[0] !== 'info' && '. 편집은 이 브라우저 안에서만 이뤄지고, 저장할 때만 이지스로 올라갑니다.'}</p>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="ArtCraft 편집기">
        {TABS.map(([k, l]) => <Link key={k} to={k === 'vector' ? '/artcraft' : `/artcraft?tab=${k}`} role="tab" aria-selected={tab[0] === k} className={`rounded-full border px-4 py-1.5 text-label ${tab[0] === k ? 'border-foreground bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}>{l}</Link>)}
      </div>
      <Suspense fallback={<div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}>
        {tab[0] === 'info' ? <ArtCraftInfo /> : tab[0] === 'video' ? <VideoEditor user={user} /> : <DesignEditor key={tab[0]} mode={tab[0]} user={user} />}
      </Suspense>
    </div>
  );
}
