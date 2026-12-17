import React from 'react';
import ToolingForm from '@/components/prototype/tooling/ToolingForm';
import { ToolingFile } from '@/components/prototype/tooling/ToolingHistory';

const note = (label) => ['note', label, 'memo'];
const due = (label) => ['due', label, 'date'];
export default function ToolingActions({ run, manager, send, drawing }) {
  const { stage, quotes=[], submission }=run;
  if(stage==='DFM') return <><p className="text-label">검토 도면: {drawing?.name || '위 ‘내 비공개 도면’에서 선택하세요.'}</p><ToolingForm title="DFM·제조 사양 확정" action="dfm" send={send} disabled={!drawing} extra={{drawing_id:drawing?.id}} check="도면 버전과 미검증 항목을 확인했고, 제작 사양을 직접 검토했습니다." fields={[["material","부품 재료·등급"],["construction","금형 구성·강재·게이트·이젝터 등"],["cavities","캐비티 수","number"],due('목표 납기'),note('DFM 판정·근거·잔여 위험')]} /></>;
  if(stage==='QUOTES'||stage==='APPROVAL'||stage==='ORDER') return <>
    <div className="overflow-auto rounded-lg border"><table className="w-full text-left text-label"><thead className="bg-muted"><tr>{['공장','견적','납기','조건·증빙'].map(s=><th key={s} className="px-3 py-2">{s}</th>)}</tr></thead><tbody>{quotes.map(q=><tr key={q.id} className="border-t"><td className="px-3 py-2">{q.supplier}{run.selected===q.id && ' · 선정'}</td><td className="px-3 py-2">{q.amount.toLocaleString()} {q.currency}</td><td className="px-3 py-2">{q.due}</td><td className="px-3 py-2">{q.note}<ToolingFile file={q.file}/></td></tr>)}{!quotes.length && <tr><td colSpan={4} className="p-3 text-muted-foreground">등록된 견적이 없습니다.</td></tr>}</tbody></table></div>
    {stage==='QUOTES' && <><ToolingForm title="공장 견적 등록" action="quote" send={send} fields={[["supplier","공장명"],["amount","견적 금액","number"],["currency","통화","select",['USD','CNY','KRW'].map(x=>[x,x])],due('제안 납기'),note('조건·제외 항목 (없으면 없음)')]} file="공장 견적서" />{quotes.length>0 && <ToolingForm title="견적 선정·승인 요청" action="select" send={send} fields={[["quote_id","선정 견적","select",quotes.map(q=>[q.id,`${q.supplier} · ${q.amount} ${q.currency}`])],note('선정 근거')]} />}</>}
    {stage==='APPROVAL' && (manager ? <ToolingForm title="내부 발주 승인" action="approve" send={send} fields={[note('승인 또는 수정 요청 사유')]} /> : <p className="text-label">대표·팀 관리자 승인 대기 중입니다.</p>)}
    {stage==='ORDER' && (manager ? <ToolingForm title="실제 발주 확인 기록" action="order" send={send} fields={[["factory_email","제출을 담당할 공장 계정 이메일","email"],note('발주 번호·발주일·공장 수락 근거')]} file="발주 및 공장 확인 증빙" check="앱 밖에서 실제 발주했고 공장 담당자가 수락했습니다." /> : <p className="text-label">대표·팀 관리자의 실제 발주 확인을 기다리는 중입니다.</p>)}
  </>;
  if(['BUILD','TRIAL'].includes(stage)) return submission ? <><div className="rounded-lg border p-4 space-y-2"><p className="font-semibold">공장 제출 · 검토 대기</p><p className="whitespace-pre-wrap text-body">{submission.note}</p>{submission.sample && <p className="whitespace-pre-wrap text-body">샘플 {submission.sample} · {submission.test}</p>}<ToolingFile file={submission.file}/></div><ToolingForm title="공장 제출물 검토" action="review" send={send} fields={[note('승인 근거 또는 공장에 전달할 수정 지시')]} /></> : <p className="text-label text-muted-foreground">공장의 {stage==='BUILD'?'금형 가공 증빙':'시사출 샘플·검사 결과'} 제출을 기다리는 중입니다.</p>;
  if(stage==='HANDOFF') return manager ? <ToolingForm title="양산 인계 확정" action="handoff" send={send} fields={[note('인계 대상·양산 조건·검사 기준·수령자')]} file="양산 인계 확인서" check="승인된 금형·시사출 샘플·검사 기준을 실제 인계했습니다." /> : <p className="text-label">대표·팀 관리자의 양산 인계 확인을 기다리는 중입니다.</p>;
  return null;
}