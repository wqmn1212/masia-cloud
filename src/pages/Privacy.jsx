import React from 'react';
import { useAuth } from '@/lib/AuthContext';
import useLandingLang from '@/lib/useLandingLang';
import { getHomePath } from '@/lib/menuPermissions';
import { SITE, usePageSeo } from '@/lib/guides';
import { PRIVACY_PATH } from '@/lib/homeInquiry';
import { PRIVACY_DATE, PRIVACY_HISTORY, PRIVACY_LEAD, PRIVACY_SECTIONS } from '@/lib/privacyContent';
import LandingHeader from '@/components/landing/LandingHeader';
import LandingFooter from '@/components/landing/LandingFooter';
import '@/components/landing/landingMinimal.css';

const NOTE = { en: 'This policy is written in Korean. Email us if you need help reading it.', zh: '本政策以韩文撰写。如需协助，请发送邮件与我们联系。' };

// 휴대폰에서는 표의 한 줄을 한 묶음으로 세워서 보인다 (옆으로 밀지 않게)
const Table = ({ head, rows, cols }) => (
  <div className="mt-4">
    <table className="w-full table-fixed border-collapse text-left text-body leading-[1.7] max-md:block">
      <thead className="max-md:hidden"><tr>{head.map((h, i) => <th key={h} scope="col" style={{ width: cols?.[i] }} className="border-b-2 border-landing-ink px-3 py-2.5 align-bottom font-bold first:pl-0">{h}</th>)}</tr></thead>
      <tbody className="max-md:block">
        {rows.map((r) => (
          <tr key={r[0]} className="border-b border-landing-line max-md:block max-md:py-4">
            {r.map((c, i) => (
              <td key={head[i]} className={`px-3 py-3 align-top text-landing-ink3 first:pl-0 max-md:block max-md:px-0 max-md:py-1 ${i === 0 ? 'font-bold !text-landing-ink' : ''}`}>
                {i > 0 && <span className="block text-label font-bold text-landing-muted md:hidden">{head[i]}</span>}{c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const Block = ({ b }) => {
  if (b.rows) return <Table head={b.head} rows={b.rows} cols={b.cols} />;
  if (b.list) return <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15.5px] leading-[1.8] text-landing-ink3">{b.list.map((t) => <li key={t}>{t}</li>)}</ul>;
  return <p className="mt-3 text-[15.5px] leading-[1.8] text-landing-ink3">{b.p}</p>;
};

export default function Privacy() {
  const [lang, setLang] = useLandingLang();
  const { isAuthenticated, user, navigateToLogin } = useAuth();
  usePageSeo({ title: '개인정보 처리방침 | AEGIS', description: '(주)이지스가 문의, 견적, 계약 때 받는 개인정보와 쓰는 이유, 보관 기간, 지우는 방법을 안내합니다.', url: `${SITE}${PRIVACY_PATH}` });

  return (
    <div lang={lang} className="landing-minimal font-landing text-landing-ink antialiased min-h-screen" style={{ wordBreak: 'keep-all' }}>
      <LandingHeader lang={lang} setLang={setLang} isAuthenticated={isAuthenticated} homePath={getHomePath(user)} onLogin={navigateToLogin} />
      <main lang="ko" className="mx-auto max-w-[960px] px-5 py-12 lg:px-8 lg:py-16">
        <h1 className="text-[32px] font-extrabold leading-[1.25] tracking-[-1px] md:text-[40px]">개인정보 처리방침</h1>
        <p className="mt-3 text-body text-landing-muted">시행일 {PRIVACY_DATE}</p>
        {NOTE[lang] && <p lang={lang} className="mt-4 rounded-lg bg-landing-tint-soft px-4 py-3 text-body">{NOTE[lang]}</p>}
        <p className="mt-6 text-[16px] leading-[1.8] text-landing-ink3">{PRIVACY_LEAD}</p>
        {PRIVACY_SECTIONS.map((s) => (
          <div key={s.id} id={s.id} className="mt-11 scroll-mt-28">
            <h2 className="text-[21px] font-extrabold tracking-[-.4px]">{s.h}</h2>
            {s.body.map((b, i) => <Block key={i} b={b} />)}
          </div>
        ))}
        {PRIVACY_HISTORY.length > 0 && <ul className="mt-4 text-body text-landing-muted">{PRIVACY_HISTORY.map(([d, t]) => <li key={d}>{d}: {t}</li>)}</ul>}
      </main>
      <LandingFooter lang={lang} />
    </div>
  );
}
