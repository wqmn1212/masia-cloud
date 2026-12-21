import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { requireAdmin, clip, GUIDE_CATEGORIES, appUrl } from '../../shared/growth.ts';

// 관리자용: 제조 가이드 글을 바로 공개한다. slug 가 이미 있으면 409
export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const auth = await requireAdmin(base44);
    if (auth.res) return auth.res;
    const svc = auth.svc;
    const b = await req.json().catch(() => ({}));

    const slug = clip(b.slug, 120).toLowerCase();
    const title = clip(b.title, 200);
    const body = String(b.body_markdown ?? '').trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return Response.json({ error: 'slug 는 소문자·숫자·하이픈만 쓸 수 있습니다' }, { status: 400 });
    if (!title || !body) return Response.json({ error: 'title 과 body_markdown 이 필요합니다' }, { status: 400 });
    if (body.length > 100000) return Response.json({ error: '본문이 너무 깁니다 (100,000자 이하)' }, { status: 400 });
    if (b.category && !GUIDE_CATEGORIES.includes(b.category)) return Response.json({ error: `category 는 ${GUIDE_CATEGORIES.join(', ')} 중 하나` }, { status: 400 });

    const dup = await svc.entities.GuideArticle.filter({ slug }, '-created_date', 1);
    if (dup.length) return Response.json({ error: '같은 slug 의 글이 이미 있습니다', slug }, { status: 409 });

    const keywords = Array.isArray(b.keywords) ? b.keywords.map((k: unknown) => clip(k, 60)).filter(Boolean).slice(0, 20) : [];
    const rec = await svc.entities.GuideArticle.create({
      slug, title, body_markdown: body, keywords,
      meta_description: clip(b.meta_description, 300),
      category: b.category || undefined,
      cta_text: clip(b.cta_text, 80),
      status: 'published',
      published_at: new Date().toISOString(),
      author: 'AEGIS',
    });
    return Response.json({ id: rec.id, slug, url: appUrl(`/guides/${slug}`) });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}