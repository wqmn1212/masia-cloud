import { lazy, Suspense, useEffect } from 'react';
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { appParams } from '@/lib/app-params';
import { getHomePath } from '@/lib/menuPermissions';
import { serviceSlugFromPath } from '@/lib/serviceList';
import { brochurePath } from '@/lib/brochurePath';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import AuthRedirect from '@/components/auth/AuthRedirect';

import Landing from '@/pages/Landing';
import PortfolioDetail from '@/pages/PortfolioDetail';
import PortfolioList from '@/pages/PortfolioList';
import About from '@/pages/About';
import Pricing from '@/pages/Pricing';
import Cloud from '@/pages/Cloud';
import JoinSetPassword from '@/pages/JoinSetPassword';
import Guides from '@/pages/Guides';
import GuideDetail from '@/pages/GuideDetail';
import OptOut from '@/pages/OptOut';
import Unsubscribe from '@/pages/Unsubscribe';

// 공개 페이지(랜딩·소개·요금·포트폴리오)만 첫 파일에 넣고, 로그인 후 화면은 열 때 따로 불러온다.
const AppLayout = lazy(() => import('@/components/layout/AppLayout'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Factories = lazy(() => import('@/pages/Factories'));
const Clients = lazy(() => import('@/pages/Clients'));
const Quotations = lazy(() => import('@/pages/Quotations'));
const AgentQuotes = lazy(() => import('@/pages/AgentQuotes'));
const Knowledge = lazy(() => import('@/pages/Knowledge'));
const Timeline = lazy(() => import('@/pages/Timeline'));
const SerialLookup = lazy(() => import('@/pages/SerialLookup'));
const ASRequests = lazy(() => import('@/pages/ASRequests'));
const Settlement = lazy(() => import('@/pages/Settlement'));
const Accounting = lazy(() => import('@/pages/Accounting'));
const Requirements = lazy(() => import('@/pages/Requirements'));
const TaskBoard = lazy(() => import('@/pages/TaskBoard'));
const ProcessBoard = lazy(() => import('@/pages/ProcessBoard'));
const FactoryDashboard = lazy(() => import('@/pages/FactoryDashboard'));
const ClientDashboard = lazy(() => import('@/pages/ClientDashboard'));
const MasterAdminDashboard = lazy(() => import('@/pages/MasterAdminDashboard'));
const AdminInbox = lazy(() => import('@/pages/AdminInbox'));
const TeamManagement = lazy(() => import('@/pages/TeamManagement'));
const UserPermissions = lazy(() => import('@/pages/UserPermissions'));
const FinancialReport = lazy(() => import('@/pages/FinancialReport'));
const MasterTeamDashboard = lazy(() => import('@/pages/MasterTeamDashboard'));
const Assistant = lazy(() => import('@/pages/Assistant'));
const FileCenter = lazy(() => import('@/pages/FileCenter'));
const Contracts = lazy(() => import('@/pages/Contracts'));
const Decisions = lazy(() => import('@/pages/Decisions'));
const CardGroups = lazy(() => import('@/pages/CardGroups'));
const CardGroupDetail = lazy(() => import('@/pages/CardGroupDetail'));
const BomExtractor = lazy(() => import('@/pages/BomExtractor'));
const MoldReview = lazy(() => import('@/pages/MoldReview'));
const Agreements = lazy(() => import('@/pages/Agreements'));
const ArtCraft = lazy(() => import('@/pages/ArtCraft'));
const Leads = lazy(() => import('@/pages/Leads'));
const SalesPipeline = lazy(() => import('@/pages/SalesPipeline'));
const Outreach = lazy(() => import('@/pages/Outreach'));
const OutreachPublic = lazy(() => import('@/pages/OutreachPublic'));
const LeadMagnetPublic = lazy(() => import('@/pages/LeadMagnetPublic'));
const Showroom = lazy(() => import('@/pages/Showroom'));
const InquiryPage = lazy(() => import('@/pages/InquiryPage'));
const Privacy = lazy(() => import('@/pages/Privacy'));
const StepViewer = lazy(() => import('@/pages/StepViewer'));
const ServicePage = lazy(() => import('@/pages/ServicePage'));
const QuoteCheck = lazy(() => import('@/pages/QuoteCheck'));
const ClientPortalDashboard = lazy(() => import('@/pages/ClientPortalDashboard'));
const ClientBoard = lazy(() => import('@/pages/ClientBoard'));
const ClientDocuments = lazy(() => import('@/pages/ClientDocuments'));
const ClientTeam = lazy(() => import('@/pages/ClientTeam'));
const PortfolioAdmin = lazy(() => import('@/pages/PortfolioAdmin'));
const JoinInvite = lazy(() => import('@/pages/JoinInvite'));
const ClientGuide = lazy(() => import('@/pages/ClientGuide'));
const Marketing = lazy(() => import('@/pages/Marketing'));
const MarketingPerformance = lazy(() => import('@/pages/MarketingPerformance'));
const ChinaHolidays = lazy(() => import('@/pages/ChinaHolidays'));
const MyWork = lazy(() => import('@/pages/MyWork'));
const UserGuide = lazy(() => import('@/pages/UserGuide'));
const ClientLandedCost = lazy(() => import('@/pages/ClientLandedCost'));
const ClientProductCosts = lazy(() => import('@/pages/ClientProductCosts'));
const ClientMolds = lazy(() => import('@/pages/ClientMolds'));
const LogisticsRates = lazy(() => import('@/pages/LogisticsRates'));
const FactoryUpload = lazy(() => import('@/pages/FactoryUpload'));
const FactorySign = lazy(() => import('@/pages/FactorySign'));
const MeetingShare = lazy(() => import('@/pages/MeetingShare'));
const DesignReview = lazy(() => import('@/pages/DesignReview'));
const Prototypes = lazy(() => import('@/pages/Prototypes'));
const DesignStudio = lazy(() => import('@/pages/DesignStudio'));
const PrototypeDetail = lazy(() => import('@/pages/PrototypeDetail'));
const PrototypeReview = lazy(() => import('@/pages/PrototypeReview'));
const PrototypeConcept = lazy(() => import('@/pages/PrototypeConcept'));
const PrototypeDevelop = lazy(() => import('@/pages/PrototypeDevelop'));
const PrototypeFactoryTest = lazy(() => import('@/pages/PrototypeFactoryTest'));
const ToolingFactory = lazy(() => import('@/pages/ToolingFactory'));
const DesignArchive = lazy(() => import('@/pages/DesignArchive'));
const CircuitLab = lazy(() => import('@/pages/CircuitLab'));
const CircuitSkillTree = lazy(() => import('@/pages/CircuitSkillTree'));
const PcbStudio = lazy(() => import('@/pages/PcbStudio'));
const QuickCad = lazy(() => import('@/pages/QuickCad'));
const CadLibrary = lazy(() => import('@/pages/CadLibrary'));
const FactoryDrawings = lazy(() => import('@/pages/FactoryDrawings'));

const Spinner = () => (
  <div className="fixed inset-0 flex items-center justify-center">
    <div className="w-8 h-8 border-4 border-border border-t-foreground rounded-full animate-spin"></div>
  </div>
);

// 앱 밖의 정적 HTML 로 옮겨 간다
const LeaveTo = ({ href }) => {
  useEffect(() => { window.location.replace(href); }, [href]);
  return <Spinner />;
};

const AuthenticatedApp = () => {
  const { user, isAuthenticated, isLoadingAuth, isLoadingPublicSettings, authError, onboardingPath, completeOnboarding, retryInvitation } = useAuth();
  const location = useLocation();
  const isRoot = location.pathname === '/';

  // 공개 포트폴리오 상세 — 비로그인 접근 허용
  if (location.pathname === '/about') return <About />;
  if (location.pathname === '/pricing') return <Pricing />;
  if (location.pathname === '/cloud') return <Cloud />;
  // 자세히 적는 문의와 개인정보 처리방침 — 로그인 없이 연다
  if (location.pathname === '/inquiry') return <Suspense fallback={<Spinner />}><InquiryPage /></Suspense>;
  if (location.pathname === '/privacy') return <Suspense fallback={<Spinner />}><Privacy /></Suspense>;
  // 영업 메일 수신거부 — 로그인 없이 토큰 링크로 연다
  if (location.pathname === '/optout') return <OptOut />;
  // 메일 수신거부 — 로그인 없이 링크의 토큰으로 연다
  if (location.pathname === '/unsubscribe') return <Unsubscribe />;
  // 공개 제조 가이드 (SEO)
  if (location.pathname === '/guides' || /^\/(guides|read)\//.test(location.pathname)) {
    return (
      <Routes>
        <Route path="/guides" element={<Guides />} />
        <Route path="/guides/:slug" element={<GuideDetail />} />
        <Route path="/read/index.html" element={<Guides />} />
        <Route path="/read/:slug" element={<GuideDetail />} />
        <Route path="*" element={<PageNotFound />} />
      </Routes>
    );
  }
  // 공장 업로드 링크 — 공장 담당자가 계정 없이 링크 + PIN으로 연다
  if (location.pathname.startsWith('/f/')) return <Suspense fallback={<Spinner />}><FactoryUpload /></Suspense>;
  // 공장 계약서 서명 링크 — 공장이 계정 없이 링크 + 비밀번호로 열어 서명한다
  if (location.pathname.startsWith('/s/')) return <Suspense fallback={<Spinner />}><FactorySign /></Suspense>;
  // 공장 금형 제작 증빙 제출 — 로그인 없이 링크·PIN 으로 연다
  if (location.pathname.startsWith('/tooling-factory/')) return <Suspense fallback={<Spinner />}><ToolingFactory /></Suspense>;
  // 개발 미팅 공유 링크 — 고객이 계정 없이 링크 + PIN으로 연다
  if (location.pathname.startsWith('/m/')) return <Suspense fallback={<Spinner />}><MeetingShare /></Suspense>;
  // 콜드메일의 수신거부·회사소개서 링크 — 받는 사람이 계정 없이 연다
  if (/^\/(u|b|d)\/[0-9a-f]{20,}$/.test(location.pathname)) return <Suspense fallback={<Spinner />}><OutreachPublic /></Suspense>;
  // 무료 자료 신청 페이지 — 광고·카드뉴스·QR 에서 계정 없이 연다
  if (/^\/free\/[a-z0-9-]{1,40}\/?$/.test(location.pathname)) return <Suspense fallback={<Spinner />}><LeadMagnetPublic /></Suspense>;
  // 공개 3D 쇼룸 (예시 제품 돌려 보기·분해·작동 원리) — 인스타 광고·프로필에서 계정 없이 연다
  if (/^\/showroom(\/[a-z0-9-]{1,40})?\/?$/.test(location.pathname)) return <Suspense fallback={<Spinner />}><Showroom /></Suspense>;
  // 실시간 디자인 리뷰 — 팀원·고객사 계정은 로그인으로, 초대받은 사람은 이메일 링크로, 그 밖은 링크 + PIN 으로 연다 (권한은 서버가 본다)
  if (location.pathname.startsWith('/design/')) return <Suspense fallback={<Spinner />}><DesignReview /></Suspense>;
  // 공개 도면 뷰어 — 검색·가이드에서 로그인 없이 연다. 정적 본문은 scripts/guide-pages.mjs 가 만든다
  if (/^\/tools\/step-viewer(\.html)?\/?$/.test(location.pathname)) return <Suspense fallback={<Spinner />}><StepViewer /></Suspense>;
  // 견적 검증 신청 — 광고·소개서 링크로 로그인 없이 연다. 정적 본문은 scripts/guide-pages.mjs 가 만든다
  if (/^\/quote-check(\.html)?\/?$/.test(location.pathname)) return <Suspense fallback={<Spinner />}><QuoteCheck /></Suspense>;
  // 서비스 소개 5개 — 검색과 AI 답변에서 로그인 없이 연다. 글은 serviceContent.js, 정적 본문은 scripts/guide-pages.mjs
  if (serviceSlugFromPath(location.pathname)) return <Suspense fallback={<Spinner />}><ServicePage slug={serviceSlugFromPath(location.pathname)} /></Suspense>;
  // 웹 소개서 — public/brochure/ 의 HTML 이 본문이다. 짧은 주소로 들어오면 그 파일로 보낸다
  if (brochurePath(location.pathname)) return <LeaveTo href={`${brochurePath(location.pathname)}${location.search}`} />;
  // 물류비 계산기는 고객 전용 — 예전 공개 주소는 고객 포털로 보낸다 (로그인 필요)
  if (location.pathname === '/tools/landed-cost') return <Navigate to="/client/landed-cost" replace />;
  if (location.pathname === '/cloud-guide') return <Navigate to="/cloud" replace />;
  if (location.pathname === '/portfolio' || location.pathname.startsWith('/portfolio/')) {
    return (
      <Routes>
        <Route path="/portfolio" element={<PortfolioList />} />
        <Route path="/portfolio/:slug" element={<PortfolioDetail />} />
      </Routes>
    );
  }

  if (isLoadingPublicSettings || isLoadingAuth) {
    return <Spinner />;
  }

  // 초대 참여 링크 — 로그인 전이면 비밀번호 설정 화면을 바로 띄운다.
  if (location.pathname === '/join' && !isAuthenticated) return <JoinSetPassword />;

  if (authError) {
    if (authError.type === 'auth_required') return <AuthRedirect />;
    return <UserNotRegisteredError message={authError.message} onRetry={retryInvitation} />;
  }

  // Do not mount protected pages before auth and invitation assignment finish.
  // 초대 참여 링크(?join=1)로 들어오면 랜딩 대신 로그인/가입 화면을 먼저 띄운다.
  const joinEntry = new URLSearchParams(location.search).has('join');
  // 초대 메일 버튼으로 들어오면 홈 대신 비밀번호 설정 화면을 띄운다.
  if (!isAuthenticated && appParams.invitationEntry) return <JoinSetPassword />;
  if (!isAuthenticated && (appParams.invitationEntry || joinEntry || !isRoot)) return <AuthRedirect />;
  if (onboardingPath) return <AuthRedirect to={onboardingPath} onComplete={completeOnboarding} />;
  if (isAuthenticated && !user?.account_tier) return <UserNotRegisteredError />;

  // 로그인 상태에서도 메인(랜딩) 페이지 열람
  if (location.pathname === '/main') return <Landing />;

  if (isRoot) {
    if (isAuthenticated && user) return <Navigate to={getHomePath(user)} replace />;
    return <Landing />;
  }

  return (
    <Suspense fallback={<Spinner />}>
    <Routes>
      <Route path="/join" element={<JoinInvite />} />
      <Route element={<AppLayout />}>
        {/* 고객 포털 — 내부 관리 화면과 라우트 단위로 분리 */}
        <Route path="/client/dashboard" element={<ClientPortalDashboard />} />
        <Route path="/client/board" element={<ClientBoard />} />
        <Route path="/client/documents" element={<ClientDocuments />} />
        <Route path="/client/team" element={<ClientTeam />} />
        <Route path="/client/guide" element={<ClientGuide />} />
        <Route path="/client/mold-review" element={<MoldReview />} />
        <Route path="/client/landed-cost" element={<ClientLandedCost />} />
        <Route path="/client/costs" element={<ClientProductCosts />} />
        <Route path="/client/molds" element={<ClientMolds />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/service-guide" element={<ServiceGuideRedirect />} />
        <Route path="/my-work" element={<MyWork />} />
        <Route path="/user-guide" element={<UserGuide />} />
        <Route path="/leads" element={<Leads />} />
        <Route path="/sales" element={<SalesPipeline />} />
        <Route path="/outreach" element={<Outreach />} />
        <Route path="/marketing" element={<Marketing />} />
        <Route path="/marketing-performance" element={<MarketingPerformance />} />
        <Route path="/china-holidays" element={<ChinaHolidays />} />
        <Route path="/portfolio-admin" element={<PortfolioAdmin />} />
        <Route path="/factories" element={<Factories />} />
        <Route path="/clients" element={<Clients />} />
        <Route path="/quotations" element={<Quotations />} />
        <Route path="/agent-quotes" element={<AgentQuotes />} />
        <Route path="/knowledge" element={<Knowledge />} />
        <Route path="/timeline" element={<Timeline />} />
        <Route path="/serials" element={<SerialLookup />} />
        <Route path="/as-requests" element={<ASRequests />} />
        <Route path="/settlement" element={<Settlement />} />
        <Route path="/accounting" element={<Accounting />} />
        <Route path="/requirements" element={<Requirements />} />
        <Route path="/task-board" element={<TaskBoard />} />
        <Route path="/process-board" element={<ProcessBoard />} />
        <Route path="/assistant" element={<Assistant />} />
        <Route path="/file-center" element={<FileCenter />} />
        <Route path="/contracts" element={<Contracts />} />
        <Route path="/decisions" element={<Decisions />} />
        <Route path="/groups" element={<CardGroups />} />
        <Route path="/groups/:groupId" element={<CardGroupDetail />} />
        <Route path="/bom-extractor" element={<BomExtractor />} />
        <Route path="/mold-review" element={<MoldReview />} />
        <Route path="/prototypes" element={<Prototypes />} />
        <Route path="/prototypes/studio" element={<DesignStudio />} />
        <Route path="/prototypes/:projectId" element={<PrototypeDetail />} />
        <Route path="/prototypes/:projectId/studio" element={<DesignStudio />} />
        <Route path="/prototypes/:projectId/review" element={<PrototypeReview />} />
        <Route path="/prototypes/:projectId/concept" element={<PrototypeConcept />} />
        <Route path="/prototypes/:projectId/develop" element={<PrototypeDevelop />} />
        <Route path="/prototypes/:projectId/factory-test" element={<PrototypeFactoryTest />} />
        <Route path="/circuit-lab" element={<CircuitLab />} />
        <Route path="/circuit-lab/skills" element={<CircuitSkillTree />} />
        <Route path="/pcb-studio" element={<PcbStudio />} />
        <Route path="/quick-cad" element={<QuickCad />} />
        <Route path="/cad-2d" element={<CadLibrary />} />
        <Route path="/factory-drawings" element={<FactoryDrawings />} />
        <Route path="/agreements" element={<Agreements />} />
        <Route path="/logistics-rates" element={<LogisticsRates />} />
        <Route path="/artcraft" element={<ArtCraft />} />
        <Route path="/factories/:factoryId/dashboard" element={<FactoryDashboard />} />
        <Route path="/clients/:clientId/dashboard" element={<ClientDashboard />} />
        <Route path="/master-admin" element={<MasterAdminDashboard />} />
        <Route path="/admin-inbox" element={<AdminInbox />} />
        <Route path="/design-archive" element={<DesignArchive />} />
        <Route path="/master-admin/teams/:tenantId" element={<MasterTeamDashboard />} />
        <Route path="/team" element={<TeamManagement />} />
        <Route path="/user-permissions" element={<UserPermissions />} />
        <Route path="/financial-report" element={<FinancialReport />} />
      </Route>
      <Route path="*" element={<PageNotFound />} />
    </Routes>
    </Suspense>
  );
};

// 예전 '서비스 사용 가이드' 주소는 이용 가이드의 업무 순서로 연다 (#guide-단계 그대로)
function ServiceGuideRedirect() {
  return <Navigate to={`/user-guide?view=flow${useLocation().hash}`} replace />;
}

function App() {
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <AuthenticatedApp />
        </Router>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App