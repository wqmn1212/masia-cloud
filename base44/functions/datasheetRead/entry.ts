import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { uploadPrivateAttachments } from '../../shared/privateAttachments.ts';
import { SHEET_SCHEMA, cleanRead, cleanSheetInput, mergeReads, sheetPrompt } from '../../shared/datasheet.ts';

// 통합 설계실: 데이터시트 쪽 그림에서 부품 치수·전기값을 읽는다. 저장하지 않고 읽은 결과만 돌려준다.
// 서로 다른 AI 둘에게 따로 읽혀, 두 값이 같은지 다른지 알려 준다. 확인과 저장은 화면에서 직원이 한다.
const MODELS = ['claude_opus_5_5', 'gpt_6_astra'];

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.is_active === false || !['master', 'service', 'sub'].includes(user.account_tier)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    if (!body?.project_id || typeof body.project_id !== 'string') return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
    const input = cleanSheetInput(body);
    if (!input.value) return Response.json({ error: input.error }, { status: 400 });

    // 사용자 권한으로 읽어 팀 격리(RLS)를 지킨다
    const project = await base44.entities.ProtoProject.get(body.project_id).catch((e: any) => (e.status === 404 ? null : Promise.reject(e)));
    if (!project?.tenant_id) return Response.json({ error: '시제품을 찾을 수 없습니다.' }, { status: 404 });
    if (user.account_tier !== 'master' && project.tenant_id !== user.tenant_id) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const svc = base44.asServiceRole;
    const { pages, query } = input.value, numbers = pages.map((p) => p.n);
    const saved = await uploadPrivateAttachments(svc, pages.map((p) => ({ name: `datasheet-p${p.n}.jpg`, type: 'image/jpeg', data: p.image })));
    const urls = (await Promise.all(saved.map((a: any) => svc.integrations.Core.CreateFileSignedUrl({ file_uri: a.url, expires_in: 900 }).then((r: any) => r?.signed_url || null).catch(() => null)))).filter(Boolean);
    if (urls.length !== pages.length) return Response.json({ error: '쪽 그림을 AI 가 읽을 수 있게 준비하지 못했습니다. 다시 시도해 주세요.' }, { status: 502 });

    const prompt = sheetPrompt({ pages: numbers, query, texts: Object.fromEntries(pages.filter((p) => p.text).map((p) => [p.n, p.text])) });
    const out = await Promise.allSettled(MODELS.map((model) => svc.integrations.Core.InvokeLLM({ prompt, response_json_schema: SHEET_SCHEMA, model, file_urls: urls })));
    const reads = out.flatMap((r) => (r.status === 'fulfilled' && r.value ? [cleanRead(r.value, numbers)] : []));
    out.forEach((r, i) => { if (r.status === 'rejected') console.error('datasheetRead', MODELS[i], r.reason?.message || r.reason); });
    if (!reads.length) return Response.json({ error: 'AI 가 읽지 못했습니다. 잠시 뒤 다시 누르거나, 원본을 보며 직접 적어 주세요.' }, { status: 502 });
    return Response.json({ result: mergeReads(reads), pages: numbers }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return serverError(error, req);
  }
}
