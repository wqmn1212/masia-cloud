import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { nextTooling, staffView } from '../../shared/toolingRun.ts';
import { accessProject, authUser, reply, statusOf, uploadFromBrowser } from '../../shared/toolingAccess.ts';
import { newToken, newPin, sha256Hex, pinHash } from '../../shared/factoryRequest.ts';
// id 로 다시 읽기 (실패하면 목록 결과를 그대로 쓴다)
const fresh = async (db, r) => { try { return (await db.ToolingRun.get(r.id)) || r; } catch { return r; } };
const EVIDENCE = /\.(pdf|png|jpe?g|webp|xlsx|csv|txt|step|stp|stl|zip)$/i;

// 금형 제작 진행 (직원 전용). 공장 제출은 로그인 없이 링크·PIN 으로 toolingFactory 함수가 받는다.
//   get · start · drawing_url(확정 사양 도면을 담당자·관리자가 연다) · plan · dfm · quote · select · approve · order · review · relink · handoff
export default async function(req) {
  try {
    const client = createClientFromRequest(req);
    const u = await authUser(client);
    if (!u) return reply('로그인이 필요합니다.',401);
    if (u.is_active === false || !['master','service','sub'].includes(u.account_tier)) return reply('프로젝트 접근 권한이 없습니다.',403);
    const p = await req.json().catch(() => ({}));
    if (typeof p.project_id !== 'string' || !/^[a-f\d]{24}$/i.test(p.project_id)) return reply('프로젝트를 확인하세요.',400);
    const svc = client.asServiceRole;
    const db = svc.entities;
    const runs = await db.ToolingRun.filter({ project_id: p.project_id }, 'created_date', 2);
    // 목록 조회는 다른 함수(공장 링크 제출)가 쓴 변경을 1분 넘게 늦게 돌려준 적이 있다 → 찾은 기록은 id 로 다시 읽는다
    let run = runs[0] ? await fresh(db, runs[0]) : undefined;
    const manager = ['master','service'].includes(u.account_tier);
    const project = await accessProject(client, u, p.project_id);
    if (!project || (run && run.tenant_id !== project.tenant_id)) return reply('프로젝트를 찾을 수 없습니다.',404);
    const operator = manager || run?.owner_id === u.id || (!run && (project.owner_id === u.id || project.created_by_id === u.id));
    if (!operator) return reply('금형 제작 담당자 또는 팀 관리자가 열 수 있습니다.',403);
    const out = (r, extra = {}) => Response.json({ run: staffView(r), manager, ...extra });
    if (p.action === 'get') return out(run || null);
    if (p.action === 'start') {
      if (run) return out(run);
      if (typeof p.start_id !== 'string' || p.start_id !== project.id) return reply('프로젝트를 확인하세요.',400);
      const row = await db.ToolingRun.create({ project_id: project.id, tenant_id: project.tenant_id, project_title: project.title, owner_id: u.id, revision: 0, stage: 'DFM', history: [{ id: crypto.randomUUID(), action: 'start', stage: 'DFM', at: new Date().toISOString(), actor: u.id, by: u.full_name || u.email || '' }], quotes: [], schedule: {} });
      // 두 사람이 동시에 시작하면 먼저 만든 기록 하나만 남긴다
      const all = await db.ToolingRun.filter({ project_id: project.id }, 'created_date', 5);
      if (all[0] && all[0].id !== row.id) { await db.ToolingRun.delete(row.id).catch(() => null); return out(all[0]); }
      return out(row);
    }
    if (p.action === 'drawing_url') {
      // 도면함은 올린 사람만 보지만, 제작 사양으로 확정된 도면은 이 제작의 담당자·관리자가 열 수 있어야 승인할 수 있다
      const ref = run?.spec?.drawing;
      if (!ref?.id) return reply('확정된 제작 도면이 없습니다.',404);
      const draw = (await db.PrivateDrawing.filter({ id: ref.id, project_id: run.project_id, tenant_id: run.tenant_id }, '-created_date', 1))[0];
      if (!draw) return reply('도면을 찾을 수 없습니다.',404);
      const signed = await svc.integrations.Core.CreateFileSignedUrl({ file_uri: draw.file_uri, expires_in: 600 });
      return Response.json({ url: signed?.signed_url || '', name: draw.name });
    }
    if (!run || run.revision !== p.revision) return reply('최신 진행 상태를 다시 확인하세요.',409);
    if (p.action === 'dfm') {
      const draw = typeof p.drawing_id === 'string' ? (await db.PrivateDrawing.filter({ id: p.drawing_id, project_id: run.project_id, owner_id: u.id, tenant_id: u.tenant_id }, '-created_date', 1))[0] : null;
      p.drawing = draw ? { id: draw.id, name: draw.name, version_no: draw.version_no } : null;
    }
    // 증빙 파일: 화면이 보낸 저장소 주소(p.file)는 버리고, 보낸 파일 내용(p.upload)을 서버가 직접 올린다
    p.file = null;
    if (p.upload) {
      try { const up = await uploadFromBrowser(svc, p.upload, { exts: EVIDENCE }); p.file = { name: up.name, file_uri: up.file_uri }; }
      catch (e) { if (statusOf(e) === 400) return reply(e.message, 400); throw e; }
    }
    const result = nextTooling(run, p, u, manager, false);
    if (!result.change) return reply(result.error, result.status);
    // 발주 확인·재발급 때 공장 제출 링크와 PIN 을 새로 만든다. 원문은 이번 응답에서 한 번만 돌려준다
    let link = null;
    if (p.action === 'order' || p.action === 'relink') {
      const token = newToken(), pin = newPin();
      Object.assign(result.change, { factory_token_hash: await sha256Hex(token), factory_pin_hash: await pinHash(token, pin), factory_failed_pin_count: 0, factory_locked_until: '' });
      link = { token, pin };
    }
    await db.ToolingRun.updateMany({ id: run.id, revision: run.revision }, { $set: result.change });
    const saved = await db.ToolingRun.get(run.id);
    if (saved.history?.at(-1)?.id !== result.change.history.at(-1).id) return reply('다른 변경이 먼저 저장됐습니다. 최신 진행 상태를 확인하세요.',409);
    return out(saved, link ? { factory_link: link } : {});
  } catch (e) {
    console.error('toolingRun', statusOf(e));
    return reply('제작 요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요.',500);
  }
}
