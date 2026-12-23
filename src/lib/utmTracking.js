// 최초 유입(first-touch) UTM 과 첫 랜딩 경로를 세션에 보관한다.
// 저장소가 막혀 있거나 값이 깨져 있어도 앱이 멈추지 않도록 모두 무시한다.
import { brochurePath } from './brochurePath.js';

const KEY = 'aegis_first_touch';
const FIELDS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];

export function captureFirstTouch() {
  try {
    // 유입 도메인: 외부 referrer 의 도메인만 남긴다 (주소·검색어 등은 남기지 않음)
    if (!sessionStorage.getItem('aegis_ref_domain')) {
      let host = '';
      try { host = document.referrer ? new URL(document.referrer).hostname : ''; } catch { host = ''; }
      sessionStorage.setItem('aegis_ref_domain', host && host !== window.location.hostname ? host.slice(0, 100) : 'direct');
    }
    if (sessionStorage.getItem(KEY)) return;
    // 웹 소개서의 짧은 주소는 거쳐 가기만 한다. 소개서의 문의 버튼이 붙이는 UTM 이 첫 유입으로 남게 비워 둔다
    if (brochurePath(window.location.pathname) && !window.location.search) return;
    const params = new URLSearchParams(window.location.search);
    const data = { landing_path: window.location.pathname };
    FIELDS.forEach((f) => { if (params.get(f)) data[f] = params.get(f); });
    sessionStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // 무시
  }
}

// 사이트 안에서 누른 링크(예: 가이드의 문의 버튼)의 UTM 을 남긴다. 이미 외부 UTM 으로 들어왔으면 그대로 둔다.
export function rememberTouch(utm) {
  try {
    const cur = getFirstTouch();
    if (cur.utm_source) return;
    sessionStorage.setItem(KEY, JSON.stringify({ landing_path: cur.landing_path || window.location.pathname, ...utm }));
  } catch {
    // 무시
  }
}

export function getFirstTouch() {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}