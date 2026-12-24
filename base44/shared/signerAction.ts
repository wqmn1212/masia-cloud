// 서명자 행동 공용: read_to_end · send_otp · verify_otp · sign · decline.
// 고객(signatureAction, 로그인)과 공장(factorySignature, 링크 + 비밀번호)이 같은 순서와 같은 검사를 거친다. 시각·IP 는 서버가 기록한다.
import {
  MAX_SIGNATURE_IMAGE_BYTES, SIGN_METHODS, canSendOtp, checkOtp, freshOtp, fromBase64, generateOtp, isLastSigner, maskEmail, mergeSigned, otpFreshForSigning, sha256Hex,
} from './signature.ts';
import { appendEvent, completeRequest, fetchPrivate, listEvents, updateSigner, uploadPrivate } from './signatureServer.ts';
import { internalUsersOfTenant, notifyUsers, FROM_NAME } from './notify.ts';
import { emailLayout, p, facts, esc, codeBox, notice } from './emailLayout.ts';

const text = (v: any, max = 100) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * r: 서명 요청 · me: 이 서명자 (r.signers 의 한 명) · actor: 기록에 남길 행위자 · zh: 공장이면 true (안내와 메일을 중국어로)
 * 서명할 수 있는 상태인지(signerBlock)는 부르는 쪽에서 먼저 확인한다.
 */
export async function runSignerAction(svc: any, req: Request, { r, me, actor, body, zh = false }: any) {
  const db = svc.entities;
  const say = (ko: string, cn: string) => (zh ? cn : ko);
  const consent = zh ? r.consent_text_zh : r.consent_text;
  const otpRow = async () => (await db.SignatureOtp.filter({ request_id: r.id, user_id: me.user_id }, '-created_date', 1))[0] || null;

  switch (body.action) {
    case 'read_to_end': {
      await appendEvent(svc, r, { type: 'READ_TO_END', ...actor }, req);
      return Response.json({ ok: true });
    }

    case 'send_otp': {
      const prev = await otpRow();
      const can = canSendOtp(prev);
      if (!can.ok) return Response.json({ error: can.reason === 'LOCKED' ? say('인증번호를 5회 틀려 30분 동안 잠겼습니다', '验证码错误5次，已锁定30分钟') : say(`${can.wait_s}초 뒤에 다시 보낼 수 있습니다`, `请在${can.wait_s}秒后重新发送`), code: can.reason, until: can.until || '', wait_s: can.wait_s || 0 }, { status: 429 });
      const code = generateOtp();
      const fields = await freshOtp({ requestId: r.id, userId: me.user_id, code });
      if (prev) await db.SignatureOtp.update(prev.id, { ...fields, locked_until: prev.locked_until || '' });
      else await db.SignatureOtp.create(fields);
      await svc.integrations.Core.SendEmail(zh ? {
        to: me.email, from_name: FROM_NAME, subject: `[AEGIS] 合同签署验证码 ${code}`,
        body: emailLayout({
          lang: 'zh', kind: '电子签名', eyebrow: '身份确认', title: '合同签署验证码', preheader: `验证码 ${code}，10分钟内有效`, footNote: '本邮件由艾吉斯云（AEGIS Cloud）自动发送，请勿直接回复。',
          body: p('请在签署页面输入以下验证码。') + codeBox(code, '10分钟内有效') + facts([['文件', esc(r.document_title)], ['文件编号', esc(r.document_no)]]) +
            notice('<b>艾吉斯员工不会向您索取验证码。</b>如非本人操作，请忽略本邮件并告知艾吉斯负责人。', 'danger'),
        }),
      } : {
        to: me.email, from_name: FROM_NAME, subject: `[AEGIS] 계약서 서명 인증번호 ${code}`,
        body: emailLayout({
          kind: '전자서명', eyebrow: '본인 확인', title: '계약서 서명 인증번호', preheader: `인증번호 ${code} · 10분 동안 유효합니다`,
          body: p('아래 번호를 서명 화면에 입력해 주세요.') + codeBox(code, '10분 동안 유효합니다') +
            facts([['문서', esc(r.document_title)], ['문서 번호', esc(r.document_no)]]) +
            notice(`<b>이지스 직원은 인증번호를 묻지 않습니다.</b> 본인이 요청하지 않았다면 이 메일을 무시하고 담당자에게 알려 주세요.`, 'danger'),
        }),
      });
      await appendEvent(svc, r, { type: 'OTP_SENT', ...actor, data: { email: maskEmail(me.email) } }, req);
      return Response.json({ ok: true, email_masked: maskEmail(me.email), expires_at: fields.expires_at });
    }

    case 'verify_otp': {
      const otp = await otpRow();
      const res = await checkOtp(otp, text(body.code, 10), { requestId: r.id, userId: me.user_id });
      if (res.patch && otp) await db.SignatureOtp.update(otp.id, res.patch);
      if (!res.ok) {
        if (['WRONG', 'LOCKED_NOW'].includes(res.reason)) await appendEvent(svc, r, { type: 'OTP_FAILED', ...actor, data: { reason: res.reason, left: res.left } }, req);
        const cn = { WRONG: `验证码错误（剩余${res.left}次）`, LOCKED_NOW: '错误5次，已锁定30分钟', LOCKED: '已锁定，请稍后再试', EXPIRED: '验证码已过期，请重新获取', USED: '该验证码已使用，请重新获取', FORMAT: '请输入6位数字', NO_CODE: '请先获取验证码' }[res.reason as string] || '验证失败';
        const msg = zh ? cn : { WRONG: `인증번호가 맞지 않습니다 (남은 횟수 ${res.left}회)`, LOCKED_NOW: '5회 틀려 30분 동안 잠겼습니다', LOCKED: '잠긴 상태입니다. 잠시 뒤 다시 시도해 주세요', EXPIRED: '인증번호가 만료되었습니다. 다시 받아 주세요', USED: '이미 사용한 인증번호입니다. 다시 받아 주세요', FORMAT: '숫자 6자리를 입력해 주세요', NO_CODE: '인증번호를 먼저 받아 주세요' }[res.reason as string] || '인증하지 못했습니다';
        return Response.json({ error: msg, code: res.reason, left: res.left ?? null }, { status: 400 });
      }
      await appendEvent(svc, r, { type: 'OTP_VERIFIED', ...actor }, req);
      return Response.json({ ok: true, verified_at: res.patch.verified_at });
    }

    case 'sign': {
      const otp = await otpRow();
      if (!otpFreshForSigning(otp)) return Response.json({ error: say('본인 확인 후 15분이 지났습니다. 인증번호를 다시 받아 주세요', '身份确认已超过15分钟，请重新获取验证码'), code: 'OTP_REQUIRED' }, { status: 400 });
      if (Number(body.version) !== Number(r.version) || body.original_sha256 !== r.original_sha256) return Response.json({ error: say('그사이 계약서가 바뀌었습니다. 화면을 새로 고쳐 다시 확인해 주세요', '合同已更新，请刷新页面后重新确认'), code: 'VERSION_CHANGED' }, { status: 409 });
      if (body.consent !== true || !consent || body.consent_text !== consent) return Response.json({ error: say('동의 문구를 확인하고 체크해 주세요', '请确认并勾选同意内容') }, { status: 400 });
      const name = text(body.name, 40), title = text(body.title, 40), company = text(body.company, 80);
      if (!name || !company) return Response.json({ error: say('이름과 회사명을 입력해 주세요', '请填写姓名和公司名称') }, { status: 400 });
      if (!SIGN_METHODS.includes(body.method)) return Response.json({ error: say('서명 방식을 고르세요', '请选择签署方式') }, { status: 400 });
      const img = fromBase64(body.signature_png || '');
      const isPng = img.length > 8 && img[0] === 0x89 && img[1] === 0x50 && img[2] === 0x4e && img[3] === 0x47;
      const isJpg = img.length > 3 && img[0] === 0xff && img[1] === 0xd8;
      if (!isPng && !(isJpg && body.method === 'SEAL')) return Response.json({ error: say('서명 이미지를 확인해 주세요', '请确认签名图片') }, { status: 400 });
      if (img.length > MAX_SIGNATURE_IMAGE_BYTES) return Response.json({ error: say('서명 이미지는 600KB 이하여야 합니다', '签名图片不能超过600KB') }, { status: 400 });
      // 보관된 원본을 다시 읽어 지문값을 확인한다
      const original = await fetchPrivate(svc, r.original_file_uri);
      const match = (await sha256Hex(original)) === r.original_sha256;
      if (!match) return Response.json({ error: say('보관된 계약서 원본을 확인하지 못했습니다. 담당자에게 알려 주세요', '无法确认保存的合同原件，请联系艾吉斯负责人'), code: 'HASH_MISMATCH' }, { status: 500 });
      const sigUri = await uploadPrivate(svc, img, `${r.document_no}-signature.${isJpg ? 'jpg' : 'png'}`, isJpg ? 'image/jpeg' : 'image/png');
      const signedAt = new Date().toISOString();
      // 서명 기록을 먼저 남긴다: 다른 당사자와 같은 순간에 서명해 signers 가 덮여도 이 기록으로 되살린다
      await appendEvent(svc, r, { type: 'SIGNED', ...actor, data: { name, title, company, method: body.method, consent_text: consent, hash_check: 'MATCH', original_sha256: r.original_sha256, signature_sha256: await sha256Hex(img), signature_file_uri: sigUri, signed_at: signedAt } }, req);
      await db.SignatureOtp.update(otp.id, { verified_at: '', code_hash: '' }); // 인증은 한 번의 서명에만 쓴다
      let signers = await updateSigner(svc, r, me.user_id, { status: 'SIGNED', signed_name: name, signed_title: title, signed_company: company, method: body.method, signature_file_uri: sigUri, signed_at: signedAt });
      let last = true;
      if (signers.length > 1) {
        const events = await listEvents(svc, r.id);
        signers = mergeSigned(signers, events);
        r.signers = signers;
        last = isLastSigner(events, me.user_id);
        await db.SignatureRequest.update(r.id, { signers });
        if (!signers.every((s: any) => s.status === 'SIGNED')) {
          await notifyUsers(svc, await internalUsersOfTenant(svc, r.tenant_id), { type: 'contract_signed', title: `[서명 1곳 완료] ${r.document_title}`, body: `${name} (${company})님이 서명했습니다. 다른 당사자의 서명을 기다리고 있습니다.`, link: `/contracts?contract=${r.contract_id}`, task_card_id: r.card_id || '' }).catch(() => 0);
        }
      }
      if (last && signers.every((s: any) => s.status === 'SIGNED')) {
        try { await completeRequest(svc, r); } catch (e) {
          // 서명 기록은 남아 있다. 직원이 완료본 발급을 다시 실행한다.
          await notifyUsers(svc, await internalUsersOfTenant(svc, r.tenant_id), { type: 'contract_signed', title: `[완료본 발급 실패] ${r.document_title}`, body: `서명은 기록됐지만 완료본을 만들지 못했습니다: ${(e as Error).message}. 계약서 화면에서 '완료본 다시 발급'을 눌러 주세요.`, link: `/contracts?contract=${r.contract_id}` }).catch(() => 0);
          return Response.json({ ok: true, completed: false });
        }
      }
      return Response.json({ ok: true, completed: r.status === 'COMPLETED', completed_at: r.completed_at || '' });
    }

    case 'decline': {
      const reason = text(body.reason, 1000);
      if (reason.length < 2) return Response.json({ error: say('수정할 내용을 적어 주세요', '请填写需要修改的内容') }, { status: 400 });
      await updateSigner(svc, r, me.user_id, { status: 'DECLINED' }, { status: 'DECLINED', decline_reason: reason });
      await appendEvent(svc, r, { type: 'DECLINED', ...actor, data: { reason } }, req);
      await db.Contract.update(r.contract_id, { status: 'REVIEW' }).catch(() => null);
      await notifyUsers(svc, await internalUsersOfTenant(svc, r.tenant_id), { type: 'contract_declined', title: `[계약서 수정 요청] ${r.document_title}`, body: `${actor.actor_label || (zh ? '공장' : '고객')}님: ${reason}`, link: `/contracts?contract=${r.contract_id}`, task_card_id: r.card_id || '' }).catch(() => 0);
      return Response.json({ ok: true });
    }

    default:
      return Response.json({ error: say('지원하지 않는 요청입니다', '不支持的请求') }, { status: 400 });
  }
}
