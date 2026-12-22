import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { QUICK_SCHEMA, quickPrompt, cleanQuick, cleanQuickInput, QUICK_TEMPLATES, EDIT_SCHEMA, editPrompt, cleanEdit, cleanEditInput, DFM_SCHEMA, dfmPrompt, cleanDfm, cleanDfmInput, REPLY_SCHEMA, replyPrompt, cleanReply, cleanReplyInput, attachDesign } from '../../shared/quickCad.ts';
import { uploadPrivateAttachments } from '../../shared/privateAttachments.ts';
import { imageSize, b64Bytes } from '../../shared/protoVision.ts';

// 바로 설계 (미팅용): 사진·손그림·문장 → 형태·치수·치수선 위치·(템플릿 밖이면) 형상 프로그램
// analyze: 이미지를 비공개로 올리고 AI 가 읽을 15분 링크로 분석한다. 아무것도 저장하지 않는다 (미팅 중 여러 번 해 볼 수 있게).
// edit   : 3D 에 찍은 위치 + 말·글 요청 → 치수 변경 · 형상 프로그램 수정 · 표준 부품 목록. 저장하지 않는다 (화면이 적용·되돌리기를 한다).
// dfm    : 공장·금형 업체의 DFM 회신(PDF·사진·메시지) → 항목별 요청·수정안·말로 고치기 문장. 저장하지 않는다 (화면이 설계에 기록).
// dfm_reply: 항목별 결정(반영·보류·반영 안 함) → 중국어 회신 문장
// save   : 확인한 설계를 새 시제품으로 만들거나(project_id 없음) 이미 있는 시제품에 붙인다(앞 설계는 기록으로 남긴다). 참고 이미지는 서버가 다시 받아 비공개로 올린다 (화면이 보낸 파일 주소는 받지 않는다).
//          STEP 파일은 화면이 기존 시제품 파일 올리기(add_files)로 붙인다.
const MODEL = 'claude_opus_5_5';
const ACTIONS = ['analyze', 'save', 'edit', 'dfm', 'dfm_reply'];
const str = (v: unknown, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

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

    if (action === 'analyze') {
      const input = cleanQuickInput(body);
      if (input.error) return Response.json({ error: input.error }, { status: 400 });
      const { text, uploads } = input.value;
      const saved = await uploadPrivateAttachments(svc, uploads);
      const signed = await Promise.all(saved.map((a: any) => svc.integrations.Core.CreateFileSignedUrl({ file_uri: a.url, expires_in: 900 }).then((r: any) => r?.signed_url || null).catch(() => null)));
      const urls = signed.filter(Boolean);
      if (uploads.length && urls.length !== uploads.length) return Response.json({ error: '이미지를 AI 가 읽을 수 있게 준비하지 못했습니다. 다시 시도해 주세요' }, { status: 502 });
      const ai = await svc.integrations.Core.InvokeLLM({ prompt: quickPrompt({ text, imageCount: urls.length }), response_json_schema: QUICK_SCHEMA, model: MODEL, ...(urls.length ? { file_urls: urls } : {}) });
      const result = cleanQuick(ai, urls.length);
      const sizes = uploads.map((u: any) => imageSize(b64Bytes(u.data)));
      return Response.json({ result: { ...result, images: uploads.map((u: any, i: number) => ({ name: u.name, width_px: sizes[i]?.w || null, height_px: sizes[i]?.h || null })) } });
    }

    if (action === 'edit') {
      const input = cleanEditInput(body);
      if (input.error) return Response.json({ error: input.error }, { status: 400 });
      const { instruction, md, pin, parts, image } = input.value;
      let urls: string[] = [];
      if (image) {
        const [a] = await uploadPrivateAttachments(svc, [{ name: 'view.png', type: 'image/png', data: image }]);
        const u = a?.url ? (await svc.integrations.Core.CreateFileSignedUrl({ file_uri: a.url, expires_in: 900 }).catch(() => null))?.signed_url : null;
        if (u) urls = [u];
      }
      const ai = await svc.integrations.Core.InvokeLLM({ prompt: editPrompt({ md, instruction, pin, parts, hasImage: urls.length > 0 }), response_json_schema: EDIT_SCHEMA, model: MODEL, ...(urls.length ? { file_urls: urls } : {}) });
      return Response.json({ edit: cleanEdit(ai, md) });
    }

    if (action === 'dfm') {
      const input = cleanDfmInput(body);
      if (input.error) return Response.json({ error: input.error }, { status: 400 });
      const { text, files, md, parts } = input.value;
      const saved = await uploadPrivateAttachments(svc, files);
      const urls = (await Promise.all(saved.map((a: any) => svc.integrations.Core.CreateFileSignedUrl({ file_uri: a.url, expires_in: 900 }).then((r: any) => r?.signed_url || null).catch(() => null)))).filter(Boolean);
      if (files.length && urls.length !== files.length) return Response.json({ error: '파일을 AI 가 읽을 수 있게 준비하지 못했습니다. 다시 시도해 주세요' }, { status: 502 });
      const ai = await svc.integrations.Core.InvokeLLM({ prompt: dfmPrompt({ md, parts, text, fileCount: urls.length }), response_json_schema: DFM_SCHEMA, model: MODEL, ...(urls.length ? { file_urls: urls } : {}) });
      return Response.json({ dfm: { ...cleanDfm(ai, parts.map((p: any) => p.id)), sources: files.map((f: any) => f.name), text } });
    }

    if (action === 'dfm_reply') {
      const input = cleanReplyInput(body);
      if (input.error) return Response.json({ error: input.error }, { status: 400 });
      const ai = await svc.integrations.Core.InvokeLLM({ prompt: replyPrompt(input.value), response_json_schema: REPLY_SCHEMA, model: MODEL });
      return Response.json({ reply: cleanReply(ai, input.value.items.map((x: any) => x.no)) });
    }

    // save: 새 시제품(또는 이미 있는 시제품) + 금형용 설계 + 참고 이미지
    if (!user.tenant_id) return Response.json({ error: '소속 팀이 없습니다' }, { status: 400 });
    // 사용자 권한으로 읽어 다른 팀 시제품에는 붙일 수 없게 한다
    const target = body.project_id ? await base44.entities.ProtoProject.get(str(body.project_id, 80)).catch((e: any) => (e.status === 404 ? null : Promise.reject(e))) : null;
    if (body.project_id && (!target?.tenant_id || (user.account_tier !== 'master' && target.tenant_id !== user.tenant_id))) return Response.json({ error: '시제품을 찾을 수 없습니다' }, { status: 404 });
    const title = str(body.title, 80);
    if (!title && !target) return Response.json({ error: '시제품 이름을 입력해 주세요' }, { status: 400 });
    const md = body.mold_design && typeof body.mold_design === 'object' ? body.mold_design : null;
    const template = QUICK_TEMPLATES.includes(md?.template) ? md.template : null;
    if (!template) return Response.json({ error: '설계 형태가 없습니다' }, { status: 400 });
    const programText = template === 'program' ? JSON.stringify(md.program || null) : '';
    if (template === 'program' && (programText.length < 20 || programText.length > 60000)) return Response.json({ error: '형상 프로그램이 비었거나 너무 큽니다' }, { status: 400 });
    const params = Object.fromEntries(Object.entries(md.params && typeof md.params === 'object' ? md.params : {}).slice(0, 60)
      .filter(([k, v]) => /^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(k) && (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'string' && v.length <= 20)));
    const input = cleanQuickInput({ uploads: body.uploads, text: 'save' });
    if (input.error) return Response.json({ error: input.error }, { status: 400 });
    const now = new Date().toISOString();
    const files = (await uploadPrivateAttachments(svc, input.value.uploads)).map((a: any) => {
      const src = input.value.uploads.find((u: any) => u.name === a.name);
      const px = src ? imageSize(b64Bytes(src.data)) : null;
      return { id: crypto.randomUUID(), name: a.name, uri: a.url, category: 'REFERENCE', size: a.size, version_no: null, note: '바로 설계 참고 사진·스케치', uploaded_at: now, uploaded_by_name: by, ...(px ? { width_px: px.w, height_px: px.h } : {}) };
    });
    const quick = body.quick && typeof body.quick === 'object' ? body.quick : {};
    const mold_design = {
      template, params, ...(template === 'program' ? { program: JSON.parse(programText), program_params: params, program_title: str(md.program_title, 40) } : {}),
      ...(Array.isArray(md.std) && md.std.length ? { std: md.std.slice(0, 20) } : {}),
      // 말로 고친 기록 (최근 20개, 너무 크면 버린다)
      ...(Array.isArray(md.history) && md.history.length && JSON.stringify(md.history).length < 300000 ? { history: md.history.slice(-20) } : {}),
      ...(Array.isArray(md.dfm) && md.dfm.length && JSON.stringify(md.dfm).length < 200000 ? { dfm: md.dfm.slice(-10) } : {}),
      source: 'quick', quick: { summary: str(quick.summary, 300), scale_basis: str(quick.scale_basis, 12), scale_note: str(quick.scale_note, 300), measured: Array.isArray(quick.measured) ? quick.measured.slice(0, 8).map((m: any) => ({ key: str(m?.key, 32), label: str(m?.label, 30), value: Number(m?.value) || 0, basis: str(m?.basis, 12) })) : [], unknowns: Array.isArray(quick.unknowns) ? quick.unknowns.slice(0, 10).map((u: any) => str(u, 160)) : [] },
      // 어느 3면도에서 넘어왔는지, 화면에서 끝낸 금형 점검 요약
      ...(md.three_view && typeof md.three_view === 'object' ? { three_view: { drawing_id: str(md.three_view.drawing_id, 80), title: str(md.three_view.title, 80), rev: Number(md.three_view.rev) || null, at: now, notes: (Array.isArray(md.three_view.notes) ? md.three_view.notes : []).slice(0, 30).map((x: any) => str(x, 200)) } } : {}),
      ...(Array.isArray(md.summary?.parts) && JSON.stringify(md.summary).length < 20000 ? { summary: md.summary } : {}),
      updated_at: now,
    };
    // 3면도에서 넘어온 설계면 그 DXF 도면도 같은 시제품에 넣는다 (이미 들어 있으면 그대로)
    const drawing = mold_design.three_view?.drawing_id ? await base44.entities.CadDrawing.get(mold_design.three_view.drawing_id).catch(() => null) : null;
    const tenantId = target?.tenant_id || user.tenant_id;
    const useDrawing = drawing?.dxf_file_uri && drawing.tenant_id === tenantId ? drawing : null;
    const dxf = useDrawing ? [{ id: `cad_${useDrawing.id}`, name: useDrawing.dxf_file_name, uri: useDrawing.dxf_file_uri, category: 'DRAWING', size: useDrawing.dxf_size || 0, version_no: null, note: `3면도 R${String(useDrawing.rev || 1).padStart(2, '0')}`, uploaded_at: now, uploaded_by_name: by }] : [];
    // 어느 시제품에도 붙지 않은 도면이면 시제품을 적어 둔다 (실패해도 저장은 유지)
    const linkDrawing = (id: string) => (useDrawing && !useDrawing.project_id ? svc.entities.CadDrawing.update(useDrawing.id, { project_id: id, project_file_id: `cad_${useDrawing.id}` }).catch(() => null) : null);
    if (target) {
      const fresh = await svc.entities.ProtoProject.get(target.id); // 방금 저장된 것까지 포함해 더한다
      const had = !!fresh.dev?.mold_design?.template;
      await svc.entities.ProtoProject.update(target.id, { dev: attachDesign(fresh.dev, mold_design, { by, at: now }), files: [...(fresh.files || []), ...files, ...dxf.filter((f) => !(fresh.files || []).some((x: any) => x.id === f.id || x.uri === f.uri))] });
      await linkDrawing(target.id);
      return Response.json({ project: { id: target.id, title: target.title }, attached: true, replaced: had });
    }
    const project = await base44.entities.ProtoProject.create({
      title, tenant_id: user.tenant_id, stage: 'DESIGN', owner_id: user.id, owner_name: by, files: [...files, ...dxf], open_risk_count: 0,
      dev: { mold_design, updated_at: now, updated_by_name: by }, // 나머지(장치 이름·MCU 등)는 워크벤치가 기본값으로 채운다
    });
    await linkDrawing(project.id);
    return Response.json({ project: { id: project.id, title: project.title } });
  } catch (error: any) {
    console.error('quickCad', error);
    return Response.json({ error: error?.message || '처리하지 못했습니다' }, { status: error?.status === 400 ? 400 : 500 });
  }
}
