import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { requireAdmin, clip, normEmail, newToken, STAGES, hqTenantId, optedOutSet, prospectsByEmails, optOutUrl } from '../../shared/growth.ts';

// 관리자용: 이메일(소문자) 기준으로 영업 대상을 만들거나 연락 기록을 더한다. 수신거부된 주소는 건드리지 않는다
export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const auth = await requireAdmin(base44);
    if (auth.res) return auth.res;
    const svc = auth.svc;
    const b = await req.json().catch(() => ({}));

    const email = normEmail(b.email);
    if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) return Response.json({ error: '올바른 email 이 필요합니다' }, { status: 400 });
    const stage = b.stage ? String(b.stage).toUpperCase() : '';
    if (stage && !STAGES.includes(stage)) return Response.json({ error: `stage 는 ${STAGES.join(', ')} 중 하나` }, { status: 400 });

    const found = await prospectsByEmails(svc, [email]);
    const existing = found[0] || null;
    const prevTouches = Array.isArray(existing?.touches) ? existing.touches.length : 0;
    const opted = await optedOutSet(svc, [email], found);
    if (opted.has(email)) return Response.json({ opted_out: true, touches: prevTouches, id: existing?.id || null });

    const nowIso = new Date().toISOString();
    const note = clip(b.note, 2000);
    const campaign = clip(b.campaign, 120);
    const touch = { at: nowIso, kind: 'email', note, by: 'solene_outreach', stage: stage || existing?.stage || 'SENT', ...(campaign ? { campaign } : {}) };
    const line = note ? `[${nowIso.slice(0, 10)}] ${note}` : '';

    if (existing) {
      const token = existing.outreach_token || newToken();
      const patch: Record<string, unknown> = {
        touches: [...(existing.touches || []), touch],
        ...(line ? { notes: existing.notes ? `${existing.notes}\n${line}` : line } : {}),
        ...(stage ? { stage } : {}),
        ...(existing.outreach_token ? {} : { outreach_token: token }),
      };
      await svc.entities.SalesProspect.update(existing.id, patch);
      return Response.json({ id: existing.id, created: false, opted_out: false, touches: prevTouches, unsubscribe_url: optOutUrl(token) });
    }

    const company = clip(b.company, 200) || email.split('@')[1];
    const token = newToken();
    const rec = await svc.entities.SalesProspect.create({
      tenant_id: await hqTenantId(svc),
      company, email,
      contact_name: clip(b.contact_name, 100),
      contact_title: clip(b.contact_title, 100),
      website: clip(b.website, 300),
      industry: clip(b.industry, 200),
      product_idea: clip(b.product_idea, 1000),
      source: 'solene_outreach',
      stage: stage || 'SENT',
      touches: [touch],
      notes: line,
      outreach_token: token,
      created_by_name: 'solene_outreach',
    });
    return Response.json({ id: rec.id, created: true, opted_out: false, touches: 0, unsubscribe_url: optOutUrl(token) });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}