import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Factory, Loader2, Search } from 'lucide-react';
import { buildFactoryBoards } from '@/lib/processBoard';
import FactoryBoard from '@/components/processboard/FactoryBoard';

export default function ProcessBoard() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');

  const { data: cards = [], isLoading: loadingCards } = useQuery({
    queryKey: ['process-board-cards'],
    queryFn: () => base44.entities.TaskCard.filter({ status: { $nin: ['DONE', 'CANCELLED'] } }, '-updated_date', 500),
  });
  const cardIds = cards.map((c) => c.id);
  const { data: milestones = [], isLoading: loadingMs } = useQuery({
    queryKey: ['process-board-milestones', cardIds.join(',')],
    queryFn: () => base44.entities.CardMilestone.filter({ card_id: { $in: cardIds } }, 'seq', 5000),
    enabled: cardIds.length > 0,
  });

  const boards = useMemo(() => {
    const term = q.trim().toLowerCase();
    const shown = term
      ? cards.filter((c) => [c.title, c.factory_name, c.client_name].some((v) => v?.toLowerCase().includes(term)))
      : cards;
    return buildFactoryBoards(shown, milestones);
  }, [cards, milestones, q]);

  const loading = loadingCards || (cardIds.length > 0 && loadingMs);
  const openCard = (card) => navigate(`/task-board?card=${card.id}`);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">공정 현황판</h1>
          <p className="mt-1 text-body text-muted-foreground">공장별로 진행 중인 프로젝트가 어느 마일스톤 단계에 있는지 보여 줍니다. 완료·취소된 프로젝트는 빠집니다.</p>
        </div>
        <div className="relative w-full md:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="프로젝트·공장·고객사 검색" className="pl-9" />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> 불러오는 중
        </div>
      ) : boards.length === 0 ? (
        <div className="rounded-xl border border-dashed py-20 text-center">
          <Factory className="w-8 h-8 mx-auto text-muted-foreground" />
          <p className="mt-3 text-body font-medium">{q ? '검색 결과가 없습니다' : '진행 중인 프로젝트가 없습니다'}</p>
        </div>
      ) : (
        <div className="space-y-5">
          {boards.map((b) => <FactoryBoard key={b.name} board={b} onOpen={openCard} />)}
        </div>
      )}
    </div>
  );
}