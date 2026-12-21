import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { requireAdmin, REPLIED_UP } from '../../shared/growth.ts';

// 관리자용 유입·영업 현황: 문의(1·7·30일, 출처별, 최근 20건) · 영업 대상 단계 · 공개 가이드
const DAY = 86400000;
const countBy = (rows: any[], key: string) => {
  const out: Record<string, number> = {};
  for (const r of rows) { const k = r[key] || '(none)'; out[k] = (out[k] || 0) + 1; }
  return out;
};

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const auth = await requireAdmin(base44);
    if (auth.res) return auth.res;
    const svc = auth.svc;
    const now = Date.now();
    const since = (d: number) => new Date(now - d * DAY).toISOString();

    const [leads30, recent, prospects, guides] = await Promise.all([
      svc.entities.ManufacturingLead.filter({ created_date: { $gte: since(30) } }, '-created_date', 2000),
      svc.entities.ManufacturingLead.list('-created_date', 20),
      svc.entities.SalesProspect.list('-updated_date', 5000),
      svc.entities.GuideArticle.filter({ status: 'published' }, '-published_at', 1000),
    ]);

    const within = (r: any, d: number) => new Date(r.created_date).getTime() >= now - d * DAY;
    const leads = {
      last_1d: leads30.filter((r: any) => within(r, 1)).length,
      last_7d: leads30.filter((r: any) => within(r, 7)).length,
      last_30d: leads30.length,
      by_source_30d: countBy(leads30, 'source'),
      by_utm_source_30d: countBy(leads30, 'utm_source'),
      by_utm_campaign_30d: countBy(leads30, 'utm_campaign'),
      recent: recent.map((r: any) => ({
        company: r.company, inquiry_type: r.inquiry_type, interest: r.interest, source: r.source,
        utm_source: r.utm_source, utm_campaign: r.utm_campaign, status: r.status, submitted_at: r.submitted_at || r.created_date,
      })),
    };

    const sales = {
      by_stage: countBy(prospects, 'stage'),
      solene_outreach: prospects.filter((p: any) => p.source === 'solene_outreach').length,
      replied_last_7d: prospects.filter((p: any) => REPLIED_UP.includes(p.stage) && new Date(p.updated_date).getTime() >= now - 7 * DAY).length,
      total_loaded: prospects.length,
    };

    return Response.json({
      generated_at: new Date(now).toISOString(),
      leads,
      sales,
      guides: { published: guides.length, recent_slugs: guides.slice(0, 10).map((g: any) => g.slug) },
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}