// 서비스 소개 페이지의 이름과 주소. 첫 화면 파일이 커지지 않게 긴 글(serviceContent.js)과 나눠 둔다.
export const SERVICE_LIST = [
  { slug: 'china-oem', name: '중국 OEM 제조 대행' },
  { slug: 'injection-mold', name: '중국 금형·사출 제작' },
  { slug: 'electronics-odm', name: '소형가전·전자제품 개발' },
  { slug: 'factory-inspection', name: '중국 공장 실사·검수 대행' },
  { slug: 'cnc-sheet-metal', name: '중국 CNC·판금 부품 제작' },
];

export const servicePath = (slug) => `/services/${slug}.html`;
export const serviceUrl = (slug) => `https://aegistrade.biz${servicePath(slug)}`;
const find = (slug) => SERVICE_LIST.find((s) => s.slug === slug);

/** 주소가 서비스 페이지면 그 이름표를 준다 (/services/china-oem.html · /services/china-oem) */
export const serviceSlugFromPath = (pathname) => find((String(pathname).match(/^\/services\/([a-z0-9-]+?)(?:\.html)?\/?$/) || [])[1])?.slug || '';

/** 가이드 글에서 연결할 서비스. 글 주소에 든 낱말을 먼저 보고, 없으면 분류로 고른다 */
export function serviceForGuide(g) {
  const slug = String(g?.slug || '');
  if (/cnc|sheet-metal/.test(slug)) return find('cnc-sheet-metal');
  if (/mold|injection|plastic|material-selection/.test(slug)) return find('injection-mold');
  if (/appliance|electronic|pcb|battery|adapter|beauty-device/.test(slug) || g?.category === 'KC인증') return find('electronics-odm');
  return find({ '금형·사출': 'injection-mold', 'QC·불량': 'factory-inspection' }[g?.category] || 'china-oem');
}
