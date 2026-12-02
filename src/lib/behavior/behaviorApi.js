import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { newId } from '@/lib/prototypeApi';

export const behaviorKey = (projectId) => ['proto-behavior-sims', projectId];
export const useBehaviorSims = (projectId) => useQuery({
  queryKey: behaviorKey(projectId),
  queryFn: () => base44.entities.ProtoBehaviorSim.filter({ project_id: projectId }, '-version_no', 30),
  enabled: !!projectId,
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** AI 분석은 몇 분 걸릴 수 있다. 화면 요청이 끊겨도 요청 번호로 저장된 결과를 6분간 찾는다 */
export async function analyzeBehavior({ projectId, brief, fileIds, basedOnId }, onWaiting) {
  const request_id = newId();
  try {
    return (await base44.functions.invoke('prototypeBehavior', { action: 'analyze', project_id: projectId, brief, file_ids: fileIds, based_on_id: basedOnId || null, request_id })).data.sim;
  } catch (e) {
    const status = e?.response?.status;
    if (status && status < 500) throw e;
    onWaiting?.();
    for (let i = 0; i < 36; i++) {
      await sleep(10000);
      const [hit] = await base44.entities.ProtoBehaviorSim.filter({ project_id: projectId, request_id }, '-created_date', 1).catch(() => []);
      if (hit) return hit;
    }
    throw e;
  }
}