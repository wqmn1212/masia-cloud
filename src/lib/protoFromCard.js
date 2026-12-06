// 업무 카드(고객 문의) → 새 시제품 요구사항 초안. 담당자가 확인·수정한 뒤 만든다 (계산만)
const line = (label, v) => (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ? '' : `${label}: ${Array.isArray(v) ? v.join(', ') : v}`);
const join = (...xs) => xs.filter(Boolean).join('\n');

const categoryOf = (name) => {
  const n = String(name || '').toLowerCase();
  if (/\.(stp|step|stl|igs|iges|obj|3mf)$/.test(n)) return 'MODEL3D';
  if (/\.(dwg|dxf)$/.test(n)) return 'DRAWING';
  if (/\.(png|jpe?g|webp|gif|heic)$/.test(n)) return 'PHOTO';
  if (/\.(kicad_pcb|pcb|asc|opj|brd|gbr|zip)$/.test(n)) return 'PCB';
  if (/\.(xlsx?|csv)$/.test(n)) return 'BOM_FILE';
  return 'REFERENCE';
};

/** 카드 첨부(비공개 저장소 파일만) → 시제품 자료함 항목. 원본은 복사하지 않고 같은 파일을 가리킨다 */
export function cardFilesToProto(attachments, byName) {
  const at = new Date().toISOString();
  return (attachments || [])
    .filter((a) => a.file_url && !/^https?:/i.test(a.file_url))
    .map((a) => ({ id: `card-${a.id}`, name: a.file_name || '첨부 파일', uri: a.file_url, category: categoryOf(a.file_name), note: '업무 카드 첨부에서 가져옴', uploaded_at: at, uploaded_by_name: a.uploader_name || byName }));
}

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