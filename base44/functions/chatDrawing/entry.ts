import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { cleanBrief, cleanRegister, validateBrief, produce, intakePrompt, INTAKE_SCHEMA, cleanIntake, briefDiff, rowDiff, place, buildViews } from '../../shared/threeView.ts';
import { linkCardAttachments } from '../../shared/privateAttachments.ts';

// 채팅 도면 (1단계: 제품 외형 3면도)
// chat    : 채팅 → AI 가 치수표·형상 값을 정리하고 빠진 치수 하나를 묻는다. 저장하지 않는다. AI 는 좌표를 쓰지 않는다.
// preview : 형상 값 → 코드가 3면도를 만들고 검사하고 DXF 를 쓴다(다시 읽어 비교). 저장하지 않는다.
// save    : preview 와 같은 과정을 서버에서 다시 거쳐 통과할 때만 비공개 DXF 로 저장한다. 수정본은 새 번호(R02…)로 쌓고 앞 번호는 그대로 둔다.
//           시제품·태스크카드를 고르면 그 파일 목록에도 붙인다 (고객 비노출).
// open    : 저장한 도면 기록 + 10분 DXF 주소
// log     : 작업 기록 한 줄 쌓기 (채팅·화면·표·부품·되돌리기). 그 시점 상태를 통째로 남겨 언제든 불러온다. 고치거나 지우지 않는다.
const MODEL = 'claude_opus_5_5';
const ACTIONS = ['chat', 'preview', 'save', 'open', 'log'];
const LOG_KINDS = ['start', 'chat', 'screen', 'table', 'part', 'setting', 'restore'];
const WORK_ID = /^w_[a-z0-9]{6,40}$/;
const str = (v: unknown, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const cleanMessages = (list: unknown) => (Array.isArray(list) ? list : []).slice(-40)
  .map((m: any) => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', text: str(m?.text, 1500) })).filter((m) => m.text);
const revLabel = (n: number) => `R${String(n).padStart(2, '0')}`;
const safeName = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/_+/g, '_').slice(0, 60) || '3면도';

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.is_active === false || !['master', 'service', 'sub'].includes(user.account_tier)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    const action = ACTIONS.includes(body?.action) ? body.action : null;
    if (!action) return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
    const svc = base44.asServiceRole;
    const by = user.full_name || user.email;
    // 다른 팀 자료는 사용자 권한으로 읽어 막는다 (RLS)
    const getMine = async (entity: string, id: unknown) => {
      if (!id || typeof id !== 'string') return null;
      const rec = await (base44.entities as any)[entity].get(id).catch((e: any) => (e.status === 404 ? null : Promise.reject(e)));
      if (!rec?.tenant_id) return null;
      if (user.account_tier !== 'master' && rec.tenant_id !== user.tenant_id) return null;
      return rec;
    };

    // 작업 기록: 같은 작업 묶음은 같은 팀 안에서만 이어 쓴다. 번호는 서버가 매긴다.
    const appendLog = async (workId: string, entry: Record<string, unknown>) => {
      const prev = await svc.entities.CadWorkLog.filter({ work_id: workId }, '-seq', 1).catch(() => []);
      const last = prev[0];
      if (last && user.account_tier !== 'master' && last.tenant_id !== user.tenant_id) return null;
      const tenantId = last?.tenant_id || user.tenant_id;
      if (!tenantId) return null;
      return svc.entities.CadWorkLog.create({ tenant_id: tenantId, work_id: workId, seq: (last?.seq || 0) + 1, ...entry, created_by_name: by, created_by_email: user.email || '' });
    };
    const strList = (v: unknown, n: number) => (Array.isArray(v) ? v : []).slice(0, n).map((x) => str(x, 60)).filter(Boolean);

    if (action === 'log') {
      const workId = str(body.work_id, 50);
      if (!WORK_ID.test(workId) || !LOG_KINDS.includes(body.kind)) return Response.json({ error: '잘못된 기록입니다.' }, { status: 400 });
      const brief = cleanBrief(body.brief);
      const rec = await appendLog(workId, {
        kind: body.kind, title: brief.title, summary: str(body.summary, 300), said: str(body.said, 1500),
        changes: (Array.isArray(body.changes) ? body.changes : []).slice(0, 60).map((c: any) => ({ key: str(c?.key, 60), label: str(c?.label, 80), from: str(String(c?.from ?? ''), 300), to: str(String(c?.to ?? ''), 300) })),
        added: strList(body.added, 24), removed: strList(body.removed, 24),
        brief, register: cleanRegister(body.register), messages: cleanMessages(body.messages),
        restored_seq: Number.isFinite(Number(body.restored_seq)) && body.kind === 'restore' ? Number(body.restored_seq) : null,
      });
      if (!rec) return Response.json({ error: '이 작업 기록에 쓸 수 없습니다.' }, { status: 403 });
      return Response.json({ log: rec });
    }

    if (action === 'chat') {
      const messages = cleanMessages(body.messages);
      if (!messages.length || messages[messages.length - 1].role !== 'user') return Response.json({ error: '보낼 말을 적어 주세요.' }, { status: 400 });
      const brief = body.brief ? cleanBrief(body.brief) : null;
      const register = cleanRegister(body.register);
      const ai = await svc.integrations.Core.InvokeLLM({ prompt: intakePrompt({ messages, brief, register }), response_json_schema: INTAKE_SCHEMA, model: MODEL });
      const out = cleanIntake(ai, brief); // 묶음·상하판·벽 두께는 AI 가 빠뜨리면 앞 상태를 잇는다
      return Response.json({ ...out, errors: validateBrief(out.brief, out.register).errors });
    }

    if (action === 'preview' || action === 'save') {
      const brief = cleanBrief(body.brief);
      const register = cleanRegister(body.register);
      const made = produce(brief, register);
      if (!made.ok) return Response.json({ error: made.stage === 'brief' ? '치수표에 아직 정해지지 않은 값이 있습니다.' : '도면 검사를 통과하지 못했습니다.', errors: made.errors, report: (made as any).report || null }, { status: 400 });
      if (action === 'preview') return Response.json({ dxf: made.dxf, report: made.report });

      const base = body.based_on_id ? await getMine('CadDrawing', body.based_on_id) : null;
      if (body.based_on_id && !base) return Response.json({ error: '앞 번호 도면을 찾을 수 없습니다.' }, { status: 404 });
      const project = body.project_id ? await getMine('ProtoProject', body.project_id) : null;
      if (body.project_id && !project) return Response.json({ error: '시제품을 찾을 수 없습니다.' }, { status: 404 });
      const card = body.card_id ? await getMine('TaskCard', body.card_id) : null;
      if (body.card_id && !card) return Response.json({ error: '태스크카드를 찾을 수 없습니다.' }, { status: 404 });
      const tenants = [project?.tenant_id, card?.tenant_id, base?.tenant_id].filter(Boolean);
      if (new Set(tenants).size > 1) return Response.json({ error: '시제품·카드·앞 번호 도면의 팀이 서로 다릅니다.' }, { status: 400 });
      const tenantId = tenants[0] || user.tenant_id;
      if (!tenantId) return Response.json({ error: '팀 정보가 없습니다.' }, { status: 400 });

      // 번호: 같은 묶음에서 가장 큰 번호 + 1 (앞 번호는 고치지 않는다)
      const rootId = base ? base.root_id || base.id : null;
      let rev = 1;
      let diff: any = null;
      if (base) {
        const sibs = await svc.entities.CadDrawing.filter({ root_id: rootId }, '-rev', 200).catch(() => []);
        rev = Math.max(base.rev || 1, ...sibs.map((s: any) => s.rev || 0)) + 1;
        const prev = cleanBrief(base.brief);
        diff = { values: briefDiff(prev, brief), ...rowDiff(place(prev, buildViews(prev)), made.placed) };
      }
      const title = str(body.title, 80) || brief.title;
      const name = `${safeName(title)}_3면도_${revLabel(rev)}.dxf`;
      const up = await svc.integrations.Core.UploadPrivateFile({ file: new File([made.dxf], name, { type: 'application/dxf' }) });
      if (!up?.file_uri) return Response.json({ error: 'DXF 파일을 저장하지 못했습니다.' }, { status: 502 });
      const size = new TextEncoder().encode(made.dxf).length;
      let rec = await svc.entities.CadDrawing.create({
        tenant_id: tenantId, kind: 'three_view', title, rev, root_id: rootId, based_on_id: base?.id || null,
        change_note: str(body.change_note, 300), projection: brief.projection, brief: { ...brief, title }, register,
        messages: cleanMessages(body.messages), check_report: made.report, diff,
        dxf_file_uri: up.file_uri, dxf_file_name: name, dxf_size: size,
        work_id: WORK_ID.test(str(body.work_id, 50)) ? str(body.work_id, 50) : null,
        project_id: project?.id || null, card_id: card?.id || null, client_visible: false,
        created_by_name: by, created_by_email: user.email || '',
      });
      if (!rootId) rec = await svc.entities.CadDrawing.update(rec.id, { root_id: rec.id });

      // 연결: 실패해도 도면 저장은 유지하고 알려 준다
      const warnings: string[] = [];
      if (project) {
        try {
          const fresh = await svc.entities.ProtoProject.get(project.id);
          const fileId = `cad_${rec.id}`;
          const files = (fresh.files || []).filter((f: any) => f.id !== fileId);
          files.push({ id: fileId, name, uri: up.file_uri, category: 'DRAWING', size, version_no: null, note: `채팅 도면 ${revLabel(rev)} · 외형 3면도`, uploaded_at: new Date().toISOString(), uploaded_by_name: by });
          await svc.entities.ProtoProject.update(project.id, { files });
          rec = await svc.entities.CadDrawing.update(rec.id, { project_file_id: fileId });
        } catch { warnings.push('시제품 파일 목록에 붙이지 못했습니다.'); }
      }
      if (card) {
        await linkCardAttachments(svc, { tenantId: card.tenant_id, cardId: card.id, attachments: [{ name, url: up.file_uri, size }], uploaderName: by, clientVisible: false })
          .catch(() => warnings.push('태스크카드 파일에 붙이지 못했습니다.'));
      }
      // 작업 기록에도 '저장' 한 줄 (실패해도 저장은 유지)
      let log = null;
      if (rec.work_id) {
        log = await appendLog(rec.work_id, {
          kind: 'save', title, summary: `${revLabel(rev)} 저장${body.change_note ? ` · ${str(body.change_note, 200)}` : ''}`, said: '', changes: [], added: [], removed: [],
          brief: { ...brief, title }, register, messages: cleanMessages(body.messages), drawing_id: rec.id, drawing_rev: rev,
        }).catch(() => null);
        if (!log) warnings.push('작업 기록에 저장 줄을 남기지 못했습니다.');
      }
      return Response.json({ drawing: rec, dxf: made.dxf, report: made.report, warnings, log });
    }

    // open
    const rec = await getMine('CadDrawing', body.id);
    if (!rec?.dxf_file_uri) return Response.json({ error: '도면을 찾을 수 없습니다.' }, { status: 404 });
    const { signed_url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri: rec.dxf_file_uri, expires_in: 600 });
    return Response.json({ drawing: rec, url: signed_url }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e: any) {
    return Response.json({ error: e?.message || '처리하지 못했습니다.' }, { status: 500 });
  }
}
