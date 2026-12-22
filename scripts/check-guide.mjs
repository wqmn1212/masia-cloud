// 이용 가이드 검사: 모든 직원 메뉴에 사용법이 있고, 연결된 사용법·예시 화면·중국어가 빠지지 않았는지, 예전 주소가 열리는지
// 실행: npm run check:guide
import assert from 'node:assert/strict';
import fs from 'node:fs';

const b64 = (s) => `data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const src = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const load = (f, map = {}) => { let s = src(f); for (const [a, b] of Object.entries(map)) s = s.replaceAll(a, b); return b64(s); };
const perm = load('src/lib/menuPermissions.js');
const content = load('src/components/userguide/userGuideContent.js'), menu = load('src/components/userguide/menuGuideContent.js'), flow = load('src/components/guide/serviceGuideContent.js');
const G = await import(load('src/lib/userGuide.js', { '@/components/userguide/userGuideContent': content, '@/components/userguide/menuGuideContent': menu, '@/components/guide/serviceGuideContent': flow }));
const { GUIDE_BY_PATH } = await import(menu);
const { serviceGuideContent } = await import(flow);
const { STAFF_MENU } = await import(load('src/lib/staffMenu.js', { '@/lib/menuPermissions': perm }));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// 모든 메뉴 화면에 사용법이 있다
const paths = STAFF_MENU.flatMap((g) => g.items).flatMap((m) => m.tabs).map((t) => t.path);
for (const p of paths) ok(G.chaptersFor(p).length > 0, `${p}: 사용법이 없음 — menuGuideContent.js 의 GUIDE_BY_PATH 에 넣으세요`);
eq(Object.keys(GUIDE_BY_PATH).filter((p) => !paths.includes(p)), [], '없는 메뉴를 가리키는 줄');
for (const [p, ids] of Object.entries(GUIDE_BY_PATH)) for (const id of ids) ok(G.chapterOf(id), `${p} → 없는 사용법 ${id}`);

// 사용법마다 한국어·중국어와 예시 화면
const ids = G.ALL_CHAPTERS.map((c) => c.id);
eq(new Set(ids).size, ids.length, '사용법 id 겹침 없음');
const mocks = src('src/components/userguide/staffGuideMocks.jsx');
const pair = (p, m) => ok(Array.isArray(p) && p.length === 2 && p.every((x) => String(x).trim()), `${m}: 한국어·중국어`);
for (const c of G.ALL_CHAPTERS) {
  ok(c.group, `${c.id}: 묶음 이름`);
  for (const p of [c.title, c.intro, ...c.points, ...(c.tips || [])]) pair(p, c.id);
  ok(c.demo || new RegExp(`\\b${c.id}: ?\\S`).test(mocks), `${c.id}: 예시 화면`);
}
for (const c of G.ALL_CHAPTERS.filter((x) => x.demo)) eq(c.demo.length, c.points.length, `${c.id}: 예시 화면 번호 = 설명 번호`);

// 업무 순서 9단계와 예전 주소
eq(serviceGuideContent.ko.steps.map((s) => s.id), serviceGuideContent.zh.steps.map((s) => s.id), '업무 순서 한국어·중국어 단계');
eq(serviceGuideContent.ko.steps.length, 9, '업무 순서 9단계');
eq(G.resolveGuide('', '#guide-request').view, 'flow', '#guide-단계 → 업무 순서');
eq(G.resolveGuide('', '#ch-payreq'), { view: 'how', chapter: 'payreq' }, '#ch-사용법');
eq(G.resolveGuide('?ch=settlement', ''), { view: 'how', chapter: 'settlement' }, '?ch=');
eq(G.resolveGuide('', ''), { view: 'menu', chapter: null }, '처음 화면은 메뉴별');
ok(src('src/App.jsx').includes('path="/service-guide" element={<ServiceGuideRedirect />}') && src('src/App.jsx').includes('/user-guide?view=flow${useLocation().hash}'), '예전 서비스 사용 가이드 주소');

// 찾기
eq(G.searchGuide('결제 요청', 'ko')[0].id, 'payreq', '찾기: 결제 요청');
ok(G.searchGuide('3면도', 'ko').some((r) => r.id === 'threeview'), '찾기: 3면도');
ok(G.searchGuide('三视图', 'zh').some((r) => r.id === 'threeview'), '찾기: 중국어');
eq(G.searchGuide('없는말없는말', 'ko'), [], '없는 말');
console.log(`check-guide: 메뉴 ${paths.length}개 · 사용법 ${ids.length}개, ${n}개 통과`);
