import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { checkPin, pinHash, sha256Hex, validPin, validToken } from '../../shared/factoryRequest.ts';
import { BLOCK_TEXT_ZH, maskEmail, otpFreshForSigning, partyOf, signerBlock } from '../../shared/signature.ts';
import { appendEvent, listEvents, loadRequest, signedUrl, updateSigner } from '../../shared/signatureServer.ts';
import { runSignerAction } from '../../shared/signerAction.ts';

// 공장 서명 링크 — 비로그인 호출. 토큰만 오면 비밀번호가 필요한지와 상태만, 토큰 + 비밀번호가 맞아야 계약서를 보고 서명한다.
//  { token } → 상태 / { token, pin } → 열람 / { token, pin, action } → read_to_end · send_otp · verify_otp · sign · decline · download
// 응답에는 이 계약서와 당사자의 회사 이름만 넣는다. 고객의 이메일·연락처·카드 이름·고객에게 파는 가격은 넣지 않는다.
const DOWNLOAD_DAYS = 180; // 체결 뒤 링크로 완료본을 내려받을 수 있는 기간
const NOT_FOUND = { error: '找不到此链接 / 링크를 찾을 수 없습니다', code: 'not_found' };
const noStore = { headers: { 'Cache-Control': 'no-store' } };

export default async function (req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    if (!validToken(body.token)) return Response.json(NOT_FOUND, { status: 404 });
    const svc = createClientFromRequest(req).asServiceRole, db = svc.entities;
    const [link] = await db.SignatureLink.filter({ token_hash: await sha256Hex(body.token) }, '-created_date', 1);
    const r = link ? await loadRequest(svc, link.request_id) : null;
    const me = (r?.signers || []).find((s: any) => s.user_id === link.signer_id && partyOf(s) === 'FACTORY');
    if (!me) return Response.json(NOT_FOUND, { status: 404 });
    const now = new Date();
    if (r.status === 'REVOKED') return Response.json({ error: BLOCK_TEXT_ZH.REVOKED, code: 'revoked' }, { status: 410 });
    if (r.status === 'COMPLETED' && r.completed_at && now.getTime() - Date.parse(r.completed_at) > DOWNLOAD_DAYS * 86400000) return Response.json({ error: '下载期限已过，请联系艾吉斯负责人', code: 'expired' }, { status: 410 });

    if (body.pin === undefined) return Response.json({ needs_pin: true, locked_until: link.locked_until && now.toISOString() < link.locked_until ? link.locked_until : '' });
    if (!validPin(body.pin)) return Response.json({ error: '请输入6位密码 / 비밀번호 6자리를 넣어 주세요', code: 'bad_pin' }, { status: 400 });
    const pin = checkPin(link, (await pinHash(body.token, body.pin)) === link.pin_hash, now);
    if (pin.patch) await db.SignatureLink.update(link.id, pin.patch);
    if (!pin.ok) {
      return Response.json(pin.locked
        ? { error: '密码错误次数过多，请30分钟后再试 / 비밀번호를 여러 번 틀려 잠겼습니다. 30분 뒤 다시 해 주세요', code: 'locked', locked_until: pin.locked_until }
        : { error: `密码错误（还剩${pin.left}次） / 비밀번호가 맞지 않습니다 (${pin.left}번 남음)`, code: 'wrong_pin', left: pin.left }, { status: 403 });
    }
    const actor = { actor_type: 'FACTORY', actor_id: me.user_id, actor_label: `${me.name || ''}${me.company ? ` (${me.company})` : ''}`.trim() };
    const block = signerBlock(r, me.user_id);

    if (body.action === 'download') {
      if (r.status !== 'COMPLETED') return Response.json({ error: '各方签署完成后方可下载', code: 'not_completed' }, { status: 409 });
      await appendEvent(svc, r, { type: 'DOWNLOADED', ...actor }, req);
      return Response.json({ url: await signedUrl(svc, r.completed_file_uri) }, noStore);
    }
    if (body.action) {
      if (block) return Response.json({ error: BLOCK_TEXT_ZH[block] || '无法签署', code: block }, { status: 409 });
      return await runSignerAction(svc, req, { r, me, body, actor, zh: true });
    }

    // ── 열람 ──
    await db.SignatureLink.update(link.id, { last_opened_at: now.toISOString() });
    if (!block && me.status === 'PENDING') {
      await updateSigner(svc, r, me.user_id, { status: 'VIEWED', viewed_at: now.toISOString() });
      await appendEvent(svc, r, { type: 'VIEWED', ...actor }, req);
    }
    let otp: any = null, readToEnd = false;
    if (!block) {
      otp = (await db.SignatureOtp.filter({ request_id: r.id, user_id: me.user_id }, '-created_date', 1))[0] || null;
      readToEnd = (await listEvents(svc, r.id)).some((e: any) => e.type === 'READ_TO_END' && e.actor_id === me.user_id);
    }
    const mine = r.signers.find((s: any) => s.user_id === me.user_id);
    const client = r.signers.find((s: any) => partyOf(s) === 'CLIENT');
    const clientCompany = client && r.client_id ? (await db.Company.get(r.client_id).catch(() => null))?.company_name || '' : '';
    return Response.json({
      request: {
        document_no: r.document_no, document_title: r.document_title, version: r.version, page_count: r.page_count, status: r.status, due_at: r.due_at,
        original_sha256: r.original_sha256, completed_at: r.completed_at || '', consent_text: r.consent_text_zh || '', block: block || '', block_text: block ? BLOCK_TEXT_ZH[block] || '' : '',
        my: { status: mine.status, name: mine.name || '', company: mine.company || '', email_masked: maskEmail(mine.email), signed_name: mine.signed_name || '', signed_at: mine.signed_at || '' },
        parties: [
          { party: 'AEGIS', company: r.aegis_signer?.company || '', status: r.aegis_signer?.seal_uri ? 'SEALED' : 'SENT' },
          ...(client ? [{ party: 'CLIENT', company: clientCompany, status: client.status === 'SIGNED' ? 'SIGNED' : 'PENDING' }] : []),
          { party: 'FACTORY', company: mine.company || '', status: mine.status === 'SIGNED' ? 'SIGNED' : 'PENDING' },
        ],
        read_to_end: readToEnd,
        otp: otp ? { sent_at: otp.sent_at || '', expires_at: otp.expires_at || '', locked_until: otp.locked_until || '', verified: otpFreshForSigning(otp) } : null,
      },
      file_url: await signedUrl(svc, r.status === 'COMPLETED' ? r.completed_file_uri : r.original_file_uri),
    }, noStore);
  } catch (error) {
    return serverError(error, req);
  }
}
