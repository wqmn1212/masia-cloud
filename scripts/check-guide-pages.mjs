// 제조 가이드: 굵은 글씨·물결표 서식과, 네이버·다음용 정적 페이지 내용 검산
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { articleHtml, factsHtml, listHtml, llmsText, naverSitemap, publicGuides, rssXml, withFacts, LIST_SEO } from './guide-pages.mjs';
import { COMPANY_FAQ, FAQ_TITLE, companyJsonLd } from '../src/lib/companyFacts.js';
import { guideJsonLd, parseGuideFaq } from '../src/lib/guideSchema.js';
import { compareRows, singles } from '../src/lib/pricingContent.js';

const shell = await readFile('index.html', 'utf8');
const g = (body, extra = {}) => ({ slug: 'test-guide', title: '단가 "비교" <방법>', meta_description: '설명 & 요약', status: 'published', published_at: '2026-12-22T00:00:00Z', body_markdown: body, ...extra });
const body = (md) => articleHtml(shell, g(md)).split('id="guide-static">')[1];

for (const md of ['계약할 때 **"무엇이 지연인지"**를 정합니다.', '양산 중에는 **ORT(시험)**를 둡니다.', '**6. 허용 오차(±%)**와 처리', '앞글자**(괄호)**뒤', '**보통**입니다', '**"가"**와 **"나"**를', '`코드`**(값)**을']) {
  const h = body(md);
  assert.ok(!h.includes('**') && h.includes('<strong>'), `굵은 글씨가 깨짐: ${md}`);
}
const h1 = body('생산 3~4주, 해운 3~4주가 걸립니다.');
assert.ok(!h1.includes('<del>') && h1.includes('3~4주, 해운 3~4주'), '물결표가 취소선이 됨');
assert.ok(body('```\n**"가"**를\n```').includes('**&quot;가&quot;**를'), '코드 예시는 그대로 두어야 함');
assert.ok(body('| 가 | 나 |\n|---|---|\n| 1 | $& 2 |').includes('<td>$&amp; 2</td>'), '표·달러 기호');
assert.ok(!body('<script>alert(1)</script>').includes('<script>alert'), '원문 HTML 이 실행되면 안 됨');

const page = articleHtml(shell, g('본문', { keywords: ['</script><b>'] }));
assert.equal(page.match(/<title>/g).length, 1);
assert.ok(page.includes('<title>단가 &quot;비교&quot; &lt;방법&gt; | AEGIS 제조 가이드</title>'));
for (const k of ['og:title', 'og:description', 'og:image', 'og:url']) assert.equal(page.split(`property="${k}"`).length, 2, `${k} 는 하나`);
assert.equal(page.split('name="description"').length, 2);
assert.ok(page.includes('href="https://aegistrade.biz/read/test-guide.html"') && page.includes('/src/main.jsx'));
assert.ok(!page.includes('</script><b>'));

assert.equal(publicGuides([g(''), g('', { status: 'draft' }), g('', { slug: '../x' }), null]).length, 1, '공개 글만');
assert.ok(listHtml(shell, [g('')]).includes('href="/read/test-guide.html"'));
assert.ok((await readFile('src/pages/Guides.jsx', 'utf8')).includes(LIST_SEO.description), '목록 설명이 화면과 같아야 함');
assert.ok(page.includes('name="googlebot" content="noindex, follow"'), '구글에는 /guides/ 주소만 보여야 함');
assert.ok(!page.includes('name="bingbot"'), '빙은 본문이 든 /read/ 를 읽어야 함');
assert.ok(!page.includes('name="robots"'), '네이버까지 막으면 안 됨');

const rss = rssXml([g('본문 ]]> **"가"**를', { category: '금형·사출' })]);
assert.ok(rss.includes('<link>https://aegistrade.biz/read/test-guide.html</link>') && rss.includes('<title>단가 &quot;비교&quot; &lt;방법&gt;</title>'));
assert.equal(rss.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '').includes('본문'), false, '본문은 CDATA 안에만');
assert.ok(naverSitemap([g('')]).includes('<loc>https://aegistrade.biz/read/test-guide.html</loc><lastmod>2026-12-22</lastmod>'));

const base = await readFile('public/llms.txt', 'utf8');
const llms = llmsText(base, [g('')]);
assert.ok(llms.startsWith('# AEGIS Trade') && llms.includes('](https://aegistrade.biz/read/test-guide.html): 설명 & 요약'));
assert.ok(!llms.includes('/guides/'), 'AI 안내의 글 링크는 본문이 든 /read/ 주소여야 함');
for (const p of ['/leads', '/settlement', '/dashboard', '/client/']) assert.ok(!llms.includes(p), `AI 안내에 내부 화면이 있으면 안 됨: ${p}`);
assert.ok(llms.includes(`### ${COMPANY_FAQ[0].q[0]}`), 'AI 안내에 질문·답');

// 글 안의 질문·답 → 구조화 데이터
const faqOf = (md) => parseGuideFaq(md).map(([q, a]) => `${q}|${a}`);
assert.deepEqual(faqOf('본문\n\n## 자주 묻는 질문\n\n**Q. 가능한가요?**\n**네**, [링크](/a) 참고.\n\n**Q. 얼마인가요?**\n30만 원입니다.\n\nAEGIS는 회사입니다.\n\n> 안내'), ['가능한가요?|네, 링크 참고.', '얼마인가요?|30만 원입니다.']);
assert.deepEqual(faqOf('## 6. FAQ\n\n**하나요?** 합니다.\n\n**인증서가 만료됐다고 합니다.** 접수증을 받으세요.\n\n## 7. 끝\n**아니요?** 아님'), ['하나요?|합니다.', '인증서가 만료됐다고 합니다.|접수증을 받으세요.']);
assert.deepEqual(faqOf('## FAQ\n\n### 1. 되나요?\n\n됩니다.\n\n둘째 문단\n\n### 안 되나요?\n\n안 됩니다.'), ['되나요?|됩니다.', '안 되나요?|안 됩니다.']);
assert.deepEqual(faqOf('## 자주 나오는 실수\n\n**가.** 나\n\n**다.** 라'), [], '질문이 아닌 목록은 넣지 않음');
assert.deepEqual(faqOf('## FAQ\n\n**하나뿐인가요?** 네.'), [], '하나뿐이면 넣지 않음');
const faqGuide = g('## FAQ\n\n**가요?** 네.\n\n**나요?** 아니요.');
assert.equal(guideJsonLd(faqGuide, 'https://x')['@graph']?.[1]['@type'], 'FAQPage');
assert.equal(guideJsonLd(g('본문'), 'https://x')['@type'], 'Article');
assert.ok(articleHtml(shell, faqGuide).includes('"@type":"FAQPage"'));

// 모든 화면의 바탕 HTML 에 넣는 회사 정보
const home = withFacts(shell, [g('', { slug: 'china-oem-vs-odm', title: 'OEM & ODM' })]);
assert.ok(home.includes('<div id="root"></div>') && home.indexOf('id="aegis-facts"') > home.indexOf('id="root"'), 'root 는 비어 있고 그 뒤에 들어가야 함');
assert.ok(home.includes('.js #aegis-facts{display:none}') && home.includes('href="/read/china-oem-vs-odm.html">OEM &amp; ODM<'), '가리는 규칙과 공개 글 링크');
assert.ok(!factsHtml([]).includes('china-oem-vs-odm'), '공개되지 않은 글은 연결하지 않음');
assert.ok(!page.includes('aegis-facts'), '글 페이지에는 겹쳐 넣지 않음');
assert.ok((await readFile('src/main.jsx', 'utf8')).includes("getElementById('aegis-facts')?.remove()"), '앱이 켜지면 지워야 함');
for (const { q, a } of [...COMPANY_FAQ, { q: FAQ_TITLE, a: FAQ_TITLE }]) for (const v of [q, a]) assert.ok(v.length === 3 && v.every((x) => x.trim()), `한국어·영어·중국어가 모두 있어야 함: ${q[0]}`);
assert.ok(companyJsonLd(1)['@graph'][1].mainEntity[0].name.startsWith('What does'));

// 회사 정보·AI 안내에 적은 금액은 요금 화면과 같아야 한다
const cost = COMPANY_FAQ.map((f) => f.a[0]).join(' ');
for (const won of [...compareRows[0].slice(1, 4), ...singles.map((r) => r[3])].map((v) => v[0])) {
  assert.ok(cost.includes(won), `회사 질문·답의 금액이 요금 화면과 다름: ${won}`);
  assert.ok(base.includes(won), `llms.txt 의 금액이 요금 화면과 다름: ${won}`);
}
const inow = await readFile('base44/shared/indexNow.ts', 'utf8');
assert.ok(inow.includes('/read/${s}.html') && !inow.includes('/guides'), '빙·네이버 모두 본문이 든 주소를 알려야 함');
const key = (await readFile('base44/shared/indexNow.ts', 'utf8')).match(/INDEXNOW_KEY = '([0-9a-f]{32})'/)[1];
assert.equal((await readFile(`public/${key}.txt`, 'utf8')).trim(), key, 'IndexNow 키 파일이 코드와 같아야 함');
console.log('제조 가이드 정적 페이지 검산 통과');
