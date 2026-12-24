import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { CONSENT_TEXT, CONSENT_TEXT_ZH, DEFAULT_DUE_DAYS, MAX_PDF_BYTES, documentNo, fromBase64, hasEsignClause, isPdf, maskEmail, sha256Hex } from '../../shared/signature.ts';
import { appendEvent, signatureSettings, staffCanAccess, uploadPrivate } from '../../shared/signatureServer.ts';
import { notifyUsers } from '../../shared/notify.ts';
import { approversOf } from '../../shared/clientRoles.ts';
import { moneyLines, partiesOf } from '../../shared/contractParties.ts';
import { issueSignLink, mailFactoryLink } from '../../shared/signatureLink.ts';

// 직원: 계약서 PDF 를 고정해 당사자(고객·공장)의 서명을 요청한다. 누가 당사자인지는 계약 종류로 정한다 (contractParties.ts).
//  mode 'signers' — 당사자와 고객사의 서명 가능한 계정 목록 / mode 'send' — 요청 발송
// 고객은 포털 계정으로, 공장은 링크 + 비밀번호로 서명한다. 링크와 비밀번호 원문은 이 응답에서 한 번만 돌려준다.
// 고객사가 결재권자를 정했으면 서명자는 결재권자 중에서만 고른다.
// 지문값은 서버가 받은 바이트로 계산한다 (화면이 보낸 값은 쓰지 않는다).
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v: any, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
// 변경 계약의 당사자는 원래 계약을 따른다 (변경의 변경이면 거슬러 올라간다)
async function originalOf(db: any, contract: any) {
  let c = contract;
  for (let i = 0; i < 5 && c?.contract_type === 'AMENDMENT' && c.amends_contract_id; i++) {
    const o = await db.Contract.get(c.amends_contract_id).catch(() => null);
    if (!o || o.tenant_id !== contract.tenant_id) break;
    c = o;
  }
  return c === contract ? null : c;
}

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const svc = base44.asServiceRole, db = svc.entities;
    const contract = body.contract_id ? await db.Contract.get(body.contract_id).catch(() => null) : null;
    if (!staffCanAccess(user, contract)) return Response.json({ error: '계약서에 접근할 수 없습니다' }, { status: 403 });
    const parties = partiesOf(contract, await originalOf(db, contract));
    const withClient = parties.includes('CLIENT'), withFactory = parties.includes('FACTORY');
    if (withClient && !contract.client_id) return Response.json({ error: '계약서에 고객사를 먼저 연결하세요' }, { status: 400 });

    const active = withClient ? (await db.User.filter({ account_tier: 'client', company_id: contract.client_id })).filter((u: any) => u.is_active !== false && u.company_id === contract.client_id) : [];
    const company = contract.client_id ? await db.Company.get(contract.client_id).catch(() => null) : null;
    const approvers = withClient ? approversOf(company) : [];
    const clients = approvers.length ? active.filter((u: any) => approvers.includes(String(u.email || '').toLowerCase())) : active;
    // 확인이 필요한 내용: 고객과 공장이 함께 보는 문서의 금액, 공장만 보는 문서의 고객 이름
    const doc = `${contract.contract_title || ''}\n${contract.body || ''}`;
    const prices = withClient && withFactory ? moneyLines(contract.body) : [];
    const clientNames = !withClient ? [...new Set([company?.company_name, contract.client_name].map((n: any) => clean(n, 200)).filter((n) => n.length > 1 && doc.includes(n)))] : [];
    if (body.mode === 'signers') {
      const settings = await signatureSettings(svc, contract.tenant_id);
      return Response.json({ parties, prices: prices.slice(0, 10), client_names: clientNames, aegis: { name: settings.signature_rep_name || '', seal: !!settings.signature_seal_uri }, approvers_only: approvers.length > 0, signers: clients.map((u: any) => ({ id: u.id, name: u.full_name || '', email: u.email || '', shared: /^(info|office|admin|contact|sales|cs|help)@/i.test(u.email || '') })) });
    }

    // ── 발송 ──
    if (!['DRAFT', 'REVIEW'].includes(contract.status)) return Response.json({ error: contract.status === 'SENT' ? '이미 서명 요청 중입니다. 회수한 뒤 다시 보내세요' : '체결되었거나 취소된 계약서입니다' }, { status: 409 });
    if (!hasEsignClause(contract.body)) return Response.json({ error: '계약서에 전자서명 조항이 없습니다. "제○조 (전자서명)" 조항을 넣고 저장한 뒤 보내세요', code: 'NO_ESIGN_CLAUSE' }, { status: 400 });
    if (prices.length && body.price_confirmed !== true) return Response.json({ error: '고객과 공장이 함께 보는 계약서에 금액이 있습니다. 확인한 뒤 보내세요', code: 'PRICE_LINES', lines: prices.slice(0, 10) }, { status: 400 });
    if (clientNames.length) return Response.json({ error: `공장만 보는 계약서에 고객 이름(${clientNames.join(', ')})이 있습니다. 지운 뒤 보내세요`, code: 'CLIENT_NAME' }, { status: 400 });
    const f = withFactory ? { name: clean(body.factory_signer?.name, 40), email: clean(body.factory_signer?.email, 120).toLowerCase(), company: clean(body.factory_signer?.company, 120) } : null;
    if (f && (!f.name || !f.company || !EMAIL.test(f.email))) return Response.json({ error: '공장 서명자의 이름, 회사명과 이메일을 확인하세요' }, { status: 400 });
    const signer = withClient ? clients.find((u: any) => u.id === body.signer_user_id) : null;
    if (withClient && !signer?.email) return Response.json({ error: approvers.length ? '서명자는 계약 고객사의 결재권자여야 합니다' : '서명자는 계약 고객사의 활성 계정이어야 합니다' }, { status: 400 });
    if (f && signer && f.email === String(signer.email).toLowerCase()) return Response.json({ error: '고객과 공장의 서명자 이메일이 같습니다' }, { status: 400 });
    const open = await db.SignatureRequest.filter({ contract_id: contract.id, status: 'OUT' }, '-created_date', 1);
    if (open.length) return Response.json({ error: '진행 중인 서명 요청이 있습니다' }, { status: 409 });

    const bytes = fromBase64(body.pdf_base64);
    if (!isPdf(bytes)) return Response.json({ error: 'PDF 파일이 아닙니다' }, { status: 400 });
    if (bytes.length > MAX_PDF_BYTES) return Response.json({ error: 'PDF 는 10MB 이하여야 합니다' }, { status: 400 });
    const sha = await sha256Hex(bytes);
    const days = Math.min(60, Math.max(1, Number(body.due_days) || DEFAULT_DUE_DAYS));
    const now = new Date();
    const due = new Date(now.getTime() + days * 86400000);
    due.setUTCHours(14, 59, 59, 0); // 기한 날짜의 한국 시각 23:59:59
    const year = Number(new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 4));
    const yearCount = (await db.SignatureRequest.filter({ tenant_id: contract.tenant_id }, '-created_date', 1000)).filter((r: any) => String(r.document_no || '').startsWith(`SG-${year}-`)).length;
    const version = (await db.SignatureRequest.filter({ contract_id: contract.id }, '-created_date', 100)).length + 1;
    const docNo = documentNo(year, yearCount + 1);
    const uri = await uploadPrivate(svc, bytes, `${docNo}-v${version}.pdf`, 'application/pdf');
    const settings = await signatureSettings(svc, contract.tenant_id);

    const request = await db.SignatureRequest.create({
      tenant_id: contract.tenant_id, contract_id: contract.id, card_id: contract.card_id || '', client_id: withClient ? contract.client_id : '',
      version, document_no: docNo, document_title: contract.contract_title || '계약서', page_count: Math.max(1, Math.min(500, Number(body.page_count) || 1)),
      original_file_uri: uri, original_sha256: sha, original_bytes: bytes.length,
      signers: [
        ...(signer ? [{ party: 'CLIENT', user_id: signer.id, email: signer.email, name: signer.full_name || '', status: 'PENDING' }] : []),
        ...(f ? [{ party: 'FACTORY', user_id: `factory-${crypto.randomUUID()}`, email: f.email, name: f.name, company: f.company, status: 'PENDING' }] : []),
      ].map((x, i) => ({ order: i + 1, ...x })),
      aegis_signer: { name: settings.signature_rep_name || '', title: settings.signature_rep_title || '대표', company: settings.signature_company || 'DONGGUAN AEGIS TRADE CO., LTD', seal_uri: settings.signature_seal_uri || '' },
      consent_text: CONSENT_TEXT, ...(f ? { consent_text_zh: CONSENT_TEXT_ZH } : {}), due_at: due.toISOString(), status: 'OUT', sent_by_id: user.id, sent_by_name: user.full_name || user.email || '', reminders_sent: [],
    });
    await appendEvent(svc, request, { type: 'SENT', actor_type: 'STAFF', actor_id: user.id, actor_label: user.full_name || user.email || '', data: { version, original_sha256: sha, bytes: bytes.length, signer_email: request.signers.map((x: any) => maskEmail(x.email)).join(', '), due_at: request.due_at } }, req);
    await db.Contract.update(contract.id, { status: 'SENT', current_request_id: request.id });

    const card = contract.card_id ? await db.TaskCard.get(contract.card_id).catch(() => null) : null;
    if (signer) await notifyUsers(svc, [signer], {
      type: 'contract_sent', title: `[계약서 서명 요청] ${request.document_title}`,
      body: `${user.full_name || '담당자'}님이 계약서 서명을 요청했습니다. 포털에 로그인해 계약서를 읽고, 이메일 인증번호로 본인 확인을 한 뒤 서명해 주세요. 서명 기한: ${due.toISOString().slice(0, 10)}\n메일에는 계약서를 붙이지 않습니다.`,
      link: `/client/dashboard?sign=${request.id}`, task_card_id: card?.id || '', card_title: card?.title || '',
    }).catch(() => 0);

    // 공장: 링크는 메일로 보내고, 비밀번호는 직원이 따로 전한다. 원문은 여기서 한 번만 돌려준다
    let factory: any = null;
    const fs = request.signers.find((x: any) => x.party === 'FACTORY');
    if (fs) {
      const link = await issueSignLink(svc, request, fs, user.full_name || user.email || '');
      const mailed = await mailFactoryLink(svc, request, fs, link.url).then(() => true).catch(() => false);
      factory = { url: link.url, pin: link.pin, name: fs.name, email: fs.email, mailed };
    }
    return Response.json({ ok: true, request_id: request.id, document_no: docNo, document_title: request.document_title, version, original_sha256: sha, due_at: request.due_at, factory }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return serverError(error, req);
  }
}
