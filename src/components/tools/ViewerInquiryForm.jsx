import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Paperclip, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import InquiryField from '@/components/landing/InquiryField';
import FileDropArea from '@/components/files/FileDropArea';
import { getFirstTouch } from '@/lib/utmTracking';
import { refDomain } from '@/lib/guides';
import { omittedNames, prepareAttachments } from '@/lib/inquiryAttachments';
import { addAttachments, fmtMb, ATTACH_ACCEPT, ATTACH_MAX_FILES, QUOTE_ACCEPT, QUOTE_CONSENT, VIEWER_CONSENT } from '@/lib/stepViewer';

const EMPTY = { company: '', contact_name: '', phone: '', email: '', quantity: '', detail: '', website: '' };

const MESSAGE = {
  quantity: '예상 수량을 적어 주세요.',
  privacy: '개인정보 수집·이용에 동의해야 보낼 수 있습니다.',
  bot: '자동 입력으로 보여 접수하지 못했습니다. 새로고침한 뒤 직접 입력해 주세요.',
  limit_day: '오늘 보낼 수 있는 문의 수를 넘었습니다. 내일 다시 보내 주세요.',
};

// 같은 양식을 도면 뷰어(제조 문의), 견적 검증 신청, 서비스 소개 페이지가 함께 쓴다
const KINDS = {
  viewer: {
    form: 'step_viewer', event: 'STEP_VIEWER', type: 'turnkey', accept: ATTACH_ACCEPT, consent: VIEWER_CONSENT, quantity: true,
    title: '이 도면으로 제조 문의', attach: '도면·사진 붙이기', detail: '요청 사항 (선택)', detailPh: '재질, 색상, 표면 마감, 희망 납기 등',
    submit: '문의 보내기', foot: '도면의 권리는 고객에게 있으며, 이지스는 문의 상담과 견적에만 씁니다.',
    doneTitle: '문의를 받았습니다', done: '담당자가 도면을 확인한 뒤 적어 주신 연락처로 답변드립니다.', again: '다른 문의 보내기',
  },
  quote: {
    form: 'quote_check', event: 'QUOTE_REVIEW', type: 'sourcing', accept: QUOTE_ACCEPT, consent: QUOTE_CONSENT, quantity: false,
    title: '견적 검증 신청', attach: '견적서 올리기', detail: '궁금한 점 (선택)', detailPh: '예: 금형비가 적당한지, 빠진 항목이 있는지 알고 싶어요',
    submit: '견적 검증 신청하기', foot: '견적서와 도면은 비공개로 보관하고 이 검토에만 씁니다.',
    doneTitle: '신청을 받았습니다', done: '영업일 기준 1일 안에 검토할 수 있는지와 일정을 알려 드립니다.', again: '다른 견적서 보내기',
  },
  service: {
    form: 'service_page', event: 'SERVICE_PAGE', type: 'turnkey', accept: QUOTE_ACCEPT, consent: VIEWER_CONSENT, quantity: 'optional',
    title: '제조 문의', attach: '도면·사진 붙이기 (선택)', detail: '만들 제품이나 궁금한 점 (선택)', detailPh: '',
    submit: '문의 보내기', foot: '도면의 권리는 고객에게 있으며, 이지스는 문의 상담과 견적에만 씁니다.',
    doneTitle: '문의를 받았습니다', done: '영업일 기준 1일 안에 담당자가 적어 주신 연락처로 답변드립니다.', again: '다른 문의 보내기',
  },
};

export default function ViewerInquiryForm({ drawingFile, droppedFile, facts, isTeam, kind = 'viewer', service }) {
  // 서비스 페이지는 제목·붙일 파일·설명 칸의 말이 페이지마다 다르다 (serviceContent.js)
  const k = service ? { ...KINDS.service, title: service.formTitle || KINDS.service.title, attach: service.attachLabel || KINDS.service.attach, detail: service.detailLabel || KINDS.service.detail, detailPh: service.detailPh } : KINDS[kind];
  const [v, setV] = useState(EMPTY);
  const [files, setFiles] = useState([]);
  const [refused, setRefused] = useState([]);
  const [privacy, setPrivacy] = useState(false);
  const [status, setStatus] = useState('idle');
  const [err, setErr] = useState('');
  const [canSkipFiles, setCanSkipFiles] = useState(false);
  const [result, setResult] = useState(null);
  const auto = useRef(null);
  const factsOf = useRef(new Map());

  // 뷰어에서 연 도면을 자동으로 붙인다. 다른 도면을 열면 앞의 도면도 함께 남는다 (고객이 뺄 수 있다)
  useEffect(() => {
    if (!drawingFile || auto.current === drawingFile) return;
    auto.current = drawingFile;
    const r = addAttachments(files, [drawingFile]);
    setFiles(r.files); setRefused(r.refused);
  }, [drawingFile]);
  useEffect(() => { if (droppedFile) setFiles((prev) => prev.filter((f) => f !== droppedFile)); }, [droppedFile]);
  useEffect(() => { if (drawingFile && facts) factsOf.current.set(drawingFile, facts); }, [drawingFile, facts]);

  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const add = (list) => { const r = addAttachments(files, list, k.accept); setFiles(r.files); setRefused(r.refused); };

  const send = async (withFiles) => {
    setErr(''); setCanSkipFiles(false);
    if (!privacy) { setErr(MESSAGE.privacy); return; }
    setStatus('sending');
    try {
      const { attachments, omitted } = withFiles ? await prepareAttachments(files) : { attachments: [], omitted: omittedNames(files) };
      await base44.functions.invoke('submitInquiry', {
        ...v, form: k.form, privacy: true, inquiry_type: k.type, lang: 'ko', ...(service ? { service: service.slug } : {}),
        attachments, omitted_files: omitted,
        drawings: files.map((f) => factsOf.current.get(f)).filter(Boolean),
        referrer: document.referrer || '',
        ...getFirstTouch(),
      });
      base44.analytics.track({ eventName: 'inquiry_submitted', properties: { interest: k.event, guide_slug: '', ref_domain: refDomain(), team: isTeam } });
      setResult({ omitted }); setStatus('done');
    } catch (e) {
      const http = e?.response?.status || e?.status;
      const code = e?.response?.data?.code || e?.data?.code;
      setErr(MESSAGE[code] || (http === 429 ? '같은 이메일로 방금 문의를 보내셨습니다. 10분 뒤에 다시 보내 주세요.' : '문의를 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.'));
      setCanSkipFiles(withFiles && files.length > 0 && !code && http !== 429 && http !== 400);
      setStatus('idle');
    }
  };

  if (status === 'done') {
    return (
      <div className="rounded-2xl border border-landing-line bg-white p-6 text-center" role="status">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-landing-tint"><CheckCircle2 className="h-7 w-7 text-landing-brand" /></div>
        <h2 className="mt-4 text-[20px] font-extrabold">{k.doneTitle}</h2>
        <p className="mt-2 text-[14.5px] leading-[1.7] text-landing-ink3">{k.done}</p>
        {result?.omitted.length > 0 && <p className="mt-3 rounded-lg bg-landing-page p-3 text-left text-[13.5px] leading-[1.6] text-landing-ink3">첨부하지 못한 파일이 있습니다: {result.omitted.join(', ')}. 담당자가 받을 방법을 따로 안내드립니다.</p>}
        <button type="button" onClick={() => { setStatus('idle'); setResult(null); setFiles([]); setV((x) => ({ ...x, detail: '', quantity: '' })); }} className="mt-5 rounded-[9px] border border-landing-line3 px-5 py-2.5 text-[14px] font-bold hover:border-landing-brand hover:text-landing-brand">{k.again}</button>
      </div>
    );
  }

  const busy = status === 'sending';
  return (
    <form onSubmit={(e) => { e.preventDefault(); send(true); }} className="rounded-2xl border border-landing-line bg-white p-5 shadow-[0_10px_32px_rgba(23,23,25,.06)] sm:p-6">
      <h2 className="text-[19px] font-extrabold tracking-[-.4px]">{k.title}</h2>
      <div className="mt-4 space-y-2">
        {files.map((f, i) => (
          <div key={`${f.name}${f.size}`} className="flex items-center gap-2 rounded-[9px] bg-landing-tint-soft px-3 py-2 text-[13.5px]">
            <Paperclip className="h-4 w-4 shrink-0 text-landing-brand" />
            <span className="min-w-0 flex-1 truncate font-semibold">{f.name}</span>
            <span className="shrink-0 text-landing-muted">{fmtMb(f.size)}</span>
            <button type="button" aria-label={`${f.name} 빼기`} disabled={busy} onClick={() => setFiles(files.filter((_, n) => n !== i))} className="-mr-1 flex h-8 w-8 items-center justify-center rounded text-landing-muted hover:text-landing-ink"><X className="h-4 w-4" /></button>
          </div>
        ))}
        {files.length < ATTACH_MAX_FILES && (
          <FileDropArea onFiles={add} disabled={busy}>
            <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[9px] border border-dashed border-landing-tint-border px-3 py-2 text-[13.5px] font-semibold text-landing-brand focus-within:outline focus-within:outline-2 focus-within:outline-landing-brand">
              <input type="file" multiple accept={k.accept} className="sr-only" disabled={busy} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
              {files.length ? '파일 더 붙이기' : k.attach} ({files.length}/{ATTACH_MAX_FILES})
            </label>
          </FileDropArea>
        )}
        {refused.map((m) => <p key={m} className="text-[13px] text-landing-danger">{m}</p>)}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <InquiryField label="회사명 *" value={v.company} onChange={set('company')} autoComplete="organization" required maxLength={200} />
        <InquiryField label="이름 *" value={v.contact_name} onChange={set('contact_name')} autoComplete="name" required maxLength={100} />
        <InquiryField label="전화번호 *" type="tel" value={v.phone} onChange={set('phone')} autoComplete="tel" required maxLength={50} />
        <InquiryField label="이메일 *" type="email" value={v.email} onChange={set('email')} autoComplete="email" required maxLength={200} />
      </div>
      <div className="mt-3.5 space-y-3.5">
        {k.quantity && <InquiryField label={k.quantity === true ? '예상 수량 *' : '예상 수량 (선택)'} value={v.quantity} onChange={set('quantity')} placeholder="예: 3,000개, 시제품 5개" required={k.quantity === true} maxLength={200} />}
        <InquiryField label={k.detail} textarea value={v.detail} onChange={set('detail')} placeholder={k.detailPh} maxLength={4000} />
      </div>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" value={v.website} onChange={set('website')} className="absolute -left-[9999px] h-0 w-0 opacity-0" aria-hidden />
      <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-[13px] leading-[1.6] text-landing-ink3">
        <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} className="mt-[3px] h-[18px] w-[18px] shrink-0 accent-[#0066FF]" />
        <span>{k.consent}</span>
      </label>
      {err && <p role="alert" className="mt-3 rounded-lg bg-landing-danger-bg px-3 py-2 text-[13.5px] text-landing-danger">{err}</p>}
      {canSkipFiles && <button type="button" onClick={() => send(false)} className="mt-2 w-full rounded-[9px] border border-landing-line3 py-2.5 text-[14px] font-bold">파일 없이 문의만 보내기</button>}
      <button type="submit" disabled={busy} className="mt-4 w-full rounded-[11px] bg-landing-ink py-[14px] text-[15.5px] font-bold text-white hover:bg-landing-brand-hover disabled:opacity-60">{busy ? '보내는 중…' : k.submit}</button>
      <p className="mt-3 text-[12.5px] leading-[1.6] text-landing-muted">{k.foot}</p>
    </form>
  );
}
