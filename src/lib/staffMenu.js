import { canAccessPath } from '@/lib/menuPermissions';

// 직원 메뉴 정의 한 곳. 메뉴 하나 = 화면 여러 개(탭). 화면 주소와 권한은 예전 그대로라 저장된 권한·북마크가 계속 맞는다.
// tiers: 그 등급에게만 메뉴로 보인다 (주소를 열 수 있는지는 canAccessPath 가 정한다)
const tab = (path, labelKey, tiers) => ({ path, labelKey, tiers });
export const STAFF_MENU = [
  { key: 'daily', labelKey: 'nav.g.daily', pinned: true, items: [
    { key: 'today', labelKey: 'nav.m.today', tabs: [tab('/my-work', 'nav.myWork'), tab('/dashboard', 'nav.dashboard'), tab('/admin-inbox', 'nav.adminInbox', ['master', 'service'])] },
    { key: 'board', labelKey: 'nav.m.board', tabs: [tab('/task-board', 'nav.taskboard'), tab('/process-board', 'nav.processBoard'), tab('/groups', 'nav.groups')] },
    { key: 'assistant', labelKey: 'nav.assistant', tabs: [tab('/assistant', 'nav.assistant')] },
  ] },
  { key: 'sales', labelKey: 'nav.g.sales', items: [
    { key: 'leads', labelKey: 'nav.m.leads', tabs: [tab('/leads', 'nav.leads'), tab('/sales', 'nav.sales'), tab('/outreach', 'nav.outreach')] },
    { key: 'clients', labelKey: 'nav.clients', tabs: [tab('/clients', 'nav.clients')] },
    { key: 'quotes', labelKey: 'nav.m.quotes', tabs: [tab('/quotations', 'nav.quotations'), tab('/agent-quotes', 'nav.agentquotes')] },
    { key: 'contracts', labelKey: 'nav.m.contracts', tabs: [tab('/contracts', 'nav.contracts'), tab('/agreements', 'nav.agreements')] },
    { key: 'promo', labelKey: 'nav.m.promo', tabs: [tab('/marketing', 'nav.marketing'), tab('/marketing-performance', 'nav.marketingPerf', ['master']), tab('/portfolio-admin', 'nav.portfolio')] },
  ] },
  { key: 'dev', labelKey: 'nav.g.dev', items: [
    { key: 'prototypes', labelKey: 'nav.prototypes', tabs: [tab('/prototypes', 'nav.prototypes')] },
    { key: 'draw', labelKey: 'nav.m.draw', tabs: [tab('/quick-cad', 'nav.quickCad')] },
    { key: 'review', labelKey: 'nav.m.review', tabs: [tab('/bom-extractor', 'nav.bom'), tab('/mold-review', 'nav.moldReview')] },
    { key: 'circuit', labelKey: 'nav.m.circuit', tabs: [tab('/circuit-lab', 'nav.circuitLab'), tab('/pcb-studio', 'nav.pcbStudio')] },
    { key: 'archive', labelKey: 'nav.m.archive', tabs: [tab('/design-archive', 'nav.designArchive', ['master', 'service']), tab('/cad-2d', 'nav.cad2d')] },
    { key: 'artcraft', labelKey: 'nav.artcraft', tabs: [tab('/artcraft', 'nav.artcraft')] },
  ] },
  { key: 'quality', labelKey: 'nav.g.quality', items: [
    { key: 'timeline', labelKey: 'nav.timeline', tabs: [tab('/timeline', 'nav.timeline')] },
    { key: 'factory', labelKey: 'nav.m.factory', tabs: [tab('/factories', 'nav.factories'), tab('/factory-drawings', 'nav.factoryDrawings'), tab('/china-holidays', 'nav.chinaHolidays')] },
    { key: 'serial', labelKey: 'nav.m.serial', tabs: [tab('/serials', 'nav.serials'), tab('/as-requests', 'nav.asrequests')] },
    { key: 'knowledge', labelKey: 'nav.knowledge', tabs: [tab('/knowledge', 'nav.knowledge')] },
  ] },
  { key: 'finance', labelKey: 'nav.g.finance', items: [
    { key: 'money', labelKey: 'nav.m.money', tabs: [tab('/settlement', 'nav.settlement'), tab('/accounting', 'nav.accounting', ['master', 'service']), tab('/financial-report', 'nav.financial')] },
    { key: 'logistics', labelKey: 'nav.logisticsRates', tabs: [tab('/logistics-rates', 'nav.logisticsRates')] },
  ] },
  { key: 'docs', labelKey: 'nav.g.docs', items: [
    { key: 'files', labelKey: 'nav.files', tabs: [tab('/file-center', 'nav.files')] },
    { key: 'decisions', labelKey: 'nav.decisions', tabs: [tab('/decisions', 'nav.decisions')] },
    { key: 'requirements', labelKey: 'nav.requirements', tabs: [tab('/requirements', 'nav.requirements')] },
  ] },
  { key: 'settings', labelKey: 'nav.g.settings', items: [
    { key: 'team', labelKey: 'nav.m.team', tabs: [tab('/team', 'nav.team', ['service']), tab('/user-permissions', 'nav.permissions', ['service'])] },
    { key: 'master', labelKey: 'nav.masterAdmin', tabs: [tab('/master-admin', 'nav.masterAdmin', ['master'])] },
    { key: 'help', labelKey: 'nav.m.help', tabs: [tab('/user-guide', 'nav.userGuide')] },
  ] },
];

const isStaff = (user) => ['master', 'service', 'sub'].includes(user?.account_tier);
/** 이 사람에게 보이는 탭만. 남은 탭이 하나도 없는 메뉴와 묶음은 뺀다 */
export function staffMenuFor(user) {
  if (!isStaff(user)) return [];
  return STAFF_MENU.map((g) => ({ ...g, items: g.items
    .map((m) => ({ ...m, tabs: m.tabs.filter((x) => (!x.tiers || x.tiers.includes(user.account_tier)) && canAccessPath(user, x.path)) }))
    .filter((m) => m.tabs.length) })).filter((g) => g.items.length);
}
export const underPath = (path, pathname) => pathname === path || pathname.startsWith(`${path}/`);
export const menuOf = (user, pathname) => staffMenuFor(user).flatMap((g) => g.items).find((m) => m.tabs.some((x) => underPath(x.path, pathname))) || null;