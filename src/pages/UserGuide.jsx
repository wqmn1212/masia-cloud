import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FAQ } from '@/components/userguide/userGuideContent';
import FlowGuide from '@/components/userguide/FlowGuide';
import GuideChapter from '@/components/userguide/GuideChapter';
import { useLanguage } from '@/lib/LanguageContext';
import { canAccessPath } from '@/lib/menuPermissions';
import { STAFF_MENU, staffMenuFor } from '@/lib/staffMenu';
import { ALL_CHAPTERS, chapterOf, chaptersFor, pathsOf, resolveGuide, searchGuide } from '@/lib/userGuide';

const VIEWS = [['menu', '메뉴별 사용법', '按菜单查看'], ['flow', '업무 순서', '工作流程'], ['how', '기능 자세히', '功能详解'], ['faq', '자주 묻는 질문', '常见问题']];
const KIND = { how: ['사용법', '用法'], flow: ['업무 순서', '工作流程'], faq: ['질문', '问答'] };
const LABELS = Object.fromEntries(STAFF_MENU.flatMap((g) => g.items.flatMap((m) => m.tabs.map((x) => [x.path, x.labelKey]))));

// 직원 이용 가이드 한 곳 (예전 이용 가이드 + 서비스 사용 가이드)
export default function UserGuide() {
  const { lang, t: tr } = useLanguage();
  const zh = lang === 'zh';
  const t = (p) => (zh ? p[1] : p[0]);
  const { search, hash } = useLocation();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const { data: user } = useQuery({ queryKey: ['current-user'], queryFn: () => base44.auth.me() });
  const { view, chapter } = resolveGuide(search, hash);
  const found = useMemo(() => searchGuide(q, lang), [q, lang]);

  const show = (v) => { setQ(''); navigate(`/user-guide?view=${v}`); };
  const open = (r) => { setQ(''); navigate(r.kind === 'how' ? `/user-guide?ch=${r.id}` : r.kind === 'flow' ? `/user-guide?view=flow#guide-${r.id}` : `/user-guide?view=faq&n=${r.id}`); };
  useEffect(() => { if (!hash) window.scrollTo({ top: 0 }); }, [view, chapter, hash]);

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{zh ? '使用指南' : '이용 가이드'}</h1>
        <p className="mt-1 text-body text-muted-foreground">{zh ? '在这里查看所有菜单的用法和工作流程。示例中的公司、产品、日期、金额均为虚构。' : '모든 메뉴의 사용법과 업무 순서를 여기에서 봅니다. 예시 화면의 회사·제품·날짜·금액은 가상입니다.'}</p>
      </div>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} className="h-11 pl-9" placeholder={zh ? '想做什么？例如：付款请求、三视图' : '무엇을 하고 싶으세요? 예: 결제 요청, 3면도'} aria-label={zh ? '搜索指南' : '가이드 검색'} />
      </div>

      {q.trim() ? (
        <Card className="divide-y">
          {found.length === 0 && <p className="p-6 text-center text-body text-muted-foreground">{zh ? '没有匹配的内容，请换个词试试' : '맞는 내용이 없습니다. 다른 말로 찾아 보세요'}</p>}
          {found.slice(0, 20).map((r) => (
            <button key={`${r.kind}${r.id}`} type="button" onClick={() => open(r)} className="block w-full px-5 py-3 text-left transition-colors hover:bg-muted/40">
              <span className="flex items-center gap-2"><span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-micro font-semibold text-primary">{t(KIND[r.kind])}</span><span className="truncate text-body font-semibold">{r.title}</span></span>
              <span className="mt-1 line-clamp-2 text-caption text-muted-foreground">{r.text}</span>
            </button>
          ))}
        </Card>
      ) : (
        <>
          <div role="tablist" className="flex gap-1 overflow-x-auto rounded-lg bg-muted p-1">
            {VIEWS.map(([key, ko, cn]) => (
              <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => show(key)} className={`flex-1 whitespace-nowrap rounded-md px-4 py-2 text-body transition-colors ${view === key ? 'bg-card font-semibold shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{zh ? cn : ko}</button>
            ))}
          </div>
          {view === 'menu' && <ByMenu user={user} t={t} tr={tr} zh={zh} />}
          {view === 'flow' && <FlowGuide lang={lang} user={user} />}
          {view === 'how' && <HowTo id={chapter} user={user} t={t} tr={tr} zh={zh} />}
          {view === 'faq' && (
            <Card className="p-5 md:p-6">
              <Accordion key={search} type="single" collapsible defaultValue={`f${new URLSearchParams(search).get('n') || ''}`}>
                {FAQ.map(([question, answer], i) => <AccordionItem key={i} value={`f${i}`}><AccordionTrigger className="text-left text-body">{t(question)}</AccordionTrigger><AccordionContent className="text-body text-muted-foreground">{t(answer)}</AccordionContent></AccordionItem>)}
              </Accordion>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

/** 왼쪽 메뉴와 같은 순서로, 내가 열 수 있는 화면마다 사용법을 연결한다 */
function ByMenu({ user, t, tr, zh }) {
  return (
    <div className="space-y-8">
      {staffMenuFor(user).map((group) => (
        <section key={group.key}>
          <h2 className="mb-3 text-title font-bold">{tr(group.labelKey)}</h2>
          <div className="divide-y rounded-xl border bg-card">
            {group.items.flatMap((m) => m.tabs).map((x) => (
              <div key={x.path} className="grid gap-2 px-5 py-4 md:grid-cols-[200px_1fr]">
                <Link to={x.path} className="inline-flex items-center gap-1 self-start text-body font-semibold hover:text-primary hover:underline">{tr(x.labelKey)}<ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" aria-label={zh ? '打开画面' : '화면 열기'} /></Link>
                <ul className="space-y-1.5">
                  {chaptersFor(x.path).map((c) => <li key={c.id}><Link to={`/user-guide?ch=${c.id}`} className="text-body text-primary hover:underline">{t(c.title)}</Link></li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** 사용법 하나씩 보기. 왼쪽(휴대폰은 위쪽) 목차에서 고른다 */
function HowTo({ id, user, t, tr, zh }) {
  const navigate = useNavigate();
  const ch = chapterOf(id) || ALL_CHAPTERS[0];
  const at = ALL_CHAPTERS.indexOf(ch);
  const groups = [...new Set(ALL_CHAPTERS.map((c) => c.group))];
  const go = (next) => navigate(`/user-guide?ch=${next}`);
  const toc = useRef(null);
  // 목차가 길어서, 지금 보는 사용법이 목차 가운데 오게 한다
  useEffect(() => {
    const now = toc.current?.querySelector('[aria-current]');
    if (now) toc.current.scrollTop = now.offsetTop - toc.current.clientHeight / 2;
  }, [ch.id]);
  const screens = pathsOf(ch.id).filter((p) => canAccessPath(user, p));
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[260px_1fr]">
      <nav ref={toc} aria-label={zh ? '目录' : '목차'} className="sticky top-20 hidden max-h-[calc(100vh-7rem)] overflow-y-auto rounded-xl border bg-card p-2 lg:block">
        {groups.map((g) => (
          <div key={g[0]} className="mb-2">
            <p className="px-2 py-1.5 text-caption font-semibold text-muted-foreground">{t(g)}</p>
            {ALL_CHAPTERS.filter((c) => c.group === g).map((c) => (
              <Link key={c.id} to={`/user-guide?ch=${c.id}`} aria-current={c.id === ch.id ? 'page' : undefined} className={`block rounded-md px-2 py-1.5 text-label ${c.id === ch.id ? 'bg-primary/10 font-semibold text-primary' : 'hover:bg-muted'}`}>{t(c.title)}</Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="min-w-0 space-y-4">
        <select value={ch.id} onChange={(e) => go(e.target.value)} aria-label={zh ? '选择用法' : '사용법 고르기'} className="h-11 w-full rounded-md border bg-background px-3 text-body lg:hidden">
          {groups.map((g) => <optgroup key={g[0]} label={t(g)}>{ALL_CHAPTERS.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{t(c.title)}</option>)}</optgroup>)}
        </select>
        <GuideChapter ch={ch} zh={zh} />
        {screens.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-label text-muted-foreground">{zh ? '打开画面' : '이 화면 열기'}</span>
            {screens.map((p) => <Button key={p} asChild variant="outline" size="sm"><Link to={p}>{tr(LABELS[p])}<ArrowUpRight className="h-3.5 w-3.5" /></Link></Button>)}
          </div>
        )}
        <div className="flex justify-between gap-3">
          {at > 0 ? <Button variant="ghost" className="min-w-0" onClick={() => go(ALL_CHAPTERS[at - 1].id)}><ChevronLeft className="h-4 w-4 shrink-0" /><span className="truncate">{t(ALL_CHAPTERS[at - 1].title)}</span></Button> : <span />}
          {at < ALL_CHAPTERS.length - 1 && <Button variant="ghost" className="min-w-0" onClick={() => go(ALL_CHAPTERS[at + 1].id)}><span className="truncate">{t(ALL_CHAPTERS[at + 1].title)}</span><ChevronRight className="h-4 w-4 shrink-0" /></Button>}
        </div>
      </div>
    </div>
  );
}
