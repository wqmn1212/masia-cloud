import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { requireAdmin, REPLIED_UP } from '../../shared/growth.ts';

// 마케팅 성과 대시보드 (관리자): 기간 내 문의를 가이드 글별·캠페인(UTM)별로 묶고, 일별 추이와 콜드메일 캠페인 성과를 돌려준다
const DAY = 86400000;
const PERIODS = [7, 30, 90];

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const auth = await requireAdmin(base44);
    if (auth.res) return auth.res;
    const svc = auth.svc;
    const body = await req.json().catch(() => ({}));
    const days = PERIODS.includes(Number(body.days)) ? Number(body.days) : 30;
    const now = Date.now();
    const since = new Date(now - days * DAY).toISOString();

    const [leads, guides, prospects, campaigns] = await Promise.all([
      svc.entities.ManufacturingLead.filter({ created_date: { $gte: since } }, '-created_date', 5000),
      svc.entities.GuideArticle.filter({ status: 'published' }, '-published_at', 1000),
      svc.entities.SalesProspect.filter({ campaign_id: { $exists: true, $ne: '' } }, '-updated_date', 5000),
      svc.entities.OutreachCampaign.list('-created_date', 200),
    ]);

    const isGuide = (l: any) => l.utm_source === 'guide';
    const won = (l: any) => l.status === 'converted';

    // 가이드 글별 (공개 글은 0건이어도 보여 준다)
    const guideMap = new Map<string, any>();
    for (const g of guides) guideMap.set(g.slug, { slug: g.slug, title: g.title, category: g.category, leads: 0, converted: 0 });
    for (const l of leads.filter(isGuide)) {
      const slug = l.utm_campaign || '(알 수 없음)';
      if (!guideMap.has(slug)) guideMap.set(slug, { slug, title: slug, category: '', leads: 0, converted: 0 });
      const row = guideMap.get(slug);
      row.leads += 1;
      if (won(l)) row.converted += 1;
    }
    const by_guide = [...guideMap.values()].sort((a, b) => b.leads - a.leads);

    // 캠페인(UTM)별 — UTM 이 없으면 유입 경로(source)로 묶는다
    const campMap = new Map<string, any>();
    for (const l of leads) {
      const source = l.utm_source || l.source || '직접';
      const campaign = l.utm_campaign || '-';
      const key = `${source}|${l.utm_medium || ''}|${campaign}`;
      if (!campMap.has(key)) campMap.set(key, { source, medium: l.utm_medium || '', campaign, leads: 0, converted: 0 });
      const row = campMap.get(key);
      row.leads += 1;
      if (won(l)) row.converted += 1;
    }
    const by_campaign = [...campMap.values()].sort((a, b) => b.leads - a.leads);

    // 일별 추이 (한국 날짜)
    const kstDate = (t: number) => new Date(t + 9 * 3600000).toISOString().slice(0, 10);
    const daily: any[] = [];
    const idx = new Map<string, any>();
    for (let i = days - 1; i >= 0; i--) {
      const d = kstDate(now - i * DAY);
      const row = { date: d, guide: 0, other: 0 };
      daily.push(row);
      idx.set(d, row);
    }
    for (const l of leads) {
      const row = idx.get(kstDate(new Date(l.created_date).getTime()));
      if (row) row[isGuide(l) ? 'guide' : 'other'] += 1;
    }

    // 콜드메일 캠페인 성과 (전체 누적)
    const names = new Map(campaigns.map((c: any) => [c.id, c.name]));
    const outMap = new Map<string, any>();
    for (const p of prospects) {
      const id = p.campaign_id;
      if (!outMap.has(id)) outMap.set(id, { id, name: names.get(id) || '(삭제된 캠페인)', prospects: 0, sent: 0, replied: 0, won: 0 });
      const row = outMap.get(id);
      row.prospects += 1;
      if (p.stage !== 'TARGET') row.sent += 1;
      if (REPLIED_UP.includes(p.stage)) row.replied += 1;
      if (p.stage === 'WON') row.won += 1;
    }
    const outreach = [...outMap.values()].sort((a, b) => b.prospects - a.prospects);

    return Response.json({
      days,
      totals: {
        leads: leads.length,
        guide_leads: leads.filter(isGuide).length,
        converted: leads.filter(won).length,
        published_guides: guides.length,
      },
      by_guide,
      by_campaign,
      daily,
      outreach,
      truncated: leads.length >= 5000,
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}