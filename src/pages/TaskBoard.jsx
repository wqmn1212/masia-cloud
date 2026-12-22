import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { Plus, MessageSquare, Paperclip, LayoutGrid, CalendarDays, Search, X } from 'lucide-react';
import CardModal from '@/components/taskcard/CardModal';
import CategorySelect from '@/components/taskcard/CategorySelect';
import ClientSelect from '@/components/taskcard/ClientSelect';
import FactoryMultiSelect from '@/components/taskcard/FactoryMultiSelect';
import { saveBilingual } from '@/lib/saveBilingual';
import BilingualField from '@/components/language/BilingualField';
import { useSearch } from '@/lib/SearchContext';
import { useLanguage } from '@/lib/LanguageContext';
import ChineseBackfillButton from '@/components/language/ChineseBackfillButton';
import EmailBackfillButton from '@/components/email/EmailBackfillButton';
import EmailProposalDialog from '@/components/email/EmailProposalDialog';
import { Mail } from 'lucide-react';


const COLUMNS = [
  { id: 'TODO',        label: '대기 중',    color: 'bg-muted/60',         dotColor: 'bg-muted-foreground' },
  { id: 'IN_PROGRESS', label: '소싱 중',    color: 'bg-chart-3/10',       dotColor: 'bg-chart-3' },
  { id: 'REVIEW',      label: '견적 검토',  color: 'bg-accent/10',        dotColor: 'bg-accent' },
  { id: 'PRODUCTION',  label: '발주·제작', color: 'bg-chart-4/10',       dotColor: 'bg-chart-4' },
  { id: 'DONE',        label: '완료',       color: 'bg-primary/10',       dotColor: 'bg-primary' },
  { id: 'CANCELLED',   label: '취소',       color: 'bg-destructive/10',           dotColor: 'bg-destructive/50' },
];

const PRIORITY_META = {
  LOW:    { label: '낮음',   className: 'bg-muted text-muted-foreground',              borderColor: '#94a3b8' },
  MEDIUM: { label: '보통',   className: 'bg-chart-3/15 text-chart-3',                 borderColor: '#f59e0b' },
  HIGH:   { label: '높음',   className: 'bg-destructive/15 text-destructive',          borderColor: '#f97316' },
  URGENT: { label: '긴급',   className: 'bg-destructive text-destructive-foreground', borderColor: '#ef4444' },
};

const CAT_LABEL = {
  DRIP_BAG: '드립백', SLEEVE: '슬리브', DESKTOP_LABELER: '탁상 라벨러', TUBE_SEALER: '튜브 실링기',
};

function useCategoryLabel(key) {
  return CAT_LABEL[key] || key || '';
}

const emptyForm = {
  title: '', status: 'TODO', target_machine_category: '',
  client_name: '', client_id: '', priority: 'MEDIUM',
};

export default function TaskBoard() {
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [candidateFactories, setCandidateFactories] = useState([]);
  const [selectedCard, setSelectedCard] = useState(null);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [linkedCardId, setLinkedCardId] = useState(() => new URLSearchParams(window.location.search).get('card'));
  // ?tab=settlement 처럼 열 탭도 지정할 수 있다 (관리자 할 일 등에서 연결). 카드를 닫으면 기본 탭으로 돌아간다
  const [linkedTab, setLinkedTab] = useState(() => new URLSearchParams(window.location.search).get('tab'));
  // 보드가 열려 있을 때 통합 검색·알림에서 카드를 골라도 바로 연다
  const { search: urlSearch, key: urlKey } = useLocation();
  useEffect(() => {
    const p = new URLSearchParams(urlSearch);
    if (p.get('card')) { setLinkedCardId(p.get('card')); setLinkedTab(p.get('tab')); }
  }, [urlSearch, urlKey]);
  const { query: search, setQuery: setSearch } = useSearch();
  const { lang, t, content } = useLanguage();
  const [filterCategory, setFilterCategory] = useState('ALL');
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: user } = useQuery({ queryKey: ['current-user'], queryFn: () => base44.auth.me() });
  const { data: categoryList = [] } = useQuery({
    queryKey: ['machine-categories'],
    queryFn: () => base44.entities.MachineCategory.list('label_kr', 100),
  });
  const catMap = React.useMemo(() => {
    const m = { DRIP_BAG: '드립백', SLEEVE: '슬리브', DESKTOP_LABELER: '탁상 라벨러', TUBE_SEALER: '튜브 실링기' };
    categoryList.forEach(c => { if (c.key) m[c.key] = c.label_kr; });
    return m;
  }, [categoryList]);

  const { data: cards = [], isLoading } = useQuery({
    queryKey: ['task-cards'],
    queryFn: () => base44.entities.TaskCard.list('-created_date', 200),
  });
  // 알림 링크(/task-board?card=xxx)로 진입한 경우 해당 카드를 바로 연다
  useEffect(() => {
    if (!linkedCardId || isLoading) return;
    const found = cards.find(c => c.id === linkedCardId);
    if (found) { setSelectedCard(found); setLinkedCardId(null); return; }
    base44.entities.TaskCard.get(linkedCardId).then(c => c && setSelectedCard(c)).catch(() => {}).finally(() => setLinkedCardId(null));
  }, [linkedCardId, isLoading, cards]);
  const { data: paymentStages = [] } = useQuery({
    queryKey: ['payment-stages-all'],
    queryFn: () => base44.entities.PaymentStage.list('-created_date', 1000),
  });
  // 공장 확인 카드 상태 (생산 착수 잠금에 쓴다)
  const { data: factoryCompanies = [] } = useQuery({
    queryKey: ['companies-factory'],
    queryFn: () => base44.entities.Company.filter({ company_type: 'FACTORY' }, 'company_name'),
  });
  const { data: pendingProposals = [] } = useQuery({
    queryKey: ['ai-proposals', 'pending-all'],
    queryFn: () => base44.entities.AIProposal.filter({ status: 'PENDING' }, '-created_date', 100),
  });



  const createMutation = useMutation({
    mutationFn: async (data) => {
      return saveBilingual('TaskCard', { ...data, tenant_id: user?.tenant_id });
    },
    onError: error => toast({ title: '저장 실패 / 保存失败', description: error.message, variant: 'destructive' }),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['task-cards'] });
      setCreateOpen(false);
      setForm(emptyForm);
      setCandidateFactories([]);
      if (!saved.__translation_failed) toast({ title: lang === 'zh' ? '卡片已创建' : '카드 생성 완료' });
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }) => {
      await base44.entities.TaskCard.update(id, { status });
      // 고객에게 공개된 카드라면 진행 단계 변경을 알린다 (서버가 공개 여부를 재검증)
      await base44.functions.invoke('notifyCardEvent', { card_id: id, type: 'card_moved' }).catch(() => {});
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['task-cards'] }),
  });

  const onDragEnd = (result) => {
    if (!result.destination) return;
    const { draggableId, destination } = result;
    const newStatus = destination.droppableId;
    const card = cards.find(c => c.id === draggableId);
    const approved = paymentStages.filter(stage => stage.card_id === draggableId && stage.approval_status === 'APPROVED');
    const downPaid = approved.some(stage => stage.stage_type === 'DOWN_PAYMENT');
    const collectionRate = approved.reduce((sum, stage) => sum + Number(stage.percentage || 0), 0);
    if (newStatus === 'PRODUCTION' && !downPaid) {
      toast({ title: '생산 착수 잠금', description: '선금 입금 승인 후 이동할 수 있습니다.', variant: 'destructive' });
      return;
    }
    const factory = card?.factory_id ? factoryCompanies.find((f) => f.id === card.factory_id) : null;
    if (newStatus === 'PRODUCTION' && factory && factory.verification_status !== 'VERIFIED') {
      toast({ title: '생산 착수 잠금', description: `${factory.company_name} 공장 확인 카드를 먼저 끝내 주세요 (공장 관리 > 공장 대시보드).`, variant: 'destructive' });
      return;
    }
    if (newStatus === 'DONE' && collectionRate < 100) {
      toast({ title: '출고 잠금', description: '수금률 100% 승인 후 이동하거나 카드에서 강제 출고 승인하세요.', variant: 'destructive' });
      return;
    }
    if (card && card.status !== newStatus) updateStatusMutation.mutate({ id: draggableId, status: newStatus });
  };

  const filteredCards = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter((c) => {
      if (filterCategory !== 'ALL' && c.target_machine_category !== filterCategory) return false;
      if (!q) return true;
      const hay = [
        c.title, c.title_cn, c.client_name, c.factory_name,
        c.candidate_factory_names?.join(' '),
        catMap[c.target_machine_category],
        c.hq_requirements,
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [cards, search, filterCategory, catMap]);

  const columnCards = (colId) => filteredCards.filter(c => c.status === colId);


  return (
    <div className="space-y-4 h-full">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <LayoutGrid className="w-6 h-6 text-primary" /> {t('taskboard.title')}
            </h1>
            <p className="text-body text-muted-foreground mt-1">{t('taskboard.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <ChineseBackfillButton user={user} />
          <EmailBackfillButton />
          <Button variant="outline" className="gap-2" onClick={() => setInboxOpen(true)}>
            <Mail className="w-4 h-4" />가져온 메일 연동
            {pendingProposals.length > 0 && (
              <Badge variant="secondary" className="text-micro">{pendingProposals.length}</Badge>
            )}
          </Button>
          <Button onClick={() => setCreateOpen(true)} className="gap-2">
            <Plus className="w-4 h-4" />{t('taskboard.newcard')}
          </Button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('taskboard.search')}
            className="pl-10 pr-9"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-muted"
            >
              <X className="w-3.5 h-3.5 text-muted-foreground" />
            </button>
          )}
        </div>
        <Select value={filterCategory} onValueChange={setFilterCategory}>
          <SelectTrigger className="w-[160px] h-9 text-caption"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t('taskboard.allCategories')}</SelectItem>
            {Object.entries(catMap).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
        {(search || filterCategory !== 'ALL') && (
          <span className="text-caption text-muted-foreground">{filteredCards.length}건 표시</span>
        )}
      </div>

      {/* Status Summary Widget */}
      <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
        {COLUMNS.map((col) => {
          const count = columnCards(col.id).length;
          const total = cards.length || 1;
          const pct = Math.round((count / total) * 100);
          return (
            <div key={col.id} className={`rounded-xl border p-3 space-y-2 ${col.color}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <div className={`w-2 h-2 rounded-full ${col.dotColor}`} />
                  <span className="text-caption font-medium">{t(`status.${col.id}`, col.label)}</span>
                </div>
                <span className="text-title font-bold">{count}</span>
              </div>
              <div className="h-1.5 bg-black/10 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${col.dotColor}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-micro text-muted-foreground">{pct}% 점유</p>
            </div>
          );
        })}
      </div>

      {/* Kanban Board */}
      <DragDropContext onDragEnd={onDragEnd}>
        <div className="flex gap-3 overflow-x-auto pb-4" style={{ minHeight: '600px' }}>
          {COLUMNS.map((col) => {
            const colCards = columnCards(col.id);
            return (
              <div key={col.id} className="flex-shrink-0 w-64">
                {/* Column header */}
                <div className={`flex items-center gap-2 px-3 py-2 rounded-t-xl ${col.color} border border-border border-b-0`}>
                  <div className={`w-2 h-2 rounded-full ${col.dotColor}`} />
                  <span className="text-caption font-semibold">{t(`status.${col.id}`, col.label)}</span>
                  <Badge variant="secondary" className="ml-auto text-micro h-4 px-1.5">{colCards.length}</Badge>
                </div>

                <Droppable droppableId={col.id}>
                  {(provided, snapshot) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.droppableProps}
                      className={`min-h-[500px] p-2 rounded-b-xl border border-border border-t-0 space-y-2 transition-colors ${
                        snapshot.isDraggingOver ? 'bg-primary/5' : col.color
                      }`}
                    >
                      {isLoading && colCards.length === 0 && (
                        <div className="space-y-2">
                          {[1,2].map(i => <div key={i} className="h-20 rounded-xl bg-muted/60 animate-pulse" />)}
                        </div>
                      )}

                      {colCards.map((card, index) => (
                        <Draggable key={card.id} draggableId={card.id} index={index}>
                          {(prov, snap) => (
                            <div
                              ref={prov.innerRef}
                              {...prov.draggableProps}
                              {...prov.dragHandleProps}
                              onClick={() => setSelectedCard(card)}
                              className={`bg-card rounded-xl border p-3 cursor-pointer space-y-2 transition-shadow overflow-hidden relative ${
                                snap.isDragging ? 'shadow-xl ring-2 ring-primary/40' : 'hover:shadow-md'
                              }`}
                              style={{ ...prov.draggableProps.style, borderLeft: `4px solid ${PRIORITY_META[card.priority]?.borderColor || '#e2e8f0'}` }}
                            >
                              {/* Priority + category */}
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {card.priority && card.priority !== 'MEDIUM' && (
                                  <Badge className={`${PRIORITY_META[card.priority]?.className} border-0 text-micro h-4 px-1`}>
                                    {t(`priority.${card.priority}`, PRIORITY_META[card.priority]?.label)}
                                  </Badge>
                                )}
                                {card.target_machine_category && (
                                  <Badge variant="outline" className="text-micro h-4 px-1">{catMap[card.target_machine_category] || card.target_machine_category}</Badge>
                                )}
                              </div>

                              <p className="text-body font-medium leading-snug line-clamp-2">{content(card, 'title')}</p>

                              {(card.client_name || (card.candidate_factory_names?.length > 0) || card.factory_name) && (
                                                     <p className="text-micro text-muted-foreground truncate">
                                                       {card.client_name && `🏢 ${card.client_name}`}
                                                       {card.factory_name
                                                         ? ` · 🏭 ${card.factory_name}`
                                                         : card.candidate_factory_names?.length > 0
                                                           ? ` · 🏭 후보 ${card.candidate_factory_names.length}곳`
                                                           : ''}
                                                     </p>
                                                   )}

                                                   {card.current_milestone_label && (
                                                   <div className="flex items-center gap-1.5 text-micro">
                                                   <span className="px-1.5 py-0.5 rounded bg-muted text-foreground truncate">▸ {(lang === 'zh' && card.current_milestone_label_cn) || card.current_milestone_label}</span>
                                                   {card.delay_days > 0 && <span className="px-1.5 py-0.5 rounded bg-destructive/15 text-destructive font-semibold">+{card.delay_days}{lang === 'zh' ? '天' : '일'}</span>}
                                                   {card.overdue_steps > 0 && <span className="px-1.5 py-0.5 rounded bg-chart-3/15 text-chart-3 font-semibold">{lang === 'zh' ? '当前延误' : '지금 지연 중'}</span>}
                                                   </div>
                                                   )}

                                                   <div className="flex items-center gap-2 text-micro text-muted-foreground pt-0.5">
                                <MessageSquare className="w-3 h-3" />
                                <span>채팅</span>
                                <Paperclip className="w-3 h-3 ml-1" />
                                <span>파일</span>
                                {card.due_date && (
                                  <span className="ml-auto flex items-center gap-0.5 text-primary font-medium">
                                    <CalendarDays className="w-3 h-3" />{card.due_date}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              </div>
            );
          })}
        </div>
      </DragDropContext>

      {/* Create Card Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{t('taskboard.create.title')}</DialogTitle></DialogHeader>
          <form onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate({
              ...form,
              candidate_factory_names: candidateFactories.map(f => f.name),
              candidate_factory_ids: candidateFactories.map(f => f.id),
            });
          }} className="space-y-4">
            <div>
              <Label className="text-caption">{t('taskboard.form.title')}</Label>
              <BilingualField record={form} field="title" disabled={createMutation.isPending} onChange={(key, value) => setForm(p => ({ ...p, [key]: value }))} placeholder={t('taskboard.form.title.placeholder')} required={!form.title?.trim() && !form.title_cn?.trim()} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-caption">장비 카테고리</Label>
                <CategorySelect
                  value={form.target_machine_category}
                  onValueChange={(v) => setForm(p => ({ ...p, target_machine_category: v }))}
                />
              </div>
              <div>
                <Label className="text-caption">우선순위</Label>
                <Select value={form.priority} onValueChange={(v) => setForm(p => ({ ...p, priority: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(PRIORITY_META).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-caption">고객사</Label>
              <ClientSelect
                value={form.client_id}
                onChange={({ id, name }) => setForm(p => ({ ...p, client_id: id, client_name: name }))}
              />
            </div>
            <div>
              <Label className="text-caption">견적 요청 공장 <span className="text-muted-foreground font-normal">(복수 선택 가능)</span></Label>
              <FactoryMultiSelect
                selectedFactories={candidateFactories}
                onChange={setCandidateFactories}
              />
              <p className="text-micro text-muted-foreground mt-1">* 최종 확정 공장은 카드 상세에서 나중에 지정할 수 있습니다</p>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>{t('common.cancel')}</Button>
              <Button type="submit" disabled={createMutation.isPending}>{t('common.create')}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <EmailProposalDialog
        open={inboxOpen}
        onClose={() => setInboxOpen(false)}
        cards={cards}
      />

      {/* Card Detail Modal */}
      {selectedCard && (
        <CardModal
          card={selectedCard}
          open={!!selectedCard}
          initialTab={linkedTab || 'overview'}
          onClose={() => { setSelectedCard(null); setLinkedTab(null); }}
        />
      )}
    </div>
  );
}