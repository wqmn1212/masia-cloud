import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useLanguage } from '@/lib/LanguageContext';
import { menuOf } from '@/lib/staffMenu';

// 한 메뉴로 묶은 화면들 사이를 오가는 탭. 볼 수 있는 화면이 하나뿐이거나 상세 화면이면 보이지 않는다
export default function MenuTabs({ user }) {
  const { pathname } = useLocation();
  const { t } = useLanguage();
  const menu = menuOf(user, pathname);
  if (!menu || menu.tabs.length < 2 || !menu.tabs.some((x) => x.path === pathname)) return null;
  return (
    <nav aria-label={t(menu.labelKey)} className="mb-4 flex gap-1 overflow-x-auto border-b print:hidden">
      {menu.tabs.map((x) => (
        <Link key={x.path} to={x.path} aria-current={x.path === pathname ? 'page' : undefined}
          className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-label font-medium ${x.path === pathname ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{t(x.labelKey)}</Link>
      ))}
    </nav>
  );
}
