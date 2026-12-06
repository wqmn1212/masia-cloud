// 업무 카드 첨부 → 시제품 자료함 항목 (원본은 복사하지 않고 같은 비공개 파일을 가리킨다)
export const categoryOf = (name) => {
  const n = String(name || '').toLowerCase();
  if (/\.(stp|step|stl|igs|iges|obj|3mf)$/.test(n)) return 'MODEL3D';
  if (/\.(dwg|dxf)$/.test(n)) return 'DRAWING';
  if (/\.(png|jpe?g|webp|gif|heic)$/.test(n)) return 'PHOTO';
  if (/\.(kicad_pcb|pcb|asc|opj|brd|gbr|zip)$/.test(n)) return 'PCB';
  if (/\.(xlsx?|csv)$/.test(n)) return 'BOM_FILE';
  return 'REFERENCE';
};

export const isPrivateAttachment = (a) => !!(a?.file_url && !/^https?:/i.test(a.file_url));

export function toProtoEntry(a, note) {
  return { id: `card-${a.id}`, name: a.file_name || '첨부 파일', uri: a.file_url, category: categoryOf(a.file_name), note, uploaded_at: new Date().toISOString(), uploaded_by_name: a.uploader_name || '업무 카드' };
}

/** 자료함에 없는 첨부만 붙인 새 files 배열과 추가 개수 */
export function mergeProtoFiles(files, attachments, note) {
  const have = files || [];
  const seen = new Set(have.flatMap((f) => [f.id, f.uri]));
  const add = (attachments || []).filter(isPrivateAttachment).map((a) => toProtoEntry(a, note)).filter((f) => !seen.has(f.id) && !seen.has(f.uri));
  return { files: [...have, ...add], added: add.length };
}