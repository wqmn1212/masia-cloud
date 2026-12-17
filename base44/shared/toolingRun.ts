import { privateUri } from './toolingAccess.ts';

const str = (v, max=1500) => typeof v === 'string' ? v.trim().slice(0,max) : '';
const day = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const email = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const attachment = (p) => {
  const name = str(p?.name,240), uri = str(p?.file_uri,1024);
  return /\.(pdf|png|jpe?g|webp|xlsx|csv|txt|step|stp|stl|zip)$/i.test(name) && privateUri(uri) ? { name, file_uri: uri } : null;
};

export function nextTooling(run, p, actor, manager, factory) {
  const error = (message, status=400) => ({ error: message, status });
  const at = new Date().toISOString();
  const note = str(p.note);
  const current = run.stage;
  const evidence = attachment(p.file);
  const event: any = { id: crypto.randomUUID(), at, actor: actor.id, by: str(actor.full_name || actor.email,120), stage: current, action: p.action, note };
  let change: any;
  if (current === 'DONE') return error('양산 인계가 완료된 기록은 변경할 수 없습니다.',409);
  if (factory && p.action !== 'submit') return error('제출만 할 수 있습니다.',403);
  if (p.action === 'plan') {
    const person = str(p.person,100);
    if (!person || !day(p.due)) return error('담당자와 예정일을 입력하세요.');
    change = { schedule: { ...run.schedule, [current]: { person, due: p.due } } };
    event.note = `${person} · ${p.due}`;
  } else if (p.action === 'dfm' && current === 'DFM') {
    const material = str(p.material,120), construction = str(p.construction,600), cavities = Number(p.cavities);
    if (!note || !material || !construction || !p.drawing || !Number.isInteger(cavities) || cavities < 1 || cavities > 512 || !day(p.due) || p.checked !== true) return error('검토한 도면, DFM 근거, 재료, 금형 구성, 캐비티, 납기와 사람의 확인을 입력하세요.');
    change = { stage: 'QUOTES', spec: { material, construction, cavities, due: p.due, drawing: p.drawing, dfm: note } };
    event.file = evidence;
  } else if (p.action === 'quote' && current === 'QUOTES') {
    const supplier = str(p.supplier,100), currency = p.currency, amount = Number(p.amount);
    if (!(supplier && Number.isFinite(amount) && amount > 0 && amount < 1e12 && ['USD','CNY','KRW'].includes(currency) && day(p.due) && evidence)) return error('공장, 견적 금액·통화, 납기와 견적서를 입력하세요.');
    if ((run.quotes || []).length >= 30) return error('견적은 최대 30건까지 기록할 수 있습니다.');
    const quote = { id: event.id, supplier, amount, currency, due: p.due, note, file: evidence };
    change = { quotes: [...(run.quotes || []), quote] };
    event.note = `${supplier} · ${amount} ${currency} · ${p.due}${note ? ` · ${note}` : ''}`;
  } else if (p.action === 'select' && current === 'QUOTES') {
    if (!note || !run.quotes?.some(q => q.id === p.quote_id)) return error('견적과 선정 근거를 입력하세요.');
    change = { stage: 'APPROVAL', selected: p.quote_id };
  } else if (p.action === 'approve' && current === 'APPROVAL') {
    if (!manager) return error('대표·팀 관리자만 승인할 수 있습니다.',403);
    if (!note || !['pass','revise'].includes(p.decision)) return error('승인 또는 반려 사유를 입력하세요.');
    change = p.decision === 'pass' ? { stage: 'ORDER' } : { stage: 'QUOTES', selected: '' };
    event.decision = p.decision;
  } else if (p.action === 'order' && current === 'ORDER') {
    if (!manager) return error('대표·팀 관리자만 발주 확인을 기록할 수 있습니다.',403);
    // 공장은 앱 계정이 없다 → 발주 뒤 서버가 공장 제출 링크·PIN 을 만든다 (toolingRun 함수). 공장 연락처는 기록용(선택)
    const address = str(p.factory_email,254).toLowerCase();
    if (address && !email(address)) return error('공장 연락처 이메일 형식을 확인하세요.');
    if (!note || !evidence || p.checked !== true) return error('실제 발주 번호·공장 확인과 발주 증빙을 입력하세요.');
    change = { stage: 'BUILD', ...(address ? { factory_email: address } : {}) };
    event.file = evidence;
  } else if (p.action === 'relink' && ['BUILD','TRIAL'].includes(current)) {
    if (!manager) return error('대표·팀 관리자만 공장 링크를 다시 만들 수 있습니다.',403);
    change = {};
    event.note = note || '공장 제출 링크·PIN 재발급';
  } else if (p.action === 'submit' && ['BUILD','TRIAL'].includes(current)) {
    if (!factory) return error('지정된 공장 계정으로 제출하세요.',403);
    if (run.submission) return error('이미 검토 대기 중인 제출물이 있습니다.',409);
    const sample = str(p.sample,100), test = str(p.test,1500);
    if (!note || !evidence || (current === 'TRIAL' && (!sample || !test))) return error('진행 내용과 증빙을 첨부하세요. 시사출은 샘플 번호와 측정·시험 결과도 필요합니다.');
    event.file = evidence;
    if (current === 'TRIAL') Object.assign(event,{ sample,test });
    change = { submission: event };
  } else if (p.action === 'review' && ['BUILD','TRIAL'].includes(current)) {
    if (!run.submission || !note || !['pass','revise'].includes(p.decision)) return error('제출물과 승인 또는 수정 요청 사유가 필요합니다.');
    event.decision = p.decision;
    event.ref = run.submission.id;
    change = { submission: null, ...(p.decision === 'pass' ? { stage: current === 'BUILD' ? 'TRIAL' : 'HANDOFF' } : {}) };
  } else if (p.action === 'handoff' && current === 'HANDOFF') {
    if (!manager) return error('대표·팀 관리자만 양산 인계를 확정할 수 있습니다.',403);
    const approved = (stage) => run.history.findLast(e => e.stage === stage && e.action === 'review' && e.decision === 'pass');
    const build = approved('BUILD'), trial = approved('TRIAL');
    if (!build || !trial || !note || !evidence || p.checked !== true) return error('승인된 제작·시사출 기록과 인계 증빙 및 확인이 필요합니다.');
    event.file = evidence;
    change = { stage: 'DONE', handoff: { build: build.ref, trial: trial.ref, note, at, file: evidence } };
  } else return error('현재 단계에서 할 수 없는 작업입니다.',409);
  if ((run.history || []).length >= 180) return error('이력 기록 한도에 도달했습니다.',409);
  return { change: { ...change, revision: run.revision + 1, history: [...(run.history || []), event] } };
}

// 공장 제출 화면에 보여 줄 것만 (사양·견적·다른 공장·도면은 넣지 않는다)
export const factoryView = (r) => ({ project_title: r.project_title, stage: r.stage, revision: r.revision, schedule: r.schedule, pending: !!r.submission, feedback: (r.history || []).filter((e) => e.stage === r.stage && e.action === 'review').map(({ decision, note, at }) => ({ decision, note, at })) });
// 직원 화면에도 링크·PIN 해시는 내보내지 않는다
export const staffView = (r) => { if (!r) return r; const { factory_token_hash, factory_pin_hash, factory_failed_pin_count, factory_locked_until, ...rest } = r; return { ...rest, factory_link_ready: !!factory_token_hash }; };
