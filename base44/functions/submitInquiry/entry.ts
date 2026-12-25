import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { applyIntake } from '../../shared/intakeServer.ts';
import { uploadPrivateAttachments, linkCardAttachments } from '../../shared/privateAttachments.ts';
import { emailLayout, p, facts, esc, heading, textToHtml, button } from '../../shared/emailLayout.ts';
import { inquiryReceivedEmail } from '../../shared/inquiryEmail.ts';
import { allowPublicMail, clientIp } from '../../shared/publicMailGuard.ts';
import { HOME_CONSENT, HOME_SOURCE, QUOTE_CONSENT, QUOTE_SOURCE, SERVICE_NAMES, SERVICE_SOURCE, VIEWER_CONSENT, VIEWER_PER_DAY, VIEWER_SOURCE, checkHomeInquiry, checkViewerInquiry, drawingText, parseContact, retentionUntil, viewerIpHash, viewerLimited } from '../../shared/viewerInquiry.ts';
import { cleanDrawingParts } from '../../shared/inquiryEstimate.ts';

// 랜딩 페이지 공개 문의 접수 — 비로그인 호출. 사용자 토큰을 신뢰하지 않고 서버가 tenant_id 를 결정한다.
const REQUIRED = ['company', 'contact_name', 'phone', 'email'];
const CATEGORIES = ['기계설비', '정밀가공', '전자 · 전기', '뷰티 · 의료', '리빙 · 공구', '굿즈 · 조형', '기타'];
const INTERESTS = ['AUDIT', 'INSPECTION', 'QUOTE_REVIEW', 'LITE', 'STANDARD', 'PRO', 'ENTERPRISE', 'UNDECIDED'];
const RATE_LIMIT_MS = 10 * 60 * 1000;

const clean = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    // 홈 첫 문의는 이름, 이메일이나 전화번호, 만들 제품만 받는다. 다른 양식은 네 칸이 모두 필수다
    const home = body.form === HOME_SOURCE;
    if (!home) for (const key of REQUIRED) {
      if (!clean(body[key])) return Response.json({ error: `${key} is required` }, { status: 400 });
    }
    const badHome = home ? checkHomeInquiry(body) : null;
    if (badHome) return Response.json(badHome, { status: 400 });
    const contact = home ? parseContact(body.contact)! : { email: clean(body.email, 200).toLowerCase(), phone: clean(body.phone, 50) };
    const { email, phone } = contact;
    const name = clean(body.contact_name, 100);
    if (!home && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json({ error: 'invalid email' }, { status: 400 });
    }

    // 도면 뷰어·견적 검증·서비스 페이지·홈 첫 문의: 동의가 필수이고 하루 접수 제한을 더 본다. 자세히 적는 문의 양식은 예전 그대로다
    const viewer = body.form === VIEWER_SOURCE;
    const quote = body.form === QUOTE_SOURCE;
    const service = body.form === SERVICE_SOURCE;
    const serviceName = service && Object.hasOwn(SERVICE_NAMES, String(body.service)) ? SERVICE_NAMES[body.service] : '';
    const inspection = service && body.service === 'factory-inspection'; // 제품 제작이 아니라 단건 상품 문의
    const openForm = viewer ? VIEWER_SOURCE : quote ? QUOTE_SOURCE : service ? SERVICE_SOURCE : home ? HOME_SOURCE : '';
    const bad = openForm && !home ? checkViewerInquiry(body) : null;
    if (bad) return Response.json(bad, { status: 400 });

    const svc = base44.asServiceRole;

    // 본사 테넌트 결정 (is_hq 우선, 없으면 가장 먼저 생성된 팀)
    const hq = await svc.entities.Tenant.filter({ is_hq: true }, 'created_date', 1);
    const tenant = hq[0] || (await svc.entities.Tenant.list('created_date', 1))[0];
    if (!tenant) return Response.json({ error: 'HQ tenant not configured' }, { status: 500 });

    // 간단한 rate limit: 같은 이메일(이메일이 없으면 같은 전화번호) 10분 내 재접수 차단
    const recent = await svc.entities.ManufacturingLead.filter(email ? { email } : { phone }, '-created_date', 1);
    if (recent[0] && Date.now() - new Date(recent[0].created_date).getTime() < RATE_LIMIT_MS) {
      return Response.json({ error: 'too many requests' }, { status: 429 });
    }

    const lang = ['ko', 'en', 'zh'].includes(body.lang) ? body.lang : 'ko';
    let viewerInquiry = null;
    if (openForm) {
      const ipHash = await viewerIpHash(clientIp(req));
      const latest = await svc.entities.ManufacturingLead.filter({ source: openForm }, '-created_date', VIEWER_PER_DAY);
      if (viewerLimited(latest, ipHash)) return Response.json({ error: 'too many requests', code: 'limit_day' }, { status: 429 });
      viewerInquiry = { ip_hash: ipHash, consent_text: quote ? QUOTE_CONSENT : home ? HOME_CONSENT[lang] : VIEWER_CONSENT, consent_at: new Date().toISOString(), retention_until: retentionUntil() };
    }

    // 첨부는 비공개 스토리지에 저장하며 실패 시 문의자에게 즉시 알린다.
    const attachments = await uploadPrivateAttachments(svc, body.attachments);

    const categories = Array.isArray(body.categories)
      ? body.categories.filter((c) => CATEGORIES.includes(c))
      : [];
    // 문의 유형: turnkey(턴키 납품 의뢰, 기본) · monthly(제조팀 구독 상담) · sourcing(단건 상품)
    const inquiryType = quote || inspection ? 'sourcing' : service ? 'turnkey' : ['turnkey', 'monthly', 'sourcing'].includes(body.inquiry_type) ? body.inquiry_type : 'turnkey';
    const typeLabel = quote ? '견적 검증 신청' : service ? `${serviceName || '서비스'} 문의` : home && inquiryType === 'turnkey' ? '홈 첫 문의' : { turnkey: '턴키 납품 의뢰', monthly: '제조팀 구독 상담', sourcing: '단건 상품' }[inquiryType as 'turnkey'];
    const interest = quote ? 'QUOTE_REVIEW' : INTERESTS.includes(body.interest) ? body.interest : 'UNDECIDED';
    const isEnt = interest === 'ENTERPRISE';
    const expectedVolume = isEnt ? clean(body.expected_volume, 200) : '';
    const linesNum = Number(body.product_lines);
    const productLines = isEnt && Number.isFinite(linesNum) && linesNum > 0 ? Math.min(Math.floor(linesNum), 10000) : null;
    const entHeader = isEnt ? [`관심: 엔터프라이즈 / 월 발주 규모: ${expectedVolume || '-'} / 제품 수: ${productLines ?? '-'}`, ``] : [];

    const lead = await svc.entities.ManufacturingLead.create({
      tenant_id: tenant.id,
      company: home ? `${name} (회사명 미기재)` : clean(body.company, 200),
      contact_name: name,
      phone,
      email,
      inquiry_type: inquiryType,
      interest,
      ...(isEnt ? { expected_volume: expectedVolume, ...(productLines ? { product_lines: productLines } : {}) } : {}),
      categories,
      quantity: clean(body.quantity, 200),
      target_price: clean(body.target_price, 200),
      detail: [serviceName ? `[${serviceName} 페이지에서 보낸 문의]` : '', clean(body.detail, 5000), openForm ? drawingText(viewer ? body.drawings : [], body.omitted_files) : '', quote && !attachments.length ? '[견적서가 첨부되지 않았습니다 · 받을 방법을 안내해 주세요]' : ''].filter(Boolean).join('\n\n'),
      attachments,
      lang,
      source: openForm || clean(body.utm_source, 100) || 'landing',
      ...(viewerInquiry ? { viewer_inquiry: viewerInquiry } : {}),
      ...(viewer ? { drawing_parts: cleanDrawingParts(body.drawings) } : {}),
      referrer: clean(body.referrer, 500),
      utm_source: clean(body.utm_source, 100),
      utm_medium: clean(body.utm_medium, 100),
      utm_campaign: clean(body.utm_campaign, 150),
      utm_content: clean(body.utm_content, 150),
      landing_path: clean(body.landing_path, 300),
      how_found: clean(body.how_found, 200),
      submitted_at: new Date().toISOString(),
      status: 'new',
      invitation_sent: false,
    });

    const who = home ? name : `${lead.company} · ${lead.contact_name}`;
    const reach = [lead.phone, lead.email].filter(Boolean).join(' · ');
    // 문의 접수 즉시 본사 팀 TaskCard 자동 생성 (고객 공개는 팀 발급 후 수동 토글)
    const card = await svc.entities.TaskCard.create({
      tenant_id: tenant.id,
      title: `[${viewer ? '도면 뷰어' : quote ? '견적 검증' : service ? serviceName || '서비스 문의' : isEnt ? '엔터프라이즈' : inquiryType === 'monthly' ? '제조팀 구독 상담' : inquiryType === 'sourcing' ? '단건 상품' : home ? '홈 첫 문의' : '턴키 문의'}] ${home ? name : lead.company} · ${categories[0] || '미분류'}`,
      status: 'TODO',
      priority: isEnt ? 'HIGH' : 'MEDIUM',
      source: 'landing_lead',
      lead_id: lead.id,
      client_name: lead.company,
      client_visible: false,
      hq_requirements: [
        ...entHeader,
        `문의 유형: ${typeLabel}${viewer ? ' (도면 뷰어에서 접수)' : ''}`,
        `담당자: ${lead.contact_name} · ${reach}`,
        `카테고리: ${categories.join(', ') || '-'}`,
        `수량: ${lead.quantity || '-'} / 희망 단가: ${lead.target_price || '-'}`,
        `첨부: ${attachments.length}건 (파일 탭에서 확인)`,
        ``,
        lead.detail || '',
      ].join('\n'),
    });
    await svc.entities.ManufacturingLead.update(lead.id, { task_card_id: card.id });
    // 배정 규칙으로 책임자·견적 기한을 정하고 알린다 (랜딩 문의는 아직 고객사가 없어 카테고리·팀 기본 규칙만 맞는다)
    try { await applyIntake(svc, card, { categories, summary: `${who} 문의\n${String(lead.detail || '').slice(0, 120)}` }); } catch (_e) { /* 배정 실패는 접수를 막지 않음 */ }
    await linkCardAttachments(svc, {
      tenantId: tenant.id,
      cardId: card.id,
      attachments,
      uploaderName: home ? name : lead.company,
    });

    // 담당자 알림 (등록 사용자 → 항상 발송 가능)
    if (tenant.master_email) {
      try {
        await svc.integrations.Core.SendEmail({
          to: tenant.master_email,
          from_name: 'AEGIS',
          subject: `[${viewer ? '도면 뷰어 ' : isEnt ? '엔터프라이즈 ' : ''}문의 접수 · ${typeLabel}] ${who}`,
          body: emailLayout({
            kind: '새 문의', eyebrow: `${isEnt ? '엔터프라이즈 · ' : ''}${typeLabel}`, title: `${who} 문의`,
            preheader: `${categories.join(', ') || '카테고리 미선택'} · 수량 ${lead.quantity || '-'}`,
            body: p('새 제조 문의가 접수되었습니다.') +
              facts([
                ...(isEnt ? [['엔터프라이즈', esc(`월 발주 규모 ${expectedVolume || '-'} · 제품 수 ${productLines ?? '-'}`)] as [string, string]] : []),
                ['문의 유형', esc(typeLabel)], ['회사명', esc(lead.company)], ['담당자', esc(lead.contact_name)],
                ['연락처', esc(lead.phone || '-')], ['이메일', esc(lead.email || '-')], ['카테고리', esc(categories.join(', ') || '-')],
                ['수량', esc(lead.quantity || '-')], ['희망 단가', esc(lead.target_price || '-')], ['첨부', `${attachments.length}건`],
              ]) +
              heading('요구사항') + (textToHtml(lead.detail) || p('-')) +
              button('문의 접수 메뉴에서 보기', '/leads'),
            footNote: 'AEGIS Cloud 자동 메일입니다. ' + (email ? '고객에게 회신할 때는 이 메일이 아니라 고객 이메일로 보내 주세요.' : '고객이 전화번호만 남겼습니다. 전화나 문자로 연락해 주세요.'),
          }),
        });
      } catch (_e) { /* 알림 실패는 접수 자체를 막지 않음 */ }
    }

    // 문의자 안내 (미등록 주소는 플랜/도메인 조건에 따라 미발송 가능) — 접속지·전체 발송 한도 안에서만
    try {
      const guide = lead.utm_source === 'guide' && lead.utm_campaign
        ? (await svc.entities.GuideArticle.filter({ slug: lead.utm_campaign, status: 'published' }, '-published_at', 1))[0]
        : null;
      if (email && await allowPublicMail(svc, req, 'inquiry', email)) await svc.integrations.Core.SendEmail({
        to: email,
        from_name: 'AEGIS',
        subject: lang === 'en' ? 'We received your request — AEGIS' : lang === 'zh' ? '已收到您的询价 — AEGIS' : '문의가 접수되었습니다 — AEGIS',
        body: inquiryReceivedEmail(lang, { company: lead.company, typeLabel, categories, quantity: lead.quantity, attachments: attachments.length, quoteCheck: quote, inspection, homeName: home ? name.slice(0, 40) : '', guideTitle: guide?.title }),
      });
    } catch (_e) { /* 미등록 주소 발송 실패 허용 */ }

    return Response.json({ ok: true, lead_id: lead.id });
  } catch (error) {
    return serverError(error, req);
  }
}

// 검산(check:email-layout)이 이 파일에서 가져다 쓴다
export { inquiryReceivedEmail };