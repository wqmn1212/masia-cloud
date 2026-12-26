import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { uploadPrivateAttachments } from '../../shared/privateAttachments.ts';
import { FILE_SCHEMA, PLAN_SCHEMA, cleanChatInput, cleanFile, cleanFileInput, cleanPlan, filePrompt, planPrompt } from '../../shared/studioChat.ts';

// 통합 설계실 채팅. 아무것도 저장하지 않는다. 화면이 받은 작업을 3D 에 적용하고, 직원이 되돌리거나 고친다.
//   plan: { project_id, text, items[], cases[], selected, team[], recent[] } → { say, ops[], questions[] }
//   file: { project_id, name, rows | pages[], items[], team[] } → { kind: 'bom'|'datasheet'|'drawing'|'other', parts[], notes }
const MODEL = 'claude_opus_5_5';

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.is_active === false || !['master', 'service', 'sub'].includes(user.account_tier)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    if (!body?.project_id || typeof body.project_id !== 'string' || !['plan', 'file'].includes(body.action)) return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
    const input: any = body.action === 'plan' ? cleanChatInput(body) : cleanFileInput(body);
    if (!input.value) return Response.json({ error: input.error }, { status: 400 });

    // 사용자 권한으로 읽어 팀 격리(RLS)를 지킨다
    const project = await base44.entities.ProtoProject.get(body.project_id).catch((e: any) => (e.status === 404 ? null : Promise.reject(e)));
    if (!project?.tenant_id) return Response.json({ error: '시제품을 찾을 수 없습니다.' }, { status: 404 });
    if (user.account_tier !== 'master' && project.tenant_id !== user.tenant_id) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const svc = base44.asServiceRole, done = (data: any) => Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
    if (body.action === 'plan') {
      const raw = await svc.integrations.Core.InvokeLLM({ prompt: planPrompt(input.value), response_json_schema: PLAN_SCHEMA, model: MODEL });
      const plan = cleanPlan(raw, input.value);
      if (!plan.say && !plan.ops.length && !plan.questions.length) return Response.json({ error: '알아듣지 못했습니다. 부품 이름과 바꿀 크기나 방향을 함께 적어 주세요.' }, { status: 422 });
      return done(plan);
    }

    const { shots } = input.value;
    let urls: string[] = [];
    if (shots.length) {
      const saved = await uploadPrivateAttachments(svc, shots.map((p: any) => ({ name: `file-p${p.n}.jpg`, type: 'image/jpeg', data: p.image })));
      urls = (await Promise.all(saved.map((a: any) => svc.integrations.Core.CreateFileSignedUrl({ file_uri: a.url, expires_in: 900 }).then((r: any) => r?.signed_url || null).catch(() => null)))).filter(Boolean);
      if (urls.length !== shots.length) return Response.json({ error: '파일을 AI 가 읽을 수 있게 준비하지 못했습니다. 다시 시도해 주세요.' }, { status: 502 });
    }
    const raw = await svc.integrations.Core.InvokeLLM({ prompt: filePrompt(input.value), response_json_schema: FILE_SCHEMA, model: MODEL, ...(urls.length ? { file_urls: urls } : {}) });
    return done(cleanFile(raw, input.value));
  } catch (error) {
    return serverError(error, req);
  }
}
