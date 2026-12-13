import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { isPrivateAttachment, mergeProtoFiles } from '../../shared/cardProtoFiles.ts';

// 업무 카드에 새 첨부가 올라오면 그 카드에 연결된 시제품 자료함에 같은 파일을 넣는다 (워크플로 전용)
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
    if (!a.card_id || !isPrivateAttachment(a)) return Response.json({ added: 0, skipped: 'not_private' });
    const projects = await svc.entities.ProtoProject.filter({ card_id: a.card_id }, '-updated_date', 20);
    let added = 0;
    for (const p of projects) {
      if (a.tenant_id && p.tenant_id !== a.tenant_id) continue;
      const merged = mergeProtoFiles(p.files, [a], '업무 카드 첨부에서 자동으로 가져옴');
      if (!merged.added) continue;
      await svc.entities.ProtoProject.update(p.id, { files: merged.files });
      added += 1;
    }
    return Response.json({ added, projects: projects.length });
  } catch (error) {
    return serverError(error, req);
  }
}