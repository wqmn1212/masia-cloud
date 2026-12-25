import React, { useState } from 'react';
import { Mail } from 'lucide-react';
import { tx } from '@/lib/landingContent';
import { CONTACT_EMAIL, mailText as M } from '@/lib/homeInquiry';

// 이메일 문의 안내. PC 에는 메일 프로그램이 없을 수 있어 주소를 글로 보이고 복사 단추를 둔다
export default function ContactEmail({ lang, className = '' }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(CONTACT_EMAIL); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* 복사가 막힌 브라우저에서는 주소를 직접 고른다 */ }
  };
  return (
    <div className={`rounded-xl border border-landing-line bg-landing-page p-5 ${className}`}>
      <h3 className="text-[16px] font-bold text-landing-ink">{tx(M.title, lang)}</h3>
      <p className="mt-1.5 text-[15px] leading-[1.7] text-landing-ink3">{tx(M.body, lang)}</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(tx(M.subject, lang))}`} className="inline-flex min-h-[44px] items-center gap-2 text-[17px] font-bold text-landing-brand hover:underline">
          <Mail className="h-[18px] w-[18px] shrink-0" aria-hidden />{CONTACT_EMAIL}
        </a>
        <button type="button" onClick={copy} className="min-h-[44px] rounded-lg border border-landing-line3 bg-white px-3.5 text-[13.5px] font-bold text-landing-ink2 hover:border-landing-brand hover:text-landing-brand">
          <span aria-live="polite">{tx(copied ? M.copied : M.copy, lang)}</span>
        </button>
      </div>
    </div>
  );
}
