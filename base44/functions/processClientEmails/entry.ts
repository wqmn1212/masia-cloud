import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { processMessageIds } from '../../shared/clientEmailProposals.ts';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    // 워크플로는 만든 사람(앱 관리자) 계정으로 부른다 — 로그인 없는 호출은 받지 않는다
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.account_tier !== 'master' && user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json();
    const raw = body?.data?.new_message_ids;
    const messageIds = (Array.isArray(raw) ? raw : [])
      .filter((id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id))
      .slice(0, 20);
    if (messageIds.length === 0) return Response.json({ processed: 0, reason: 'no new messages' });

    const results = await processMessageIds(base44, messageIds);
    return Response.json({ processed: results.length, results });
  } catch (error) {
    return serverError(error, req);
  }
}