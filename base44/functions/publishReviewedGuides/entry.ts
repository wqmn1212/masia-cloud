import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { requireAdmin } from '../../shared/growth.ts';
import { buildGuideRecord } from '../../shared/guidePublish.ts';

// 관리자용: 검수된 제조 가이드 98편을 고정 원본에서 순서대로 공개한다. 이미 있는 slug 는 덮어쓰지 않고 건너뛴다.
// 입력 { limit: 0~20 } — 0 이면 확인만.
const SOURCE_URL = 'https://base44.app/api/apps/6a6874033cf70133a968c358/files/mp/public/6a6874033cf70133a968c358/94eadb23d385e0bf9fc6ea39a714cb7a_guides100_pending.json';
const SOURCE_SHA256 = '8ff5cb9f24fcdc0dd20af450213eb6aed2cab4dbe63b915aa13339d6c53392e8';
const EXPECTED_COUNT = 98;
const FIRST_SLUG = 'oem-moq-negotiation';
const LAST_SLUG = 'launch-delay-reschedule-customer-notice';

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export default async function (req: Request) {
  const out = { publishedNow: [] as string[], alreadyPublished: 0, totalPublishedInBatch: 0, remaining: 0, lastSlug: null as string | null, error: null as string | null };
  try {
    const base44 = createClientFromRequest(req);
    const auth = await requireAdmin(base44);
    if (auth.res) return auth.res;
    const svc = auth.svc;
    const b = await req.json().catch(() => ({}));
    const limit = Number(b?.limit ?? 0);
    if (!Number.isInteger(limit) || limit < 0 || limit > 20) return Response.json({ ...out, error: 'limit 는 0~20 사이 정수' }, { status: 400 });

    // 고정 원본 확인: SHA256 · 개수 · 고유 slug · 첫/마지막 slug
    const res = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) return Response.json({ ...out, error: `원본을 받지 못했습니다 (${res.status})` }, { status: 502 });
    const bytes = await res.arrayBuffer();
    const sha = hex(await crypto.subtle.digest('SHA-256', bytes));
    if (sha !== SOURCE_SHA256) return Response.json({ ...out, error: `원본 SHA256 불일치 (${sha})` }, { status: 409 });
    const items = JSON.parse(new TextDecoder().decode(bytes));
    const slugs: string[] = Array.isArray(items) ? items.map((x: any) => String(x?.slug ?? '')) : [];
    if (slugs.length !== EXPECTED_COUNT || new Set(slugs).size !== EXPECTED_COUNT) return Response.json({ ...out, error: `원본은 고유 slug ${EXPECTED_COUNT}개여야 합니다 (${slugs.length}개, 고유 ${new Set(slugs).size}개)` }, { status: 409 });
    if (slugs[0] !== FIRST_SLUG || slugs[slugs.length - 1] !== LAST_SLUG) return Response.json({ ...out, error: '원본의 첫/마지막 slug 가 예상과 다릅니다' }, { status: 409 });

    const existing = await svc.entities.GuideArticle.filter({ slug: { $in: slugs } }, '-created_date', 500);
    const bySlug = new Map(existing.map((g: any) => [g.slug, g]));
    const notPublished = existing.filter((g: any) => g.status !== 'published').map((g: any) => g.slug);
    if (notPublished.length) return Response.json({ ...out, error: `같은 slug 의 비공개 글이 있어 멈췄습니다: ${notPublished.join(', ')}` }, { status: 409 });
    out.alreadyPublished = existing.length;

    for (let i = 0; i < items.length && out.publishedNow.length < limit; i++) {
      if (bySlug.has(slugs[i])) continue;
      const built = buildGuideRecord(items[i]);
      if (built.error) { out.error = `${i + 1}번 ${slugs[i]}: ${built.error}`; break; }
      // 다른 실행이 먼저 만들었으면 건너뛴다 (중복 방지)
      const dup = await svc.entities.GuideArticle.filter({ slug: built.data.slug }, '-created_date', 1);
      if (dup.length) { bySlug.set(slugs[i], dup[0]); out.alreadyPublished++; continue; }
      try {
        await svc.entities.GuideArticle.create(built.data);
      } catch (e) {
        out.error = `${i + 1}번 ${slugs[i]}: ${(e as Error).message}`;
        break;
      }
      bySlug.set(slugs[i], built.data);
      out.publishedNow.push(slugs[i]);
      out.lastSlug = slugs[i];
    }

    out.totalPublishedInBatch = slugs.filter((s) => bySlug.has(s)).length;
    out.remaining = EXPECTED_COUNT - out.totalPublishedInBatch;
    return Response.json(out, { status: out.error ? 500 : 200 });
  } catch (error) {
    return Response.json({ ...out, error: (error as Error).message }, { status: 500 });
  }
}