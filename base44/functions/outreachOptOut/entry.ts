import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { normEmail } from '../../shared/growth.ts';

// 공개(로그인 없음): 영업 메일의 수신거부 링크 /optout?t=<토큰>. 토큰으로만 대상을 찾는다 (이메일 주소로는 받지 않는다)
export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const svc = base44.asServiceRole;
    const b = await req.json().catch(() => ({}));
    const token = String(b.token || '').trim();
    if (!/^[0-9a-f]{20,64}$/.test(token)) return Response.json({ error: '링크가 올바르지 않습니다' }, { status: 400 });

    const p = (await svc.entities.SalesProspect.filter({ outreach_token: token }, '-created_date', 1))[0];
    if (!p || !p.email) return Response.json({ error: '링크가 올바르지 않습니다' }, { status: 404 });
    const email = normEmail(p.email);
    const nowIso = new Date().toISOString();

    const done = p.stage === 'LOST' && p.lost_reason === 'unsubscribe';
    if (!done) {
      await svc.entities.ConsentLog.create({ tenant_id: p.tenant_id, email, prospect_id: p.id, kind: 'marketing_email', granted: false, source: 'unsubscribe_page', text: '수신거부 페이지', at: nowIso });
      const supp = await svc.entities.EmailSuppression.filter({ email }, '-created_date', 20);
      if (!supp.some((s: any) => !s.lifted_at)) await svc.entities.EmailSuppression.create({ tenant_id: p.tenant_id, email, reason: 'unsubscribe', prospect_id: p.id });
      await svc.entities.SalesProspect.update(p.id, {
        stage: 'LOST',
        lost_reason: 'unsubscribe',
        outreach: { ...(p.outreach || {}), status: 'UNSUBSCRIBED', consent: { ...(p.outreach?.consent || {}), marketing: false, withdrawn_at: nowIso } },
      });
    }
    const masked = email.replace(/^(.{2}).*(@.*)$/, '$1***$2');
    return Response.json({ ok: true, email: masked });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}