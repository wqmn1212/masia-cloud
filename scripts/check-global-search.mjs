// 통합 검색 검사: 모든 화면이 한국어·중국어·예전 이름으로 찾아지는지, 권한 밖 화면과 자료가 나오지 않는지
// 실행: npm run check:global-search
import assert from 'node:assert/strict';
import fs from 'node:fs';

const load = (file, map = {}) => { let s = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'); for (const [a, b] of Object.entries(map)) s = s.replaceAll(`'${a}'`, `'${b}'`); return `data:text/javascript;base64,${Buffer.from(s).toString('base64')}`; };
const perm = load('src/lib/menuPermissions.js'); const menu = load('src/lib/staffMenu.js', { '@/lib/menuPermissions': perm }); const tr = load('src/lib/translations.js');
const { canAccessPath, TEAM_MENU_OPTIONS, getHomePath } = await import(perm);
const { STAFF_MENU, staffMenuFor } = await import(menu);
const { translations } = await import(tr);
const G = await import(load('src/lib/globalSearch.js', { '@/lib/menuPermissions': perm, '@/lib/staffMenu': menu, '@/lib/translations': tr }));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const master = { account_tier: 'master' }; const boss = { account_tier: 'service' };
const everyone = [master, boss]; const tabs = STAFF_MENU.flatMap((g) => g.items).flatMap((m) => m.tabs);
const paths = (q, user = master, data) => G.searchAll({ q, user, data }).screens.map((s) => s.path);
for (const t of tabs) {
  ok(G.SCREEN_WORDS[t.path], `${t.path}: 다른 이름이 적혀 있음`);
  const user = everyone.find((u) => staffMenuFor(u).flatMap((g) => g.items).some((m) => m.tabs.some((x) => x.path === t.path)));
  for (const l of ['ko', 'zh']) ok(paths(translations[l][t.labelKey], user)[0] === t.path, `${translations[l][t.labelKey]} → ${t.path} 가 맨 위`);
}
eq(Object.keys(G.SCREEN_WORDS).sort(), tabs.map((t) => t.path).sort(), '없는 화면의 이름은 없음');
for (const o of TEAM_MENU_OPTIONS) ok(paths(o.label)[0] === o.path, `권한 화면 이름 ${o.label}`);
for (const [q, p] of [['내 업무', '/my-work'], ['我的工作', '/my-work'], ['내업무', '/my-work'], ['금형', '/mold-review'], ['DWG', '/cad-2d'], ['캐드', '/quick-cad'], ['입금', '/admin-inbox'], ['물류비', '/logistics-rates'], ['3면도', '/quick-cad'], ['포토샵', '/artcraft'], ['gerber', '/pcb-studio'], ['춘절', '/china-holidays']]) ok(paths(q).includes(p), `${q} → ${p}`);
eq(paths('  '), [], '빈칸이면 아무것도 없음'); eq(paths('없는말임'), [], '없는 말');
ok(!paths('팀 관리', master).includes('/team'), '마스터 메뉴에 없는 화면은 나오지 않음');

// 권한: 메뉴에 보이는 화면만, 그 화면을 열 수 있는 사람에게만 자료
const data = {
  cards: [{ id: 'c0', title: '가습기 OEM', client_name: '다온상사', status: 'CANCELLED' }, { id: 'c1', title: '가습기 [2차] 발주', title_cn: '加湿器', client_name: '다온상사', owner_name: '이담당', status: 'REVIEW' }],
  clients: [{ id: 'k1', company_name: '다온상사' }], factories: [{ id: 'f1', company_name: '선전가습기공장' }], protos: [{ id: 'p1', title: '무선 가습기 시제품' }],
};
const all = TEAM_MENU_OPTIONS.map((o) => o.path);
const subs = [{ account_tier: 'sub' }, { account_tier: 'sub', allowed_tabs: all }, ...all.map((p) => ({ account_tier: 'sub', allowed_tabs: [p] }))];
for (const u of [master, boss, ...subs]) {
  const seen = new Set(staffMenuFor(u).flatMap((g) => g.items).flatMap((m) => m.tabs).map((t) => t.path));
  eq(G.screensFor(u).map((s) => s.path).sort(), [...seen].sort(), '찾을 수 있는 화면 = 메뉴에 보이는 화면');
  const r = G.searchAll({ q: '가습기', user: u, data });
  for (const [k, p] of Object.entries(G.RECORDS)) if (k !== 'clients') eq(r[k].length > 0, canAccessPath(u, p), `${k} 는 ${p} 를 열 수 있을 때만`);
  ok(canAccessPath(u, getHomePath(u)), '첫 화면은 누구나 열 수 있음'); eq(getHomePath(u), '/my-work', '직원 첫 화면은 오늘 할 일');
}
for (const u of [{ account_tier: 'client' }, null, {}]) { const r = G.searchAll({ q: '가습기', user: u, data }); eq(r.total, 0, '고객사·비로그인은 결과 없음'); }
eq(getHomePath({ account_tier: 'client' }), '/client/dashboard', '고객사 첫 화면은 그대로');

const r = G.searchAll({ q: '가습기', user: master, data });
eq(r.cards.map((c) => c.id), ['c1', 'c0'], '취소된 카드는 아래로');
eq(G.searchAll({ q: '다온 가습기', user: master, data }).cards.length, 2, '고객사 이름과 제목을 섞어 찾기');
eq(G.searchAll({ q: '加湿器', user: master, data }).cards.map((c) => c.id), ['c1'], '중국어 제목');
eq(G.searchAll({ q: '[2차', user: master, data }).cards.length, 1, '기호가 있어도 오류 없음');
eq(G.searchAll({ q: '가습기'.normalize('NFD'), user: master, data }).cards.length, 2, '맥에서 풀어 쓴 한글');
eq(G.searchAll({ q: '카드', user: master, data: { cards: Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, title: `카드 ${i}` })) } }).cards.length, G.LIMIT, '종류마다 정한 수까지');
const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
for (const [k, route] of [['clients', '/clients/:clientId/dashboard'], ['factories', '/factories/:factoryId/dashboard'], ['protos', '/prototypes/:projectId']]) { ok(app.includes(`path="${route}"`), route); eq(G.linkOf[k]({ id: 'X' }), route.replace(/:\w+/, 'X'), `${k} 주소`); }
eq(G.linkOf.cards({ id: 'X' }), '/task-board?card=X', '카드 주소');
console.log(`check-global-search: ${n}개 통과 ok`);
