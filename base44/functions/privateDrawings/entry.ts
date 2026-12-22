import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { accessProject, authUser, reply, statusOf, uploadFromBrowser } from '../../shared/toolingAccess.ts';
import { linkCardAttachments } from '../../shared/privateAttachments.ts';

const id = (s) => typeof s === 'string' && /^[a-z\d-]{8,64}$/i.test(s);
const meta = ({ file_uri, owner_id, tenant_id, ...rest }) => rest;

export default async function(req) {
  try {
    const client = createClientFromRequest(req);
    const u = await authUser(client);
    if (!u) return reply('로그인이 필요합니다.', 401);
    if (!u.tenant_id || u.is_active === false || !['master','service','sub'].includes(u.account_tier)) return reply('도면함 접근 권한이 없습니다.', 403);
    const p = await req.json().catch(() => ({}));
    const db = client.asServiceRole.entities;
    const scope = { owner_id: u.id, tenant_id: u.tenant_id };
    const owned = async (key) => id(key) ? (await db.PrivateDrawing.filter({ ...scope, id: key }, '-created_date', 1))[0] : null;
    if (p.action === 'file') {
      const row = await owned(p.id);
      return row ? Response.json({ file_uri: row.file_uri }) : reply('도면을 찾을 수 없습니다.', 404);
    }
    // 도면함에서 바로 보내기: 내 도면을 시제품 파일·업무 카드 첨부로 잇는다 (도면함 원본은 그대로, 고객에게는 보이지 않게)
    if (p.action === 'send') {
      const row = await owned(p.id);
      if (!row) return reply('도면을 찾을 수 없습니다.', 404);
      if (!p.target_project && !p.target_card) return reply('보낼 시제품이나 업무 카드를 고르세요.', 400);
      const project = p.target_project ? (id(p.target_project) ? await accessProject(client, u, p.target_project) : null) : null;
      if (p.target_project && !project) return reply('시제품을 찾을 수 없습니다.', 404);
      const card = p.target_card && id(p.target_card) ? (await client.entities.TaskCard.filter({ id: p.target_card }, '-created_date', 1))[0] : null;
      if (p.target_card && !(card?.tenant_id && (u.account_tier === 'master' || card.tenant_id === u.tenant_id))) return reply('업무 카드를 찾을 수 없습니다.', 404);
      const by = u.full_name || u.email, sent = [], already = [];
      if (project) {
        const files = (await db.ProtoProject.get(project.id)).files || [];
        if (files.some((f) => f.uri === row.file_uri)) already.push('project');
        else {
          await db.ProtoProject.update(project.id, { files: [...files, { id: crypto.randomUUID(), name: row.name, uri: row.file_uri, category: 'DRAWING', size: row.size, version_no: null, note: '2D CAD 도면함에서 보냄', uploaded_at: new Date().toISOString(), uploaded_by_name: by }] });
          sent.push('project');
        }
      }
      if (card) {
        const had = await db.CardAttachment.filter({ card_id: card.id, file_url: row.file_uri }, '-created_date', 1);
        if (had.length) already.push('card');
        else {
          await linkCardAttachments(client.asServiceRole, { tenantId: card.tenant_id, cardId: card.id, attachments: [{ name: row.name, url: row.file_uri, size: row.size }], uploaderName: by, clientVisible: false });
          sent.push('card');
        }
      }
      return Response.json({ sent, already });
    }
    const cad = p.project_id === 'cad-library';
    if (!id(p.project_id)) return reply('프로젝트를 선택하세요.', 400);
    if (cad && p.action === 'add' && (p.kind !== '2D' || !/\.(dwg|dxf)$/i.test(p.upload?.name || ''))) return reply('DWG 또는 DXF를 선택하세요.',400);
    const project = cad ? {id:'cad-library',title:'2D CAD 도면함'} : await accessProject(client, u, p.project_id);
    if (!project) return reply('프로젝트를 찾을 수 없습니다.', 404);
    if (p.action === 'list') {
      const q = typeof p.q === 'string' ? p.q.trim().slice(0, 80) : '';
      const filter = { ...scope, ...(p.linked ? { project_id: project.id } : {}), ...(q ? { name: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } } : {}) };
      if (cad) filter.name = { $regex: '\\.(dwg|dxf)$', $options: 'i' };
      const page = await db.PrivateDrawing.filter(filter, { sort: '-created_date', limit: 20, ...(typeof p.cursor === 'string' && p.cursor.length < 2048 ? { cursor: p.cursor } : {}) });
      return Response.json({ items: page.items.map(meta), next_cursor: page.next_cursor });
    }
    if (!['add','reuse'].includes(p.action)) return reply('지원하지 않는 작업입니다.', 400);
    const versionNo = Number(p.version_no) || 0;
    if (versionNo && (!Number.isInteger(versionNo) || !(await client.entities.ProtoDesignVersion.filter({ project_id: project.id, version_no: versionNo }, '-created_date', 1)).length)) return reply('이 프로젝트의 버전을 선택하세요.', 400);
    let file;
    if (p.action === 'reuse') {
      const source = await owned(p.id);
      if (!source) return reply('도면을 찾을 수 없습니다.', 404);
      file = { name: source.name, size: source.size, kind: source.kind, file_uri: source.file_uri, source_id: source.source_id || source.id };
    } else {
      // 화면이 보낸 file_uri 는 받지 않는다 (남의 비공개 파일 주소를 등록해 여는 것을 막는다). 서버가 직접 올린다.
      if (!['3D','2D','PCB','REFERENCE'].includes(p.kind)) return reply('도면 종류를 선택하세요.', 400);
      try {
        const up = await uploadFromBrowser(client.asServiceRole, p.upload);
        file = { name: up.name, size: up.size, kind: p.kind, file_uri: up.file_uri };
      } catch (e) {
        if (statusOf(e) === 400) return reply(e.message, 400);
        throw e;
      }
    }
    const query = { ...scope, project_id: project.id, version_no: versionNo, file_uri: file.file_uri };
    const existing = (await db.PrivateDrawing.filter(query, '-created_date', 1))[0];
    const row = existing || await db.PrivateDrawing.create({ ...query, ...file, project_title: project.title });
    return Response.json({ row: meta(row) });
  } catch (e) {
    console.error('privateDrawings', statusOf(e));
    return reply('도면 요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요.', 500);
  }
}
