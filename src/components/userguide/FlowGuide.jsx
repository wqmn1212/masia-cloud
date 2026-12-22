import React, { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { serviceGuideContent } from '@/components/guide/serviceGuideContent';
import { HERO } from '@/components/userguide/userGuideContent';
import GuideIntro from '@/components/guide/GuideIntro';
import GuideOutline from '@/components/guide/GuideOutline';
import GuideStep from '@/components/guide/GuideStep';

/** 업무 순서 9단계 (예전 '서비스 사용 가이드'). 주소 끝 #guide-<단계> 로 바로 갈 수 있다 */
export default function FlowGuide({ lang, user }) {
  const zh = lang === 'zh';
  const t = (p) => (zh ? p[1] : p[0]);
  const content = serviceGuideContent[lang] || serviceGuideContent.ko;
  const [active, setActive] = useState(content.steps[0].id);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
  }, []);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      let current = content.steps[0].id;
      for (const step of content.steps) {
        const element = document.getElementById(`guide-${step.id}`);
        if (element && element.getBoundingClientRect().top <= 190) current = step.id;
      }
      setActive(current);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); };
  }, [content]);
  return (
    // break-keep 은 한국어 낱말 단위 줄바꿈. 중국어에 쓰면 쉼표에서만 줄이 바뀐다
    <div className={`w-full min-w-0 space-y-5 [overflow-wrap:anywhere] ${zh ? '' : 'break-keep'}`}>
      <GuideIntro content={content} />
      <Card className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 text-body">
          {HERO.flow.map((f, i) => <React.Fragment key={i}>{i > 0 && <span className="text-muted-foreground">→</span>}<span className="rounded bg-primary/10 px-2 py-1 font-medium text-primary">{i + 1}. {t(f)}</span></React.Fragment>)}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {HERO.roles.map(([r, d], i) => <div key={i} className="rounded-md border p-3"><div className="text-body font-semibold">{t(r)}</div><div className="mt-1 text-label text-muted-foreground">{t(d)}</div></div>)}
        </div>
      </Card>
      <GuideOutline content={content} active={active} />
      <div className="space-y-6">{content.steps.map((step, index) => <GuideStep key={step.id} step={step} index={index} content={content} user={user} />)}</div>
      <footer className="rounded-xl border border-dashed px-5 py-6 text-center">
        <h2 className="text-title font-semibold">{content.footer}</h2>
        <p className="mx-auto mt-2 max-w-2xl text-body leading-7 text-muted-foreground">{content.footerBody}</p>
      </footer>
    </div>
  );
}
