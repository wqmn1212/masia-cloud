import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Paperclip, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { tx, LANDING_LANGS } from '@/lib/landingContent';
import InquiryField from './InquiryField';
import FileDropArea from '@/components/files/FileDropArea';
import { getFirstTouch } from '@/lib/utmTracking';
import { refDomain } from '@/lib/guides';
import { omittedNames, prepareAttachments } from '@/lib/inquiryAttachments';
import { addAttachments, fmtMb, ATTACH_ACCEPT, ATTACH_MAX_FILES } from '@/lib/stepViewer';
import { CONTACT_EMAIL, HOME_CONSENT, HOME_SOURCE, INQUIRY_PATH, PRIVACY_PATH, homeError, homeForm as F, homeTopic, missingField } from '@/lib/homeInquiry';

const EMPTY = { contact_name: '', contact: '', detail: '', website: '' };

// 홈 첫 문의: 이름, 이메일이나 전화번호, 만들 제품만 받는다. 수량·단가까지 적는 양식은 /inquiry (InquiryForm.jsx)
export default function ShortInquiryForm({ lang, className = '' }) {
  const [v, setV] = useState(EMPTY);
  const [files, setFiles] = useState([]);
  const [refused, setRefused] = useState([]);
  const [privacy, setPrivacy] = useState(false);
  const [status, setStatus] = useState('idle');
  const [err, setErr] = useState('');
  const [canSkipFiles, setCanSkipFiles] = useState(false);
  const [sent, setSent] = useState(null);
  const formRef = useRef(null);
  // 요금 화면·구독 구역의 문의 단추로 오면 상담 종류를 함께 보낸다 (InquiryForm 과 같은 신호를 듣는다)
  const [topic, setTopic] = useState(() => (new URLSearchParams(window.location.search).get('interest') === 'enterprise' ? { type: 'monthly', interest: 'ENTERPRISE' } : { type: 'turnkey', interest: '' }));
  useEffect(() => {
    const onPick = (e) => { const d = e.detail; setTopic(typeof d === 'string' ? { type: d, interest: '' } : { type: d?.type || 'monthly', interest: d?.interest || '' }); };
    window.addEventListener('aegis:inquiry-type', onPick);
    return () => window.removeEventListener('aegis:inquiry-type', onPick);
  }, []);
  const topicLabel = homeTopic[topic.interest] || homeTopic[topic.type];

  const set = (k) => (e) => { setErr(''); setV((x) => ({ ...x, [k]: e.target.value })); };
  const add = (list) => { const r = addAttachments(files, list, ATTACH_ACCEPT); setFiles(r.files); setRefused(r.refused); };
  const fail = (code) => { setErr(tx(homeError[code] || homeError.fail, lang)); setStatus('idle'); };

  const send = async (withFiles) => {
    setErr(''); setCanSkipFiles(false);
    const missing = missingField(v, privacy);
    if (missing) { fail(missing); formRef.current?.querySelector(`[name="${missing}"]`)?.focus(); return; }
    setStatus('sending');
    try {
      const { attachments, omitted } = withFiles ? await prepareAttachments(files) : { attachments: [], omitted: omittedNames(files) };
      const touch = getFirstTouch();
      await base44.functions.invoke('submitInquiry', {
        ...v, form: HOME_SOURCE, privacy: true, inquiry_type: topic.type, interest: topic.interest || 'UNDECIDED', lang,
        attachments, omitted_files: omitted, referrer: document.referrer || '', ...touch,
      });
      base44.analytics.track({ eventName: 'inquiry_submitted', properties: { interest: topic.interest || 'HOME_SHORT', guide_slug: touch.utm_source === 'guide' ? touch.utm_campaign || '' : '', ref_domain: refDomain() } });
      setSent({ contact: v.contact.trim(), omitted }); setStatus('done');
    } catch (e) {
      const http = e?.response?.status || e?.status;
      const code = e?.response?.data?.code || e?.data?.code;
      fail(homeError[code] ? code : http === 429 ? 'tooMany' : 'fail');
      setCanSkipFiles(withFiles && files.length > 0 && !code && http !== 429 && http !== 400);
    }
  };

  if (status === 'done') {
    return (
      <div className={`text-center ${className}`} role="status">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-landing-tint"><CheckCircle2 className="h-7 w-7 text-landing-brand" /></div>
        <h3 className="mt-4 text-[20px] font-extrabold text-landing-ink">{tx(F.doneTitle, lang)}</h3>
        <p className="mt-2 text-[15px] leading-[1.7] text-landing-ink3">{tx(F.done, lang)}</p>
        <p className="mt-2 break-all text-[17px] font-bold text-landing-ink">{sent.contact}</p>
        {sent.omitted.length > 0 && <p className="mt-3 rounded-lg bg-landing-page p-3 text-left text-[14px] leading-[1.6] text-landing-ink3">{tx(F.omitted, lang)}: {sent.omitted.join(', ')}</p>}
        <p className="mt-4 text-[14px] leading-[1.7] text-landing-ink3">{tx(F.doneMail, lang)}<br /><a href={`mailto:${CONTACT_EMAIL}`} className="font-bold text-landing-brand hover:underline">{CONTACT_EMAIL}</a></p>
        <button type="button" onClick={() => { setV((x) => ({ ...x, detail: '' })); setFiles([]); setRefused([]); setSent(null); setStatus('idle'); }} className="mt-5 min-h-[44px] rounded-[9px] border border-landing-line3 bg-white px-5 text-[14px] font-bold text-landing-ink hover:border-landing-brand hover:text-landing-brand">{tx(F.again, lang)}</button>
      </div>
    );
  }

  const busy = status === 'sending';
  const longHref = topic.interest === 'ENTERPRISE' ? `${INQUIRY_PATH}?interest=enterprise` : topic.type !== 'turnkey' ? `${INQUIRY_PATH}?type=${topic.type}` : INQUIRY_PATH;
  return (
    <form ref={formRef} noValidate className={className} onSubmit={(e) => { e.preventDefault(); if (!busy) send(true); }}>
      <h3 className="text-[19px] font-extrabold tracking-[-.4px] text-landing-ink">{tx(F.title, lang)}</h3>
      {topicLabel && (
        <p className="mt-3 inline-flex items-center gap-1 rounded-full bg-landing-ink py-1 pl-3.5 pr-1 text-[13px] font-bold text-white">
          {tx(F.type, lang)}: {tx(topicLabel, lang)}
          <button type="button" aria-label={tx(F.remove, lang)} onClick={() => setTopic({ type: 'turnkey', interest: '' })} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/20"><X className="h-3.5 w-3.5" /></button>
        </p>
      )}
      <div className="mt-4 space-y-3.5">
        <InquiryField label={tx(F.name, lang)} name="name" value={v.contact_name} onChange={set('contact_name')} placeholder={tx(F.namePh, lang)} autoComplete="name" required maxLength={100} />
        <InquiryField label={tx(F.contact, lang)} name="contact" value={v.contact} onChange={set('contact')} placeholder={tx(F.contactPh, lang)} autoComplete="email" autoCapitalize="none" required maxLength={200} />
        <InquiryField label={tx(F.detail, lang)} name="detail" textarea rows={3} value={v.detail} onChange={set('detail')} placeholder={tx(F.detailPh, lang)} required maxLength={5000} />
      </div>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" value={v.website} onChange={set('website')} className="absolute -left-[9999px] h-0 w-0 opacity-0" aria-hidden />
      <div className="mt-3.5 space-y-2">
        {files.map((f, i) => (
          <div key={`${f.name}${f.size}`} className="flex items-center gap-2 rounded-[9px] bg-landing-tint-soft px-3 py-1.5 text-[14px]">
            <Paperclip className="h-4 w-4 shrink-0 text-landing-brand" aria-hidden />
            <span className="min-w-0 flex-1 truncate font-semibold">{f.name}</span>
            <span className="shrink-0 text-landing-muted">{fmtMb(f.size)}</span>
            <button type="button" aria-label={`${f.name} ${tx(F.remove, lang)}`} disabled={busy} onClick={() => setFiles(files.filter((_, n) => n !== i))} className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded text-landing-muted hover:text-landing-ink"><X className="h-4 w-4" /></button>
          </div>
        ))}
        {files.length < ATTACH_MAX_FILES && (
          <FileDropArea onFiles={add} disabled={busy}>
            <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-[9px] border border-dashed border-landing-tint-border px-3 py-2 text-[14.5px] font-semibold text-landing-brand focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-landing-brand">
              <Paperclip className="h-4 w-4 shrink-0" aria-hidden />
              <input type="file" multiple accept={ATTACH_ACCEPT} className="sr-only" disabled={busy} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
              {tx(files.length ? F.attachMore : F.attach, lang)}
            </label>
          </FileDropArea>
        )}
        <p className="text-[13px] leading-[1.6] text-landing-muted">{tx(F.attachNote, lang)}</p>
        {lang === 'ko' && refused.map((m) => <p key={m} className="text-[13.5px] text-landing-danger">{m}</p>)}
        {lang !== 'ko' && refused.length > 0 && <p className="text-[13.5px] text-landing-danger">{tx(F.omitted, lang)}</p>}
      </div>
      <div className="mt-4 border-t border-landing-line pt-4">
        <label className="flex min-h-[28px] cursor-pointer items-center gap-2.5 text-[14.5px] font-semibold text-landing-ink">
          <input type="checkbox" name="privacy" checked={privacy} onChange={(e) => { setErr(''); setPrivacy(e.target.checked); }} className="h-5 w-5 shrink-0 accent-[#0066FF]" />
          <span>{tx(F.consent, lang)}</span>
        </label>
        <p className="mt-2 text-[12.5px] leading-[1.65] text-landing-muted">{HOME_CONSENT[LANDING_LANGS.indexOf(lang)] || HOME_CONSENT[0]} <a href={PRIVACY_PATH} target="_blank" rel="noreferrer" className="font-semibold text-landing-ink2 underline hover:text-landing-brand">{tx(F.policy, lang)}</a></p>
      </div>
      {err && <p role="alert" className="mt-3 rounded-lg bg-landing-danger-bg px-3 py-2 text-[14px] text-landing-danger">{err}</p>}
      {canSkipFiles && <button type="button" onClick={() => send(false)} className="mt-2 min-h-[44px] w-full rounded-[9px] border border-landing-line3 text-[14px] font-bold">{tx(F.noFiles, lang)}</button>}
      <button type="submit" disabled={busy} className="mt-4 w-full rounded-[11px] bg-landing-ink py-[14px] text-[15.5px] font-bold text-white hover:bg-landing-brand-hover disabled:opacity-60">{tx(busy ? F.sending : F.submit, lang)}</button>
      <a href={longHref} className="mt-2 flex min-h-[44px] items-center justify-center text-center text-[14px] font-semibold text-landing-ink2 hover:text-landing-brand hover:underline">{tx(F.long, lang)}</a>
    </form>
  );
}
