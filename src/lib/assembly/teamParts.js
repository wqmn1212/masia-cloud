// 팀 부품함: 데이터시트에서 확인한 부품을 저장해 두고 다음 제품에서도 쓴다
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { actorName } from '@/lib/prototypeApi';

export const partsKey = (tenantId) => ['team-parts', tenantId];
export const useTeamParts = (tenantId) => useQuery({ queryKey: partsKey(tenantId), queryFn: () => base44.entities.TeamPart.filter({ tenant_id: tenantId }, '-updated_date', 500), enabled: !!tenantId, staleTime: 60_000 });

/** 새로 넣거나 고친다. 고치면 판(rev)이 올라가고, 이미 만든 조립은 넣을 때의 값을 그대로 쓴다 */
export async function saveTeamPart({ row, tenantId, part, thumb, user }) {
  const by = actorName(user), data = { ...part, thumb: thumb || row?.thumb || '', updated_by_name: by, confirmed_by_name: by, confirmed_at: new Date().toISOString() };
  if (!row?.id) return base44.entities.TeamPart.create({ ...data, tenant_id: tenantId, rev: 1, archived: false, created_by_name: by });
  const now = await base44.entities.TeamPart.get(row.id);
  if ((now.rev || 1) !== (row.rev || 1)) throw new Error(`${now.updated_by_name || '다른 사람'}님이 이 부품을 먼저 고쳤습니다. 닫고 다시 열어 주세요.`);
  const next = { ...data, rev: (now.rev || 1) + 1 };
  await base44.entities.TeamPart.update(row.id, next);
  return { ...now, ...next };
}
/** 부품함에서 숨기기 (지우지 않는다. 이미 넣은 조립에는 영향이 없다) */
export const hideTeamPart = (row, user) => base44.entities.TeamPart.update(row.id, { archived: true, updated_by_name: actorName(user) });

/** 고른 쪽 그림을 AI 에게 읽힌다 */
export async function readSheet({ projectId, pages, query }) {
  const { data } = await base44.functions.invoke('datasheetRead', { project_id: projectId, pages, query });
  if (!data?.result) throw new Error(data?.error || 'AI 가 읽지 못했습니다. 다시 눌러 주세요.');
  return data.result;
}
