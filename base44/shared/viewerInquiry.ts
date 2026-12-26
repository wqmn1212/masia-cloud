// 로그인 없이 보내는 문의(도면 뷰어 /tools/step-viewer.html, 견적 검증 /quote-check.html, 서비스 소개 /services/*.html) 규칙. 화면 쪽 사본: src/lib/stepViewer.js (검산이 비교)
export const VIEWER_SOURCE = 'step_viewer';
export const QUOTE_SOURCE = 'quote_check';
export const SERVICE_SOURCE = 'service_page';
// 서비스 페이지 이름. 화면의 글(src/lib/serviceList.js)과 같아야 한다 (check:service-pages 가 비교)
export const SERVICE_NAMES: Record<string, string> = {
  'china-oem': '중국 OEM 제조 대행',
  'injection-mold': '중국 금형·사출 제작',
  'electronics-odm': '소형가전·전자제품 개발',
  'factory-inspection': '중국 공장 실사·검수 대행',
  'cnc-sheet-metal': '중국 CNC·판금 부품 제작',
};
export const VIEWER_RETENTION_MONTHS = 24;
export const VIEWER_PER_IP_DAY = 5;
export const VIEWER_PER_DAY = 100;
export const VIEWER_CONSENT = '[필수] 개인정보 수집·이용 동의 — (주)이지스는 제조 문의 상담과 견적 안내를 위해 회사명, 이름, 전화번호, 이메일, 문의 내용과 첨부한 도면을 수집하며, 문의한 날부터 2년 동안 보관한 뒤 파기합니다 (동의를 철회하면 바로 파기). 거래로 이어진 문의는 계약과 법령에 따라 보관합니다. 동의를 거부할 수 있으나, 거부하면 문의를 접수할 수 없습니다.';
export const QUOTE_CONSENT = '[필수] 개인정보 수집·이용 동의 — (주)이지스는 견적 검증 상담과 진행을 위해 회사명, 이름, 전화번호, 이메일, 신청 내용과 첨부한 견적서·도면을 수집하며, 신청한 날부터 2년 동안 보관한 뒤 파기합니다 (동의를 철회하면 바로 파기). 거래로 이어진 신청은 계약과 법령에 따라 보관합니다. 동의를 거부할 수 있으나, 거부하면 신청을 접수할 수 없습니다.';

const DAY = 24 * 3600 * 1000;
const clip = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\r\n\t]+/g, ' ').trim().slice(0, max) : '');

/** 이 양식들에만 더 보는 조건. 문제가 있으면 { error, code }. 수량은 도면 뷰어에서만 필수다 */
export function checkViewerInquiry(body: any) {
  if (clip(body?.website, 10)) return { error: '자동 입력으로 보여 접수하지 않았습니다', code: 'bot' }; // 사람 눈에 안 보이는 칸
  if (body?.form !== QUOTE_SOURCE && body?.form !== SERVICE_SOURCE && !clip(body?.quantity, 200)) return { error: '예상 수량을 적어 주세요', code: 'quantity' };
  if (body?.privacy !== true) return { error: '개인정보 수집·이용에 동의해야 문의를 보낼 수 있습니다', code: 'privacy' };
  return null;
}

/** 최근 뷰어 문의로 하루 접수 제한을 본다 */
export function viewerLimited(recent: any[], ipHash: string, nowMs = Date.now()) {
  const day = (recent || []).filter((r) => nowMs - new Date(r.created_date).getTime() < DAY);
  if (day.length >= VIEWER_PER_DAY) return true;
  return !!ipHash && day.filter((r) => r.viewer_inquiry?.ip_hash === ipHash).length >= VIEWER_PER_IP_DAY;
}

/** 뷰어가 읽은 도면 값 → 문의 내용 뒤에 붙일 글 */
export function drawingText(input: any, omitted: any) {
  const rows = (Array.isArray(input) ? input : []).slice(0, 5).map((d) => {
    const name = clip(d?.name, 150);
    if (!name) return '';
    const facts = [
      ['크기', clip(d.size, 60)], ['부품', clip(d.parts, 6) && `${clip(d.parts, 6)}개`], ['부피', clip(d.volume, 40)],
      ['고른 재질', clip(d.material, 30)], ['예상 무게', clip(d.weight, 30)],
    ].filter(([, v]) => v).map(([k, v]) => `${k} ${v}`);
    return `- ${name}${facts.length ? `: ${facts.join(' / ')}` : ''}`;
  }).filter(Boolean);
  const big = (Array.isArray(omitted) ? omitted : []).slice(0, 5).map((n) => clip(n, 150)).filter(Boolean);
  return [
    ...(rows.length ? ['[도면 뷰어가 읽은 값 · 참고용]', ...rows] : []),
    ...(big.length ? ['[붙이지 못한 파일 · 고객에게 따로 요청]', ...big.map((n) => `- ${n}`)] : []),
  ].join('\n');
}

export function retentionUntil(nowMs = Date.now()) {
  const d = new Date(nowMs);
  d.setUTCMonth(d.getUTCMonth() + VIEWER_RETENTION_MONTHS);
  return d.toISOString();
}

export async function viewerIpHash(ip: string) {
  if (!ip) return '';
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`step-viewer:${ip}`));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
