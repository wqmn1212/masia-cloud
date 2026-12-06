// 업무 카드(고객 문의) → 새 시제품 요구사항 초안. 담당자가 확인·수정한 뒤 만든다 (계산만)
const line = (label, v) => (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ? '' : `${label}: ${Array.isArray(v) ? v.join(', ') : v}`);
const join = (...xs) => xs.filter(Boolean).join('\n');

export function cardToRequirements(card) {
  const d = card?.inquiry_details || {};
  const answers = Object.entries(d.spec_answers || {}).filter(([, a]) => a !== undefined && a !== null && String(a).trim()).map(([q, a]) => `- ${q}: ${a}`);
  return {
    title: card?.title || '',
    goal: join(card?.hq_requirements, line('카테고리', d.categories), answers.length ? `고객 사양 답변\n${answers.join('\n')}` : ''),
    use_conditions: join(line('도착지', d.destination)),
    power_requirements: '',
    io_requirements: '',
    constraints: join(line('수량', d.quantity), line('목표 단가', d.target_price), line('희망 일정', d.desired_date || card?.due_date), line('인증', d.certifications), line('샘플', d.sample), line('고객사', card?.client_name)),
  };
}