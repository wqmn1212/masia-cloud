import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';

const reply = (error, status) => Response.json({ error }, { status });
const id = (s) => typeof s === 'string' && /^[a-z\d-]{8,64}$/i.test(s);
const privateUri = (s) => typeof s === 'string' && s.length <= 1024 && /^[\w:/.-]+$/.test(s) && !/^https?:|^\/\/|\.\./i.test(s);
const meta = ({ file_uri, owner_id, tenant_id, ...rest }) => rest;
const statusOf = (e) => e?.status || e?.response?.status;

export default async function(req) {
  try {
    const client = createClientFromRequest(req);
    const u = await client.auth.me().catch(e => statusOf(e) === 401 ? null : Promise.reject(e));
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
    if (!id(p.project_id)) return reply('프로젝트를 선택하세요.', 400);
    const project = (await client.entities.ProtoProject.filter({ id: p.project_id }, '-created_date', 1))[0];
    if (!project || (u.account_tier !== 'master' && project.tenant_id !== u.tenant_id)) return reply('프로젝트를 찾을 수 없습니다.', 404);
    if (p.action === 'list') {
      const q = typeof p.q === 'string' ? p.q.trim().slice(0, 80) : '';
      const filter = { ...scope, ...(p.linked ? { project_id: project.id } : {}), ...(q ? { name: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } } : {}) };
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
      const name = typeof p.name === 'string' ? p.name.trim() : '';
      if (!name || name.length > 240 || !privateUri(p.file_uri) || !Number.isInteger(p.size) || p.size < 1 || p.size > 100 * 1024 * 1024 || !['3D','2D','PCB','REFERENCE'].includes(p.kind)) return reply('도면 정보 또는 용량(최대 100MB)을 확인하세요.', 400);
      file = { name, size: p.size, kind: p.kind, file_uri: p.file_uri };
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