// '오늘 할 일'(/my-work) 한 화면의 목록을 만드는 순수 함수. 화면과 scripts/check-today-work.mjs 가 함께 쓴다.
// 모으는 곳: 오늘 요약(getOpsDigest) · 내가 책임자인 카드의 다음 할 일 · 관리자 할 일(대표·팀 관리자·마스터만)
// 같은 일이 두 곳에서 오면 한 줄만 남긴다. 어느 일이 급한지 정하는 기준은 각 계산(opsDigest · adminInbox)을 그대로 쓴다.
export const GROUPS = ['late', 'today', 'week', 'wait'];
export const GROUP_LABEL = {
  late: ['늦은 일', '已逾期'],
  today: ['오늘 할 일 · 확인할 것', '今天要做 · 待确认'],
  week: ['곧 다가오는 일', '即将到期'],
  wait: ['답을 기다리는 일', '等待回复'],
};
export const WEEK_DAYS = 7;
const DAY = 86400000;
const diff = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const DIGEST_GROUP = { due_today: 'today', to_check: 'today', client_wait: 'wait', factory_wait: 'wait', opportunity: 'week' };
const DIGEST_TAG = { due_today: ['오늘 마감', '今日截止'], risk: ['일정', '进度'], client_wait: ['고객 대기', '等待客户'], factory_wait: ['공장 대기', '等待工厂'], to_check: ['확인', '待确认'], opportunity: ['영업 기회', '销售机会'] };
const STAGE = { DOWN_PAYMENT: ['선금', '首款'], INTERIM_PAYMENT: ['중도금', '中期款'], BALANCE_PAYMENT: ['잔금', '尾款'] };
export const isActiveCard = (c) => !['DONE', 'CANCELLED'].includes(c.status);
const lateBadge = (n) => (n > 0 ? [`${n}일 지남`, `逾期${n}天`] : null);

function fromDigest(digest) {
  return Object.entries(digest?.sections || {}).flatMap(([k, list]) => (list || []).map((r, i) => ({
    key: `d-${k}-${i}`, scope: 'mine', source: k,
    group: k === 'risk' ? (r.days > 0 ? 'late' : 'week') : DIGEST_GROUP[k] || 'today',
    tag: DIGEST_TAG[k] || DIGEST_TAG.to_check,
    title: [r.card_title || '', r.card_title_cn || r.card_title || ''], text: [r.ko, r.cn || r.ko],
    days: r.days || 0, card_id: r.card_id || '', to: r.href || '',
  })));
}

function fromCards(cards, today, covered) {
  return cards.filter(isActiveCard).flatMap((c) => {
    const base = { scope: 'mine', source: 'card', card_id: c.id, title: [c.title || '', c.title_cn || c.title || ''], tag: ['다음 할 일', '下一步'], to: '' };
    const out = [];
    if (c.next_action_due) {
      const left = diff(today, c.next_action_due);
      const text = c.next_action ? [c.next_action, c.next_action] : ['다음 할 일 내용이 비어 있습니다', '下一步内容为空'];
      if (left <= WEEK_DAYS) out.push({ ...base, key: `c-${c.id}`, group: left < 0 ? 'late' : left === 0 ? 'today' : 'week', text, days: left < 0 ? -left : 0, due: c.next_action_due, badge: left < 0 ? lateBadge(-left) : left > 0 ? [`${left}일 남음`, `剩${left}天`] : null });
    }
    // 요약에 일정 줄이 이미 있으면 카드 지연을 또 적지 않는다
    if ((c.delay_days > 0 || c.overdue_steps > 0) && !covered.has(c.id)) {
      out.push({ ...base, key: `l-${c.id}`, group: 'late', tag: DIGEST_TAG.risk, days: c.delay_days || 0,
        text: c.delay_days > 0 ? [`납품 ${c.delay_days}일 지연`, `交付延误${c.delay_days}天`] : [`지난 단계 ${c.overdue_steps}개`, `已逾期步骤${c.overdue_steps}个`] });
    }
    return out;
  });
}

function fromAdmin(a, today) {
  const rows = [];
  const card = (id) => { const c = a.cards?.[id]; return [c?.title || '(카드)', c?.title_cn || c?.title || '(卡片)']; };
  const both = (v) => [v || '', v || ''];
  const push = (key, group, tag, title, text, extra = {}) => rows.push({ key: `a-${key}`, scope: 'admin', group, tag, title, text, days: 0, card_id: '', to: '', ...extra });
  for (const q of a.quotes?.review || []) {
    push(`q-${q.id}`, 'today', ['견적 승인', '报价审批'], both(q.card_title || q.quote_title), [`${q.quote_title || '견적'} 승인 요청${q.requested_by_name ? ` · ${q.requested_by_name}` : ''}`, `${q.quote_title || '报价'} 待审批${q.requested_by_name ? ` · ${q.requested_by_name}` : ''}`], { source: 'quote_review', ref_card: q.card_id, to: '/admin-inbox#inbox-quotes' });
  }
  for (const q of a.quotes?.unsent || []) {
    push(`u-${q.id}`, 'today', ['견적 발송', '报价发送'], both(q.card_title || q.quote_title), q.status === 'SENT' ? [`${q.quote_title || '견적'} · 고객 공개 빠짐`, `${q.quote_title || '报价'} · 尚未对客户公开`] : [`${q.quote_title || '견적'} · 승인됨, 아직 안 보냄`, `${q.quote_title || '报价'} · 已批准，尚未发送`], { to: '/admin-inbox#inbox-quotes' });
  }
  const free = a.unassigned || [];
  if (free.length) {
    const over = free.filter((c) => c.quote_overdue).length;
    push('unassigned', over ? 'late' : 'today', ['책임자 없음', '无负责人'], [`책임자 없는 진행 카드 ${free.length}건`, `无负责人的进行中卡片 ${free.length} 张`], over ? [`견적 기한이 지난 카드 ${over}건 포함`, `其中报价逾期 ${over} 张`] : ['책임자를 정해야 알림과 아침 요약이 갑니다', '指定负责人后才会发送提醒和早间摘要'], { to: '/admin-inbox#inbox-unassigned' });
  }
  for (const f of a.accounts || []) push(`f-${f.id}`, 'today', ['공장 계좌', '工厂账户'], both(f.factory_name || '공장'), f.change_reason ? ['지급 계좌 변경 요청 확인', '核实收款账户变更申请'] : ['새 지급 계좌 확인', '核实新收款账户'], { to: '/admin-inbox#inbox-accounts' });
  const stage = (p, i) => `${(STAGE[p.stage_type] || ['결제', '付款'])[i]}${p.percentage != null ? ` ${p.percentage}%` : ''}`;
  for (const p of a.payments || []) push(`p-${p.id}`, 'today', ['입금 확인', '确认到账'], card(p.card_id), [`${stage(p, 0)} 입금 확인${p.reported ? ' · 고객이 송금했다고 알림' : ''}`, `${stage(p, 1)} 确认到账${p.reported ? ' · 客户已告知汇款' : ''}`], { card_id: p.card_id, tab: 'ship' });
  for (const p of a.overdue || []) push(`o-${p.id}`, 'late', ['결제 기한', '付款期限'], card(p.card_id), [`${stage(p, 0)} 결제 기한 지남`, `${stage(p, 1)} 付款逾期`], { card_id: p.card_id, tab: 'ship', days: -p.left, badge: lateBadge(-p.left) });
  for (const c of a.comparisons || []) push(`m-${c.card_id}`, 'today', ['고객 선택', '客户选择'], both(c.card_title), [`고객이 "${c.client_choice || ''}" 선택 · 확정 필요`, `客户选择"${c.client_choice || ''}" · 待确认`], { card_id: c.card_id, tab: 'quote' });
  for (const s of a.signatures || []) {
    const soon = s.kind === 'DUE_SOON';
    push(`s-${s.kind}-${s.contract_id}`, s.kind === 'EXPIRED' ? 'late' : soon && s.left > 0 ? 'week' : 'today', ['전자서명', '电子签名'], both(s.title),
      s.kind === 'DECLINED' ? ['고객이 수정을 요청함', '客户要求修改'] : s.kind === 'EXPIRED' ? ['서명 기한 지남', '签名已过期'] : s.left < 0 ? ['서명 기한 지남', '签名已过期'] : s.left === 0 ? ['오늘이 서명 기한', '今天截止签名'] : [`서명 기한 ${s.left}일 남음`, `签名剩${s.left}天`], { to: `/contracts?contract=${s.contract_id}` });
  }
  const nCost = (a.costs?.cards?.length || 0) + (a.costs?.shipments?.length || 0);
  if (nCost) push('costs', 'today', ['도착 원가', '到岸成本'], [`도착 원가 확정·비용 입력 ${nCost}건`, `确认到岸成本 · 填写费用 ${nCost} 项`], ['선적은 도착했고 원가 정리가 남았습니다', '货已到港，成本尚未整理'], { to: '/admin-inbox#inbox-costs' });
  for (const c of a.claims || []) {
    const late = c.factory_overdue || c.stale;
    push(`c-${c.id}`, late ? 'late' : c.wait ? 'wait' : 'today', ['불량 신고', '不良投诉'], card(c.card_id),
      [`${c.title || ''} · ${c.factory_overdue ? '공장 회신 기한 지남' : c.stale ? `접수 ${c.age}일째 그대로` : c.wait ? '공장 회신 대기' : c.promise ? '보상 반영 기록 필요' : '처리 중'}`, `${c.title || ''} · ${c.factory_overdue ? '工厂回复逾期' : c.stale ? `受理第${c.age}天未处理` : c.wait ? '等待工厂回复' : c.promise ? '需记录补偿兑现' : '处理中'}`], { card_id: c.card_id, tab: 'quality#card-claims', days: late ? c.age || 0 : 0 });
  }
  for (const r of a.factory || []) {
    const n = (r.items || []).filter((i) => i.status === 'SUBMITTED').length;
    push(`r-${r.id}`, 'today', ['공장 제출', '工厂提交'], card(r.card_id), [`${r.factory_name || '공장'} 제출 ${n}건 확인`, `确认${r.factory_name || '工厂'}提交的 ${n} 项`], { source: 'factory_submit', ref_card: r.card_id, card_id: r.card_id, tab: 'talk#card-factory-request' });
  }
  for (const p of a.plans || []) push(`n-${p.id}`, 'week', DIGEST_TAG.opportunity, both(p.company_name), p.order_by < today ? [`${p.product_name || '상품'} 주문 권장일 지남`, `${p.product_name || '产品'} 已过建议下单日`] : [`${p.product_name || '상품'} ${p.order_by}까지 주문 권장`, `${p.product_name || '产品'} 建议${p.order_by}前下单`], { source: 'plan', card_id: p.product_key, tab: 'now', due: p.order_by });
  return rows;
}

/**
 * digest: getOpsDigest 의 digest (없으면 null) · cards: 내가 책임자인 카드 · admin: 관리자 할 일 묶음 (팀원은 null)
 * 돌려주는 값: { groups: { late, today, week, wait }, total, mine, admin }
 */
export function buildToday({ today, digest = null, cards = [], admin = null }) {
  const d = fromDigest(digest);
  const covered = new Set(d.filter((r) => r.source === 'risk').map((r) => r.card_id));
  const a = admin ? fromAdmin(admin, today) : [];
  const has = (source) => new Set(a.filter((r) => r.source === source).map((r) => r.ref_card));
  const reviewed = has('quote_review'); const submitted = has('factory_submit');
  // 요약에도 있고 관리자 할 일에도 있는 일은 바로 처리할 수 있는 관리자 할 일 쪽을 남긴다
  const rest = d.filter((r) => !(r.source === 'to_check' && ((/^견적 승인 대기/.test(r.text[0]) && reviewed.has(r.card_id)) || (/^공장 제출/.test(r.text[0]) && submitted.has(r.card_id)))));
  const plans = digest ? a.filter((r) => r.source !== 'plan') : a;
  const rows = [...plans, ...rest, ...fromCards(cards, today, covered)];
  const groups = Object.fromEntries(GROUPS.map((g) => [g, rows.filter((r) => r.group === g)]));
  groups.late.sort((x, y) => y.days - x.days);
  groups.week.sort((x, y) => String(x.due || '9999').localeCompare(String(y.due || '9999')));
  return { groups, total: rows.length, mine: rows.filter((r) => r.scope === 'mine').length, admin: rows.filter((r) => r.scope === 'admin').length };
}
