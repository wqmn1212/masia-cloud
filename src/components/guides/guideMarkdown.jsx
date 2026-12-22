import React from 'react';
import remarkGfm from 'remark-gfm';
import { GUIDE_GFM_OPTIONS } from '@/lib/guideMarkdownFix';

// 가이드 본문 공통 마크다운 설정: GFM 표 지원, 원문 HTML 은 렌더하지 않는다 (react-markdown 기본값)
export const guideRemarkPlugins = [[remarkGfm, GUIDE_GFM_OPTIONS]];

const ALIGN = { right: 'text-right', center: 'text-center', left: 'text-left' };
const alignOf = (node, style) => node?.properties?.align || style?.textAlign || 'left';

export const guideMdComponents = {
  // 메시지·양식 예시: 긴 줄은 줄바꿈해서 휴대폰 화면을 넘지 않게 한다
  pre: ({ node, ...props }) => (
    <pre className="my-6 max-w-full overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-landing-line bg-landing-page p-4 text-[14px] leading-[1.7]" {...props} />
  ),
  table: ({ node, ...props }) => (
    <div className="my-6 w-full max-w-full overflow-x-auto rounded-lg border border-landing-line">
      <table className="w-full min-w-full border-collapse text-[14px] leading-[1.6] sm:text-[15px]" {...props} />
    </div>
  ),
  thead: ({ node, ...props }) => <thead className="bg-landing-page" {...props} />,
  tbody: ({ node, ...props }) => <tbody {...props} />,
  tr: ({ node, ...props }) => <tr className="border-b border-landing-line last:border-b-0" {...props} />,
  th: ({ node, style, ...props }) => (
    <th scope="col" className={`whitespace-nowrap border-b border-landing-line px-2.5 py-2 font-semibold text-landing-ink sm:px-4 sm:py-2.5 ${ALIGN[alignOf(node, style)] || 'text-left'}`} {...props} />
  ),
  td: ({ node, style, ...props }) => {
    const align = alignOf(node, style);
    return (
      <td className={`px-2.5 py-2 align-top sm:px-4 sm:py-2.5 ${ALIGN[align] || 'text-left'} ${align === 'right' ? 'whitespace-nowrap tabular-nums' : 'min-w-[5.5em] break-keep'}`} {...props} />
    );
  },
};