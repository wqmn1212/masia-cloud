import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { requireAdmin, normEmail, optedOutSet, prospectsByEmails } from '../../shared/growth.ts';

// 관리자용: 보내기 전에 이메일마다 기존 영업 대상·연락 횟수·단계·수신거부 여부를 확인 (중복 발송 방지)
export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const auth = await requireAdmin(base44);
    if (auth.res) return auth.res;
    const svc = auth.svc;
    const b = await req.json().catch(() => ({}));
    if (!Array.isArray(b.emails) || !b.emails.length) return Response.json({ error: 'emails 배열이 필요합니다' }, { status: 400 });
    if (b.emails.length > 200) return Response.json({ error: '한 번에 200개까지 확인할 수 있습니다' }, { status: 400 });

    const emails = [...new Set(b.emails.map(normEmail).filter(Boolean))] as string[];
    const prospects = await prospectsByEmails(svc, emails);
    const opted = await optedOutSet(svc, emails, prospects);
    const byEmail = new Map<string, any>();
    for (const p of prospects) if (!byEmail.has(normEmail(p.email))) byEmail.set(normEmail(p.email), p);

    return Response.json({
      results: emails.map((e) => {
        const p = byEmail.get(e);
        return { email: e, exists: !!p, id: p?.id || null, touches: Array.isArray(p?.touches) ? p.touches.length : 0, stage: p?.stage || null, opted_out: opted.has(e) };
      }),
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}