import React from 'react';
import { formatDate } from '@/lib/guides';

// 관련 공개 가이드 3편 (일반 링크)
export default function GuideRelated({ guides }) {
  if (!guides.length) return null;
  return (
    <section className="mt-12" aria-labelledby="guide-related">
      <h2 id="guide-related" className="text-[20px] font-bold text-landing-ink">관련 가이드</h2>
      <ul className="mt-4 divide-y divide-landing-line rounded-xl border border-landing-line">
        {guides.map((g) => (
          <li key={g.slug}>
            <a href={`/guides/${g.slug}`} className="block px-4 py-3.5 hover:bg-landing-page">
              <span className="block text-[15.5px] font-semibold leading-snug text-landing-ink">{g.title}</span>
              <span className="mt-1 block text-[13px] text-landing-muted2">{[g.category, formatDate(g.published_at)].filter(Boolean).join(' · ')}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}