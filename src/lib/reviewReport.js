// 설계·금형·제조 검토 기록 → 고객용 검토 보고서 초안(마크다운). 원가·부품 번호·내부 메모는 넣지 않는다 (계산만)
const AREA = { CIRCUIT: '회로', MOLD: '사출·금형', BOM: '부품표', CROSS: '교차 검토' };
const SEV = { HIGH: '높음', MEDIUM: '보통', LOW: '낮음' };
const FIND_STATUS = { OPEN: '조치 중', RESOLVED: '조치 완료', DISMISSED: '해당 없음' };
const VERDICT = { PASS: '적합', CONDITIONAL: '조건부 적합', FAIL: '보완 필요' };
const TEST = { PLANNED: '예정', PASS: '합격', PARTIAL: '부분 합격', FAIL: '불합격' };
const day = (iso) => (iso ? String(iso).slice(0, 10) : '');

function designSection(reviews) {
  const r = reviews[0];
  if (!r) return '## 1. 설계 검토\n\n아직 설계 검토 기록이 없습니다.';
  const finds = (r.findings || []).filter((f) => f.status !== 'DISMISSED');
  const rows = finds.map((f) => `- [${AREA[f.area] || f.area || ''} · 중요도 ${SEV[f.severity] || '-'} · ${FIND_STATUS[f.status] || '조치 중'}] **${f.title || ''}**${f.recommendation ? ` — 조치: ${f.recommendation.replace(/\n/g, ' ')}` : ''}`);
  return [
    '## 1. 설계 검토',
    `검토일 ${day(r.created_date)} · 결과 **${VERDICT[r.verdict] || '검토 중'}**${reviews.length > 1 ? ` · 지금까지 ${reviews.length}회 검토` : ''}`,
    r.summary || '',
    rows.length ? rows.join('\n') : '지적 사항이 없습니다.',
  ].filter(Boolean).join('\n\n');
}

function moldSection(molds) {
  if (!molds.length) return '## 2. 금형·제조 검토\n\n아직 금형 검토 기록이 없습니다.';
  const blocks = molds.slice(0, 8).map((m) => {
    const s = m.summary || {};
    const issues = (m.issues || []).filter((i) => i.level === 'hi' || i.level === 'mid' || i.level === 'high' || i.level === 'caution').slice(0, 10);
    return [
      `### ${m.part_name || m.source_file_name || '부품'} (${day(m.created_date)})`,
      `재질 ${m.material || '-'} · 크기 ${(s.size_mm || []).join(' × ') || '-'} mm · 기본 두께 ${s.nominal_wall_mm ?? '-'} mm · 언더컷 ${s.undercut_count ?? 0}곳 (슬라이드 ${s.slide_count ?? 0} · 리프터 ${s.lifter_count ?? 0}) · 권장 사출기 ${s.machine_ton ? `${s.machine_ton}톤` : '-'}`,
      `주의 ${m.caution_count || 0}건 · 높음 ${m.high_count || 0}건`,
      issues.length ? issues.map((i) => `- **${i.title_ko || ''}** ${i.text_ko || ''}`).join('\n') : '',
    ].filter(Boolean).join('\n\n');
  });
  return ['## 2. 금형·제조 검토', ...blocks].join('\n\n');
}

function testSection(tests, units) {
  const done = tests.filter((t) => t.status !== 'PLANNED');
  const lines = done.slice(0, 20).map((t) => `- ${t.title} · **${TEST[t.status] || t.status}**${t.tested_at ? ` (${day(t.tested_at)})` : ''}${t.result_note ? ` · ${t.result_note.replace(/\n/g, ' ').slice(0, 200)}` : ''}`);
  const pass = units.filter((u) => u.verdict === 'PASS').length;
  const fail = units.filter((u) => u.verdict === 'FAIL').length;
  return [
    '## 3. 시험·생산 검사',
    lines.length ? lines.join('\n') : '아직 결과가 나온 시제품 시험이 없습니다.',
    units.length ? `생산 출하 검사 ${units.length}대 · 합격 ${pass} · 불합격 ${fail}` : '',
  ].filter(Boolean).join('\n\n');
}

export function buildReviewReport({ project, designReviews = [], moldReviews = [], tests = [], units = [] }) {
  return [
    `# ${project.title} 검토 보고서`,
    `작성일 ${day(new Date().toISOString())}`,
    designSection(designReviews),
    moldSection(moldReviews),
    testSection(tests, units),
    '## 4. 다음 진행\n\n- (담당자가 적어 주세요)',
    '> 이 보고서의 검토 결과는 도면·자료 기준의 사전 검토이며, 최종 판단은 시제품 시험과 금형 업체 확인을 거쳐 확정됩니다.',
  ].join('\n\n');
}