import { appUrl } from './emailLayout.ts';

// IndexNow: 새로 올리거나 바뀐 공개 주소를 네이버와 빙에 알린다. 구글은 이 방식을 쓰지 않는다.
// 키는 비밀이 아니다. 사이트 주인임을 보이려고 public/<키>.txt 로 공개해 둔다.
export const INDEXNOW_KEY = '9852f7bdb8bddc06ae12aab355929f0d';
const ENGINES = { naver: 'https://searchadvisor.naver.com/indexnow', bing: 'https://www.bing.com/indexnow' };
const STATIC = ['/', '/about', '/pricing', '/portfolio', '/cloud', '/tools/step-viewer.html', '/quote-check.html'];

// 네이버와 빙은 본문이 든 /read/<slug>.html 을 쓴다 (scripts/guide-pages.mjs). 이 주소는 배포할 때 생긴다
export function indexNowUrls(slugs: string[], withPages = false) {
  const urls = [...(withPages ? [...STATIC.map((p) => appUrl(p)), appUrl('/read/index.html')] : []), ...slugs.map((s) => appUrl(`/read/${s}.html`))];
  return { naver: urls, bing: urls };
}

export async function sendIndexNow(engine: 'naver' | 'bing', urlList: string[]) {
  try {
    const res = await fetch(ENGINES[engine], {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(appUrl('/')).host, key: INDEXNOW_KEY, keyLocation: appUrl(`/${INDEXNOW_KEY}.txt`), urlList }),
      signal: AbortSignal.timeout(15000),
    });
    return { ok: res.ok, status: res.status, count: urlList.length };
  } catch (error) {
    return { ok: false, status: 0, count: urlList.length, error: (error as Error).message };
  }
}
