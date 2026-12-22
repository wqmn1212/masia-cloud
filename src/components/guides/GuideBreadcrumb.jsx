import React from 'react';
import { Link } from 'react-router-dom';

// 화면에 보이는 경로 표시 (홈 › 제조 가이드 › 글 제목)
export default function GuideBreadcrumb({ title }) {
  return (
    <nav aria-label="breadcrumb" className="text-[13.5px] text-landing-muted">
      <ol className="flex flex-wrap items-center gap-1.5">
        <li><a href="/" className="hover:text-landing-brand">홈</a></li>
        <li aria-hidden="true">›</li>
        <li><Link to="/guides" className="font-semibold hover:text-landing-brand">제조 가이드</Link></li>
        {title && <><li aria-hidden="true">›</li><li aria-current="page" className="line-clamp-1 max-w-full text-landing-muted2">{title}</li></>}
      </ol>
    </nav>
  );
}