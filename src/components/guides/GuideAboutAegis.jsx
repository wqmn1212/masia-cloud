import React from 'react';
import { guideTextUrl } from '@/lib/guides';

// 글 아래 AEGIS 소개 + 텍스트로 읽기 링크
export default function GuideAboutAegis({ slug }) {
  return (
    <section className="mt-12 rounded-xl bg-landing-page p-5 text-[14.5px] leading-[1.7] text-landing-ink2" aria-label="AEGIS 소개">
      <p>
        <strong className="text-landing-ink">AEGIS</strong>는 한국 본사와 중국 동관 지사가 함께 일하는 제품 개발·제조 회사입니다.
        한국 본사 개발팀과 동관 지사의 개발·생산팀이 같은 제품을 함께 설계하고, 광둥성 협력 공장과 시제품·금형·양산·QC·출하까지 현장에서 관리합니다.
      </p>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[14px] font-semibold">
        <a href="/about" className="text-landing-brand hover:underline">회사 소개</a>
        <a href="/portfolio" className="text-landing-brand hover:underline">공개 포트폴리오</a>
        <a href={guideTextUrl(slug)} type="text/markdown" className="text-landing-muted hover:underline">텍스트로 읽기</a>
      </p>
    </section>
  );
}