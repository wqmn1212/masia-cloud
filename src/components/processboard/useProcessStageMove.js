import { useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';

export default function useProcessStageMove() {
  const client = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: async ({ item, target }) => {
      const { data } = await base44.functions.invoke('cardMilestoneAction', {
        action: 'move_process_stage', card_id: item.card.id, current_id: item.current.id, target_id: target.id,
      });
      if (!data?.list) throw new Error(data?.error || '단계 변경이 저장되지 않았습니다.');
      return data.list;
    },
    onSuccess: (list, { item, target }) => {
      client.setQueriesData({ queryKey: ['process-board-milestones'] }, (rows) => (
        rows?.some((row) => row.card_id === item.card.id) ? [...rows.filter((row) => row.card_id !== item.card.id), ...list] : rows
      ));
      client.setQueryData(['card-milestones', item.card.id], list);
      toast({ title: `${target.label} 단계로 이동했습니다.` });
    },
    onError: (error) => toast({ variant: 'destructive', title: '단계를 이동하지 못했습니다', description: error.response?.data?.error || error.message }),
    onSettled: async (_, __, { item }) => Promise.all([
      ...['process-board-cards', 'process-board-milestones', 'task-cards', 'card-schedule', 'client-card-detail'].map((key) => client.invalidateQueries({ queryKey: [key] })),
      client.invalidateQueries({ queryKey: ['card-milestones', item.card.id] }),
    ]),
  });
}