import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { requireAdmin } from '../../shared/growth.ts';
import { adminAudit } from '../../shared/adminAudit.ts';
import { ENGINES, NOTIFY_ACTION, alreadySent, deployedPages, pageLine, resultText, sendIndexNow, type Engine } from '../../shared/indexNow.ts';

// 관리자용 (마케팅 → 검색 알림): 배포된 공개 주소 가운데 아직 알리지 않았거나 바뀐 것을 네이버·빙에 알린다.
// 입력 {} 는 보낼 주소만 보여 준다. { send: true } 는 새 주소만, { send: true, all: true } 는 전체를 다시 보낸다.
// 공개했어도 배포 전인 글은 아직 열리지 않는 주소라서 보내지 않고 waiting 으로 돌려준다.
export default async function (req: Request) {
  try {
    const auth = await requireAdmin(createClientFromRequest(req));
    if (auth.res) return auth.res;
    const { svc, user } = auth;
    const b = await req.json().catch(() => ({}));
    const [pages, guides, logs] = await Promise.all([
      deployedPages(),
      svc.entities.GuideArticle.filter({ status: 'published' }, '-published_at', 1000, 0, ['slug', 'title']),
      svc.entities.AdminAuditLog.filter({ action: NOTIFY_ACTION }, '-at', 100),
    ]);
    if (!pages.length) return Response.json({ error: '배포된 페이지 목록을 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요' }, { status: 502 });

    const live = new Set(pages.map((p) => p.path));
    const names = Object.keys(ENGINES) as Engine[];
    const at = new Date().toISOString();
    const engines = Object.fromEntries(await Promise.all(names.map(async (engine) => {
      const sent = alreadySent(logs, engine);
      let due = pages.filter((p) => (b?.send === true && b?.all === true) || !sent.has(pageLine(p)));
      const prev = logs.find((l: any) => l.data?.[engine]);
      let last = prev ? { at: prev.at, ok: prev.data[engine].ok, status: prev.data[engine].status, count: prev.data[engine].count } : null;
      let record = null;
      if (b?.send === true && due.length) {
        const r = await sendIndexNow(engine, due.map((p) => p.url));
        last = { at, ...r, count: due.length };
        record = { ...r, count: due.length, pages: r.ok ? due.map(pageLine) : [] };
        if (r.ok) due = [];
      }
      return [engine, { due: due.map((p) => p.path), last: last && { ...last, text: resultText(last.status) }, record }];
    })));

    const records = Object.fromEntries(names.filter((e) => engines[e].record).map((e) => [e, engines[e].record]));
    if (Object.keys(records).length) {
      const line = (e: string, label: string) => records[e] && `${label} ${records[e].count}개 ${records[e].ok ? '전달' : `실패(${records[e].status})`}`;
      await adminAudit(svc, user, { action: NOTIFY_ACTION, summary: `검색 알림: ${[line('naver', '네이버'), line('bing', '빙')].filter(Boolean).join(', ')}`, data: records });
    }
    for (const e of names) delete engines[e].record;
    return Response.json({
      total: pages.length,
      engines,
      waiting: guides.filter((g: any) => !live.has(`/read/${g.slug}.html`)).map((g: any) => ({ slug: g.slug, title: g.title })),
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
