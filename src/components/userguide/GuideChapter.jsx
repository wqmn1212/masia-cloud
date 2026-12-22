import React from 'react';
import { Card } from '@/components/ui/card';
import { STAFF_MOCKS } from '@/components/userguide/staffGuideMocks';
import DemoMock from '@/components/userguide/DemoMock';

export default function GuideChapter({ ch, zh }) {
  const t = (p) => (zh ? p[1] : p[0]);
  const Mock = STAFF_MOCKS[ch.id];
  const mock = Mock ? <Mock zh={zh} /> : <DemoMock ch={ch} zh={zh} />;
  const list = (
    <ol className="space-y-2">
      {ch.points.map((p, i) => (
        <li key={i} className="flex gap-2 text-body"><span className="shrink-0 w-5 h-5 rounded-full bg-destructive text-destructive-foreground text-micro font-bold flex items-center justify-center mt-0.5">{i + 1}</span><span>{t(p)}</span></li>
      ))}
    </ol>
  );
  return (
    <Card id={`ch-${ch.id}`} className="p-5 md:p-6 scroll-mt-28">
      {ch.group && <div className="text-label font-semibold text-primary">{t(ch.group)}</div>}
      <h3 className="text-title font-bold mt-0.5">{t(ch.title)}</h3>
      <p className="text-body text-muted-foreground mt-1 mb-4">{t(ch.intro)}</p>
      <div className={ch.wide ? 'space-y-4' : 'grid lg:grid-cols-2 gap-5 items-start'}>
        {ch.wide ? <>{mock}{list}</> : <>{list}{mock}</>}
      </div>
      {ch.tips && (
        <div className="mt-4 rounded-md bg-muted p-3 text-body space-y-1">
          <div className="font-semibold">{zh ? '注意' : '알아두세요'}</div>
          {ch.tips.map((p, i) => <p key={i}>· {t(p)}</p>)}
        </div>
      )}
    </Card>
  );
}