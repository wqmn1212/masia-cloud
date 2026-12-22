export const TEAM_MENU_OPTIONS = [
  { path: '/dashboard', label: '대시보드' },
  { path: '/leads', label: '문의 접수' },
  { path: '/sales', label: '영업 파이프라인' },
  { path: '/outreach', label: '콜드메일 자동화' },
  { path: '/portfolio-admin', label: '포트폴리오 관리' },
  { path: '/quotations', label: '견적 관리' },
  { path: '/contracts', label: '계약서 관리' },
  { path: '/decisions', label: '결정 기록' },
  { path: '/bom-extractor', label: 'STEP 도면 분석' },
  { path: '/mold-review', label: '금형 사전 검토' },
  { path: '/prototypes', label: '시제품 개발' },
  { path: '/quick-cad', label: '도면·3D 만들기' },
  { path: '/cad-2d', label: '2D CAD 도면함' },
  { path: '/circuit-lab', label: '회로 시뮬레이터' },
  { path: '/pcb-studio', label: 'PCB 아트웍' },
  { path: '/artcraft', label: 'ArtCraft' },
  { path: '/financial-report', label: '재무 리포트' },
  { path: '/task-board', label: '소싱 칸반 보드' },
  { path: '/process-board', label: '공정 현황판' },
  { path: '/groups', label: '프로젝트 그룹' },
  { path: '/assistant', label: 'AI 업무 비서' },
  { path: '/file-center', label: '파일 센터' },
  { path: '/settlement', label: '정산 대시보드' },
  { path: '/knowledge', label: '지식 베이스' },
  { path: '/factories', label: '공장 관리' },
  { path: '/agent-quotes', label: '견적 업로드' },
  { path: '/requirements', label: '요구사항 트래커' },
  { path: '/china-holidays', label: '중국 휴무' },
  { path: '/clients', label: '고객사 관리' },
  { path: '/timeline', label: '생산 타임라인' },
  { path: '/serials', label: '시리얼 조회' },
  { path: '/as-requests', label: 'AS 접수' },
];

// 레거시 allowed_tabs 의 '/' 는 대시보드('/dashboard')로 취급
const normalize = (p) => (p === '/' ? '/dashboard' : p);

const matchesPath = (allowedPath, pathname) => {
  const allowed = normalize(allowedPath);
  return pathname === allowed || pathname.startsWith(`${allowed}/`);
};

// 대표·팀 관리자 전용 (팀원 권한으로는 열 수 없음). 월 계약은 계약료 등 민감 금액을 다룬다. 관리자 할 일은 계좌·입금 확인을 모은 화면
const SERVICE_ADMIN_PATHS = ['/admin-inbox', '/design-archive', '/team', '/user-permissions', '/marketing', '/agreements', '/logistics-rates', '/accounting'];

// 고객사(client) 등급 전용 메뉴 — 대시보드 · 소싱 칸반보드 읽기 전용 · 금형 사전 검토(브라우저 안 계산)
export const CLIENT_MENU_OPTIONS = [
  { path: '/client/dashboard', label: '고객 대시보드', labelKey: 'nav.clientDashboard' },
  { path: '/client/board', label: '소싱 보드', labelKey: 'nav.clientBoard' },
  { path: '/client/documents', label: '서류함', labelKey: 'nav.clientDocuments' },
  { path: '/client/team', label: '팀·결재', labelKey: 'nav.clientTeam' },
  { path: '/client/mold-review', label: '금형 사전 검토', labelKey: 'nav.clientMoldReview' },
  { path: '/client/costs', label: '상품 원가', labelKey: 'nav.clientCosts' },
  { path: '/client/landed-cost', label: '물류비 계산기', labelKey: 'nav.clientLandedCost' },
  { path: '/client/molds', label: '내 금형', labelKey: 'nav.clientMolds' },
  { path: '/client/guide', label: '이용 가이드', labelKey: 'nav.clientGuide' },
];

// 로그인 후 진입할 기본 화면 — 고객사(client) 등급은 고객 포털로 보낸다
export const getHomePath = (user) => {
  if (user?.account_tier === 'client') return CLIENT_MENU_OPTIONS[0].path;
  if (user?.account_tier === 'sub') {
    return (user.allowed_tabs || []).map(normalize)
      .find(path => TEAM_MENU_OPTIONS.some(item => item.path === path)) || '/dashboard';
  }
  return '/dashboard';
};

export const CLIENT_CARD_TABS = ['overview', 'quotation', 'qc', 'chat', 'settlement', 'files'];

export const canAccessPath = (user, pathname) => {
  if (!user) return false;
  // Static onboarding documentation is shared by internal team members only.
  if (pathname === '/service-guide' || pathname === '/my-work' || pathname === '/user-guide') return ['master', 'service', 'sub'].includes(user.account_tier);
  if (user.account_tier === 'master') return true;
  if (user.account_tier === 'service') {
    return [...TEAM_MENU_OPTIONS.map(item => item.path), ...SERVICE_ADMIN_PATHS]
      .some(path => matchesPath(path, pathname));
  }
  if (user.account_tier === 'sub') {
    return (user.allowed_tabs || []).some(path => matchesPath(path, pathname));
  }
  if (user.account_tier === 'client') {
    return CLIENT_MENU_OPTIONS.some(item => matchesPath(item.path, pathname));
  }
  return false;
};