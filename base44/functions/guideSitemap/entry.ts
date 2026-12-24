import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { appUrl, hqTenantId } from '../../shared/growth.ts';

// 공개 사이트맵 (XML): 공개 페이지 + 공개 포트폴리오 + 공개된 제조 가이드
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const STATIC = ['/', '/about', '/portfolio', '/pricing', '/cloud', '/guides', '/tools/step-viewer.html', '/quote-check.html',
  '/services/china-oem.html', '/services/injection-mold.html', '/services/electronics-odm.html', '/services/factory-inspection.html', '/services/cnc-sheet-metal.html'];

export default async function (req: Request) {
  try {
    const svc = createClientFromRequest(req).asServiceRole;
    const tenant = await hqTenantId(svc);
    const [guides, portfolio] = await Promise.all([
      svc.entities.GuideArticle.filter({ status: 'published' }, '-published_at', 1000),
      tenant ? svc.entities.PortfolioItem.filter({ tenant_id: tenant }, 'sort_order', 500) : [],
    ]);
    const urls = [
      ...STATIC.map((p) => ({ loc: appUrl(p) })),
      ...portfolio.filter((p: any) => p.is_published === true && p.slug).map((p: any) => ({ loc: appUrl(`/portfolio/${encodeURIComponent(p.slug)}`), lastmod: p.updated_date })),
      ...guides.filter((g: any) => g.slug).map((g: any) => ({ loc: appUrl(`/guides/${encodeURIComponent(g.slug)}`), lastmod: g.updated_date || g.published_at })),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u: any) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${String(u.lastmod).slice(0, 10)}</lastmod>` : ''}</url>`)
      .join('\n')}\n</urlset>\n`;
    return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}