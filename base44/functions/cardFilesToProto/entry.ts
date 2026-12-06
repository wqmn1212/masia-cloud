import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// 업무 카드에 새 첨부가 올라오면 그 카드에 연결된 시제품 자료함에 같은 파일을 넣는다 (워크플로 전용)
const categoryOf = (name) => {
  const n = String(name || '').toLowerCase();
  if (/\.(stp|step|stl|igs|iges|obj|3mf)$/.test(n)) return 'MODEL3D';
  if (/\.(dwg|dxf)$/.test(n)) return 'DRAWING';
  if (/\.(png|jpe?g|webp|gif|heic)$/.test(n)) return 'PHOTO';
  if (/\.(kicad_pcb|pcb|asc|opj|brd|gbr|zip)$/.test(n)) return 'PCB';
  if (/\.(xlsx?|csv)$/.test(n)) return 'BOM_FILE';
  return 'REFERENCE';
};

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' || user.is_active === false) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const { attachment_id } = await req.json().catch(() => ({}));
    if (typeof attachment_id !== 'string' || !attachment_id) return Response.json({ error: 'attachment_id is required' }, { status: 400 });
    const svc = base44.asServiceRole;
    const a = await svc.entities.CardAttachment.get(attachment_id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!a) return Response.json({ error: 'Not found' }, { status: 404 });
    // 비공개 저장소 파일만 (공개 링크 첨부는 가져오지 않는다)
    if (!a.card_id || !a.file_url || /^https?:/i.test(a.file_url)) return Response.json({ added: 0, skipped: 'not_private' });
    const projects = await svc.entities.ProtoProject.filter({ card_id: a.card_id }, '-updated_date', 20);
    const entry = { id: `card-${a.id}`, name: a.file_name || '첨부 파일', uri: a.file_url, category: categoryOf(a.file_name), note: '업무 카드 첨부에서 자동으로 가져옴', uploaded_at: new Date().toISOString(), uploaded_by_name: a.uploader_name || '업무 카드' };
    let added = 0;
    for (const p of projects) {
      if (a.tenant_id && p.tenant_id !== a.tenant_id) continue;
      const files = p.files || [];
      if (files.some((f) => f.id === entry.id || f.uri === entry.uri)) continue;
      await svc.entities.ProtoProject.update(p.id, { files: [...files, entry] });
      added += 1;
    }
    return Response.json({ added, projects: projects.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}