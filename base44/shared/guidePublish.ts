import { clip, GUIDE_CATEGORIES } from './growth.ts';

// 제조 가이드 공개 글 한 편을 검사하고 저장할 필드로 만든다 (publishGuideArticle · publishReviewedGuides 공통)
export function buildGuideRecord(b: any): { error?: string; data?: any } {
  const slug = clip(b?.slug, 120).toLowerCase();
  const title = clip(b?.title, 200);
  const body = String(b?.body_markdown ?? '').trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return { error: 'slug 는 소문자·숫자·하이픈만 쓸 수 있습니다' };
  if (!title || !body) return { error: 'title 과 body_markdown 이 필요합니다' };
  if (body.length > 100000) return { error: '본문이 너무 깁니다 (100,000자 이하)' };
  if (b.category && !GUIDE_CATEGORIES.includes(b.category)) return { error: `category 는 ${GUIDE_CATEGORIES.join(', ')} 중 하나` };
  const keywords = Array.isArray(b.keywords) ? b.keywords.map((k: unknown) => clip(k, 60)).filter(Boolean).slice(0, 20) : [];
  return {
    data: {
      slug, title, body_markdown: body, keywords,
      meta_description: clip(b.meta_description, 300),
      category: b.category || undefined,
      cta_text: clip(b.cta_text, 80),
      status: 'published',
      published_at: new Date().toISOString(),
      author: 'AEGIS',
    },
  };
}