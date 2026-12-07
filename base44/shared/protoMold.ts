// 컨셉 단계 사출·금형 규칙 계산 (입력 치수 기반). 유동 해석이 아니라 일반 설계 기준과의 비교다.
// 재질 기준은 화면의 src/lib/moldReview/materials.js 와 같은 참고값 (등급·업체별로 다르다)

const M: Record<string, any> = {
  ABS: { name: 'ABS', shrink: [0.4, 0.7], minWall: 0.9, lt: 175, rib: 0.6 },
  PCABS: { name: 'PC/ABS', shrink: [0.5, 0.7], minWall: 1.0, lt: 150, rib: 0.6 },
  PC: { name: 'PC', shrink: [0.5, 0.7], minWall: 1.0, lt: 110, rib: 0.6 },
  PMMA: { name: 'PMMA', shrink: [0.2, 0.8], minWall: 0.9, lt: 130, rib: 0.6 },
  PP: { name: 'PP', shrink: [1.0, 2.5], minWall: 0.8, lt: 250, rib: 0.5 },
  PA66: { name: 'PA66', shrink: [1.0, 2.0], minWall: 0.8, lt: 200, rib: 0.5 },
  POM: { name: 'POM', shrink: [1.8, 2.2], minWall: 0.8, lt: 150, rib: 0.5 },
  PBT: { name: 'PBT', shrink: [1.5, 2.0], minWall: 0.8, lt: 200, rib: 0.5 },
  TPU: { name: 'TPU', shrink: [0.8, 1.8], minWall: 0.8, lt: 150, rib: 0.6 },
  LSR: { name: '실리콘 LSR (액상 사출)', shrink: [2.0, 3.5], minWall: 0.3, lt: 400, rib: 1.0, rubber: true, lsr: true, draft: 0.5, moldTemp: '170~200°C', cure: [5, 5] },
  HCR: { name: '실리콘 HTV (고상 압축)', shrink: [2.5, 4.0], minWall: 0.5, lt: 120, rib: 1.0, rubber: true, lsr: false, draft: 0.5, moldTemp: '160~180°C', cure: [60, 30] },
};

// 실리콘(열경화 고무) 컨셉 규칙: 싱크·리브 비율 대신 경화 시간·버·강제 이형·이형 방식을 본다
function siliconeRuleChecks(m: any, inp: any) {
  const L = num(inp?.length_mm); const W = num(inp?.width_mm); const H = num(inp?.height_mm);
  const wall = num(inp?.wall_mm); const wallMax = num(inp?.wall_max_mm); const wallMin = num(inp?.wall_min_mm);
  const draft = num(inp?.draft_deg);
  const checks: any[] = [];
  const unknowns: string[] = [];
  const add = (severity: string, category: string, title: string, detail: string) => checks.push({ severity, category, title, detail });
  const thick = Math.max(wall || 0, wallMax || 0);
  const cure = thick ? m.cure[0] + m.cure[1] * thick : null;

  if (wall == null) unknowns.push('기본 두께 미입력 — 경화 시간·찢김을 판단하지 못했습니다');
  if ((wallMin ?? wall) != null && (wallMin ?? wall)! < m.minWall) add('MEDIUM', 'THICKNESS', '얇아서 찢김·미충전 위험', `가장 얇은 곳 ${wallMin ?? wall}mm < ${m.name} 권장 ${m.minWall}mm — 이형할 때 찢어지거나 ${m.lsr ? '버가 함께 붙기' : '압축 시 덜 차기'} 쉽습니다`);
  if (thick > 6) add('MEDIUM', 'SINK', '두꺼워 경화 시간·기포 증가', `가장 두꺼운 곳 ${thick}mm — 경화 약 ${r(cure!, 0)}초, 속이 늦게 굳어 내부 기포·덜 굳음이 생길 수 있습니다. 속 빼기 또는 진공 금형`);
  if (draft == null) unknowns.push('빼기 구배 미입력 — 실리콘은 0.5° 정도면 대부분 빠집니다');
  else if (draft < 0.25 && (H || 0) > 20) add('LOW', 'DRAFT', '깊은 벽에 구배 없음', `구배 ${draft}°, 높이 ${H}mm — 실리콘은 늘어나서 빠지지만 코어에 붙어 찢길 수 있어 0.5~1° 권장`);
  if (String(inp?.undercuts || '').trim()) add('LOW', 'UNDERCUT', '언더컷 → 강제 이형 검토', `언더컷(${String(inp.undercuts).slice(0, 80)}) — 깊이가 얕고 단순하면 슬라이드 없이 늘려서(에어 블로우) 빼낼 수 있습니다. 깊거나 날카로우면 분할 코어`);
  add('MEDIUM', 'PARTING', m.lsr ? '버(flash) 대책: 파팅 맞춤 0.005mm' : '버(flash) 후가공 필요', m.lsr ? 'LSR 은 물처럼 묽어 0.005mm 틈에도 버가 납니다. 버 없는 금형 가공, 벤트도 0.005mm 이하, 진공 금형 권장' : '압축 성형은 재료를 넘치게 넣어 버가 생깁니다. 버 홈·찢어 떼는 선을 두고 디플래싱 비용을 견적에 넣습니다');
  add('LOW', 'OTHER', '금형·성형 조건', `금형 온도 ${m.moldTemp} (히터 + 단열판, 편차 ±5°C) · ${m.lsr ? '콜드 러너 + 니들 밸브 게이트, A·B 1:1 혼합' : '프리폼 압축 (복잡하면 트랜스퍼)'}${cure ? ` · 경화 약 ${r(cure, 0)}초` : ''} · 이형은 에어 이젝트·로봇 (얇은 곳 이젝터 핀 금지) · 200°C 4시간 후경화`);

  return {
    metrics: {
      material_name: m.name, shrink_pct: m.shrink,
      shrink_mm: L != null ? [r(L * m.shrink[0] / 100), r(L * m.shrink[1] / 100)] : null,
      min_wall_mm: m.minWall, rib_max_mm: null, draft_required_deg: m.draft,
      flow_ratio: L != null && W != null && wall ? r((Math.sqrt((L / 2) ** 2 + (W / 2) ** 2) + (H || 0)) / wall, 0) : null, flow_limit: m.lt,
      mold_temp: m.moldTemp, cure_sec: cure != null ? r(cure, 0) : null,
    },
    checks, unknowns,
  };
}
export const MOLD_MATERIAL_KEYS = Object.keys(M);

const num = (v: any) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const r = (v: number, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

export function moldRuleChecks(inp: any) {
  const m = M[inp?.material] || M.ABS;
  if (m.rubber) return siliconeRuleChecks(m, inp);
  const L = num(inp?.length_mm); const W = num(inp?.width_mm); const H = num(inp?.height_mm);
  const wall = num(inp?.wall_mm); const wallMax = num(inp?.wall_max_mm); const wallMin = num(inp?.wall_min_mm);
  const rib = num(inp?.rib_mm); const draft = num(inp?.draft_deg); const texture = num(inp?.texture_depth_mm) || 0;
  const checks: any[] = [];
  const unknowns: string[] = [];
  const add = (severity: string, category: string, title: string, detail: string) => checks.push({ severity, category, title, detail });

  if (wall == null) unknowns.push('기본 살 두께 미입력 — 충전·수축·리브 비율을 판단하지 못했습니다');
  else {
    if (wall < m.minWall) add('HIGH', 'THICKNESS', '살 두께가 재질 최소값보다 얇음', `기본 살 ${wall}mm < ${m.name} 권장 최소 ${m.minWall}mm — 끝까지 차지 않을 수 있습니다(미성형)`);
    if (wall > 4) add('MEDIUM', 'SINK', '기본 살이 두꺼움', `기본 살 ${wall}mm — 4mm 를 넘으면 냉각이 늦어 수축·싱크·보이드가 생기기 쉽습니다. 살을 빼고 리브로 강성을 확보하세요`);
    if (wallMax != null && wallMax > wall) {
      const ratio = wallMax / wall;
      if (ratio > 1.5) add('HIGH', 'SINK', '두께 편차가 큼', `가장 두꺼운 곳 ${wallMax}mm 가 기본 살 ${wall}mm 의 ${r(ratio)}배 — 두꺼운 쪽이 늦게 굳어 싱크·변형 위험이 높습니다 (권장 1.25배 이내)`);
      else if (ratio > 1.25) add('MEDIUM', 'SINK', '두께 편차 주의', `가장 두꺼운 곳 ${wallMax}mm 가 기본 살의 ${r(ratio)}배 — 완만한 두께 전환(3:1 이상 경사)이 필요합니다`);
    }
    if (rib != null && rib / wall > m.rib + 0.05) add(rib / wall > 0.8 ? 'HIGH' : 'MEDIUM', 'SINK', '리브가 두꺼워 반대면 싱크 위험', `리브 ${rib}mm 는 기본 살의 ${Math.round((rib / wall) * 100)}% — ${m.name} 권장 ${Math.round(m.rib * 100)}% (${r(wall * m.rib)}mm) 이하`);
  }
  if (wallMin != null && wallMin < m.minWall) add('MEDIUM', 'THICKNESS', '가장 얇은 곳이 최소 살 미만', `최소 살 ${wallMin}mm < ${m.name} 권장 최소 ${m.minWall}mm — 그 부위가 덜 찰 수 있습니다`);

  const draftNeed = (H != null && H > 50 ? 1.5 : 1) + texture / 0.025;
  if (draft == null) unknowns.push('빼기 구배 미입력 — 취출 가능 여부를 판단하지 못했습니다');
  else if (draft < 0.5) add('HIGH', 'DRAFT', '구배가 거의 없음', `구배 ${draft}° — 금형에서 빠지지 않거나 긁힘·백화가 생깁니다. 최소 ${r(draftNeed, 1)}° 필요`);
  else if (draft < draftNeed) add('MEDIUM', 'DRAFT', '구배 부족', `구배 ${draft}° < 필요 ${r(draftNeed, 1)}° (높이${texture ? '·부식 깊이' : ''} 기준)`);

  let flowRatio: number | null = null;
  const t = wallMin ?? wall;
  if (L != null && W != null && t) {
    const path = Math.sqrt((L / 2) ** 2 + (W / 2) ** 2) + (H || 0);
    flowRatio = r(path / t, 0);
    if (flowRatio > m.lt) add('HIGH', 'FLOW', '유동 길이비 초과', `중앙 1점 게이트 가정 시 유동 길이 약 ${r(path, 0)}mm ÷ 살 ${t}mm = ${flowRatio} > ${m.name} 참고 한계 ${m.lt} — 게이트를 늘리거나 살을 키워야 합니다`);
    else if (flowRatio > m.lt * 0.8) add('MEDIUM', 'FLOW', '유동 길이비 한계 근접', `유동 길이비 약 ${flowRatio} (한계 ${m.lt}) — 게이트 위치에 따라 미성형·웰드라인이 생길 수 있습니다`);
  } else unknowns.push('가로·세로 또는 살 두께 미입력 — 유동 길이비를 계산하지 못했습니다');

  if (String(inp?.undercuts || '').trim()) add('MEDIUM', 'UNDERCUT', '언더컷 처리 필요', `언더컷(${String(inp.undercuts).slice(0, 80)}) — 슬라이드·리프터가 필요해 금형비와 납기가 늘어납니다. 형상 변경으로 없앨 수 있는지 검토하세요`);

  return {
    metrics: {
      material_name: m.name, shrink_pct: m.shrink,
      shrink_mm: L != null ? [r(L * m.shrink[0] / 100), r(L * m.shrink[1] / 100)] : null,
      min_wall_mm: m.minWall, rib_max_mm: wall != null ? r(wall * m.rib) : null,
      draft_required_deg: r(draftNeed, 1), flow_ratio: flowRatio, flow_limit: m.lt,
    },
    checks, unknowns,
  };
}