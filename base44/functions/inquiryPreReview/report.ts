// 문의 기반 사전 검토 → 고객용 "미팅 전 사전 검토 보고서" 초안 (마크다운). 원가·공장명·내부 메모는 넣지 않는다
const VERDICT = { PASS: '제작 가능', CONDITIONAL: '조건부 가능 (확인 필요)', FAIL: '설계 보완 후 가능' };
const SEV = { HIGH: '높음', MEDIUM: '보통', LOW: '낮음' };
const bullets = (xs) => (xs || []).filter(Boolean).map((x) => `- ${String(x).replace(/\n/g, ' ')}`).join('\n');

export function buildPreReviewReport({ title, clientName, out, fileNames }) {
  const finds = (out.findings || []).map((f) => `- **${f.title || ''}** (중요도 ${SEV[f.severity] || '-'})${f.detail ? ` — ${f.detail.replace(/\n/g, ' ')}` : ''}${f.recommendation ? `\n  - 제안: ${f.recommendation.replace(/\n/g, ' ')}` : ''}`);
  return [
    `# ${title} 미팅 전 사전 검토 보고서`,
    `${clientName ? `${clientName} 귀중 · ` : ''}작성일 ${new Date().toISOString().slice(0, 10)}`,
    '## 1. 요청 내용 요약',
    out.understanding || '-',
    fileNames.length ? `검토한 자료: ${fileNames.join(', ')}` : '첨부 자료 없이 문의 내용만으로 검토했습니다.',
    '## 2. 제작 가능성 종합',
    `**${VERDICT[out.verdict] || '검토 중'}**`,
    out.summary || '',
    '## 3. 검토 의견',
    finds.length ? finds.join('\n') : '특별한 위험 요소를 찾지 못했습니다.',
    '## 4. 추천 제작 방식',
    bullets(out.recommended_process) || '-',
    '## 5. 미팅에서 확인할 사항',
    bullets(out.questions) || '-',
    out.assumptions?.length ? `## 6. 검토 전제\n\n${bullets(out.assumptions)}` : '',
    `## ${out.assumptions?.length ? 7 : 6}. 다음 진행`,
    bullets(out.next_steps) || '- 미팅에서 사양을 확정한 뒤 공장 견적과 일정을 안내드립니다.',
    '> 이 보고서는 보내 주신 문의 내용과 사진·도면을 바탕으로 한 사전 검토(AI 보조)입니다. 최종 판단은 실물·3D 도면 확인과 금형 업체 검토를 거쳐 확정됩니다.',
  ].filter(Boolean).join('\n\n');
}