import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { requireAdmin, appUrl } from '../../shared/growth.ts';
import { sendIndexNow } from '../../shared/indexNow.ts';
import { buildGuideRecord } from '../../shared/guidePublish.ts';

// 관리자용: 제조 가이드 글을 바로 공개한다. slug 가 이미 있으면 409
export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const auth = await requireAdmin(base44);
    if (auth.res) return auth.res;
    const svc = auth.svc;
    const b = await req.json().catch(() => ({}));

    const built = buildGuideRecord(b);
    if (built.error) return Response.json({ error: built.error }, { status: 400 });
    const slug = built.data.slug;

    const dup = await svc.entities.GuideArticle.filter({ slug }, '-created_date', 1);
    if (dup.length) return Response.json({ error: '같은 slug 의 글이 이미 있습니다', slug }, { status: 409 });

    const rec = await svc.entities.GuideArticle.create(built.data);
    // 빙에는 화면 주소를 바로 알린다. 본문이 든 /read/ 페이지는 다음 배포 때 생기므로 submitIndexNow 로 알린다. 실패해도 글은 그대로 공개된다.
    await sendIndexNow('bing', [appUrl(`/guides/${slug}`)]);
    return Response.json({ id: rec.id, slug, url: appUrl(`/guides/${slug}`) });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}