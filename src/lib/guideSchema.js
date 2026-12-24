// 가이드 글의 구조화 데이터. 화면(GuideDetail.jsx)과 정적 페이지(scripts/guide-pages.mjs)가 같은 값을 쓴다.
import { faqJsonLd } from './companyFacts.js';

const SITE = 'https://aegistrade.biz';
const LOGO = 'https://media.base44.com/images/public/6a0c1b56a385588fbd4454f5/6d13f8d25_logo.png';
const FAQ_HEAD = /^##\s+.*(FAQ|자주\s*묻는|자주.*질문)/;

const plain = (s) => String(s)
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/\*\*|__|`/g, '')
  .replace(/^\s*(?:[-*>]|\d+\.)\s+/gm, '')
  .replace(/\s+/g, ' ').trim();
const cleanQ = (s) => plain(s).replace(/^(?:Q\s*\d*|\d+)\s*[.:)]\s*/i, '');

/** 글 안의 "자주 묻는 질문"을 [질문, 답] 으로 뽑는다. 두 개가 안 되면 빈 배열 */
export function parseGuideFaq(md) {
  const lines = String(md || '').split(/\r?\n/);
  // 제목이 여러 번 나오면 마지막 것. 제목 없이 **Q. …** 만 있는 글도 있다
  let start = lines.findLastIndex((l) => FAQ_HEAD.test(l));
  if (start < 0) start = lines.findIndex((l) => /^\s*\*\*Q\s*\d*\s*\./.test(l)) - 1;
  if (start < -1) return [];
  const out = [];
  let cur = null;
  const push = () => { if (cur && cur.a.length) out.push([cur.q, plain(cur.a.join(' '))]); cur = null; };
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(line)) break;
    const h = line.match(/^###\s+(.+\?)\s*$/);
    const b = line.match(/^\s*(?:[-*]\s+)?\*\*(.+?[?.])\*\*\s*(.*)$/);
    if (h || b) {
      push();
      cur = { q: cleanQ((h || b)[1]), a: b && b[2] ? [b[2].replace(/^(?:A\s*[.:]|→|—|-)\s*/, '')] : [], done: false };
    } else if (/^###\s/.test(line)) push();
    else if (cur && !cur.done) {
      // 답은 첫 문단까지만 쓴다 (마지막 질문 뒤의 회사 소개 문단이 섞이지 않게)
      if (!line.trim()) { if (cur.a.length) cur.done = !/[:：]$/.test(cur.a.at(-1).trim()); }
      else if (!/^\s*(\||---|```)/.test(line)) cur.a.push(line.replace(/^\s*A\s*[.:]\s*/, ''));
    }
  }
  push();
  const good = out.filter(([q, a]) => q && a);
  return good.length >= 2 ? good : [];
}

export function guideJsonLd(g, url) {
  const article = {
    '@type': 'Article',
    headline: g.title,
    description: g.meta_description || undefined,
    keywords: (g.keywords || []).join(', ') || undefined,
    articleSection: g.category || undefined,
    inLanguage: 'ko-KR',
    datePublished: g.published_at,
    dateModified: g.updated_date || g.published_at,
    author: { '@type': 'Organization', name: 'AEGIS Trade', url: SITE },
    publisher: { '@type': 'Organization', name: 'AEGIS Trade', url: SITE, logo: { '@type': 'ImageObject', url: LOGO } },
    image: LOGO,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
  };
  const faq = parseGuideFaq(g.body_markdown);
  return faq.length
    ? { '@context': 'https://schema.org', '@graph': [article, faqJsonLd(faq)] }
    : { '@context': 'https://schema.org', ...article };
}
