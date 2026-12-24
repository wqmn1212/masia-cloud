import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { FROM_NAME } from './notify.ts';
import { emailLayout, textToHtml } from './emailLayout.ts';

// 서버 함수의 예상하지 못한 오류 응답. 우리가 일부러 던진 한국어·중국어 안내 문구는 그대로 보여 주고,
// 라이브러리·플랫폼 내부 오류 문구(경로·쿼리·스택이 섞일 수 있음)는 로그에만 남기고 일반 문구로 바꾼다.
// req 를 넘기면 내부 오류(일반 문구로 바꾼 것)를 ServerErrorLog 에 남기고, 급하면 master 에게 바로 메일을 보낸다.
const FRIENDLY = /[가-힣一-鿿]/;
const AUTH_ERROR = /authentication required|not authenticated|unauthori[sz]ed|invalid token|jwt (expired|malformed)/i;
// 요청이 잘못됐거나(잘못된 JSON 등) 없는 기록·권한 없음처럼 서버 고장이 아닌 것은 기록·메일하지 않는다
const CLIENT_ERROR: [RegExp, number][] = [
  [/unexpected (token|end of json)|is not valid json|json\.parse|bad control character/i, 400],
  [/\bnot found\b|does not exist|no such (entity|record)/i, 404],
  [/permission denied|forbidden|not allowed to/i, 403],
];
export function clientErrorStatus(message: string): number | null {
  for (const [re, status] of CLIENT_ERROR) if (re.test(message)) return status;
  return null;
}
const GENERIC = '처리 중 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요';

// 돈·계약·고객 화면에 닿는 함수는 한 번만 나도 바로 알린다. 나머지는 1시간에 BURST 번 이상일 때
export const URGENT_FNS = new Set([
  // 견적·결제·계약
  'parseQuotationFile', 'parseQuotationExcel', 'quoteApproval', 'quotationHistory', 'assistantCreateQuotation', 'importFactoryQuote',
  'checkPaymentDue', 'manageSignatureRequest', 'sendSignatureRequest', 'signatureAction', 'getSignatureRequest', 'verifySignedDocument', 'factorySignature',
  // 고객 화면
  'getClientCardDetail', 'listClientCards', 'listClientQuotations', 'getClientContracts', 'clientCardAction', 'clientRequest',
  // 공개 페이지·문의
  'submitInquiry', 'submitClientInquiry', 'inquiryIntake', 'leadMagnet', 'sketchTrial', 'submitFactoryRequest', 'getFactoryRequest',
  // 계정
  'claimInvitation', 'masterAdminControl', 'toggleUserActive',
]);
export const BURST = 5;
const ALERT_GAP_MS = 6 * 3600_000;

export function fnNameOf(req?: Request) {
  try { return new URL(req!.url).pathname.split('/').filter(Boolean).pop() || 'unknown'; } catch { return 'unknown'; }
}

/** 즉시 알림 여부: 같은 함수로 최근 6시간 안에 알림을 보냈으면 다시 보내지 않는다 */
export function shouldAlert(fn: string, recent: { at: string; alerted?: boolean }[], nowMs: number) {
  if (recent.some((r) => r.alerted && nowMs - Date.parse(r.at) < ALERT_GAP_MS)) return false;
  if (URGENT_FNS.has(fn)) return true;
  return recent.filter((r) => nowMs - Date.parse(r.at) < 3600_000).length + 1 >= BURST;
}

const kstDay = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

async function record(req: Request, message: string, status: number) {
  const svc = createClientFromRequest(req).asServiceRole;
  const fn = fnNameOf(req);
  const now = Date.now();
  const recent = await svc.entities.ServerErrorLog.filter({ fn, at: { $gte: new Date(now - ALERT_GAP_MS).toISOString() } }, '-at', 50).catch(() => []);
  const alert = shouldAlert(fn, recent, now);
  await svc.entities.ServerErrorLog.create({ fn, message: message.slice(0, 500), status, day: kstDay(now), at: new Date(now).toISOString(), alerted: alert });
  if (!alert) return;
  // 알림은 사용 중인 master 계정에만 (팀 관리자·직원·고객에게는 보내지 않는다)
  const masters = (await svc.entities.User.filter({ account_tier: 'master', is_active: { $ne: false } }).catch(() => [])).filter((u: any) => u.account_tier === 'master' && u.email);
  const count = recent.filter((r) => now - Date.parse(r.at) < 3600_000).length + 1;
  for (const m of masters) {
    if (!m.email) continue;
    await svc.integrations.Core.SendEmail({
      to: m.email, from_name: FROM_NAME,
      subject: `[AEGIS 오류] ${fn} — 최근 1시간 ${count}건`,
      body: emailLayout({ kind: 'system', eyebrow: '서버 오류', title: `${fn} 오류`, body: textToHtml(`서버 함수 ${fn} 에서 예상하지 못한 오류가 났습니다.\n\n최근 1시간: ${count}건\n오류: ${message.slice(0, 300)}\n\n관리자 화면 > 시스템 상태에서 기록을 볼 수 있습니다. 같은 함수는 6시간 동안 다시 알리지 않습니다.`) }),
    }).catch(() => {});
  }
}

export async function serverError(error: unknown, req?: Request, status = 500) {
  const message = String((error as any)?.message ?? error ?? '');
  // 로그인하지 않은 호출이 auth.me() 에서 걸린 것은 고장이 아니다 → 401, 기록·알림 없음
  if (AUTH_ERROR.test(message)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const clientStatus = clientErrorStatus(message);
  if (clientStatus) return Response.json({ error: clientStatus === 404 ? '찾을 수 없습니다' : clientStatus === 403 ? '권한이 없습니다' : '요청 형식이 올바르지 않습니다' }, { status: clientStatus });
  console.error('[server-error]', message, (error as any)?.stack || '');
  const friendly = FRIENDLY.test(message);
  if (req && !friendly) {
    // 기록이 늦거나 실패해도 응답은 3초 안에 돌려준다
    await Promise.race([record(req, message, status).catch((e) => console.error('[server-error-log]', e?.message)), new Promise((r) => setTimeout(r, 3000))]);
  }
  return Response.json({ error: friendly ? message : GENERIC }, { status });
}
