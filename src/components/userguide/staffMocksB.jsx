import React from 'react';
import { Frame, Mark, Btn, Field, Badge } from '@/components/guide/mockKit';

const L = (zh, ko, cn) => (zh ? cn : ko);

export function MemberMock({ zh }) {
  return (
    <Frame title={L(zh, '생산 탭 일정 · 팀원', '日程页 · 团队成员')} badge={L(zh, '예시 화면', '示例画面')}>
      <div className="flex items-center gap-2 py-1.5">
        <span className="flex-1">{L(zh, '1차 샘플', '第一次样品')} · 왕QC</span>
        <Mark n={2} inline><span className="text-muted-foreground">10-20</span></Mark>
        <Mark n={1} inline><Btn primary>{L(zh, '완료', '完成')}</Btn></Mark>
      </div>
      <Mark n={3}><Field label={L(zh, '지연 사유', '延误原因')} value={L(zh, '금형 수정', '模具修改')} /></Mark>
      <div className="mt-2"><Mark n={4}><div className="flex items-center gap-2 py-1.5 px-1 opacity-60"><span className="flex-1">{L(zh, '선금 입금', '预付款到账')} · 김PM</span><span>10-22</span></div></Mark></div>
    </Frame>
  );
}

export function MyWorkMock({ zh }) {
  const rows = [
    [1, ['늦은 일', '已逾期'], ['LED 마스크 OEM', 'LED面罩OEM'], ['양산 · 4일 지남', '量产 · 已逾期4天'], 'text-destructive'],
    [2, ['오늘 할 일 · 확인할 것', '今天要做 · 待确认'], ['타정기 5구', '5冲压片机'], ['견적 승인 요청 · 왕리', '报价待审批 · 王丽'], 'text-primary'],
    [3, ['곧 다가오는 일', '即将到期'], ['무선 충전 패드', '无线充电板'], ['샘플 확인 · 2일 남음', '确认样品 · 剩2天'], ''],
    [4, ['답을 기다리는 일', '等待回复'], ['포장기', '包装机'], ['공장 견적서 4일째 미회신', '工厂报价单4天未回复'], 'text-warning-text'],
  ];
  return (
    <Frame title={L(zh, '오늘 할 일', '今日待办')} badge={L(zh, '예시 화면', '示例画面')}>
      <div className="space-y-1.5">{rows.map(([n, h, a, b, c]) => <Mark key={n} n={n}><div className="p-1"><div className={`text-[10px] font-semibold ${c}`}>{L(zh, ...h)}</div><div><span className="font-medium">{L(zh, ...a)}</span> <span className="text-muted-foreground">{L(zh, ...b)}</span></div></div></Mark>)}</div>
    </Frame>
  );
}

export function BoardMock({ zh }) {
  const cols = [['진행 중', '进行中'], ['검토', '审核中'], ['생산', '生产中']];
  return (
    <Frame title={L(zh, '소싱 칸반 보드', '采购看板')} badge={L(zh, '예시 화면', '示例画面')}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {cols.map(([k, c], i) => (
          <div key={k} className={`rounded bg-muted p-2 space-y-2 ${i !== 2 ? 'hidden sm:block' : ''}`}>
            <div className="font-semibold">{L(zh, k, c)}</div>
            {i === 2 ? (
              <div className="rounded border bg-card p-2 space-y-1.5"><div className="font-medium">LED 마스크 OEM</div>
                <div className="flex flex-wrap gap-2">
                  <Mark n={1} inline><span className="text-muted-foreground">▸ {L(zh, '1차 샘플', '第一次样品')}</span></Mark>
                  <Mark n={2} inline><Badge tone="red">+4{L(zh, '일', '天')}</Badge></Mark>
                  <Mark n={3} inline><Badge tone="amber">{L(zh, '지금 지연 중', '当前延误')}</Badge></Mark>
                </div></div>
            ) : <div className="h-12 rounded border bg-card" />}
          </div>
        ))}
      </div>
    </Frame>
  );
}

export function OpsMock({ zh }) {
  const items = [['지연 카드', '3'], ['다음 할 일 기한 지남', '5'], ['책임자 미지정', '2'], ['정시 납품률', '86%'], ['진행 중 카드', '12']];
  return (
    <Frame title="대시보드 · 운영 지표" badge={L(zh, '예시 화면', '示例画面')}>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-3">
        {items.map(([k, v], i) => <Mark key={k} n={i + 1}><div className="p-2"><div className="text-[10px] text-muted-foreground">{k}</div><div className="text-base font-bold">{v}</div></div></Mark>)}
      </div>
      <Mark n={6}><div className="p-2 space-y-1"><div className="font-semibold">지연 상위</div><div>LED 마스크 OEM <Badge tone="red">+4일</Badge></div><div>무선 충전 패드 <Badge tone="red">+2일</Badge></div></div></Mark>
    </Frame>
  );
}

export function AlertMock({ zh }) {
  return (
    <Frame title="알림" badge={L(zh, '예시 화면', '示例画面')}>
      <div className="flex justify-end mb-2"><Mark n={1} inline><span>🔔 <Badge tone="red">2</Badge></span></Mark></div>
      <Mark n={2}><div className="p-2"><div className="font-semibold">LED 마스크 OEM · 기한 지난 단계 1개</div><div className="text-muted-foreground">양산 시작: 계획일 2026-10-08 (담당 왕QC)</div></div></Mark>
    </Frame>
  );
}

export function HolidayMock({ zh }) {
  return (
    <Frame title="중국 휴무" badge={L(zh, '예시 화면', '示例画面')}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Field label="휴일" value="춘절 · 2027-02-05 ~ 02-13" />
        <Mark n={1}><Field label="공장 앞뒤 추가 휴무(일)" value="5" /></Mark>
        <Mark n={2}><Field label="발주 마감일" value="2027-01-15" /></Mark>
        <Mark n={3}><Field label="조휴 근무일" value="2027-01-31, 02-14" /></Mark>
        <Mark n={4}><div className="flex items-center gap-2 p-1"><input type="checkbox" checked readOnly tabIndex={-1} />고객 발주 마감 안내</div></Mark>
        <Mark n={5}><Field label="공장별 휴무" value="선전 A공장 · 11-03 ~ 11-05" /></Mark>
      </div>
    </Frame>
  );
}

export function ScheduleMock({ zh }) {
  return (
    <Frame title="생산 탭 · 견적·납품 일정 관리" badge={L(zh, '예시 화면', '示例画面')}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <Mark n={1} inline><Badge tone="amber">국경절과 겹침</Badge></Mark>
        <Mark n={2} inline><Btn>고객에게 안내</Btn></Mark>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Mark n={3}><Field label="선금 기준일" value="2026-09-20" /></Mark>
        <Mark n={4}><Field label="소요 근무일" value="35" /></Mark>
        <Mark n={5}><Field label="예정 납품일" value="2026-11-13" /></Mark>
        <Mark n={6}><div className="flex items-center gap-2 p-1"><input type="checkbox" readOnly tabIndex={-1} />직접 조정</div></Mark>
        <Mark n={7}><Field label="변경 사유" value="공장 설비 점검" /></Mark>
        <Mark n={8}><div className="p-1 text-muted-foreground">변경 이력 · 11-10 → 11-13</div></Mark>
      </div>
      <div className="mt-2 text-[10px] text-muted-foreground">일정 계획이 있는 카드는 납품일이 잠기고 생산 탭 일정에서 바뀝니다.</div>
    </Frame>
  );
}

export function ClientMock({ zh }) {
  return (
    <Frame title="고객 화면 · 진행 단계" badge={L(zh, '예시 화면', '示例画面')}>
      <Mark n={1}><div className="flex justify-between p-1.5"><span>✔ 샘플 제작</span><span className="text-muted-foreground">완료 10-20</span></div></Mark>
      <div className="mt-2"><Mark n={2}><div className="flex justify-between p-1.5 font-medium"><span>● 양산</span><span>예정 11-10</span></div></Mark></div>
      <div className="mt-2"><Mark n={3}><div className="p-1.5 text-muted-foreground">사유: 원자재 입고 지연</div></Mark></div>
    </Frame>
  );
}