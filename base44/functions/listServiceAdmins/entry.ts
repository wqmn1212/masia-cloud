import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { usersOfTier } from '../../shared/accountStatus.ts';

// 마스터 관리자 전용: 전체 서비스 관리자 + 대기 중인 초대 목록 조회
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.account_tier !== 'master') {
      return Response.json({ error: 'Forbidden: 마스터 관리자만 접근 가능' }, { status: 403 });
    }

    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const serviceAdmins = await usersOfTier(base44.asServiceRole, {}, 'service');
    const pending = await base44.asServiceRole.entities.PendingInvitation.filter({ account_tier: 'service', claimed: false });
    const tenants = await base44.asServiceRole.entities.Tenant.list('-created_date', 200);

    return Response.json({ serviceAdmins, pending, tenants });
  } catch (error) {
    return serverError(error, req);
  }
});