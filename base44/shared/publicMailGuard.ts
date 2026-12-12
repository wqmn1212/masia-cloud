// 공개(비로그인) 양식이 외부 주소로 안내 메일을 보내기 전 한도 검사.
// 같은 주소 한도만으로는 주소를 바꿔 가며 대량 발송(스팸 중계)을 막지 못하므로
// 같은 접속지 하루 한도 + 전체 시간당·하루 한도를 함께 본다. 한도를 넘으면 접수는 받고 메일만 보내지 않는다.
const PER_IP_DAY = 5;
const GLOBAL_HOUR = 30;
const GLOBAL_DAY = 150;

async function hash(s: string) {
  if (!s) return '';
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`aegis-public-mail:${s}`));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// cf-connecting-ip 는 Cloudflare 가 넣는 값이라 위조할 수 없다. X-Forwarded-For 는 보내는 쪽이 아무 값이나 넣을 수 있어 뒤로 미룬다
export function clientIp(req: Request) {
  const h = req.headers;
  if (!h) return '';
  return h.get('cf-connecting-ip') || (h.get('x-forwarded-for') || '').split(',')[0].trim() || h.get('x-real-ip') || '';
}

// 보내도 되면 기록을 남기고 true
export async function allowPublicMail(svc: any, req: Request, kind: string, email: string): Promise<boolean> {
  const db = svc.entities.PublicMailLog;
  const now = Date.now();
  const dayAgo = new Date(now - 24 * 3600 * 1000).toISOString();
  const hourAgo = new Date(now - 3600 * 1000).toISOString();
  const ipHash = await hash(clientIp(req));
  const day = await db.filter({ created_date: { $gte: dayAgo } }, '-created_date', GLOBAL_DAY);
  if (day.length >= GLOBAL_DAY) return false;
  if (day.filter((r: any) => r.created_date >= hourAgo).length >= GLOBAL_HOUR) return false;
  if (ipHash && day.filter((r: any) => r.ip_hash === ipHash).length >= PER_IP_DAY) return false;
  await db.create({ kind, ip_hash: ipHash, email_hash: await hash(String(email || '').toLowerCase()) });
  return true;
}