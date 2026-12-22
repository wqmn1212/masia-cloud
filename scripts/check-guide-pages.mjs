// 제조 가이드: 굵은 글씨·물결표 서식과, 네이버·다음용 정적 페이지 내용 검산
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { articleHtml, listHtml, publicGuides, LIST_SEO } from './guide-pages.mjs';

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
assert.ok(page.includes('href="https://aegistrade.biz/guides/test-guide"') && page.includes('/src/main.jsx'));
assert.ok(!page.includes('</script><b>'));

assert.equal(publicGuides([g(''), g('', { status: 'draft' }), g('', { slug: '../x' }), null]).length, 1, '공개 글만');
assert.ok(listHtml(shell, [g('')]).includes('href="/guides/test-guide"'));
assert.ok((await readFile('src/pages/Guides.jsx', 'utf8')).includes(LIST_SEO.description), '목록 설명이 화면과 같아야 함');
console.log('제조 가이드 정적 페이지 검산 통과');
