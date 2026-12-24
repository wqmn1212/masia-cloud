import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { BLOCK_TEXT, signerBlock } from '../../shared/signature.ts';
import { loadRequest } from '../../shared/signatureServer.ts';
import { runSignerAction } from '../../shared/signerAction.ts';

// 서명자(고객 계정) 행동: read_to_end · send_otp · verify_otp · sign · decline.
// 서명자로 지정된 본인만 할 수 있고, 마스터 열람 모드·직원은 막는다. 공장 서명자는 factorySignature 를 쓴다.
export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.account_tier !== 'client' || user.is_active === false) return Response.json({ error: '서명자로 지정된 고객 계정만 할 수 있습니다' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    const svc = base44.asServiceRole;
    const r = await loadRequest(svc, body.request_id);
    if (!r || !r.client_id || r.client_id !== user.company_id) return Response.json({ error: '계약서를 찾을 수 없습니다' }, { status: 404 });
    const block = signerBlock(r, user.id);
    if (block) return Response.json({ error: BLOCK_TEXT[block] || '서명할 수 없습니다', code: block }, { status: 409 });
    const me = r.signers.find((s: any) => s.user_id === user.id);
    return await runSignerAction(svc, req, { r, me, body, actor: { actor_type: 'CLIENT', actor_id: user.id, actor_label: user.full_name || user.email || '' } });
  } catch (error) {
    return serverError(error, req);
  }
}
