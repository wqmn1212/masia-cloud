// 검색 알림 검산: 실제로 배포된 주소만, 아직 알리지 않았거나 바뀐 것만 보내는지, 한쪽이 실패해도 그쪽만 다시 보내는지, 관리자만 쓰는지
// 실행: npm run check:search-notify
import assert from 'node:assert/strict';
import { naverSitemap } from './guide-pages.mjs';
const S = await import(new URL('../base44/shared/indexNow.ts', import.meta.url).href);
const fn = (await import(new URL('../base44/functions/submitIndexNow/entry.ts', import.meta.url).href)).default;

const guide = (slug, day) => ({ slug, title: `${slug} 글`, status: 'published', published_at: `${day}T00:00:00Z`, updated_date: `${day}T00:00:00Z` });
let deployed = [guide('a', '2026-12-20'), guide('b', '2026-12-21')], posts = [], status = { naver: 200, bing: 200 }, sitemapUp = true;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u.endsWith('/sitemap-naver.xml')) return sitemapUp ? new Response(naverSitemap(deployed)) : new Response('', { status: 503 });
  const engine = Object.keys(S.ENGINES).find((e) => S.ENGINES[e] === u);
  assert.ok(engine, `모르는 주소로 보냄: ${u}`);
  posts.push({ engine, body: JSON.parse(init.body) });
  if (status[engine] === 'down') throw new Error('connect failed');
  return new Response('', { status: status[engine] });
};
const reset = (o = {}) => { posts = []; status = { naver: 200, bing: 200 }; sitemapUp = true; globalThis.__user = { id: 'u1', email: 'a@example.com', role: 'admin', account_tier: 'master', tenant_id: 't1' }; Object.assign(globalThis, o); };
globalThis.__db = { GuideArticle: [guide('a', '2026-12-20'), guide('b', '2026-12-21'), { ...guide('draft', '2026-12-22'), status: 'draft' }], AdminAuditLog: [] };
const run = async (body = {}) => { const r = await fn(new Request('https://x.app/functions/submitIndexNow', { method: 'POST', body: JSON.stringify(body) })); return { code: r.status, ...(await r.json()) }; };
const paths = (e) => posts.filter((p) => p.engine === e).flatMap((p) => p.body.urlList.map((u) => new URL(u).pathname));

// 관리자만
reset({ __user: null }); assert.equal((await run({ send: true })).code, 401);
reset(); globalThis.__user.role = 'user'; assert.equal((await run({ send: true })).code, 403);
assert.equal(posts.length, 0, '권한이 없으면 아무것도 보내지 않음');

// 보기만 하면 보내지 않는다
reset();
let r = await run();
const total = r.total;
assert.equal(posts.length, 0); assert.equal(r.engines.naver.last, null);
assert.ok(r.engines.naver.due.includes('/read/a.html') && r.engines.naver.due.includes('/quote-check.html') && r.engines.naver.due.length === total);
assert.ok(!JSON.stringify(r).includes('/guides/') && !JSON.stringify(r).includes('draft'));

// 처음에는 전체, 두 번째는 보낼 것이 없다
r = await run({ send: true });
assert.equal(paths('naver').length, total); assert.equal(paths('bing').length, total);
const b = posts[0].body;
assert.deepEqual([b.host, b.key, b.keyLocation], ['aegistrade.biz', S.INDEXNOW_KEY, `https://aegistrade.biz/${S.INDEXNOW_KEY}.txt`]);
assert.deepEqual([r.engines.naver.due.length, r.engines.naver.last.ok, r.engines.naver.last.count, r.engines.naver.last.text], [0, true, total, '전달했습니다']);
assert.equal(globalThis.__db.AdminAuditLog.length, 1);
assert.match(globalThis.__db.AdminAuditLog[0].summary, /네이버 \d+개 전달, 빙 \d+개 전달/);
reset(); r = await run({ send: true });
assert.equal(posts.length, 0, '이미 알린 주소는 다시 보내지 않음'); assert.equal(globalThis.__db.AdminAuditLog.length, 1);

// 공개만 하고 배포하지 않은 글은 보내지 않고 알려 준다. 배포하면 그 글만 보낸다. 고친 글도 다시 보낸다
globalThis.__db.GuideArticle.push(guide('c', '2026-12-24'));
r = await run({ send: true });
assert.deepEqual(r.waiting, [{ slug: 'c', title: 'c 글' }]); assert.equal(posts.length, 0);
deployed = [guide('a', '2026-12-24'), guide('b', '2026-12-21'), guide('c', '2026-12-24')];
status.naver = 403;
r = await run({ send: true });
assert.deepEqual(paths('naver').sort(), ['/read/a.html', '/read/c.html']); assert.deepEqual(paths('bing').sort(), ['/read/a.html', '/read/c.html']);
assert.equal(r.waiting.length, 0);
assert.ok(r.engines.naver.due.length === 2 && !r.engines.naver.last.ok && r.engines.naver.last.text.includes('확인 파일'), '실패한 쪽은 남는다');
assert.equal(r.engines.bing.due.length, 0);

// 실패한 네이버만 다시, 연결이 안 되면 이유를 보여 준다
reset(); status.naver = 'down'; r = await run({ send: true });
assert.deepEqual(posts.map((p) => p.engine), ['naver']); assert.ok(r.engines.naver.last.text.includes('연결하지'));
reset(); r = await run({ send: true });
assert.deepEqual(paths('naver').sort(), ['/read/a.html', '/read/c.html']); assert.equal(paths('bing').length, 0); assert.equal(r.engines.naver.due.length, 0);

// 전체 다시 보내기
reset(); r = await run({ send: true, all: true });
assert.equal(paths('naver').length, r.total); assert.equal(paths('bing').length, r.total);

// 배포 목록을 못 읽으면 보내지 않는다
reset(); sitemapUp = false; r = await run({ send: true });
assert.equal(r.code, 502); assert.equal(posts.length, 0); assert.match(r.error, /읽지 못했습니다/);
console.log('검색 알림 검산 통과');
