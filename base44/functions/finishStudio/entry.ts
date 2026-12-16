import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { PLAN_SCHEMA, cleanPartInfo, cleanPlan, planPrompt } from '../../shared/finishStudio.ts';

// 사출품 후처리 스튜디오
//   plan: { project_id, text, parts[{i, name, size, vol, where, finish, color, marks}], selected[], recent[] }
//         → { understanding, ops[], process[], warnings[], questions[] }
// 저장하지 않는다. 화면이 ops 를 바로 3D 에 입히고, 사람이 저장을 눌러 남긴다.
const MODEL = 'claude_opus_5_5';
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.is_active === false || !['master', 'service', 'sub'].includes(user.account_tier)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    const { action, project_id } = body;
    if (!project_id || action !== 'plan') return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
    const text = str(body.text, 1500);
    if (text.length < 2) return Response.json({ error: '어느 부품을 어떻게 바꿀지 적어 주세요.' }, { status: 400 });
    const parts = cleanPartInfo(body.parts);
    if (!parts.length) return Response.json({ error: '부품 정보가 없습니다. 도면을 먼저 여세요.' }, { status: 400 });

    // 사용자 권한으로 읽어 팀 격리(RLS)를 지킨다
    const project = await base44.entities.ProtoProject.get(project_id).catch((e: any) => (e.status === 404 ? null : Promise.reject(e)));
    if (!project?.tenant_id) return Response.json({ error: '시제품을 찾을 수 없습니다.' }, { status: 404 });
    if (user.account_tier !== 'master' && project.tenant_id !== user.tenant_id) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const n = Math.max(...parts.map((p) => p.i)) + 1;
    const selected = (Array.isArray(body.selected) ? body.selected : []).filter((v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < n).slice(0, 50);
    const recent = (Array.isArray(body.recent) ? body.recent : []).map((r: unknown) => str(r, 200)).filter(Boolean).slice(-5);
    const raw = await base44.asServiceRole.integrations.Core.InvokeLLM({ prompt: planPrompt(text, parts, selected, recent), response_json_schema: PLAN_SCHEMA, model: MODEL });
    const plan = cleanPlan(raw, n);
    if (!plan.ops.length && !plan.questions.length) return Response.json({ error: '바꿀 내용을 찾지 못했습니다. 부품 이름이나 위치(앞·뒤·위)와 원하는 후처리를 함께 적어 주세요.' }, { status: 422 });
    return Response.json(plan);
  } catch (error) {
    return serverError(error, req);
  }
}
