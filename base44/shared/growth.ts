// 영업·마케팅 자동화 지원 함수들이 함께 쓰는 규칙 (관리자 확인, 수신거부 여부, 본사 팀)
import { normEmail, activeSuppressed, newToken } from './outreach.ts';
import { appUrl } from './emailLayout.ts';

export { normEmail, newToken, appUrl };

export const STAGES = ['TARGET', 'SENT', 'REPLIED', 'MEETING', 'QUOTE', 'WON', 'LOST'];
export const REPLIED_UP = ['REPLIED', 'MEETING', 'QUOTE', 'WON'];
export const GUIDE_CATEGORIES = ['금형·사출', 'MOQ·견적', 'KC인증', 'QC·불량', '공장선정', '물류·통관'];

export const clip = (s: unknown, n: number) => String(s ?? '').trim().slice(0, n);
export const optOutUrl = (token: string) => appUrl(`/optout?t=${token}`);

/** 관리자만 통과. 아니면 바로 돌려줄 응답을 준다 */
export async function requireAdmin(base44: any) {
  const user = await base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
  if (!user) return { res: Response.json({ error: 'Unauthorized' }, { status: 401 }) };
  if (user.role !== 'admin') return { res: Response.json({ error: 'Forbidden' }, { status: 403 }) };
  return { user, svc: base44.asServiceRole };
}

export async function hqTenantId(svc: any) {
  const rows = await svc.entities.Tenant.filter({ is_hq: true }, 'created_date', 1);
  return rows[0]?.id || '';
}

/** 수신거부된 이메일 (소문자) 집합: 수신거부 목록 · 수신거부 페이지 기록 · 영업 대상의 수신거부 상태 */
export async function optedOutSet(svc: any, emails: string[], prospects: any[] = []) {
  const list = [...new Set(emails.map(normEmail).filter(Boolean))];
  if (!list.length) return new Set<string>();
  const [supp, logs] = await Promise.all([
    svc.entities.EmailSuppression.filter({ email: { $in: list } }, '-created_date', 500),
    svc.entities.ConsentLog.filter({ email: { $in: list }, kind: 'marketing_email', granted: false }, '-created_date', 500),
  ]);
  const out = activeSuppressed(supp);
  for (const l of logs) out.add(normEmail(l.email));
  for (const p of prospects) {
    if (p.outreach?.status === 'UNSUBSCRIBED' || p.lost_reason === 'unsubscribe') out.add(normEmail(p.email));
  }
  return out;
}

/** 이메일로 영업 대상 찾기 (대소문자 섞여 저장된 예전 기록도) */
export async function prospectsByEmails(svc: any, emails: string[]) {
  const raw = [...new Set(emails.flatMap((e) => [String(e || '').trim(), normEmail(e)]).filter(Boolean))];
  if (!raw.length) return [];
  return svc.entities.SalesProspect.filter({ email: { $in: raw } }, '-updated_date', 500);
}