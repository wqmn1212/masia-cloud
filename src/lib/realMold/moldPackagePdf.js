// 계약 · 금형 업체 검토용 요약 PDF: 원본 → 제품 수정 버전 → 금형 설계 → 작동 · 사출 검토
import { createDoc, heading, paragraph, table, metricGrid, finish, CW } from '@/lib/reportPdf';
import { opLabel, versionLabel } from './productEdit';

const W = (r) => r.map((x) => ({ ...x, width: CW * x.width }));

export async function moldPackagePdf({ fileName, partName, version, split, sim, projectTitle }) {
  const d = await createDoc(`금형 설계 검토 요약 · ${partName}`, `${projectTitle} · 원본 ${fileName}`);
  heading(d, '1. 제품 (금형 설계 기준)');
  paragraph(d, version ? `${versionLabel(version)} · ${version.by} · ${version.at?.slice(0, 10)}` : '원본 STEP 그대로 사용 (수정 없음)');
  if (version?.ops?.length) {
    table(d, W([{ label: '#', width: 0.06 }, { label: '수정', width: 0.5 }, { label: '근거', width: 0.44 }]),
      version.ops.map((o, i) => [String(i + 1), opLabel(o), o.reason || '–']));
  }
  if (version?.stats) metricGrid(d, [{ label: '수정본 크기 (mm)', value: version.stats.size.join(' × ') }, { label: '부피', value: `${version.stats.volume_cm3}cm³` }, { label: '높음 · 주의 판정', value: `${version.stats.hi ?? '–'} · ${version.stats.mid ?? '–'}` }]);
  heading(d, '2. 금형 설계');
  if (!split) paragraph(d, '아직 코어 · 캐비티를 만들지 않았습니다.');
  else {
    metricGrid(d, [
      { label: '금형 블록 (mm)', value: split.block_mm?.join(' × ') || '–' },
      { label: '캐비티 · 코어 두께', value: `${split.cavity_h} · ${split.core_h}mm` },
      { label: '수축률', value: `${split.shrink_pct}%` },
      { label: '슬라이드 · 리프터', value: String(split.mech?.slides?.length ?? 0) },
      { label: '이젝터 핀', value: `${split.mech?.pins?.length ?? 0}개` },
      { label: '게이트', value: { side: '사이드 게이트', direct: '다이렉트 게이트' }[split.feed?.type] || '–' },
    ]);
    if (split.feed?.cycle) paragraph(d, `사이클 타임 약 ${split.feed.cycle.cycle}초 (충전 ${split.feed.cycle.fill}초 · 냉각 ${split.feed.cycle.cooling ?? split.feed.cycle.cure}초 · 형개 ${split.feed.cycle.open}초)`);
    if (split.part_edits?.ops?.length) table(d, W([{ label: '금형 부품 수정', width: 0.5 }, { label: '이유', width: 0.5 }]), split.part_edits.ops.map((o) => [`${o.part === 'core' ? '코어' : '캐비티'} ${o.kind === 'cut' ? '빼기' : '더하기'} ${o.s.join('×')}mm`, o.reason || '–']));
  }
  heading(d, '3. 작동 · 간섭 검토');
  if (!sim) paragraph(d, '아직 작동 시뮬레이션 결과를 저장하지 않았습니다.');
  else {
    paragraph(d, `형개량 ${sim.open_stroke}mm (필요 ${sim.need_open}mm) · 사이클 ${sim.total_s}초${sim.cycle_assumed ? ' (대표값)' : ''} · ${sim.passed ? '간섭 없음' : '간섭 있음'}`);
    table(d, W([{ label: '검사', width: 0.6 }, { label: '결과', width: 0.2 }, { label: '겹침', width: 0.2, align: 'right' }]), sim.checks.map((c) => [c.label, c.ok ? '통과' : '간섭', `${c.overlap_mm3}mm³`]));
    paragraph(d, `가정: ${sim.assumptions.join(' / ')}`, 8.5);
    paragraph(d, `검증하지 않은 것: ${sim.unverified.join(' / ')}`, 8.5);
  }
  paragraph(d, '이 자료는 실제 STEP 형상과 정격값 · 대표 물성으로 계산한 AI 근사 초안이며 실제 물리 검증이 아닙니다. 최종 판단은 금형 업체 설계자 확인과 시사출로 합니다.', 8.5);
  finish(d, `금형검토_${partName}.pdf`, 'AEGIS 금형 설계 검토 초안 — 금형 업체 확인 전 자료');
}