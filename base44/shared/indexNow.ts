import { appUrl } from './emailLayout.ts';

// IndexNow: 새로 올리거나 바뀐 공개 주소를 네이버와 빙에 알린다. 구글은 이 방식을 쓰지 않는다.
// 키는 비밀이 아니다. 사이트 주인임을 보이려고 public/<키>.txt 로 공개해 둔다.
export const INDEXNOW_KEY = '9852f7bdb8bddc06ae12aab355929f0d';
const ENGINES = { naver: 'https://searchadvisor.naver.com/indexnow', bing: 'https://www.bing.com/indexnow' };
const STATIC = ['/', '/about', '/pricing', '/portfolio', '/cloud', '/tools/step-viewer.html'];

// 네이버는 본문이 든 /read/<slug>.html, 빙은 /guides/<slug> 를 쓴다 (scripts/guide-pages.mjs)
export function indexNowUrls(slugs: string[], withPages = false) {
  const pages = withPages ? STATIC.map((p) => appUrl(p)) : [];
  return {
    naver: [...pages, ...(withPages ? [appUrl('/read/index.html')] : []), ...slugs.map((s) => appUrl(`/read/${s}.html`))],
    bing: [...pages, ...(withPages ? [appUrl('/guides')] : []), ...slugs.map((s) => appUrl(`/guides/${s}`))],
  };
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
