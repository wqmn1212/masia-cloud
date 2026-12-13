import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { adminAudit } from '../../shared/adminAudit.ts';
import { tierOf, activePatch } from '../../shared/accountStatus.ts';

// 마스터 또는 팀 관리자의 계정 활성/비활성 관리
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const { target_user_id, is_active } = await req.json();
    if (!target_user_id || typeof is_active !== 'boolean') {
      return Response.json({ error: '잘못된 요청' }, { status: 400 });
    }
    const targets = await base44.asServiceRole.entities.User.filter({ id: target_user_id });
    const target = targets[0];
    if (!target) return Response.json({ error: '대상 계정을 찾을 수 없습니다' }, { status: 404 });

    const tier = tierOf(target);
    const masterCanManage = user.account_tier === 'master' && ['service', 'sub', 'client'].includes(tier);
    const serviceCanManage = user.account_tier === 'service' && user.is_active !== false && tier === 'sub' && target.tenant_id === user.tenant_id;
    if (!masterCanManage && !serviceCanManage) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    // 직원은 역할을 'disabled' 로 바꿔야 데이터 접근 규칙에서 빠진다 (shared/accountStatus.ts)
    await base44.asServiceRole.entities.User.update(target_user_id, activePatch(target, is_active));
    await adminAudit(base44.asServiceRole, user, { action: is_active ? 'user.activate' : 'user.deactivate', target, summary: `${target.email} ${is_active ? '사용 재개' : '사용 중지'} (${tier})` });
    return Response.json({ ok: true });
  } catch (error) {
    return serverError(error, req);
  }
}