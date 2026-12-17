import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Factory, Loader2, Search } from 'lucide-react';
import { buildFactoryBoards } from '@/lib/processBoard';
import FactoryBoard from '@/components/processboard/FactoryBoard';
import useProcessStageMove from '@/components/processboard/useProcessStageMove';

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
  const move = useProcessStageMove();
  const moveCard = (item, target) => {
    const forward = target.seq > item.current.seq;
    const effect = (forward ? '이동할 단계 전까지 미완료 단계를 오늘 날짜로 완료 처리합니다.' : '이동할 단계와 그 사이에 완료된 단계를 미완료로 되돌립니다 (QC 보고서 연결은 유지).') + '\n이전 상태는 프로젝트 기록에 남고, 해당 단계 담당자에게 알림이 갑니다.';
    if (window.confirm(`‘${item.card.title}’을(를) ‘${target.label}’ 단계로 옮길까요?\n${effect}`)) move.mutate({ item, target });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">공정 현황판</h1>
          <p className="mt-1 text-body text-muted-foreground">공장별로 진행 중인 프로젝트가 어느 마일스톤 단계에 있는지 보여 줍니다. 완료·취소된 프로젝트는 빠집니다.</p>
          <p className="text-caption text-muted-foreground">같은 공장 안에서 카드 손잡이를 끌어 단계를 변경할 수 있습니다.</p>
          {move.isPending && <p role="status" className="text-caption text-primary">단계 변경 저장 중…</p>}
          {(cards.length >= 500 || milestones.length >= 5000) && <p role="status" className="text-caption text-warning-text">진행 중인 프로젝트가 많아 최근 수정된 500건(마일스톤 5,000개)까지만 보여 줍니다. 검색으로 좁혀 보세요.</p>}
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
          {boards.map((b) => <FactoryBoard key={b.name} board={b} onOpen={openCard} onMove={moveCard} saving={move.isPending} />)}
        </div>
      )}
    </div>
  );
}