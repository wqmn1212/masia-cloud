import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Paperclip, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import InquiryField from '@/components/landing/InquiryField';
import FileDropArea from '@/components/files/FileDropArea';
import { getFirstTouch } from '@/lib/utmTracking';
import { refDomain } from '@/lib/guides';
import { makeDeflatedZip } from '@/lib/zipStore';
import { addAttachments, fmtMb, ATTACH_ACCEPT, ATTACH_MAX_BYTES, ATTACH_MAX_FILES, VIEWER_CONSENT } from '@/lib/stepViewer';

const EMPTY = { company: '', contact_name: '', phone: '', email: '', quantity: '', detail: '', website: '' };

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

// 10MB 가 넘는 파일은 ZIP 으로 줄인다. 그래도 넘으면 이름만 적어 보내고 담당자가 따로 받는다
async function prepare(files) {
  const attachments = [];
  const omitted = [];
  for (const f of files) {
    if (f.size <= ATTACH_MAX_BYTES) { attachments.push({ name: f.name, type: f.type, data: await toBase64(f) }); continue; }
    const zip = /\.zip$/i.test(f.name) ? null : await makeDeflatedZip([{ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }]);
    if (zip && zip.length <= ATTACH_MAX_BYTES) attachments.push({ name: `${f.name}.zip`, type: 'application/zip', data: await toBase64(new Blob([zip])) });
    else omitted.push(`${f.name} (${fmtMb(f.size)})`);
  }
  return { attachments, omitted };
}

const MESSAGE = {
  quantity: '예상 수량을 적어 주세요.',
  privacy: '개인정보 수집·이용에 동의해야 문의를 보낼 수 있습니다.',
  bot: '자동 입력으로 보여 접수하지 못했습니다. 새로고침한 뒤 직접 입력해 주세요.',
  limit_day: '오늘 보낼 수 있는 문의 수를 넘었습니다. 내일 다시 보내 주세요.',
};

export default function ViewerInquiryForm({ drawingFile, droppedFile, facts, isTeam }) {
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
  const add = (list) => { const r = addAttachments(files, list); setFiles(r.files); setRefused(r.refused); };

  const send = async (withFiles) => {
    setErr(''); setCanSkipFiles(false);
    if (!privacy) { setErr(MESSAGE.privacy); return; }
    setStatus('sending');
    try {
      const { attachments, omitted } = withFiles ? await prepare(files) : { attachments: [], omitted: files.map((f) => `${f.name} (${fmtMb(f.size)})`) };
      await base44.functions.invoke('submitInquiry', {
        ...v, form: 'step_viewer', privacy: true, inquiry_type: 'turnkey', lang: 'ko',
        attachments, omitted_files: omitted,
        drawings: files.map((f) => factsOf.current.get(f)).filter(Boolean),
        referrer: document.referrer || '',
        ...getFirstTouch(),
      });
      base44.analytics.track({ eventName: 'inquiry_submitted', properties: { interest: 'STEP_VIEWER', guide_slug: '', ref_domain: refDomain(), team: isTeam } });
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
        <h2 className="mt-4 text-[20px] font-extrabold">문의를 받았습니다</h2>
        <p className="mt-2 text-[14.5px] leading-[1.7] text-landing-ink3">담당자가 도면을 확인한 뒤 적어 주신 연락처로 답변드립니다.</p>
        {result?.omitted.length > 0 && <p className="mt-3 rounded-lg bg-landing-page p-3 text-left text-[13.5px] leading-[1.6] text-landing-ink3">첨부하지 못한 파일이 있습니다: {result.omitted.join(', ')}. 담당자가 받을 방법을 따로 안내드립니다.</p>}
        <button type="button" onClick={() => { setStatus('idle'); setResult(null); setFiles([]); setV((x) => ({ ...x, detail: '', quantity: '' })); }} className="mt-5 rounded-[9px] border border-landing-line3 px-5 py-2.5 text-[14px] font-bold hover:border-landing-brand hover:text-landing-brand">다른 문의 보내기</button>
      </div>
    );
  }

  const busy = status === 'sending';
  return (
    <form onSubmit={(e) => { e.preventDefault(); send(true); }} className="rounded-2xl border border-landing-line bg-white p-5 shadow-[0_10px_32px_rgba(23,23,25,.06)] sm:p-6">
      <h2 className="text-[19px] font-extrabold tracking-[-.4px]">이 도면으로 제조 문의</h2>
      <div className="mt-4 space-y-2">
        {files.map((f, i) => (
          <div key={`${f.name}${f.size}`} className="flex items-center gap-2 rounded-[9px] bg-landing-tint-soft px-3 py-2 text-[13.5px]">
            <Paperclip className="h-4 w-4 shrink-0 text-landing-brand" />
            <span className="min-w-0 flex-1 truncate font-semibold">{f.name}</span>
            <span className="shrink-0 text-landing-muted">{fmtMb(f.size)}</span>
            <button type="button" aria-label={`${f.name} 빼기`} disabled={busy} onClick={() => setFiles(files.filter((_, k) => k !== i))} className="-mr-1 flex h-8 w-8 items-center justify-center rounded text-landing-muted hover:text-landing-ink"><X className="h-4 w-4" /></button>
          </div>
        ))}
        {files.length < ATTACH_MAX_FILES && (
          <FileDropArea onFiles={add} disabled={busy}>
            <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[9px] border border-dashed border-landing-tint-border px-3 py-2 text-[13.5px] font-semibold text-landing-brand focus-within:outline focus-within:outline-2 focus-within:outline-landing-brand">
              <input type="file" multiple accept={ATTACH_ACCEPT} className="sr-only" disabled={busy} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
              {files.length ? '파일 더 붙이기' : '도면·사진 붙이기'} ({files.length}/{ATTACH_MAX_FILES})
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
        <InquiryField label="예상 수량 *" value={v.quantity} onChange={set('quantity')} placeholder="예: 3,000개, 시제품 5개" required maxLength={200} />
        <InquiryField label="요청 사항 (선택)" textarea value={v.detail} onChange={set('detail')} placeholder="재질, 색상, 표면 마감, 희망 납기 등" maxLength={4000} />
      </div>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" value={v.website} onChange={set('website')} className="absolute -left-[9999px] h-0 w-0 opacity-0" aria-hidden />
      <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-[13px] leading-[1.6] text-landing-ink3">
        <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} className="mt-[3px] h-[18px] w-[18px] shrink-0 accent-[#0066FF]" />
        <span>{VIEWER_CONSENT}</span>
      </label>
      {err && <p role="alert" className="mt-3 rounded-lg bg-landing-danger-bg px-3 py-2 text-[13.5px] text-landing-danger">{err}</p>}
      {canSkipFiles && <button type="button" onClick={() => send(false)} className="mt-2 w-full rounded-[9px] border border-landing-line3 py-2.5 text-[14px] font-bold">파일 없이 문의만 보내기</button>}
      <button type="submit" disabled={busy} className="mt-4 w-full rounded-[11px] bg-landing-ink py-[14px] text-[15.5px] font-bold text-white hover:bg-landing-brand-hover disabled:opacity-60">{busy ? '보내는 중…' : '문의 보내기'}</button>
      <p className="mt-3 text-[12.5px] leading-[1.6] text-landing-muted">도면의 권리는 고객에게 있으며, 이지스는 문의 상담과 견적에만 씁니다.</p>
    </form>
  );
}
