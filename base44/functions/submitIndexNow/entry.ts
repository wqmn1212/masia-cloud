import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { requireAdmin } from '../../shared/growth.ts';
import { indexNowUrls, sendIndexNow } from '../../shared/indexNow.ts';

// 관리자용: 공개 페이지와 공개 가이드 주소를 네이버·빙에 알린다. 입력 { send: true } 가 없으면 보낼 주소만 보여 준다.
// 본문이 든 /read/ 페이지는 배포할 때 만들어지므로, 새 글을 올린 뒤에는 배포하고 나서 실행한다.
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default async function (req: Request) {
  try {
    const auth = await requireAdmin(createClientFromRequest(req));
    if (auth.res) return auth.res;
    const b = await req.json().catch(() => ({}));
    const guides = await auth.svc.entities.GuideArticle.filter({ status: 'published' }, '-published_at', 1000, 0, ['slug']);
    const urls = indexNowUrls(guides.map((g: any) => g.slug).filter((s: string) => SLUG_RE.test(s || '')), true);
    if (b?.send !== true) return Response.json({ sent: false, urls });
    const [naver, bing] = await Promise.all([sendIndexNow('naver', urls.naver), sendIndexNow('bing', urls.bing)]);
    return Response.json({ sent: true, naver, bing });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
