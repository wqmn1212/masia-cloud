import { CHAPTERS, FAQ } from '@/components/userguide/userGuideContent';
import { CHAPTER_DEMOS, GUIDE_BY_PATH, MENU_CHAPTERS } from '@/components/userguide/menuGuideContent';
import { serviceGuideContent } from '@/components/guide/serviceGuideContent';

// 이용 가이드 한 곳: 기능별 사용법 + 메뉴별 사용법 + 업무 순서 + 자주 묻는 질문. 검산: npm run check:guide
let part = null;
export const ALL_CHAPTERS = [...CHAPTERS, ...MENU_CHAPTERS].map((c) => { part = c.part || part; return { demo: CHAPTER_DEMOS[c.id], ...c, group: part }; });
export const chapterOf = (id) => ALL_CHAPTERS.find((c) => c.id === id) || null;
export const chaptersFor = (path) => (GUIDE_BY_PATH[path] || []).map(chapterOf).filter(Boolean);
export const pathsOf = (id) => Object.keys(GUIDE_BY_PATH).filter((p) => GUIDE_BY_PATH[p].includes(id));

/** 주소(?view=, #guide-단계, #ch-사용법) → 보여 줄 화면 */
export function resolveGuide(search, hash) {
  const h = String(hash || '').replace('#', '');
  if (h.startsWith('guide-')) return { view: 'flow', chapter: null };
  const params = new URLSearchParams(search);
  const id = h.startsWith('ch-') ? h.slice(3) : params.get('ch');
  if (id === 'flow') return { view: 'flow', chapter: null };
  if (chapterOf(id)) return { view: 'how', chapter: id };
  const view = params.get('view');
  return { view: ['menu', 'flow', 'how', 'faq'].includes(view) ? view : 'menu', chapter: null };
}

const norm = (v) => String(v || '').toLowerCase().replace(/[\s·]+/g, '');
/** 업무 순서·사용법·질문을 한 번에 찾는다. 낱말은 모두 맞아야 하고, 제목에 있으면 먼저 */
export function searchGuide(q, lang) {
  const words = String(q || '').trim().split(/\s+/).map(norm).filter(Boolean);
  if (!words.length) return [];
  const i = lang === 'zh' ? 1 : 0;
  const steps = (serviceGuideContent[lang] || serviceGuideContent.ko).steps;
  const rows = [
    ...ALL_CHAPTERS.map((c) => ({ kind: 'how', id: c.id, title: c.title[i], text: c.intro[i], body: [...c.points, ...(c.tips || [])].map((p) => p[i]).join(' ') })),
    ...steps.map((s) => ({ kind: 'flow', id: s.id, title: s.title, text: s.summary, body: [...(s.checks || []), ...(s.sections || []).flatMap((x) => [x.title, ...x.checks])].join(' ') })),
    ...FAQ.map(([question, answer], n) => ({ kind: 'faq', id: String(n), title: question[i], text: answer[i], body: '' })),
  ];
  return rows.map((r) => {
    const title = norm(r.title), all = norm([r.title, r.text, r.body].join(' '));
    return { r, s: words.every((w) => title.includes(w)) ? 2 : words.every((w) => all.includes(w)) ? 1 : 0 };
  }).filter((x) => x.s).sort((a, b) => b.s - a.s).map((x) => x.r);
}
