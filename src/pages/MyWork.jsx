import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, ChevronUp, Loader2, RefreshCw } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useLanguage } from '@/lib/LanguageContext';
import { todayStr } from '@/lib/milestones';
import { signatureQueue } from '@/lib/adminInbox';
import { buildToday, isActiveCard, GROUPS, GROUP_LABEL } from '@/lib/todayWork';
import { useAdminInbox, useReorderPlans, isAdminTier } from '@/components/mywork/useAdminInbox';
import MyWorkCardRow from '@/components/mywork/MyWorkCardRow';
import CardModal from '@/components/taskcard/CardModal';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/use-toast';

// 오늘 할 일: 오늘 요약(아침 메일과 같은 계산) · 내가 맡은 카드 · 관리자 할 일을 한 화면에 모은다. 줄을 누르면 처리할 곳이 바로 열린다.
const SHOW = 8;
const HEAD = { late: 'text-destructive', today: 'text-primary', week: 'text-foreground', wait: 'text-warning-text' };

function Group({ id, rows, L, onOpen }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, SHOW);
  return (
    <section id={`today-${id}`} className="scroll-mt-20 rounded-xl border bg-card">
      <h2 className={`flex items-center gap-1.5 border-b px-4 py-2.5 text-body font-semibold ${HEAD[id]}`}>{L(GROUP_LABEL[id])} <span className="tabular-nums">{rows.length}</span></h2>
      <ul className="divide-y">
        {shown.map((r) => (
          <li key={r.key}>
            <button type="button" onClick={() => onOpen(r)} disabled={!r.to && !r.card_id} className="flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/60">
              <span className={`mt-0.5 w-20 shrink-0 text-caption font-medium ${r.scope === 'admin' ? 'text-primary' : 'text-muted-foreground'}`}>{L(r.tag)}</span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-body font-medium">{L(r.title)}</span>
                <span className="block break-words text-label text-muted-foreground">{L(r.text)}{r.badge && <span className={r.group === 'late' ? 'text-destructive' : ''}> · {L(r.badge)}</span>}</span>
              </span>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
      {rows.length > SHOW && (
        <button type="button" onClick={() => setAll(!all)} className="flex w-full items-center justify-center gap-1 border-t py-2 text-label text-primary">
          {all ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}{all ? L(['접기', '收起']) : L([`${rows.length - SHOW}건 더 보기`, `再显示 ${rows.length - SHOW} 项`])}
        </button>
      )}
    </section>
  );
}

function TeamSummary({ team, L, onOpen }) {
  const cells = [
    [['진행 중', '进行中'], team.active], [['지연 카드', '延误卡片'], team.late.length], [['고객 대기', '等待客户'], team.client_waits], [['공장 제출 확인', '工厂提交待确认'], team.factory_submissions],
    [['책임자 없음', '无负责人'], team.no_owner || 0], [['견적 기한 지남', '报价逾期'], team.quote_overdue || 0],
  ];
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-body font-semibold">{L(['팀 전체', '团队概况'])}</h2>
      <dl className="grid grid-cols-3 gap-3 sm:grid-cols-6">{cells.map(([k, v]) => <div key={k[0]}><dt className="text-caption text-muted-foreground">{L(k)}</dt><dd className="text-title font-bold tabular-nums">{v}</dd></div>)}</dl>
      {team.late.length > 0 && (
        <ul className="border-t pt-2">
          {team.late.slice(0, 5).map((c) => <li key={c.card_id}><button type="button" className="w-full truncate rounded px-1 py-1 text-left text-label hover:bg-muted" onClick={() => onOpen({ card_id: c.card_id, tab: 'overview' })}>{L([c.card_title, c.card_title_cn || c.card_title])} · <span className="text-destructive">{L([`${c.days}일 지연`, `延误${c.days}天`])}</span>{c.owner_name ? ` · ${c.owner_name}` : ''}</button></li>)}
        </ul>
      )}
    </section>
  );
}

export default function MyWork() {
  const { lang } = useLanguage();
  const L = (pair) => (lang === 'zh' ? pair[1] : pair[0]);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [scope, setScope] = useState('all');
  const [cardsOpen, setCardsOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const { data: user } = useQuery({ queryKey: ['current-user'], queryFn: () => base44.auth.me() });
  const admin = isAdminTier(user);
  const hasDigest = ['service', 'sub'].includes(user?.account_tier);
  const mine = useQuery({ queryKey: ['task-cards', 'mine', user?.id], enabled: !!user, queryFn: () => base44.entities.TaskCard.filter({ owner_id: user.id }, 'next_action_due', 200) });
  const digest = useQuery({ queryKey: ['ops-digest', user?.id], enabled: hasDigest, staleTime: 60_000, queryFn: async () => (await base44.functions.invoke('getOpsDigest', {})).data });
  const inbox = useAdminInbox(user);
  // 팀 관리자는 오늘 요약에 재주문 시점이 이미 들어 있다. 요약이 없는 마스터만 따로 읽는다
  const plans = useReorderPlans(admin && !hasDigest);

  const s = inbox.status.data || {};
  const adminData = admin ? {
    quotes: inbox.quotes.data, unassigned: inbox.unassigned.data?.cards, accounts: inbox.accounts.data, payments: inbox.payments.data?.queue, overdue: inbox.payments.data?.overdue,
    comparisons: s.comparisons?.awaiting_confirm, signatures: signatureQueue(s.signatures), costs: { cards: s.costs?.cards_to_confirm, shipments: s.costs?.shipments_missing_actual },
    claims: inbox.claims.data, factory: inbox.factory.data, plans: plans.data, cards: inbox.cards,
  } : null;
  const cards = mine.data || [];
  const list = buildToday({ today: todayStr(), digest: digest.data?.digest || null, cards, admin: adminData });
  const active = cards.filter(isActiveCard);
  const sources = [mine, ...(hasDigest ? [digest] : []), ...(admin ? [inbox.status, inbox.accounts, inbox.payments, inbox.claims, inbox.quotes, inbox.unassigned, inbox.factory, ...(hasDigest ? [] : [plans])] : [])];
  const loading = !user || sources.some((q) => q.isLoading);
  const failed = sources.filter((q) => q.isError).length;
  const pick = (g) => list.groups[g].filter((r) => scope === 'all' || r.scope === scope);
  const shownCount = GROUPS.reduce((n, g) => n + pick(g).length, 0);
  const team = digest.data?.digest?.team;

  const refresh = () => { qc.invalidateQueries({ queryKey: ['task-cards', 'mine'] }); qc.invalidateQueries({ queryKey: ['ops-digest'] }); qc.invalidateQueries({ queryKey: ['admin-inbox'] }); };
  const open = async (r) => {
    if (r.to) return navigate(r.to);
    const card = cards.find((c) => c.id === r.card_id) || inbox.cards[r.card_id] || await base44.entities.TaskCard.get(r.card_id).catch(() => null);
    if (card) setSelected({ card, tab: r.tab || 'overview' });
    else toast({ title: L(['카드를 열지 못했습니다', '无法打开卡片']), variant: 'destructive' });
  };
  const setEmail = async (on) => {
    try {
      await base44.auth.updateMe({ notification_prefs: { ...(user.notification_prefs || {}), daily: { email: on } } });
      qc.invalidateQueries({ queryKey: ['ops-digest', user.id] });
      toast({ title: on ? L(['매일 아침 8:30에 요약을 보내 드립니다', '每天早上8:30发送摘要']) : L(['아침 요약을 끕니다', '已关闭早间摘要']) });
    } catch (e) { toast({ title: e.message, variant: 'destructive' }); }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{L(['오늘 할 일', '今日待办'])}</h1>
          <p className="mt-1 text-body text-muted-foreground">{admin ? L(['내 일과 확인·승인할 일을 급한 순서로 모았습니다.', '按紧急程度汇总我的工作和待确认、待审批事项。']) : L(['내 일을 급한 순서로 모았습니다.', '按紧急程度汇总我的工作。'])}</p>
        </div>
        <div className="flex items-center gap-3">
          {digest.data?.digest && <label className="flex items-center gap-1.5 text-caption text-muted-foreground"><Switch checked={!!digest.data.receives_email} onCheckedChange={setEmail} aria-label={L(['아침 메일 받기', '接收早间邮件'])} />{L(['아침 메일 08:30', '早间邮件 08:30'])}</label>}
          <Button variant="outline" size="sm" className="h-8 gap-1 text-label" onClick={refresh}><RefreshCw className="h-3.5 w-3.5" />{L(['새로 고침', '刷新'])}</Button>
        </div>
      </div>

      {admin && (
        <div className="flex gap-1.5" role="group" aria-label={L(['보기', '显示范围'])}>
          {[['all', ['전체', '全部'], list.total], ['mine', ['내 일', '我的工作'], list.mine], ['admin', ['확인·승인', '确认·审批'], list.admin]].map(([k, label, n]) => (
            <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)} className={`rounded-full border px-3 py-1.5 text-label font-medium ${scope === k ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground'}`}>{L(label)} <span className="tabular-nums">{n}</span></button>
          ))}
        </div>
      )}

      {failed > 0 && <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-warning/40 p-3 text-label text-warning-text"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{L(['일부 목록을 불러오지 못해 빠진 일이 있을 수 있습니다. 새로 고침을 눌러 주세요.', '部分列表加载失败，可能有遗漏事项。请点击刷新。'])}</p>}
      {GROUPS.map((g) => <Group key={`${g}-${scope}`} id={g} rows={pick(g)} L={L} onOpen={open} />)}
      {loading && <p className="flex items-center justify-center gap-2 py-6 text-label text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{L(['할 일을 모으는 중…', '正在汇总待办…'])}</p>}
      {!loading && !failed && !shownCount && <p className="flex items-center justify-center gap-1.5 rounded-xl border py-10 text-body text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-primary" />{L(['지금 챙길 일이 없습니다.', '目前没有待办事项。'])}</p>}

      {team && scope !== 'mine' && <TeamSummary team={team} L={L} onOpen={open} />}

      {scope !== 'admin' && !mine.isLoading && user && (
        <section className="rounded-xl border bg-card">
          <button type="button" aria-expanded={cardsOpen} onClick={() => setCardsOpen(!cardsOpen)} className="flex w-full items-center justify-between px-4 py-3 text-left text-body font-semibold">
            <span>{L(['내가 맡은 진행 카드', '我负责的进行中卡片'])} <span className="tabular-nums text-muted-foreground">{active.length}</span></span>{cardsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {cardsOpen && <div className="space-y-2 border-t p-3">{active.length ? active.map((c) => <MyWorkCardRow key={c.id} card={c} onOpen={(card) => setSelected({ card, tab: 'overview' })} />) : <p className="py-4 text-center text-label text-muted-foreground">{L(['맡은 카드가 없습니다. 카드 상세에서 책임자로 지정되면 여기에 보입니다.', '暂无负责的卡片。被指定为负责人后会显示在这里。'])}</p>}</div>}
        </section>
      )}
      {selected && <CardModal card={selected.card} initialTab={selected.tab} open onClose={() => { setSelected(null); refresh(); }} />}
    </div>
  );
}
