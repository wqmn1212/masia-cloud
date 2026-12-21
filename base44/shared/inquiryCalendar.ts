// 문의 접수 시 연결된 구글 캘린더(공유 연결)에 '문의 당일 종일' 상담 일정을 만든다
import { appUrl } from './emailLayout.ts';

const kstToday = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const nextDay = (d: string) => new Date(new Date(`${d}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);

export async function createInquiryEvent(svc: any, lead: any, typeLabel: string) {
  const { accessToken } = await svc.connectors.getConnection('googlecalendar');
  const day = kstToday();
  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      summary: `[상담] ${lead.company} · ${typeLabel}`,
      description: [
        `담당자: ${lead.contact_name}`,
        `연락처: ${lead.phone}`,
        `이메일: ${lead.email}`,
        lead.utm_source === 'guide' && lead.utm_campaign ? `보고 온 가이드: ${appUrl(`/guides/${lead.utm_campaign}`)}` : '',
        '',
        `문의 보기: ${appUrl(`/leads?lead=${lead.id}`)}`,
      ].filter((l) => l !== null).join('\n'),
      start: { date: day },
      end: { date: nextDay(day) },
      transparency: 'transparent',
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`calendar ${res.status}`);
  const ev = await res.json();
  return { id: ev.id as string, url: ev.htmlLink as string };
}