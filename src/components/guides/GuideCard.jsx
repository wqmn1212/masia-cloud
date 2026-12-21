import React from 'react';
import { Link } from 'react-router-dom';
import { formatDate } from '@/lib/guides';

export default function GuideCard({ guide }) {
  return (
    <Link to={`/guides/${guide.slug}`} className="group flex flex-col rounded-2xl border border-landing-line bg-white p-6 hover:border-landing-brand transition-colors">
      {guide.category && <span className="self-start rounded-full bg-landing-tint px-2.5 py-1 text-[12px] font-semibold text-landing-brand">{guide.category}</span>}
      <h2 className="mt-3 text-[18px] font-bold leading-snug text-landing-ink group-hover:text-landing-brand">{guide.title}</h2>
      {guide.meta_description && <p className="mt-2 line-clamp-3 text-[14px] text-landing-muted">{guide.meta_description}</p>}
      <span className="mt-auto pt-4 text-[12.5px] text-landing-muted2">{formatDate(guide.published_at)}</span>
    </Link>
  );
}