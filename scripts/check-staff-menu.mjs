// 직원 메뉴 묶기 검사: 예전 메뉴 44개(이용 가이드에 합친 서비스 사용 가이드 제외)가 빠짐·겹침 없이 26개 메뉴 안에 있고, 계정마다 보이는 화면이 예전과 같은지
// 실행: npm run check:staff-menu
import assert from 'node:assert/strict';
import fs from 'node:fs';

const load = async (file, map = {}) => { let s = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'); for (const [a, b] of Object.entries(map)) s = s.replaceAll(a, b); return `data:text/javascript;base64,${Buffer.from(s).toString('base64')}`; };
const permUrl = await load('src/lib/menuPermissions.js');
const { canAccessPath, TEAM_MENU_OPTIONS } = await import(permUrl);
const { STAFF_MENU, staffMenuFor, menuOf } = await import(await load('src/lib/staffMenu.js', { '@/lib/menuPermissions': permUrl }));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// 묶기 전 메뉴 (주소, 보이는 등급)
const OLD = [['/dashboard'], ['/my-work'], ['/task-board'], ['/process-board'], ['/groups'], ['/admin-inbox', ['master', 'service']], ['/assistant'], ['/leads'], ['/sales'], ['/outreach'], ['/clients'], ['/quotations'], ['/agent-quotes'], ['/contracts'], ['/agreements'], ['/portfolio-admin'], ['/marketing'], ['/marketing-performance', ['master']], ['/requirements'], ['/timeline'], ['/decisions'], ['/file-center'], ['/knowledge'], ['/china-holidays'], ['/prototypes'], ['/quick-cad'], ['/cad-2d'], ['/circuit-lab'], ['/pcb-studio'], ['/bom-extractor'], ['/mold-review'], ['/design-archive', ['master', 'service']], ['/artcraft'], ['/factories'], ['/factory-drawings'], ['/serials'], ['/as-requests'], ['/settlement'], ['/accounting', ['master', 'service']], ['/financial-report'], ['/logistics-rates'], ['/master-admin', ['master']], ['/team', ['service']], ['/user-permissions', ['service']], ['/user-guide']];
const items = STAFF_MENU.flatMap((g) => g.items); const tabs = items.flatMap((m) => m.tabs);
eq(items.length, 26, '메뉴 26개');
eq(tabs.map((t) => t.path).sort(), OLD.map(([p]) => p).sort(), '예전 주소 44개 + 공장 도면 보관소가 한 번씩');
eq(new Set(items.map((m) => m.key)).size, 26, '메뉴 키 겹침 없음');

const before = (u) => OLD.filter(([p, tiers]) => (!tiers || tiers.includes(u.account_tier)) && canAccessPath(u, p)).map(([p]) => p).sort();
const after = (u) => staffMenuFor(u).flatMap((g) => g.items).flatMap((m) => m.tabs).map((t) => t.path).sort();
const all = TEAM_MENU_OPTIONS.map((o) => o.path);
const users = [{ account_tier: 'master' }, { account_tier: 'service' }, { account_tier: 'sub' }, { account_tier: 'sub', allowed_tabs: all }, ...all.map((p) => ({ account_tier: 'sub', allowed_tabs: [p] })), ...all.map((_, i) => ({ account_tier: 'sub', allowed_tabs: all.filter((__, k) => (k * 7 + i) % 3) }))];
for (const u of users) {
  eq(after(u), before(u), `${u.account_tier} ${u.allowed_tabs || ''}: 보이는 화면이 예전과 같음`);
  for (const p of after(u)) ok(menuOf(u, p)?.tabs.some((t) => t.path === p), `${p} 에서 메뉴가 켜짐`);
}
eq(staffMenuFor({ account_tier: 'client' }), [], '고객사 계정에는 직원 메뉴가 없음');

// 주소는 모두 App 에 있고, 이름은 한국어·중국어가 모두 있다. 권한 화면 이름 = 메뉴(탭) 이름
const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
for (const t of tabs) ok(app.includes(`path="${t.path}"`), `App 경로 ${t.path}`);
const { translations } = await import(await load('src/lib/translations.js')).catch(() => ({}));
const tr = fs.readFileSync(new URL('../src/lib/translations.js', import.meta.url), 'utf8');
const count = (k) => tr.split(`'${k}':`).length - 1;
for (const k of new Set([...STAFF_MENU.map((g) => g.labelKey), ...items.map((m) => m.labelKey), ...tabs.map((t) => t.labelKey)])) ok(count(k) >= 2, `이름 ${k} 한국어·중국어`);
const ko = (k) => (translations?.ko?.[k]) ?? tr.match(new RegExp(`'${k.replaceAll('.', '\\.')}': '([^']+)'`))?.[1];
for (const o of TEAM_MENU_OPTIONS) { const t = tabs.find((x) => x.path === o.path); if (t) eq(o.label, ko(t.labelKey), `권한 화면 이름 ${o.path}`); }
console.log(`check-staff-menu: ${n}개 통과`);