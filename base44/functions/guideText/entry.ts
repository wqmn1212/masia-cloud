import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { appUrl } from '../../shared/growth.ts';

// 공개 읽기용 제조 가이드 텍스트 (검색·AI 수집기용). 공개(published) 글의 공개 필드만 마크다운 텍스트로 돌려준다.
// GET /functions/guideText            → 공개 글 전체 목록
// GET /functions/guideText?slug=<slug> → 해당 글 본문 + 관련 글 3개
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FIELDS = ['slug', 'title', 'meta_description', 'category', 'keywords', 'body_markdown', 'published_at', 'updated_date'];
const ABOUT = 'AEGIS Trade: 한국 본사와 중국 동관 지사가 함께 제품 개발, 시제품, 금형·양산, QC를 지원합니다.';

const day = (s?: string) => (s ? String(s).slice(0, 10) : '');
const pageUrl = (slug: string) => appUrl(`/guides/${slug}`);
const textUrl = (slug?: string) => appUrl(`/functions/guideText${slug ? `?slug=${slug}` : ''}`);
const oneLine = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();

function text(body: string, status = 200) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': status === 200 ? 'public, max-age=600' : 'public, max-age=60',
    },
  });
}

// 같은 분류 +2, 겹치는 키워드 하나당 +3, 동점이면 최신 글
function related(all: any[], g: any) {
  const kw = new Set((g.keywords || []).map((k: string) => k.trim()));
  return all
    .filter((x) => x.slug !== g.slug)
    .map((x) => ({ x, s: (x.category && x.category === g.category ? 2 : 0) + 3 * (x.keywords || []).filter((k: string) => kw.has(k.trim())).length }))
    .sort((a, b) => b.s - a.s || String(b.x.published_at).localeCompare(String(a.x.published_at)))
    .slice(0, 3)
    .map((r) => r.x);
}

export default async function (req: Request) {
  try {
    if (!['GET', 'HEAD', 'POST'].includes(req.method)) return text('허용되지 않은 요청입니다.\n', 405);
    const url = new URL(req.url);
    let raw = url.searchParams.get('slug');
    if (raw === null && req.method === 'POST') raw = (await req.json().catch(() => ({})))?.slug ?? null;
    const slug = raw === null ? '' : String(raw).trim();
    if (raw !== null && (slug.length > 120 || !SLUG_RE.test(slug))) return text('글을 찾을 수 없습니다.\n', 404);

    const svc = createClientFromRequest(req).asServiceRole;
    const all = await svc.entities.GuideArticle.filter({ status: 'published' }, '-published_at', 1000, 0, FIELDS);
    const pub = all.filter((g: any) => g.slug && SLUG_RE.test(g.slug));

    if (!slug) {
      const lines = [
        '# AEGIS 제조 가이드 (공개 글 목록)', '',
        `- 목록 페이지: ${appUrl('/guides')}`, `- 공개 글 수: ${pub.length}`, `- ${ABOUT}`, '',
        ...pub.map((g: any) => `- [${oneLine(g.title)}](${pageUrl(g.slug)}) · ${day(g.published_at)}${g.category ? ` · ${g.category}` : ''} · 텍스트: ${textUrl(g.slug)}`),
        '',
      ];
      return text(lines.join('\n'));
    }

    const g = pub.find((x: any) => x.slug === slug);
    if (!g) return text('글을 찾을 수 없습니다.\n', 404);
    const lines = [
      `# ${oneLine(g.title)}`, '',
      `- 발행일: ${day(g.published_at)}`,
      ...(g.updated_date && day(g.updated_date) !== day(g.published_at) ? [`- 수정일: ${day(g.updated_date)}`] : []),
      ...(g.category ? [`- 분류: ${g.category}`] : []),
      `- 원문(canonical): ${pageUrl(g.slug)}`,
      `- 발행처: AEGIS Trade`,
      ...(g.keywords?.length ? [`- 키워드: ${g.keywords.map(oneLine).join(', ')}`] : []),
      '',
      ...(g.meta_description ? [`> ${oneLine(g.meta_description)}`, ''] : []),
      String(g.body_markdown || '').trim(), '',
      '## 관련 가이드', '',
      ...related(pub, g).map((r: any) => `- [${oneLine(r.title)}](${pageUrl(r.slug)}) · 텍스트: ${textUrl(r.slug)}`),
      '',
      '## AEGIS 소개', '', ABOUT,
      `회사 소개: ${appUrl('/about')} · 공개 포트폴리오: ${appUrl('/portfolio')} · 제조 문의: ${appUrl('/')}#contact`,
      `전체 가이드 목록(텍스트): ${textUrl()}`, '',
    ];
    return text(lines.join('\n'));
  } catch (error) {
    return text(`일시적인 오류입니다.\n`, 500);
  }
}