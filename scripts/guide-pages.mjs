// 네이버·다음·AI 수집기가 읽을 파일을 빌드 결과에 추가한다.
//   /read/<slug>.html  글마다 제목·설명·본문이 든 HTML, /read/index.html 은 목록
//   /rss.xml · /sitemap-naver.xml  네이버 서치어드바이저에 제출할 주소
//   /tools/step-viewer.html  공개 도면 뷰어의 글 (모든 검색엔진에 보인다. 가이드 글을 못 읽어도 만든다)
//   /quote-check.html  견적 검증 신청 페이지의 글과 카카오톡·메일 미리보기 태그
//   /services/<slug>.html  서비스 소개 5개. 글은 src/lib/serviceContent.js (화면과 같다). 모든 검색엔진에 보인다
//   /llms.txt  AI 용 안내 (public/llms.txt 뒤에 서비스, 질문·답, 공개 글 목록을 붙인다)
//   /index.html  모든 화면의 바탕 HTML 에 회사 정보와 질문·답을 넣는다. 화면을 실행하지 않는 AI 로봇도 읽는다 (앱이 켜지면 main.jsx 가 지운다)
// 이유: 네이버(Yeti)·다음 로봇은 호스팅의 로봇용 화면 대상이 아니고, 빙과 AI 로봇도 /guides/<slug> 에서 공통 제목만 받을 때가 많다.
// 구글은 화면을 실행해 /guides/<slug> 를 읽으므로 /read/ 는 구글에서만 숨긴다 (같은 글이 두 번 잡히지 않게). 빙은 본문이 든 /read/ 를 쓴다.
// 공개(published) 글만 읽고, 글을 못 읽으면 경고만 남기고 빌드는 그대로 끝낸다.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { fixKoreanBold, GUIDE_GFM_OPTIONS } from '../src/lib/guideMarkdownFix.js';
import { mentionsStep, VIEWER_FAQ, VIEWER_H1, VIEWER_LEAD, VIEWER_PATH, VIEWER_PRIVACY, VIEWER_SECTIONS, VIEWER_SEO } from '../src/lib/stepViewerContent.js';

import { COMPANY_FAQ, FACTS, FACTS_LEAD, FEATURED_GUIDES } from '../src/lib/companyFacts.js';
import { guideJsonLd } from '../src/lib/guideSchema.js';
import { QC_FAQ, QC_FREE, QC_H1, QC_LEAD, QC_PATH, QC_POINTS, QC_PRICE, QC_SEO, QC_STEPS } from '../src/lib/quoteCheckContent.js';
import { SERVICES, serviceJsonLd } from '../src/lib/serviceContent.js';
import { serviceForGuide, servicePath, serviceUrl } from '../src/lib/serviceList.js';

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
    ...(hideFromGoogle ? ['<meta name="googlebot" content="noindex, follow" />'] : []),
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
    jsonLd: guideJsonLd(g, url),
    body: `<p><a href="/read/index.html">제조 가이드</a></p><article><h1>${esc(g.title)}</h1>${md}${mentionsStep(g) ? `<p><a href="${VIEWER_PATH}">STEP 도면을 3D로 열어 확인하고 바로 문의하기</a></p>` : ''}<p>이지스가 하는 일: <a href="${servicePath(serviceForGuide(g).slug)}">${esc(serviceForGuide(g).name)}</a></p></article>`,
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

// 서비스 소개: 화면(ServicePage.jsx)과 같은 글을 HTML 에 넣는다. 이 주소가 하나뿐이라 구글·빙에도 보인다
const rowsHtml = (rows, tag = 'li') => rows.map(([h, d]) => `<${tag}><strong>${esc(h)}</strong>: ${esc(d)}</${tag}>`).join('');
const tableHtml = (t) => `<h2>${esc(t.title)}</h2><table><thead><tr>${t.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>${t.note ? `<p>${esc(t.note)}</p>` : ''}${t.link ? `<p><a href="${t.link[1]}">${esc(t.link[0])}</a></p>` : ''}`;
export const serviceHtml = (shell, s) => pageHtml(shell, {
  title: s.title, description: s.description, url: serviceUrl(s.slug), type: 'website', hideFromGoogle: false,
  image: `${SITE}/services/og-${s.slug}.jpg`, jsonLd: serviceJsonLd(s),
  body: `<p>${esc(s.name)}</p><h1>${esc(s.h1.join(' '))}</h1><p>${esc(s.lead)}</p><ul>${rowsHtml(s.facts)}</ul><img src="${s.image.src}" alt="${esc(s.image.alt)}" /><h2>${esc(s.scopeTitle)}</h2><ul>${rowsHtml(s.scope)}</ul>${s.tables.map(tableHtml).join('')}<h2>${esc(s.fitTitle)}</h2><ul>${s.fit.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><h2>${esc(s.stepsTitle)}</h2><ol>${rowsHtml(s.steps)}</ol><h2>자주 묻는 질문</h2>${s.faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}<h2>함께 읽으면 좋은 글</h2><ul>${s.guides.map(([t, slug]) => `<li><a href="/read/${slug}.html">${esc(t)}</a></li>`).join('')}</ul><h2>다른 서비스</h2><ul>${SERVICES.filter((x) => x.slug !== s.slug).map((x) => `<li><a href="${servicePath(x.slug)}">${esc(x.name)}</a></li>`).join('')}<li><a href="/pricing">요금 안내</a></li><li><a href="/about">회사소개</a></li></ul>`,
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
${[...['/', '/about', '/pricing', '/portfolio', '/cloud', ...SERVICES.map((s) => servicePath(s.slug)), VIEWER_PATH, QC_PATH].map((p) => `<url><loc>${SITE}${p}</loc></url>`),
  `<url><loc>${SITE}/read/index.html</loc></url>`,
  ...guides.map((g) => `<url><loc>${readUrl(g.slug)}</loc><lastmod>${String(g.updated_date || g.published_at || '').slice(0, 10)}</lastmod></url>`)].join('\n')}
</urlset>
`;

// 회사 정보·질문·답. 화면을 실행하는 브라우저에서는 처음부터 가리고 앱이 켜지면 지운다 (src/main.jsx)
export const factsHtml = (guides = []) => {
  const picked = FEATURED_GUIDES.map((s) => guides.find((g) => g.slug === s)).filter(Boolean);
  return `<div id="aegis-facts"><h2>이지스(AEGIS Trade) 회사 정보</h2><p>${esc(FACTS_LEAD)}</p><ul>${FACTS.map(([k, v]) => `<li>${esc(k)}: ${esc(v)}</li>`).join('')}</ul><h2>자주 묻는 질문</h2>${COMPANY_FAQ.map(({ q, a }) => `<h3>${esc(q[0])}</h3><p>${esc(a[0])}</p>`).join('')}<h2>서비스</h2><ul>${SERVICES.map((s) => `<li><a href="${servicePath(s.slug)}">${esc(s.name)}</a></li>`).join('')}</ul><h2>더 읽을 글</h2><ul>${picked.map((g) => `<li><a href="/read/${g.slug}.html">${esc(g.title)}</a></li>`).join('')}<li><a href="/read/index.html">제조 가이드 전체 목록</a></li><li><a href="/pricing">요금 안내</a></li><li><a href="/portfolio">제작 품목</a></li><li><a href="${QC_PATH}">중국 공장 견적 검증 신청</a></li><li><a href="${VIEWER_PATH}">STEP 도면 뷰어</a></li><li><a href="/#contact">개발·제조 문의</a></li></ul></div>`;
};

export function withFacts(shell, guides) {
  const head = `<script>document.documentElement.classList.add('js')</script><style>.js #aegis-facts{display:none}</style>`;
  const out = shell.replace('</head>', () => `  ${head}\n  </head>`).replace('</body>', () => `  ${factsHtml(guides)}\n  </body>`);
  if (!out.includes('id="aegis-facts"')) throw new Error('index.html 에서 body 자리를 찾지 못했습니다');
  return out;
}

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
// AI 로봇은 화면을 실행하지 않는 경우가 많아, 본문이 HTML 에 들어 있는 /read/ 주소로 연결한다.
export const llmsText = (base, guides) => `${base.trimEnd()}

## 서비스 소개

${SERVICES.map((s) => `- [${s.name}](${serviceUrl(s.slug)}): ${s.description}`).join('\n')}

## 자주 묻는 질문

${COMPANY_FAQ.map(({ q, a }) => `### ${q[0]}\n\n${a[0]}`).join('\n\n')}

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
        await mkdir(path.join(outDir, 'services'), { recursive: true });
        await Promise.all(SERVICES.map((s) => writeFile(path.join(outDir, servicePath(s.slug)), serviceHtml(shell, s))));
        let guides = [];
        try {
          const res = await fetch(SOURCE, { signal: AbortSignal.timeout(20000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          guides = publicGuides(await res.json());
          if (!guides.length) throw new Error('공개 글이 없습니다');
          console.log(`제조 가이드 정적 페이지 ${await writeGuidePages(outDir, guides)}개`);
        } catch (e) {
          console.warn(`제조 가이드 정적 페이지를 만들지 못했습니다 (앱은 그대로 동작): ${e.message}`);
        }
        // 위의 정적 페이지들이 원래 shell 을 쓰고 난 뒤에 넣는다 (그 페이지에는 이 글이 겹치지 않게)
        await writeFile(path.join(outDir, 'index.html'), withFacts(shell, guides));
      },
    },
  };
}
