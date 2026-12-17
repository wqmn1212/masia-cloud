import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { nextTooling } from '../../shared/toolingRun.ts';

const reply = (error, status) => Response.json({ error }, { status });
const statusOf = (e) => e?.status || e?.response?.status;
const safeFactory = (r) => ({ project_title: r.project_title, stage: r.stage, revision: r.revision, schedule: r.schedule, pending: !!r.submission, feedback: (r.history || []).filter(e => e.stage === r.stage && e.action === 'review').map(({ decision, note, at }) => ({ decision,note,at })) });

export default async function(req) {
  try {
    const client = createClientFromRequest(req);
    const u = await client.auth.me().catch(e => statusOf(e) === 401 ? null : Promise.reject(e));
    if (!u) return reply('로그인이 필요합니다.',401);
    if (u.is_active === false || u.account_tier === 'disabled') return reply('비활성 계정입니다.',403);
    const p = await req.json().catch(() => ({}));
    if (typeof p.project_id !== 'string' || !/^[a-f\d]{24}$/i.test(p.project_id)) return reply('프로젝트를 확인하세요.',400);
    const db = client.asServiceRole.entities;
    const run = (await db.ToolingRun.filter({ project_id: p.project_id }, 'created_date', 1))[0];
    const staff = ['master','service','sub'].includes(u.account_tier);
    const manager = ['master','service'].includes(u.account_tier);
    const factory = p.portal === true;
    if (factory) {
      if (!run?.factory_email || u.email?.toLowerCase() !== run.factory_email) return reply('지정된 공장 계정만 열 수 있습니다.',403);
      if (p.action === 'get') return Response.json({ run: safeFactory(run) });
    } else {
      if (!staff) return reply('프로젝트 접근 권한이 없습니다.',403);
      const project = (await client.entities.ProtoProject.filter({ id: p.project_id }, '-created_date', 1))[0];
      if (!project?.tenant_id || (u.account_tier !== 'master' && project.tenant_id !== u.tenant_id) || (run && run.tenant_id !== project.tenant_id)) return reply('프로젝트를 찾을 수 없습니다.',404);
      const operator = manager || run?.owner_id === u.id || (!run && (project.owner_id === u.id || project.created_by_id === u.id));
      if (!operator) return reply('금형 제작 담당자 또는 팀 관리자가 열 수 있습니다.',403);
      if (p.action === 'get') return Response.json({ run: run || null, manager });
      if (p.action === 'start') {
        if (run) return Response.json({ run, manager });
        if (typeof p.start_id !== 'string' || p.start_id !== project.id) return reply('프로젝트를 확인하세요.',400);
        const row = await db.ToolingRun.create({ project_id: project.id, tenant_id: project.tenant_id, project_title: project.title, owner_id: u.id, revision: 0, stage: 'DFM', history: [{ id: crypto.randomUUID(), action: 'start', stage: 'DFM', at: new Date().toISOString(), actor: u.id, by: u.full_name || u.email || '' }], quotes: [], schedule: {} });
        return Response.json({ run: row, manager });
      }
    }
    if (!run || run.revision !== p.revision) return reply('최신 진행 상태를 다시 확인하세요.',409);
    // Only the account that owns the private drawing can select it; workflow retains the reference, not its URI.
    if (!factory && p.action === 'dfm') {
      const draw = typeof p.drawing_id === 'string' ? (await db.PrivateDrawing.filter({ id: p.drawing_id, project_id: run.project_id, owner_id: u.id, tenant_id: u.tenant_id }, '-created_date', 1))[0] : null;
      p.drawing = draw ? { id: draw.id, name: draw.name, version_no: draw.version_no } : null;
    }
    const result = nextTooling(run,p,u,manager && !factory,factory);
    if (!result.change) return reply(result.error,result.status);
    await db.ToolingRun.updateMany({ id: run.id, revision: run.revision }, { $set: result.change });
    const saved = await db.ToolingRun.get(run.id);
    if (saved.history?.at(-1)?.id !== result.change.history.at(-1).id) return reply('다른 변경이 먼저 저장됐습니다. 최신 진행 상태를 확인하세요.',409);
    return Response.json({ run: factory ? safeFactory(saved) : saved, manager: manager && !factory });
  } catch (e) {
    console.error('toolingRun', statusOf(e));
    return reply('제작 요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요.',500);
  }
}