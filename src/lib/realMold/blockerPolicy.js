// 1차 막힘 항목 유형별 통과 기준 (보수적으로: 표에 없는 막힘은 승인으로도 넘기지 않는다)
// fix: auto = 검토 결과로 수정안을 바로 만든다 · manual = 직접 상자 편집 · mold = 금형 설계(게이트 등)에서 풀 문제 · external = 원본 CAD 수정 필요
export const POLICY = {
  undercut: { label: '언더컷', fix: 'auto', approvable: true,
    pass: '재검토에서 언더컷이 없어지거나, 슬라이드 · 리프터로 처리 방법을 정하면 통과',
    approval: '복합 언더컷(빼는 방향 여유가 좁음)을 슬라이드 · 리프터로 처리하려면 전문가 승인 필요' },
  draft: { label: '구배 부족', fix: 'auto', approvable: true,
    pass: '재검토에서 높음 판정이 없어지면 통과 (주의는 금형 설계자 확인)',
    approval: '부식 없는 짧은 측벽 등 금형 설계자가 허용하면 승인으로 진행 가능' },
  sink: { label: '수축 자국 (외관 두꺼운 부분)', fix: 'manual', approvable: true,
    pass: '두꺼운 부분 살 빼기 후 재검토에서 높음이 없어지면 통과',
    approval: '외관 수축 자국 허용을 고객 · 설계자가 확인하면 승인으로 진행 가능' },
  gate: { label: '유동 길이 초과', fix: 'mold', approvable: true,
    pass: '제품 형상 수정만으로는 풀기 어렵습니다. 살 두께를 늘리면 재검토로 통과할 수 있습니다',
    approval: '4차 게이트 계획(다점 · 핫러너)에서 해결하기로 승인하면 진행' },
  weld: { label: '외관면 웰드라인', fix: 'mold', approvable: true,
    pass: '게이트 위치를 바꿔 외관에서 웰드를 피하면 통과',
    approval: '게이트 위치 조정 또는 외관 웰드 허용을 승인하면 진행' },
};
const UNKNOWN = { fix: 'external', approvable: false, pass: '원본 CAD 에서 고친 뒤 다시 올려야 통과합니다', approval: '' };
export const policyOf = (type) => POLICY[type] || { ...UNKNOWN, label: type };
export const FIX_LABEL = { auto: '자동 수정 제안', manual: '직접 편집', mold: '금형 설계에서 해결', external: '원본 CAD 수정 필요' };

export const canApprove = (user) => ['master', 'service'].includes(user?.account_tier);
const ucKey = (u) => `uc@${u.center.map((v) => Math.round(v)).join(',')}`;

/** 지금 버전 · 부품의 승인 기록 (항목별 마지막 결정) */
export function approvalsFor(list, partKey, version) {
  const map = {};
  for (const a of list || []) if (a.part_key === partKey && a.version === version) map[a.key] = a;
  return map;
}
/** 승인으로 넘어가는 항목 키 */
export const approvedKeys = (map) => new Set(Object.values(map).filter((a) => a.status === 'approved').map((a) => a.key));

/** 1차 막힘 목록: 유형 · 심각도 · 위치 · 근거 · 기준 · 상태(open · planned · approval_needed · requested · approved) */
export function listBlockers({ result, report, ucPlan = {}, approvals = {} }) {
  if (!result || !report) return [];
  const st = (key, open) => {
    const a = approvals[key];
    if (a?.status === 'approved') return 'approved';
    if (a?.status === 'requested') return 'requested';
    return open;
  };
  const out = [];
  result.undercuts.forEach((u, i) => {
    const key = ucKey(u);
    const plan = ucPlan[i];
    const planned = ['slide', 'lifter'].includes(plan);
    out.push({
      key, type: 'undercut', index: i, severity: 'hi', label: `언더컷 ${i + 1}${u.complex ? ' (복합)' : ''}`,
      evidence: `면적 ${Math.round(u.area)}mm² · 깊이 ${Math.round(u.depth * 10) / 10}mm${plan === 'redesign' ? ' · 형상 수정으로 정함' : planned ? ` · ${plan === 'slide' ? '슬라이드' : '리프터'}로 처리` : ' · 처리 방법 미정'}`,
      show: { mode: 'under', focus: { position: u.center } }, center: u.center,
      status: planned ? (u.complex ? st(key, 'approval_needed') : 'planned') : 'open',
      approvable: planned && u.complex,
    });
  });
  for (const it of report.items.filter((x) => x.level === 'hi' && !['undercut', 'pull'].includes(x.id))) {
    const p = policyOf(it.id);
    out.push({
      key: it.id, type: it.id, severity: 'hi', label: it.title.ko, evidence: it.text.ko,
      show: it, center: it.focus?.position || null,
      status: p.approvable ? st(it.id, 'open') : 'open', approvable: p.approvable,
    });
  }
  return out;
}
/** 통과(진행 가능)로 보는 상태 */
export const PASSING = ['planned', 'approved', 'resolved'];
/** 원본 기준 막힘 → 비교용 요약 */
export const blockerSummary = (list) => list.map((b) => ({ key: b.key, label: b.label }));