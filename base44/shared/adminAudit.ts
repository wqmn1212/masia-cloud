// 관리 작업 감사 기록 — 계정 켜고 끄기, 권한·역할 변경, 초대, 비밀번호 재설정, 팀 중지·삭제.
// 서비스 권한으로만 쓴다(사용자는 만들거나 고칠 수 없음). 기록이 실패해도 원래 작업은 막지 않는다.
export async function adminAudit(svc: any, actor: any, entry: { action: string; target?: any; tenant_id?: string; summary?: string; data?: Record<string, unknown> }) {
  try {
    await svc.entities.AdminAuditLog.create({
      tenant_id: entry.tenant_id || entry.target?.tenant_id || actor?.tenant_id || '',
      action: entry.action,
      actor_id: actor?.id || '',
      actor_email: actor?.email || '',
      actor_tier: actor?.account_tier || '',
      target_user_id: entry.target?.id || '',
      target_email: entry.target?.email || '',
      summary: (entry.summary || '').slice(0, 300),
      data: entry.data || {},
      at: new Date().toISOString(),
    });
  } catch (e) {
    console.error('adminAudit', entry.action, (e as Error)?.message);
  }
}
