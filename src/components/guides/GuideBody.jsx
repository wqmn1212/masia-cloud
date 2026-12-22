import React from 'react';
import ReactMarkdown from 'react-markdown';
import GuideCta from '@/components/guides/GuideCta';
import { guideRemarkPlugins, guideMdComponents } from '@/components/guides/guideMarkdown';

const md = 'prose-guide min-w-0 space-y-4 text-[16px] leading-[1.8] text-landing-ink2 [&_h2]:mt-10 [&_h2]:text-[24px] [&_h2]:font-bold [&_h2]:text-landing-ink [&_h3]:mt-8 [&_h3]:text-[19px] [&_h3]:font-bold [&_h3]:text-landing-ink [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_a]:text-landing-brand [&_a]:underline [&_strong]:text-landing-ink [&_blockquote]:border-l-4 [&_blockquote]:border-landing-line [&_blockquote]:pl-4 [&_table]:w-full [&_td]:border [&_td]:border-landing-line [&_td]:p-2 [&_th]:border [&_th]:border-landing-line [&_th]:p-2';

// 본문을 문단 단위로 반으로 나눠 가운데에 문의 버튼을 넣는다 (코드 블록 안에서는 자르지 않는다)
function splitHalf(text) {
  const blocks = [];
  let fence = false;
  let cur = [];
  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) fence = !fence;
    if (!fence && line.trim() === '' && cur.length) { blocks.push(cur.join('\n')); cur = []; } else cur.push(line);
  }
  if (cur.length) blocks.push(cur.join('\n'));
  if (blocks.length < 4) return [text, ''];
  const mid = Math.ceil(blocks.length / 2);
  return [blocks.slice(0, mid).join('\n\n'), blocks.slice(mid).join('\n\n')];
}

export default function GuideBody({ guide, isAuthenticated }) {
  const [first, second] = splitHalf(guide.body_markdown || '');
  return (
    <>
      <div className={md}><ReactMarkdown remarkPlugins={guideRemarkPlugins} components={guideMdComponents}>{first}</ReactMarkdown></div>
      {second && <GuideCta compact slug={guide.slug} text={guide.cta_text} isAuthenticated={isAuthenticated} />}
      {second && <div className={md}><ReactMarkdown remarkPlugins={guideRemarkPlugins} components={guideMdComponents}>{second}</ReactMarkdown></div>}
      <GuideCta slug={guide.slug} text={guide.cta_text} isAuthenticated={isAuthenticated} />
    </>
  );
}