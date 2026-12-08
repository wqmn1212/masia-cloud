import { getMaterial } from '@/lib/moldReview/materials';

// 실제 STEP 기준 금형 설계 1차 (① 도면 → ② 빼기·파팅 → ③ 성형성 → ④ 수축 보정) 판정 규칙
export const PULL_OPTIONS = [
  ['auto', '자동 추천 (언더컷 최소)'], ['z+', 'Z+ (위로)'], ['z-', 'Z− (아래로)'],
  ['y+', 'Y+ (뒤로)'], ['y-', 'Y− (앞으로)'], ['x+', 'X+ (오른쪽)'], ['x-', 'X− (왼쪽)'],
];
export const UC_FIX = [['slide', '슬라이드'], ['lifter', '리프터'], ['redesign', '형상 수정 요청']];

export const defaultShrink = (materialKey) => {
  const s = getMaterial(materialKey).shrink;
  return s ? Math.round(((s[0] + s[1]) / 2) * 100) / 100 : 0;
};

/** 각 단계 통과 여부. 앞 단계가 막히면 뒤 단계도 막힌다 */
export function evaluateStages({ part, result, report, ucPlan = {}, shrinkPct, approved = new Set() }) {
  const stages = [];
  const push = (key, label, ok, notes) => {
    const blockedBy = stages.find((s) => !s.ok);
    stages.push({ key, label, ok: ok && !blockedBy, waiting: !!blockedBy, notes: blockedBy ? [`${blockedBy.label} 단계를 먼저 통과해야 합니다`] : notes });
  };
  push('load', '① 도면 불러오기', !!part && !!result,
    !part ? ['사출할 부품을 고르세요'] : !result ? ['형상을 검토하는 중입니다'] : part.molded ? ['사출 부품으로 확인했습니다'] : [`이 부품은 ${part.reason || '구매품'}으로 보입니다. 사출 부품이 맞는지 확인하세요`]);
  const uc = result?.undercuts || [];
  const unplanned = uc.filter((_, i) => !['slide', 'lifter'].includes(ucPlan[i]));
  // 복합 언더컷은 슬라이드 · 리프터로 정해도 전문가 승인이 있어야 넘어간다
  const complexWait = uc.filter((u, i) => u.complex && ['slide', 'lifter'].includes(ucPlan[i]) && !approved.has(`uc@${u.center.map((v) => Math.round(v)).join(',')}`));
  push('pull', '② 빼기 방향 · 파팅', !!result && !unplanned.length && !complexWait.length,
    !result ? [] : !uc.length ? [`${result.pull.label} 방향으로 언더컷 없이 빠집니다`]
      : unplanned.length ? [`언더컷 ${uc.length}곳 중 ${unplanned.length}곳의 해결 방법(슬라이드·리프터)이 정해지지 않았습니다. 아래 막힘 수정에서 형상을 고치거나 처리 방법을 정하세요`]
        : complexWait.length ? [`복합 언더컷 ${complexWait.length}곳은 슬라이드 · 리프터 처리에 전문가 승인이 필요합니다`]
          : [`언더컷 ${uc.length}곳 모두 슬라이드 · 리프터로 처리합니다`]);
  const highs = (report?.items || []).filter((it) => it.level === 'hi' && !['undercut', 'pull'].includes(it.id));
  const blockers = highs.filter((it) => !approved.has(it.id));
  const okByApproval = highs.filter((it) => approved.has(it.id));
  push('form', '③ 성형성 (구배 · 살 두께 · 웰드)', !!report && !blockers.length,
    !report ? [] : blockers.length ? blockers.map((it) => `높음: ${it.title.ko} — ${it.text.ko}`)
      : okByApproval.length ? okByApproval.map((it) => `전문가 승인으로 진행: ${it.title.ko}`) : ['높음 판정이 없습니다 (주의 항목은 금형 설계자 확인)']);
  const pct = Number(shrinkPct);
  push('shrink', '④ 수축 보정', pct > 0 && pct <= 3,
    pct > 0 && pct <= 3 ? [`수축률 ${pct}% 로 금형 안쪽 형상을 키웁니다`] : ['수축률을 0 초과 3% 이하로 정하세요']);
  return { stages, blockers, passed: stages.every((s) => s.ok) };
}

/** 금형 안쪽(캐비티) 치수 = 제품 치수 × (1 + 수축률) */
export const cavitySize = (size, pct) => size.map((v) => Math.round(v * (1 + Number(pct || 0) / 100) * 100) / 100);

/** 원본 STEP 수정 요청 문안 (한·중) */
export function fixRequestText({ fileName, partName, blockers, uc, ucPlan }) {
  const redesign = uc.map((u, i) => ({ u, i })).filter(({ i }) => ucPlan[i] === 'redesign');
  const ko = [`[금형 설계 전 형상 수정 요청] ${partName} (${fileName})`,
    ...blockers.map((it) => `- ${it.title.ko}: ${it.text.ko}`),
    ...redesign.map(({ u, i }) => `- 언더컷 ${i + 1}: 면적 ${Math.round(u.area)}mm², 깊이 ${Math.round(u.depth * 10) / 10}mm — 빼기 방향으로 빠지도록 형상 변경`)];
  const zh = [`[模具设计前形状修改请求] ${partName} (${fileName})`,
    ...blockers.map((it) => `- ${it.title.zh}: ${it.text.zh}`),
    ...redesign.map(({ u, i }) => `- 倒扣 ${i + 1}: 面积 ${Math.round(u.area)}mm², 深 ${Math.round(u.depth * 10) / 10}mm — 请修改形状以便沿脱模方向脱出`)];
  return `${ko.join('\n')}\n\n${zh.join('\n')}`;
}