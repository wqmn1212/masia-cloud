// 공장 DFM 회신 기록: mold_design.dfm = [{ id, at, by, factory, summary, sources, text, items: [{ no, ..., status, version, note }], reply }]
// status: OPEN(대기) · APPLIED(반영, version = 수정 기록 vN) · HOLD(보류) · REJECTED(반영 안 함). 회차는 최근 10개까지.
const MAX_ROUNDS = 10;
export const DFM_STATUS = {
  OPEN: { label: '대기', zh: '待定', tone: 'muted' },
  APPLIED: { label: '반영', zh: '已修改', tone: 'good' },
  HOLD: { label: '보류', zh: '暂缓', tone: 'warn' },
  REJECTED: { label: '반영 안 함', zh: '不修改', tone: 'bad' },
};
export const DFM_CAT_LABEL = { DRAFT: '구배', UNDERCUT: '언더컷', THICKNESS: '살두께', RIB_BOSS: '리브·보스', GATE: '게이트', PARTING: '파팅라인', EJECT: '이젝터', TOLERANCE: '공차', SURFACE: '표면·외관', ASSEMBLY: '조립', MATERIAL: '재질', COST: '원가·금형비', OTHER: '기타' };
export const DFM_SEV_LABEL = { HIGH: '높음', MEDIUM: '주의', LOW: '제안' };

const newId = () => `dfm_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** AI 가 정리한 회신을 새 회차로 붙인다 */
export function addRound(md, dfm, { by = '', at = new Date().toISOString() } = {}) {
  const round = {
    id: newId(), at, by, factory: dfm.factory || '', summary: dfm.summary || '', sources: dfm.sources || [], text: String(dfm.text || '').slice(0, 4000),
    items: (dfm.items || []).map((it) => ({ ...it, status: 'OPEN', version: null, note: '' })), reply: null,
  };
  return { ...md, dfm: [...(md.dfm || []), round].slice(-MAX_ROUNDS) };
}

/** 항목 하나의 상태·메모·적용 버전을 바꾼다 */
export function setItem(md, roundId, no, patch) {
  return { ...md, dfm: (md.dfm || []).map((r) => (r.id !== roundId ? r : { ...r, items: r.items.map((it) => (it.no === no ? { ...it, ...patch } : it)) })) };
}

export const setReply = (md, roundId, reply) => ({ ...md, dfm: (md.dfm || []).map((r) => (r.id === roundId ? { ...r, reply } : r)) });

/** 회차 진행 상황 */
export function roundStats(round) {
  const c = { OPEN: 0, APPLIED: 0, HOLD: 0, REJECTED: 0 };
  for (const it of round?.items || []) c[it.status] = (c[it.status] || 0) + 1;
  return { ...c, total: (round?.items || []).length, high: (round?.items || []).filter((it) => it.severity === 'HIGH' && it.status === 'OPEN').length };
}

/** 회신서 요청용 항목 (대기는 보류로 보낸다) */
export const replyInput = (round) => (round?.items || []).map((it) => ({
  no: it.no, title: it.title, original: it.original, decision: it.status === 'OPEN' ? 'HOLD' : it.status,
  change: it.status === 'APPLIED' ? it.proposal : '', version: it.version ? `v${it.version}` : '', note: it.note || it.decision_needed || '',
}));

/** 공장에 보낼 회신서 (중국어 본문 + 항목별 원문 대조). 회신 문장이 없으면 정해진 상태 문구로 채운다 */
export function replyText(round, { title = '' } = {}) {
  const r = round?.reply || {};
  const byNo = new Map((r.items || []).map((x) => [x.no, x.reply_zh]));
  const L = [`【${title} DFM 回复】${round?.factory ? ` ${round.factory}` : ''}`, ''];
  if (r.intro_zh) L.push(r.intro_zh, '');
  for (const it of round?.items || []) {
    const st = DFM_STATUS[it.status === 'OPEN' ? 'HOLD' : it.status];
    L.push(`${it.no}. [${st.zh}] ${it.original || it.title}`);
    const body = byNo.get(it.no) || (it.status === 'APPLIED' ? it.proposal_zh || '已按建议修改。' : st.zh);
    L.push(`   → ${body}${it.version && !body.includes(`v${it.version}`) ? ` (设计版本 v${it.version})` : ''}`);
  }
  if (r.closing_zh) L.push('', r.closing_zh);
  L.push('', 'AEGIS 产品开发');
  return L.join('\n');
}

/** 우리 쪽 기록용 표 (CSV, 엑셀에서 바로 열림) */
export function roundCsv(round) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['번호', '심각도', '분류', '부품', '위치', '공장 요청(원문)', '요약', '수정안', '결정', '적용 버전', '메모']];
  for (const it of round?.items || []) rows.push([it.no, DFM_SEV_LABEL[it.severity] || it.severity, DFM_CAT_LABEL[it.category] || it.category, it.part_id, it.location, it.original, it.title, it.proposal, DFM_STATUS[it.status]?.label || it.status, it.version ? `v${it.version}` : '', it.note]);
  return `﻿${rows.map((r) => r.map(q).join(',')).join('\r\n')}`;
}
