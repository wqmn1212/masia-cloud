import React, { useState, useEffect, Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import MenuTabs from './MenuTabs';
import { cn } from '@/lib/utils';
import { LanguageProvider } from '@/lib/LanguageContext';
import { SearchProvider } from '@/lib/SearchContext';
import { base44 } from '@/api/base44Client';
import AccountInactive from '@/components/AccountInactive';
import AccessDenied from '@/components/AccessDenied';
import { canAccessPath } from '@/lib/menuPermissions';
import { getViewCompanyId, isDemoView } from '@/lib/clientView';
import ClientViewBanner from '@/components/layout/ClientViewBanner';

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => { document.title = 'AEGIS Cloud'; }, [location.pathname]);

  const { data: user, refetch, isLoading: isLoadingUser } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me(),
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: 5000,
  });


  // 관리자 권한 변경을 현재 로그인한 팀원 화면에 즉시 반영
  useEffect(() => {
    if (!user?.id) return undefined;
    const unsubscribe = base44.entities.User.subscribe((event) => {
      if (event.id === user.id) refetch();
    });
    return unsubscribe;
  }, [user?.id, refetch]);

  const checkTenant = !!user?.tenant_id && user.account_tier !== 'master';
  const { data: myTenant } = useQuery({
    queryKey: ['my-tenant-status', user?.tenant_id],
    queryFn: async () => (await base44.entities.Tenant.filter({ id: user.tenant_id }))[0] || null,
    enabled: checkTenant,
    refetchInterval: 15000,
  });

  if (isLoadingUser) {
    return <div className="min-h-screen flex items-center justify-center text-body text-muted-foreground">계정 권한을 확인하는 중...</div>;
  }

  // 비활성 계정 차단
  if (user && user.account_tier && user.is_active === false) {
    return <AccountInactive />;
  }
  if (checkTenant && myTenant?.is_active === false) {
    return <AccountInactive teamSuspended />;
  }

  // 직원의 고객 포털 열람 (마스터: 모든 고객사, 팀 관리자·팀원: 데모 고객사만 — 서버도 같은 규칙으로 막는다)
  const viewingClient = ['master', 'service', 'sub'].includes(user?.account_tier) && location.pathname.startsWith('/client/') && !!getViewCompanyId()
    && (user.account_tier === 'master' || isDemoView());

  return (
    <LanguageProvider user={user}>
      <SearchProvider>
      <div className="min-h-screen bg-background">
        <Sidebar
          collapsed={collapsed}
          onToggle={() => setCollapsed(!collapsed)}
          user={user}
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
        />
        <div className={cn(
          "min-w-0 transition-all duration-300",
          collapsed ? "md:ml-[68px]" : "md:ml-[240px]"
        )}>
          <TopBar onMenuClick={() => setMobileOpen(true)} user={user} />
          <main className="p-3 md:p-6">
            {viewingClient && <ClientViewBanner />}
            {!viewingClient && canAccessPath(user, location.pathname) && <MenuTabs user={user} />}
            {canAccessPath(user, location.pathname) || viewingClient ? (
              <Suspense fallback={<div className="flex justify-center py-20"><div className="w-6 h-6 border-4 border-border border-t-foreground rounded-full animate-spin" /></div>}>
                <Outlet />
              </Suspense>
            ) : <AccessDenied />}
          </main>
        </div>
      </div>
      </SearchProvider>
    </LanguageProvider>
  );
}