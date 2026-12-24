import { appUrl } from './emailLayout.ts';

// IndexNow: 새로 올리거나 바뀐 공개 주소를 네이버와 빙에 알린다. 구글은 이 방식을 쓰지 않는다.
// 키는 비밀이 아니다. 사이트 주인임을 보이려고 public/<키>.txt 로 공개해 둔다.
export const INDEXNOW_KEY = '9852f7bdb8bddc06ae12aab355929f0d';
export const NOTIFY_ACTION = 'search.notify';
export const ENGINES = { naver: 'https://searchadvisor.naver.com/indexnow', bing: 'https://www.bing.com/indexnow' };
export type Engine = keyof typeof ENGINES;
export type Page = { url: string; path: string; lastmod: string };

/** 배포할 때 만들어지는 /sitemap-naver.xml 에서 실제로 열리는 주소만 읽는다 (scripts/guide-pages.mjs). 본문이 든 /read/<slug>.html 이 들어 있다 */
export function readSitemap(xml: string): Page[] {
  return [...String(xml || '').matchAll(/<url><loc>(https:\/\/[^<\s]+)<\/loc>(?:<lastmod>([^<]*)<\/lastmod>)?<\/url>/g)]
    .map((m) => ({ url: m[1], path: new URL(m[1]).pathname, lastmod: m[2] || '-' }));
}

export async function deployedPages(): Promise<Page[]> {
  for (const base of [...new Set([appUrl(''), 'https://aegistrading.base44.app/'])]) {
    try {
      const res = await fetch(new URL('/sitemap-naver.xml', base), { signal: AbortSignal.timeout(10000) });
      const pages = res.ok ? readSitemap(await res.text()) : [];
      if (pages.length) return pages;
    } catch { /* 다음 주소로 */ }
  }
  return [];
}

// 기록에는 '주소 날짜' 한 줄씩 남긴다. 날짜가 바뀌면 다시 알릴 대상이 된다
export const pageLine = (p: Page) => `${p.path} ${p.lastmod}`;

/** 지난 기록에서 그 검색엔진이 이미 받은 주소 */
export function alreadySent(logs: any[], engine: Engine) {
  const out = new Set<string>();
  for (const l of logs) if (l.data?.[engine]?.ok) for (const line of l.data[engine].pages || []) out.add(line);
  return out;
}

export function resultText(status: number) {
  if (status === 200) return '전달했습니다';
  if (status === 202) return '접수됐습니다. 검색엔진이 사이트 주인인지 확인하고 있습니다';
  if (status === 403) return '검색엔진이 사이트 확인 파일을 읽지 못했습니다. 사이트 등록을 마친 뒤 다시 눌러 주세요';
  if (status === 422) return '검색엔진이 이 사이트의 주소가 아니라고 답했습니다';
  if (status === 429) return '너무 자주 보냈습니다. 하루 뒤에 다시 눌러 주세요';
  if (!status) return '검색엔진에 연결하지 못했습니다. 잠시 뒤 다시 눌러 주세요';
  return `검색엔진이 받지 않았습니다 (응답 ${status})`;
}

export async function sendIndexNow(engine: Engine, urlList: string[]) {
  try {
    const site = new URL(urlList[0]);
    const res = await fetch(ENGINES[engine], {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: site.host, key: INDEXNOW_KEY, keyLocation: `${site.origin}/${INDEXNOW_KEY}.txt`, urlList }),
      signal: AbortSignal.timeout(15000),
    });
    return { ok: res.ok, status: res.status };
  } catch (error) {
    console.error('indexNow', engine, (error as Error).message);
    return { ok: false, status: 0 };
  }
}
