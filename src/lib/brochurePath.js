// 웹 소개서의 짧은 주소를 실제 파일(public/brochure/*.html) 주소로 바꾼다. 해당 없으면 null.
// .html 로 끝나는 주소는 받지 않는다 — 파일이 없을 때 같은 주소로 계속 다시 여는 일을 막는다.
export function brochurePath(pathname) {
  const m = /^\/brochure(?:\/(service|company))?\/?$/.exec(pathname);
  return m ? `/brochure/${m[1] || 'service'}.html` : null;
}
