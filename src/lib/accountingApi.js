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

/** 정산 원장을 저장한 뒤: 세 화면(정산·회계·재무 리포트)을 새로 읽고, 회계 기록을 원장에 맞춘다. 맞추지 못하면 false */
export async function afterLedgerSaved(queryClient, cardId, tenantId) {
  const refresh = (key) => queryClient.invalidateQueries({ queryKey: key });
  refresh(['ledgers']);
  if (cardId) refresh(['ledger-by-card', cardId]);
  try { await accountingAction('import_ledger', tenantId ? { tenant_id: tenantId } : {}); return true; } catch { return false; } finally { refresh(accountingKey); }
}
export const SYNC_FAILED = '회계 정산에는 아직 반영되지 않았습니다. 회계 정산 화면에서 "원장과 맞추기"를 눌러 주세요';