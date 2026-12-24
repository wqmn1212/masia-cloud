// 공장이 계정 없이 서명하는 링크: 토큰(32바이트)과 비밀번호 6자리. 원문은 만들 때 한 번만 직원에게 보여 주고 해시로만 저장한다 (SignatureLink).
// 링크는 공장 이메일로, 비밀번호는 직원이 위챗으로 보낸다 → 메일 하나만 새어서는 계약서를 볼 수 없다.
// 공장 화면·메일에는 고객 연락처·카드 이름·고객에게 파는 가격을 넣지 않는다.
import { sha256Hex, pinHash, newToken, newPin } from './factoryRequest.ts';
import { FROM_NAME } from './notify.ts';
import { emailLayout, p, facts, esc, button, linkFallback, notice } from './emailLayout.ts';

export const signLinkPath = (token: string) => `/s/${token}`;
export const signLinkUrl = (token: string) => `${(Deno.env.get('APP_BASE_URL') || 'https://aegistrade.biz').replace(/\/$/, '')}${signLinkPath(token)}`;
const FOOT = '本邮件由艾吉斯云（AEGIS Cloud）自动发送，请勿直接回复。如有疑问，请联系艾吉斯负责人。';
const kstDay = (iso: string) => new Date(Date.parse(iso) + 9 * 3600000).toISOString().slice(0, 10);

/** 링크를 새로 만든다. 같은 서명자의 앞 링크는 새 값으로 바뀌어 더 이상 열리지 않는다 */
export async function issueSignLink(svc: any, request: any, signer: any, by = '') {
  const token = newToken(), pin = newPin();
  const fields = { tenant_id: request.tenant_id, request_id: request.id, signer_id: signer.user_id, token_hash: await sha256Hex(token), pin_hash: await pinHash(token, pin), failed_pin_count: 0, locked_until: '', issued_by_name: by };
  const [old] = await svc.entities.SignatureLink.filter({ request_id: request.id, signer_id: signer.user_id }, '-created_date', 1);
  if (old) await svc.entities.SignatureLink.update(old.id, fields);
  else await svc.entities.SignatureLink.create(fields);
  return { token, pin, url: signLinkUrl(token) };
}

const send = (svc: any, to: string, subject: string, html: string) => svc.integrations.Core.SendEmail({ to, from_name: FROM_NAME, subject, body: html });
const docFacts = (r: any, due = true): [string, string][] => [['文件', esc(r.document_title)], ['文件编号', esc(r.document_no)], ...(due ? [['签署期限', kstDay(r.due_at)] as [string, string]] : [])];

export const mailFactoryLink = (svc: any, r: any, signer: any, url: string) => send(svc, signer.email, `[AEGIS] 请签署合同：${r.document_title}`, emailLayout({
  lang: 'zh', kind: '电子签名', eyebrow: '签署邀请', title: '请查看并签署合同', preheader: r.document_title, footNote: FOOT,
  body: p(`${esc(signer.name)}，您好。艾吉斯邀请您以电子方式签署以下合同。请打开链接，输入艾吉斯负责人发给您的6位密码，阅读全文后签署。`) + facts(docFacts(r)) + button('打开合同', url) + linkFallback(url, 'zh') +
    notice('密码不会写在邮件中，由艾吉斯负责人另行发给您。请勿将链接和密码转发给无关人员。'),
}));
export const mailFactoryRemind = (svc: any, r: any, signer: any) => send(svc, signer.email, `[AEGIS] 提醒：合同待签署 ${r.document_title}`, emailLayout({
  lang: 'zh', kind: '电子签名', eyebrow: '签署提醒', title: '有一份合同等待您签署', preheader: r.document_title, footNote: FOOT,
  body: p('请使用之前收到的链接和密码打开合同并完成签署。如果找不到链接或密码，请联系艾吉斯负责人重新发送。') + facts(docFacts(r)),
}));
export const mailFactoryDone = (svc: any, r: any, signer: any) => send(svc, signer.email, `[AEGIS] 合同已签署完成：${r.document_title}`, emailLayout({
  lang: 'zh', kind: '电子签名', eyebrow: '签署完成', title: '合同已由各方签署完成', preheader: r.document_title, footNote: FOOT,
  body: p('请使用之前收到的链接和密码，下载附有电子签名确认书及审计记录的完成文件，并妥善保存。') + facts(docFacts(r, false)),
}));
