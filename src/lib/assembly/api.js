// 조립안 저장: 시제품마다 여러 안을 둘 수 있다. 다른 사람이 먼저 저장했으면 덮어쓰지 않고 알린다
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { cleanAssembly } from './model.js';
import { actorName } from '@/lib/prototypeApi';

export const asmKey = (projectId) => ['proto-assemblies', projectId];
/** 브라우저에 남은 사본은 예전 것일 수 있다. 열 때마다 새로 받고, 받기 전(isFetchedAfterMount 가 false)에는 화면을 만들지 않는다 */
export const useAssemblies = (projectId) => useQuery({ queryKey: asmKey(projectId), queryFn: () => base44.entities.ProtoAssembly.filter({ project_id: projectId }, '-updated_date', 50), enabled: !!projectId, staleTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: false });
/** 다른 안을 열 때: 목록을 받은 뒤에 누가 고쳤을 수 있어 그 안만 다시 받는다 */
export const latestAssembly = async (row) => (row?.id ? (await base44.entities.ProtoAssembly.get(row.id).catch(() => null)) || row : null);

export class SaveConflict extends Error { constructor(row) { super('다른 사람이 먼저 저장했습니다'); this.row = row; } }

/** @returns 저장된 레코드 { id, title, revision, ... } */
export async function saveAssembly({ row, project, title, asm, summary, user }) {
  const data = cleanAssembly(asm), base = { data, part_count: data.items.filter((i) => i.src.kind !== 'group').length, summary: summary || null, updated_by_name: actorName(user) };
  if (!row?.id) return base44.entities.ProtoAssembly.create({ ...base, tenant_id: project.tenant_id, project_id: project.id, title: title || '조립 1', revision: 1, created_by_name: actorName(user) });
  const now = await base44.entities.ProtoAssembly.get(row.id);
  if ((now.revision || 1) !== (row.revision || 1)) throw new SaveConflict(now);
  const next = { ...base, title: title || row.title, revision: (row.revision || 1) + 1 };
  await base44.entities.ProtoAssembly.update(row.id, next);
  return { ...row, ...next };
}
