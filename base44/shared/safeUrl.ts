// 사용자가 준 파일 URL 을 서버에서 받기 전 검사 (SSRF 방지).
// 앱이 올린 파일(플랫폼 저장소) 주소만 받는다 — 외부 호스트는 DNS 를 바꿔치기(리바인딩)해 내부망을 노릴 수 있어 아예 막는다.
// 리다이렉트도 한 단계씩 같은 규칙으로 다시 검사한다.
const ALLOWED_HOSTS = ['base44.app', 'base44.com'];
const BLOCKED = '허용되지 않은 파일 URL입니다';

const allowedHost = (hostname: string) => ALLOWED_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`));

export async function assertPublicHttpUrl(fileUrl: string) {
  let url: URL;
  try {
    url = new URL(fileUrl);
  } catch {
    throw new Error('올바르지 않은 파일 URL입니다');
  }
  if (url.protocol !== 'https:') throw new Error('https 파일 URL만 허용됩니다');
  if (url.username || url.password || url.port) throw new Error(BLOCKED);
  if (!allowedHost(url.hostname.toLowerCase())) throw new Error('앱에 올린 파일만 읽을 수 있습니다');
  return url;
}

// 검사한 주소만 받는다 (리다이렉트는 최대 3번, 매번 다시 검사)
export async function safeFetch(fileUrl: string): Promise<Response> {
  let current = fileUrl;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicHttpUrl(current);
    const res = await fetch(current, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get('location');
      if (!next) return res;
      current = new URL(next, current).toString();
      continue;
    }
    return res;
  }
  throw new Error(BLOCKED);
}