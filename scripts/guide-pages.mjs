// 네이버·다음·AI 수집기가 읽을 파일을 빌드 결과에 추가한다.
//   /read/<slug>.html  글마다 제목·설명·본문이 든 HTML, /read/index.html 은 목록
//   /rss.xml · /sitemap-naver.xml  네이버 서치어드바이저에 제출할 주소
//   /tools/step-viewer.html  공개 도면 뷰어의 글 (모든 검색엔진에 보인다. 가이드 글을 못 읽어도 만든다)
//   /quote-check.html  견적 검증 신청 페이지의 글과 카카오톡·메일 미리보기 태그
//   /llms.txt  AI 용 안내 (public/llms.txt 뒤에 공개 글 목록을 붙인다)
// 이유: 네이버(Yeti)·다음 로봇은 호스팅의 로봇용 화면 대상이 아니라서, /guides/<slug> 에서는 공통 제목과 빈 본문만 받는다.
// 구글·빙은 /guides/<slug> 를 쓰므로 /read/ 는 두 검색엔진에서만 숨긴다 (같은 글이 두 번 잡히지 않게).
// 공개(published) 글만 읽고, 글을 못 읽으면 경고만 남기고 빌드는 그대로 끝낸다.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { fixKoreanBold, GUIDE_GFM_OPTIONS } from '../src/lib/guideMarkdownFix.js';
import { mentionsStep, VIEWER_FAQ, VIEWER_H1, VIEWER_LEAD, VIEWER_PATH, VIEWER_PRIVACY, VIEWER_SECTIONS, VIEWER_SEO } from '../src/lib/stepViewerContent.js';

import { QC_FAQ, QC_FREE, QC_H1, QC_LEAD, QC_PATH, QC_POINTS, QC_PRICE, QC_SEO, QC_STEPS } from '../src/lib/quoteCheckContent.js';

const SITE = 'https://aegistrade.biz';
const APP = '6a0c1b56a385588fbd4454f5';
const SOURCE = `https://aegistrading.base44.app/api/apps/${APP}/entities/GuideArticle?q=${encodeURIComponent('{"status":"published"}')}&sort=-published_at&limit=1000`;
const LOGO = `https://media.base44.com/images/public/${APP}/6d13f8d25_logo.png`;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const LIST_SEO = {
  title: '제조 가이드 | AEGIS',
  description: '금형·사출, MOQ·견적, KC인증, QC·불량, 공장 선정, 물류·통관까지 중국 제조를 준비하는 분을 위한 실무 가이드.',
};

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const publicGuides = (rows) => (Array.isArray(rows) ? rows : []).filter((g) => g?.status === 'published' && g.title && SLUG_RE.test(g.slug || ''));

// index.html 의 기존 제목·설명·OG 태그를 빼고 이 페이지 것으로 넣는다
export function pageHtml(shell, { title, description, url, type, jsonLd, body, image = LOGO, hideFromGoogle = true }) {
  const head = [
    ...(hideFromGoogle ? ['<meta name="googlebot" content="noindex, follow" />', '<meta name="bingbot" content="noindex, follow" />'] : []),
    `<link rel="alternate" type="application/rss+xml" title="AEGIS 제조 가이드" href="${SITE}/rss.xml" />`,
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:type" content="${type}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:locale" content="ko_KR" />`,
    `<meta property="og:site_name" content="AEGIS Trade" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    jsonLd ? `<script type="application/ld+json" data-guide-ld="1">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : '',
    // 앱이 같은 글을 바로 그리므로, 스크립트가 켜진 브라우저에서는 깜빡이지 않게 가린다
    `<script>document.documentElement.classList.add('js')</script><style>.js #guide-static{display:none}</style>`,
  ].filter(Boolean).join('\n    ');
  const cleaned = shell
    .replace(/[ \t]*<title>[\s\S]*?<\/title>\n?/i, '')
    .replace(/[ \t]*<meta\s+(?:name="description"|property="og:[^"]*")[^>]*>\n?/gi, '')
    .replace(/[ \t]*<link\s+rel="canonical"[^>]*>\n?/gi, '');
  // 본문에 $ 가 있어도 그대로 들어가도록 함수로 바꾼다
  const out = cleaned
    .replace('</head>', () => `  ${head}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root"><div id="guide-static">${body}</div></div>`);
  if (!out.includes('id="guide-static"')) throw new Error('index.html 에서 root 자리를 찾지 못했습니다');
  return out;
}

export const readUrl = (slug) => `${SITE}/read/${slug}.html`;
const bodyHtml = (g) => renderToStaticMarkup(React.createElement(ReactMarkdown, { remarkPlugins: [[remarkGfm, GUIDE_GFM_OPTIONS]] }, fixKoreanBold(g.body_markdown)));

export function articleHtml(shell, g) {
  const url = readUrl(g.slug);
  const md = bodyHtml(g);
  return pageHtml(shell, {
    title: `${g.title} | AEGIS 제조 가이드`,
    description: g.meta_description || '',
    url,
    type: 'article',
    jsonLd: {
      '@context': 'https://schema.org', '@type': 'Article', headline: g.title,
      description: g.meta_description || undefined, articleSection: g.category || undefined,
      keywords: (g.keywords || []).join(', ') || undefined, inLanguage: 'ko-KR',
      datePublished: g.published_at, dateModified: g.updated_date || g.published_at,
      author: { '@type': 'Organization', name: 'AEGIS Trade', url: SITE },
      publisher: { '@type': 'Organization', name: 'AEGIS Trade', url: SITE, logo: { '@type': 'ImageObject', url: LOGO } },
      image: LOGO, url, mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    },
    body: `<p><a href="/read/index.html">제조 가이드</a></p><article><h1>${esc(g.title)}</h1>${md}${mentionsStep(g) ? `<p><a href="${VIEWER_PATH}">STEP 도면을 3D로 열어 확인하고 바로 문의하기</a></p>` : ''}</article>`,
  });
}

export const listHtml = (shell, guides) => pageHtml(shell, {
  ...LIST_SEO, url: `${SITE}/read/index.html`, type: 'website',
  body: `<h1>제조 가이드</h1><ul>${guides.map((g) => `<li><a href="/read/${g.slug}.html">${esc(g.title)}</a> ${esc(g.meta_description)}</li>`).join('')}</ul>`,
});

// 공개 도면 뷰어: 화면과 같은 글을 HTML 에 넣는다. /read/ 와 달리 이 주소가 하나뿐이라 구글·빙에도 보인다
export const viewerHtml = (shell) => pageHtml(shell, {
  ...VIEWER_SEO, url: `${SITE}${VIEWER_PATH}`, type: 'website', hideFromGoogle: false,
  body: `<h1>${esc(VIEWER_H1)}</h1><p>${esc(VIEWER_LEAD)}</p><p>${esc(VIEWER_PRIVACY)}</p>${VIEWER_SECTIONS.map((s) => `<h2>${esc(s.h)}</h2><ul>${s.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`).join('')}<h2>자주 묻는 질문</h2>${VIEWER_FAQ.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}<p><a href="/#contact">제조 문의</a> <a href="/read/index.html">제조 가이드</a></p>`,
});

// 견적 검증 신청: 광고와 소개서에서 연다. 화면과 같은 글을 HTML 에 넣는다
export const quoteCheckHtml = (shell) => pageHtml(shell, {
  ...QC_SEO, url: `${SITE}${QC_PATH}`, type: 'website', hideFromGoogle: false, image: `${SITE}/og-quote-check.jpg`,
  body: `<h1>${esc(QC_H1.join(' '))}</h1><p>${esc(QC_LEAD)}</p><p>1건 ${esc(QC_PRICE)}, 부가세 별도. ${esc(QC_FREE)}</p>${[...QC_POINTS, ...QC_STEPS, ...QC_FAQ].map(([h, d]) => `<h2>${esc(h)}</h2><p>${esc(d)}</p>`).join('')}<p><a href="/#contact">제조 문의하기</a></p>`,
});

const cdata = (s) => `<![CDATA[${String(s).replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;

export const rssXml = (guides) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
<title>AEGIS 제조 가이드</title>
<link>${SITE}/guides</link>
<description>${esc(LIST_SEO.description)}</description>
<language>ko</language>
${guides.map((g) => `<item><title>${esc(g.title)}</title><link>${readUrl(g.slug)}</link><guid isPermaLink="true">${readUrl(g.slug)}</guid>${g.category ? `<category>${esc(g.category)}</category>` : ''}<pubDate>${new Date(g.published_at || g.updated_date || 0).toUTCString()}</pubDate><description>${cdata(bodyHtml(g))}</description></item>`).join('\n')}
</channel>
</rss>
`;

export const naverSitemap = (guides) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...['/', '/about', '/pricing', '/portfolio', '/cloud', VIEWER_PATH].map((p) => `<url><loc>${SITE}${p}</loc></url>`),
  `<url><loc>${SITE}/read/index.html</loc></url>`,
  ...guides.map((g) => `<url><loc>${readUrl(g.slug)}</loc><lastmod>${String(g.updated_date || g.published_at || '').slice(0, 10)}</lastmod></url>`)].join('\n')}
</urlset>
`;

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
// AI 로봇은 화면을 실행하지 않는 경우가 많아, 본문이 HTML 에 들어 있는 /read/ 주소로 연결한다.
export const llmsText = (base, guides) => `${base.trimEnd()}

## 제조 가이드 (${guides.length}편)

${guides.map((g) => `- [${oneLine(g.title)}](${readUrl(g.slug)}): ${oneLine(g.meta_description)}`).join('\n')}
`;

export async function writeGuidePages(outDir, guides) {
  const shell = await readFile(path.join(outDir, 'index.html'), 'utf8');
  const base = await readFile(path.join(outDir, 'llms.txt'), 'utf8');
  await mkdir(path.join(outDir, 'read'), { recursive: true });
  await Promise.all([
    writeFile(path.join(outDir, 'read', 'index.html'), listHtml(shell, guides)),
    ...guides.map((g) => writeFile(path.join(outDir, 'read', `${g.slug}.html`), articleHtml(shell, g))),
    writeFile(path.join(outDir, 'rss.xml'), rssXml(guides)),
    writeFile(path.join(outDir, 'sitemap-naver.xml'), naverSitemap(guides)),
    writeFile(path.join(outDir, 'llms.txt'), llmsText(base, guides)),
  ]);
  return guides.length;
}

export default function guidePages() {
  let outDir = 'dist';
  return {
    name: 'aegis-guide-pages',
    apply: 'build',
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        const shell = await readFile(path.join(outDir, 'index.html'), 'utf8');
        await mkdir(path.join(outDir, 'tools'), { recursive: true });
        await writeFile(path.join(outDir, VIEWER_PATH), viewerHtml(shell));
        await writeFile(path.join(outDir, QC_PATH), quoteCheckHtml(shell));
        try {
          const res = await fetch(SOURCE, { signal: AbortSignal.timeout(20000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const guides = publicGuides(await res.json());
          if (!guides.length) throw new Error('공개 글이 없습니다');
          console.log(`제조 가이드 정적 페이지 ${await writeGuidePages(outDir, guides)}개`);
        } catch (e) {
          console.warn(`제조 가이드 정적 페이지를 만들지 못했습니다 (앱은 그대로 동작): ${e.message}`);
        }
      },
    },
  };
}
