import React from 'react';
import { Search, Menu, LogOut, Home } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { clearPersistedQueries } from '@/lib/query-client';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/lib/LanguageContext';
import NotificationBell from '@/components/notifications/NotificationBell';

const GlobalSearch = React.lazy(() => import('./GlobalSearch'));
const isMac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '');

export default function TopBar({ onMenuClick, user }) {
  const { lang, setLang, t } = useLanguage();
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [translationPaused, setTranslationPaused] = React.useState(false);
  const tier = user?.account_tier;
  const isStaff = ['master', 'service', 'sub'].includes(tier);
  // Ctrl+K · ⌘K 로 어디서나 통합 검색을 연다 (직원만)
  React.useEffect(() => {
    if (!isStaff) return undefined;
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen((v) => !v); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isStaff]);
  const displayName = user?.full_name || user?.email || '';
  const initial = (displayName[0] || '?').toUpperCase();
  const tierLabel = tier === 'sub' && user?.team_role_name && lang !== 'zh'
    ? user.team_role_name
    : tier ? t(`topbar.tier.${tier}`) : '';
  React.useEffect(() => {
    const markPaused = () => setTranslationPaused(true);
    window.addEventListener('translation-unavailable', markPaused);
    return () => window.removeEventListener('translation-unavailable', markPaused);
  }, []);
  return (
    <header className="h-16 bg-card border-b border-border flex items-center justify-between px-3 md:px-6 sticky top-0 z-30 gap-2">
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <Button variant="ghost" size="icon" className="md:hidden shrink-0" onClick={onMenuClick}>
          <Menu className="w-5 h-5" />
        </Button>
        {!isStaff ? <div className="flex-1" /> : (
          <button type="button" onClick={() => setSearchOpen(true)} aria-label={t('topbar.search')} aria-keyshortcuts="Control+K Meta+K"
            className="flex h-9 w-9 items-center justify-center gap-2 rounded-md bg-secondary/50 text-body text-muted-foreground transition-colors hover:bg-secondary md:w-80 md:justify-start md:px-3">
            <Search className="h-4 w-4 shrink-0" />
            <span className="hidden flex-1 truncate text-left md:block">{t('topbar.search')}</span>
            <kbd className="hidden rounded border bg-card px-1.5 text-micro md:block">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
        )}
      </div>
      <div className="flex items-center gap-1 md:gap-3 shrink-0">
        <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={() => { window.location.href = '/main'; }}>
          <Home className="w-4 h-4" />
          <span className="hidden md:inline">{lang === 'zh' ? '主页' : '메인페이지'}</span>
        </Button>
        <NotificationBell user={user} />
        {translationPaused && <span className="hidden lg:inline text-micro text-chart-3 font-medium">{lang === 'zh' ? '自动翻译暂停' : '자동 번역 일시 중지'}</span>}
        <div className="flex h-8 rounded-md border bg-muted/40 p-0.5" aria-label="Language">
          <button onClick={() => setLang('ko')} className={`rounded px-2 text-micro font-bold transition-colors ${lang === 'ko' ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'}`}>KR</button>
          <button onClick={() => setLang('zh')} className={`rounded px-2 text-micro font-bold transition-colors ${lang === 'zh' ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'}`}>中文</button>
        </div>
        <div className="flex items-center gap-2.5 pl-2 md:pl-3 md:border-l md:border-border">
          <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-caption font-bold">
            {initial}
          </div>
          <div className="hidden md:block min-w-0">
            <p className="text-body font-semibold leading-none truncate max-w-[160px]">{displayName}</p>
            <p className="text-caption text-muted-foreground mt-0.5 truncate max-w-[160px]">{tierLabel}</p>
          </div>
          <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={() => { clearPersistedQueries(); base44.auth.logout('/'); }}>
            <LogOut className="w-4 h-4" />
            <span className="hidden md:inline">{lang === 'zh' ? '退出登录' : '로그아웃'}</span>
          </Button>
        </div>
      </div>
      {isStaff && searchOpen && <React.Suspense fallback={null}><GlobalSearch user={user} open={searchOpen} onOpenChange={setSearchOpen} /></React.Suspense>}
    </header>
  );
}