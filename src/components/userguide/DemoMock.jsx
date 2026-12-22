import React from 'react';
import { Badge, Btn, Field, Frame, Mark } from '@/components/guide/mockKit';

/** 메뉴별 사용법의 예시 화면: menuGuideContent 의 demo 를 번호대로 그린다 */
export default function DemoMock({ ch, zh }) {
  const t = (p) => (Array.isArray(p) ? (zh ? p[1] : p[0]) : p);
  return (
    <Frame title={t(ch.title)} badge={zh ? '示例画面' : '예시 화면'}>
      {ch.demo.map((row, i) => (
        <Mark key={i} n={i + 1} className={i ? 'mt-2' : ''}>
          <div className="space-y-1.5 p-2">
            {row.text && <div>{t(row.text)}</div>}
            {row.fields && <div className={row.fields.length > 1 ? 'grid grid-cols-2 gap-1.5' : ''}>{row.fields.map(([label, value], k) => <Field key={k} label={t(label)} value={t(value)} />)}</div>}
            {(row.badges || row.btns) && (
              <div className="flex flex-wrap items-center gap-1">
                {row.badges?.map((b, k) => <Badge key={`b${k}`} tone="blue">{t(b)}</Badge>)}
                {row.btns?.map((b, k) => <Btn key={`n${k}`} primary={k === 0}>{t(b)}</Btn>)}
              </div>
            )}
          </div>
        </Mark>
      ))}
    </Frame>
  );
}
