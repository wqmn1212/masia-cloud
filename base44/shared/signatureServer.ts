// 전자서명 서버 공용: 감사 기록 추가, 권한 확인, 비공개 파일, 완료본 발급.
// 감사 기록(SignatureEvent)과 인증번호(SignatureOtp)는 RLS 로 화면에서 만들 수 없고 이 모듈(asServiceRole)만 쓴다.
import { PDFDocument, rgb } from 'npm:pdf-lib@1.17.1';
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1';
import { nextEvent, sha256Hex, clientIp, userAgent, mergeSigned, partyOf } from './signature.ts';
import { buildCompletedPdf } from './signaturePdf.ts';
import { notifyUsers, clientUsersOfCompany, internalUsersOfTenant } from './notify.ts';
import { mailFactoryDone } from './signatureLink.ts';

export const STAFF_TIERS = ['master', 'service', 'sub'];
const FONT_URL = 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/nanumgothic/NanumGothic-Regular.ttf';
// 나눔고딕에 없는 중국어 간체 글자 (공장 회사명·이름). 공장이 서명하는 문서에서만 받는다
const FONT_ZH_URL = 'https://cdn.jsdelivr.net/npm/@fontsource/noto-sans-sc@5.3.2/files/noto-sans-sc-chinese-simplified-400-normal.woff';

export const staffCanAccess = (user: any, rec: any) => !!rec && STAFF_TIERS.includes(user?.account_tier) && user.is_active !== false && (user.account_tier === 'master' || rec.tenant_id === user.tenant_id);

// 요청의 마지막 기록 뒤에 새 기록을 붙이고, 요청의 last_event_* 를 갱신한다.
// 두 회사가 같은 순간에 기록하면 번호(seq)가 겹쳐 사슬이 끊긴다 → 쓰기 직전에 마지막 기록을 다시 읽고, 겹쳤으면 늦은 쪽이 다시 쓴다.
export async function appendEvent(svc: any, request: any, fields: any, req?: Request) {
  const db = svc.entities;
  const shared = (request.signers || []).length > 1;
  for (let tries = 0; ; tries++) {
    const known: any[] = [{ seq: request.last_event_seq, hash: request.last_event_hash }];
    if (shared) {
      const [fresh, last] = await Promise.all([
        db.SignatureRequest.get(request.id).catch(() => null),
        db.SignatureEvent.filter({ request_id: request.id }, '-seq', 1).then((x: any[]) => x[0]).catch(() => null),
      ]);
      if (fresh) known.push({ seq: fresh.last_event_seq, hash: fresh.last_event_hash });
      if (last) known.push({ seq: last.seq, hash: last.hash });
    }
    const prev = known.filter((k) => k.seq).sort((x, y) => Number(y.seq) - Number(x.seq))[0] || null;
    const ev = await nextEvent(prev, { request_id: request.id, ...(req ? { ip: clientIp(req), user_agent: userAgent(req) } : {}), ...fields });
    const row = await db.SignatureEvent.create({ tenant_id: request.tenant_id, ...ev });
    if (shared && tries < 4) {
      const same = (await db.SignatureEvent.filter({ request_id: request.id, seq: ev.seq }, 'created_date', 5)).filter((e: any) => e.request_id === request.id && Number(e.seq) === ev.seq);
      if (same.length > 1) {
        const now = await db.SignatureRequest.get(request.id).catch(() => null);
        const settled = same.find((e: any) => e.hash === now?.last_event_hash);
        const winner = settled ? settled.id : same.map((e: any) => String(e.id)).sort()[0];
        if (winner !== row.id) { await db.SignatureEvent.delete(row.id); continue; } // 방금 내가 쓴 겹친 기록만 지운다
      }
    }
    await db.SignatureRequest.update(request.id, { last_event_seq: ev.seq, last_event_hash: ev.hash });
    request.last_event_seq = ev.seq;
    request.last_event_hash = ev.hash;
    return ev;
  }
}

/** 서명 요청 읽기. 당사자가 둘이면 서명 기록으로 서명 상태를 맞춘다 */
export async function loadRequest(svc: any, id: string) {
  const r = id ? await svc.entities.SignatureRequest.get(id).catch(() => null) : null;
  if (r && (r.signers || []).length > 1 && r.status === 'OUT') r.signers = mergeSigned(r.signers, await listEvents(svc, r.id));
  return r;
}
/** 서명자 한 명의 값만 바꾼다. 다른 당사자의 최신 값을 다시 읽어 덮어쓰지 않게 한다 */
export async function updateSigner(svc: any, request: any, userId: string, patch: any, extra: any = {}) {
  const fresh = (request.signers || []).length > 1 ? await loadRequest(svc, request.id) : request;
  const signers = (fresh?.signers || request.signers || []).map((s: any) => (s.user_id === userId ? { ...s, ...patch } : s));
  await svc.entities.SignatureRequest.update(request.id, { signers, ...extra });
  request.signers = signers;
  Object.assign(request, extra);
  return signers;
}

export async function listEvents(svc: any, requestId: string) {
  return (await svc.entities.SignatureEvent.filter({ request_id: requestId }, 'seq', 500)).filter((e: any) => e.request_id === requestId);
}

export async function signedUrl(svc: any, uri: string, seconds = 300) {
  if (!uri) return '';
  return (await svc.integrations.Core.CreateFileSignedUrl({ file_uri: uri, expires_in: seconds })).signed_url;
}

export async function fetchPrivate(svc: any, uri: string) {
  const url = await signedUrl(svc, uri, 120);
  const res = await fetch(url);
  if (!res.ok) throw new Error('보관된 파일을 읽지 못했습니다');
  return new Uint8Array(await res.arrayBuffer());
}

export async function uploadPrivate(svc: any, bytes: Uint8Array, name: string, type: string) {
  const out = await svc.integrations.Core.UploadPrivateFile({ file: new File([bytes], name, { type }) });
  if (!out?.file_uri) throw new Error('파일을 보관하지 못했습니다');
  return out.file_uri;
}

export async function signatureSettings(svc: any, tenantId: string) {
  return (await svc.entities.OperationSetting.filter({ tenant_id: tenantId }, '-updated_date', 1))[0] || {};
}

let fontCache: Uint8Array | null = null;
async function koreanFont() {
  if (!fontCache) {
    const res = await fetch(FONT_URL);
    if (!res.ok) throw new Error('완료본 글꼴을 불러오지 못했습니다');
    fontCache = new Uint8Array(await res.arrayBuffer());
  }
  return fontCache;
}

/** WOFF 를 압축 없는 글꼴 파일로 바꾼다. 압축된 채로 쓰면 글자마다 전체를 다시 풀어 완료본 하나에 10초가 걸린다 */
export async function woffToSfnt(woff: Uint8Array) {
  const v = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  if (v.getUint32(0) !== 0x774f4646) return woff; // 이미 TTF·OTF
  const n = v.getUint16(12);
  const tables = await Promise.all(Array.from({ length: n }, async (_, i) => {
    const at = 44 + i * 20, off = v.getUint32(at + 4), comp = v.getUint32(at + 8), len = v.getUint32(at + 12);
    const raw = woff.slice(off, off + comp);
    const data = comp < len ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()) : raw;
    return { tag: v.getUint32(at), sum: v.getUint32(at + 16), data };
  }));
  const pad = (x: number) => (x + 3) & ~3;
  const out = new Uint8Array(tables.reduce((a, t) => a + pad(t.data.length), 12 + n * 16)), o = new DataView(out.buffer);
  const pow = Math.floor(Math.log2(n));
  o.setUint32(0, v.getUint32(4)); o.setUint16(4, n); o.setUint16(6, 16 * 2 ** pow); o.setUint16(8, pow); o.setUint16(10, n * 16 - 16 * 2 ** pow);
  let off = 12 + n * 16;
  tables.forEach((t, i) => {
    const at = 12 + i * 16;
    o.setUint32(at, t.tag); o.setUint32(at + 4, t.sum); o.setUint32(at + 8, off); o.setUint32(at + 12, t.data.length);
    out.set(t.data, off); off += pad(t.data.length);
  });
  return out;
}

let zhCache: Uint8Array | null = null;
async function chineseFont() {
  if (!zhCache) {
    const res = await fetch(FONT_ZH_URL);
    if (!res.ok) throw new Error('완료본의 중국어 글꼴을 불러오지 못했습니다');
    zhCache = await woffToSfnt(new Uint8Array(await res.arrayBuffer()));
  }
  return zhCache;
}

const imageType = (bytes: Uint8Array) => (bytes[0] === 0xff && bytes[1] === 0xd8 ? 'jpg' : 'png');

// 마지막 서명 뒤: 원본 지문값 재확인 → 완료본 생성·보관 → COMPLETED 기록 → 계약 체결 → 알림.
// 실패해도 서명 기록은 남아 있으므로 계약서 화면의 '완료본 다시 발급'으로 다시 실행할 수 있다.
export async function completeRequest(svc: any, request: any) {
  if (request.status === 'COMPLETED') return request;
  const latest = await svc.entities.SignatureRequest.get(request.id).catch(() => null);
  if (latest?.status === 'COMPLETED') return Object.assign(request, latest);
  const original = await fetchPrivate(svc, request.original_file_uri);
  if ((await sha256Hex(original)) !== request.original_sha256) throw new Error('보관된 원본의 지문값이 다릅니다. 완료본을 만들지 않았습니다');
  const signers = (request.signers || []).filter((s: any) => s.status === 'SIGNED');
  const withFactory = signers.some((s: any) => partyOf(s) === 'FACTORY');
  const images: any = { signers: {} };
  for (const s of signers) if (s.signature_file_uri) { const b = await fetchPrivate(svc, s.signature_file_uri); images.signers[s.user_id] = { bytes: b, type: imageType(b) }; }
  if (request.aegis_signer?.seal_uri) { try { const b = await fetchPrivate(svc, request.aegis_signer.seal_uri); images.seal = { bytes: b, type: imageType(b) }; } catch (_e) { /* 직인 없이 발급 */ } }
  const completedAt = new Date().toISOString();
  const events = await listEvents(svc, request.id);
  const bytes = await buildCompletedPdf({ lib: { PDFDocument, rgb }, fontkit, originalBytes: original, fonts: { regular: await koreanFont(), ...(withFactory ? { zh: await chineseFont() } : {}) }, request: { ...request, completed_at: completedAt }, events, images });
  const completedSha = await sha256Hex(bytes);
  const uri = await uploadPrivate(svc, bytes, `${request.document_no}-signed.pdf`, 'application/pdf');
  await svc.entities.SignatureRequest.update(request.id, { status: 'COMPLETED', signers: request.signers, completed_file_uri: uri, completed_sha256: completedSha, completed_at: completedAt });
  Object.assign(request, { status: 'COMPLETED', completed_file_uri: uri, completed_sha256: completedSha, completed_at: completedAt });
  await appendEvent(svc, request, { type: 'COMPLETED', actor_type: 'SYSTEM', actor_label: '이지스 클라우드', data: { completed_sha256: completedSha, original_sha256: request.original_sha256 } });

  const contract = await svc.entities.Contract.get(request.contract_id).catch(() => null);
  if (contract) {
    await svc.entities.Contract.update(contract.id, { status: 'SIGNED', signed_at: completedAt, signed_file_uri: uri, current_request_id: request.id });
    // 월 구독 계약서: 연결된 구독 계약을 시작한다
    if (contract.contract_type === 'SERVICE' && contract.service_agreement_id) {
      const ag = await svc.entities.ServiceAgreement.get(contract.service_agreement_id).catch(() => null);
      if (ag && ag.status === 'DRAFT' && ag.tenant_id === request.tenant_id) await svc.entities.ServiceAgreement.update(ag.id, { status: 'ACTIVE' });
    }
  }
  const card = request.card_id ? await svc.entities.TaskCard.get(request.card_id).catch(() => null) : null;
  const hasDeposit = card && request.client_id ? (await svc.entities.PaymentStage.filter({ card_id: card.id, stage_type: 'DOWN_PAYMENT' }, 'created_date', 1)).some((s: any) => s.approval_status !== 'APPROVED') : false;
  const title = `[계약 체결] ${request.document_title}`;
  const who = signers.map((s: any) => `${s.signed_name || ''}${s.signed_company ? ` (${s.signed_company})` : ''}`).join(', ');
  try {
    // 이지스–공장 계약은 client_id 가 비어 있다: 고객에게는 아무것도 알리지 않는다
    if (request.client_id) await notifyUsers(svc, await clientUsersOfCompany(svc, request.client_id), {
      type: 'contract_signed', title,
      body: `전자서명으로 계약이 체결되었습니다 (${request.document_no}). 서명 확인서와 감사 추적이 붙은 완료본을 포털에서 내려받으실 수 있습니다.${hasDeposit ? '\n다음 단계: 프로젝트 결제 탭에서 선금 안내를 확인해 주세요.' : ''}`,
      link: `/client/dashboard?sign=${request.id}`, task_card_id: card?.id || '', card_title: card?.title || '',
    });
    await notifyUsers(svc, await internalUsersOfTenant(svc, request.tenant_id), {
      type: 'contract_signed', title, body: `${who}${signers.length > 1 ? '가 모두' : '님이'} 서명해 계약이 체결되었습니다.${hasDeposit ? ' 선금 입금을 확인해 주세요.' : ''}`,
      link: `/contracts?contract=${request.contract_id}`, task_card_id: card?.id || '', card_title: card?.title || '',
    });
  } catch (_e) { /* 알림 실패가 체결을 막지 않는다 */ }
  for (const s of signers) if (partyOf(s) === 'FACTORY') await mailFactoryDone(svc, request, s).catch(() => null);
  return request;
}
