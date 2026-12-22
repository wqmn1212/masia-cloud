import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, Cpu, Factory, FileSearch, Kanban, Loader2, PanelsTopLeft } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useLanguage } from '@/lib/LanguageContext';
import { recordKinds, searchAll, screensFor, linkOf } from '@/lib/globalSearch';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';

// 상단 통합 검색 창. 자료는 창을 처음 열 때 이름만 읽어 두고, 입력할 때는 브라우저 안에서 찾는다.
const MAX = 1000;
const names = (e, q, sort, fields) => base44.entities[e].filter(q, sort, MAX, 0, fields);
const LOAD = {
  cards: () => names('TaskCard', {}, '-updated_date', ['title', 'title_cn', 'client_name', 'factory_name', 'owner_name', 'status']),
  clients: () => names('Company', { company_type: 'CLIENT' }, 'company_name', ['company_name', 'contact_person']),
  factories: () => names('Company', { company_type: 'FACTORY' }, 'company_name', ['company_name', 'contact_person']),
  protos: () => names('ProtoProject', {}, '-updated_date', ['title', 'owner_name']),
};
const HEAD = { screens: ['화면', '页面'], cards: ['업무 카드', '业务卡片'], clients: ['고객사', '客户'], factories: ['공장', '工厂'], protos: ['시제품', '样机'] };
const ICON = { screens: PanelsTopLeft, cards: Kanban, clients: Building2, factories: Factory, protos: Cpu };
const STATUS = { TODO: ['대기', '待处理'], IN_PROGRESS: ['소싱 중', '采购中'], REVIEW: ['견적 검토', '报价审核'], PRODUCTION: ['발주·제작', '下单·生产'], DONE: ['완료', '完成'], CANCELLED: ['취소', '取消'] };

export default function GlobalSearch({ user, open, onOpenChange }) {
  const { lang, t } = useLanguage();
  const L = (pair) => (lang === 'zh' ? pair[1] : pair[0]);
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [value, setValue] = useState('');
  const kinds = recordKinds(user);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['global-search', user?.id, kinds.join()], enabled: open && kinds.length > 0, staleTime: 60_000,
    queryFn: async () => {
      const got = await Promise.allSettled(kinds.map((k) => LOAD[k]()));
      return { rows: Object.fromEntries(kinds.map((k, i) => [k, got[i].status === 'fulfilled' ? got[i].value : []])), failed: kinds.filter((_, i) => got[i].status === 'rejected') };
    },
  });
  useEffect(() => { if (open) setQ(''); }, [open]);

  const res = searchAll({ q, user, data: data?.rows });
  const typed = !!q.trim();
  const label = { screens: (s) => t(s.labelKey), cards: (c) => (lang === 'zh' && c.title_cn) || c.title, clients: (c) => c.company_name, factories: (c) => c.company_name, protos: (p) => p.title };
  const sub = { screens: (s) => (s.single ? '' : t(s.menuKey)), cards: (c) => [STATUS[c.status] && L(STATUS[c.status]), c.client_name].filter(Boolean).join(' · '), clients: (c) => c.contact_person || '', factories: (c) => c.contact_person || '', protos: (p) => p.owner_name || '' };
  const groups = typed ? Object.keys(HEAD).map((k) => [k, res[k]]) : [['screens', screensFor(user).slice(0, 8)]];
  const first = groups.find(([, l]) => l.length);
  const firstKey = first ? `${first[0]}:${linkOf[first[0]](first[1][0])}` : '';
  // 결과가 바뀌면 맨 위 줄을 골라 둬서 Enter 한 번으로 연다
  useEffect(() => { setValue(firstKey); }, [firstKey, q]);
  const go = (to) => { onOpenChange(false); navigate(to); };
  const failed = isError ? kinds : data?.failed || [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[8%] w-[calc(100%-1.5rem)] max-w-xl translate-y-0 gap-0 overflow-hidden rounded-lg p-0">
        <DialogTitle className="sr-only">{L(['통합 검색', '统一搜索'])}</DialogTitle>
        <DialogDescription className="sr-only">{L(['화면, 업무 카드, 고객사, 공장, 시제품을 찾아 바로 엽니다.', '搜索并直接打开页面、卡片、客户、工厂和样机。'])}</DialogDescription>
        <Command shouldFilter={false} value={value} onValueChange={setValue}>
          <div className="border-b pr-10 [&>div]:border-0"><CommandInput autoFocus value={q} onValueChange={setQ} placeholder={t('topbar.search')} className="h-12" /></div>
          <CommandList className="max-h-[60vh] p-1">
            {groups.filter(([, l]) => l.length).map(([k, l]) => {
              const Icon = ICON[k];
              return (
                <CommandGroup key={k} heading={typed ? L(HEAD[k]) : L(['바로 가기', '快捷入口'])}>
                  {l.map((x) => { const to = linkOf[k](x); return (
                    <CommandItem key={to} value={`${k}:${to}`} onSelect={() => go(to)} className="min-h-10 gap-2.5">
                      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{label[k](x)}</span>
                      {sub[k](x) && <span className="max-w-[45%] shrink-0 truncate text-caption text-muted-foreground">{sub[k](x)}</span>}
                    </CommandItem>
                  ); })}
                </CommandGroup>
              );
            })}
            {typed && isLoading && <p className="flex items-center gap-2 px-3 py-3 text-label text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{L(['카드와 고객사를 불러오는 중…', '正在加载卡片和客户…'])}</p>}
            {typed && !isLoading && !res.total && <p className="flex items-center justify-center gap-2 px-3 py-8 text-body text-muted-foreground"><FileSearch className="h-4 w-4 shrink-0" />{L(['찾는 결과가 없습니다. 다른 말로 찾아보세요.', '没有找到结果。请换个词试试。'])}</p>}
            {failed.length > 0 && <p role="alert" className="px-3 py-2 text-label text-warning-text">{L([`${failed.map((k) => HEAD[k][0]).join('·')} 목록을 불러오지 못했습니다.`, `无法加载${failed.map((k) => HEAD[k][1]).join('、')}列表。`])}</p>}
          </CommandList>
          <p className="hidden border-t px-3 py-2 text-caption text-muted-foreground sm:block">{L(['↑↓ 고르기 · Enter 열기 · Esc 닫기', '↑↓ 选择 · Enter 打开 · Esc 关闭'])}</p>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
