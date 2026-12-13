import { base44 } from '@/api/base44Client';

// 회계 기록 쓰기는 모두 서버 함수로 (변경 이력 · 권한 확인)
export async function accountingAction(action, payload = {}) {
  try {
    return (await base44.functions.invoke('accountingAction', { action, ...payload })).data;
  } catch (e) {
    throw new Error(e?.response?.data?.error || e.message);
  }
}

// 화면 필터 → 서버 조회 조건 (반려·삭제 건은 그 상태를 고를 때만)
export function buildQuery(f) {
  const q = { status: f.status || { $nin: ['REJECTED', 'DELETED'] } };
  if (f.from || f.to) q.month = { ...(f.from ? { $gte: f.from } : {}), ...(f.to ? { $lte: f.to } : {}) };
  if (f.client) q.client_name = f.client;
  if (f.category) q.category = f.category;
  if (f.search) q.card_title = { $regex: f.search, $options: 'i' };
  return q;
}

export const accountingKey = ['accounting'];