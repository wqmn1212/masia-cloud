// 팀원(sub) 역할에 넣을 수 있는 메뉴 — 화면 src/lib/menuPermissions.js 의 TEAM_MENU_OPTIONS 와 같아야 한다
// (예전 목록은 문의·영업·계약 등 일부가 빠져 역할에 넣어도 저장되지 않았다)
export const validMenuPaths = [
  '/', '/dashboard', '/leads', '/sales', '/outreach', '/portfolio-admin', '/quotations', '/contracts', '/decisions',
  '/bom-extractor', '/mold-review', '/prototypes', '/quick-cad', '/cad-2d', '/circuit-lab', '/pcb-studio', '/artcraft',
  '/financial-report', '/task-board', '/groups', '/assistant', '/file-center', '/settlement', '/knowledge',
  '/factories', '/factory-drawings', '/agent-quotes', '/requirements', '/china-holidays', '/clients', '/timeline', '/serials', '/as-requests',
];

export const normalizeMenuPaths = (paths) => {
  if (!Array.isArray(paths)) return [];
  return [...new Set(paths.filter((path) => validMenuPaths.includes(path)))];
};

// 메뉴 권한 → 데이터 권한. 메뉴는 화면만 가리므로, 민감한 데이터는 접근 규칙(RLS)이 이 값을 본다.
// User 의 perm_* 필드는 잠겨 있어 서버 함수만 바꾼다 (User.jsonc).
export const DATA_PERMS = {
  perm_quotes: ['/quotations', '/agent-quotes'],
  perm_finance: ['/settlement', '/financial-report'],
  perm_sales: ['/leads', '/sales', '/outreach', '/portfolio-admin'],
  perm_contracts: ['/contracts'],
};

export const dataPermsFromPaths = (paths) => {
  const set = new Set(Array.isArray(paths) ? paths : []);
  return Object.fromEntries(Object.entries(DATA_PERMS).map(([k, list]) => [k, list.some((p) => set.has(p))]));
};