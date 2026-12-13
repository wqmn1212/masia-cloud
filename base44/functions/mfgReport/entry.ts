import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { requireClient, cardVisibleToClient } from '../../shared/clientAccess.ts';
import { notifyUsers, internalUsersOfTenant, clientUsersOfCompany } from '../../shared/notify.ts';
import { collectSources, buildReportText, clientReport } from '../../shared/mfgReport.ts';

// 카드 BOM·금형·사출 검토 보고서
// 직원: get · draft(최신 기록으로 초안) · save · publish · unpublish · resolve_comment
// 고객: client_get(공개본만) · client_comment
const STAFF_ACTIONS = ['get', 'draft', 'save', 'publish', 'unpublish', 'resolve_comment'];
const WRITE_ACTIONS = ['draft', 'save', 'publish', 'unpublish', 'resolve_comment'];
const MAX_TEXT = 30000;

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { action, card_id } = body;
    if (!action || !card_id) return Response.json({ error: 'action, card_id 가 필요합니다' }, { status: 400 });
    const svc = base44.asServiceRole;
    const card = await svc.entities.TaskCard.get(card_id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!card) return Response.json({ error: '카드를 찾을 수 없습니다' }, { status: 404 });
    const findReport = async () => (await svc.entities.CardMfgReport.filter({ card_id }, '-created_date', 1)).find((r) => r.card_id === card_id) || null;

    // ── 고객 ──
    if (action === 'client_get' || action === 'client_comment') {
      const auth = await requireClient(base44, action === 'client_get' ? req : undefined);
      if (auth.error) return auth.error;
      if (!cardVisibleToClient(card, auth.companyId)) return Response.json({ error: 'Forbidden' }, { status: 403 });
      const report = await findReport();
      const view = clientReport(report);
      if (action === 'client_get') return Response.json({ report: view });
      if (!view) return Response.json({ error: '공개된 보고서가 없습니다' }, { status: 404 });
      const text = String(body.text || '').trim().slice(0, 2000);
      if (!text) return Response.json({ error: '의견을 적어 주세요' }, { status: 400 });
      const name = auth.user.full_name || auth.user.email || '고객';
      const comment = { id: crypto.randomUUID(), text, by: name, role: 'CLIENT', version: report.published_version || 1, at: new Date().toISOString(), resolved: false };
      await svc.entities.CardMfgReport.update(report.id, { comments: [...(report.comments || []), comment] });
      const staff = await internalUsersOfTenant(svc, card.tenant_id);
      await notifyUsers(svc, staff, { type: 'chat_message', title: `[보고서 의견] ${card.title}`, body: `${name}: ${text}`, link: `/task-board?card=${card.id}&tab=quote`, task_card_id: card.id, card_title: card.title });
      return Response.json({ report: clientReport({ ...report, comments: [...(report.comments || []), comment] }) });
    }

    // ── 직원 ──
    if (!STAFF_ACTIONS.includes(action)) return Response.json({ error: '알 수 없는 동작입니다' }, { status: 400 });
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const tier = user.account_tier;
    const sameTeam = tier === 'master' || (['service', 'sub'].includes(tier) && user.is_active !== false && user.tenant_id === card.tenant_id);
    if (!sameTeam) return Response.json({ error: 'Forbidden' }, { status: 403 });
    if (WRITE_ACTIONS.includes(action) && !['master', 'service'].includes(tier)) return Response.json({ error: '팀 관리자만 보고서를 고치거나 공개할 수 있습니다' }, { status: 403 });

    const report = await findReport();
    const who = user.full_name || user.email || '';
    const now = new Date().toISOString();
    const save = async (patch) => (report
      ? svc.entities.CardMfgReport.update(report.id, patch)
      : svc.entities.CardMfgReport.create({ tenant_id: card.tenant_id, card_id: card.id, client_id: card.client_id || '', ...patch }));

    if (action === 'get') {
      const src = await collectSources(svc, card.id);
      return Response.json({ report, sources: src.summary, can_edit: ['master', 'service'].includes(tier), client_visible: card.client_visible === true && !!card.client_id });
    }
    if (action === 'draft') {
      const src = await collectSources(svc, card.id);
      const text = buildReportText(card, src, who);
      const saved = await save({ draft_text: text, draft_sources: src.summary, draft_updated_at: now, draft_by_name: who });
      return Response.json({ report: saved, sources: src.summary });
    }
    if (action === 'save') {
      const text = String(body.text || '').slice(0, MAX_TEXT);
      if (!text.trim()) return Response.json({ error: '보고서 내용이 비어 있습니다' }, { status: 400 });
      return Response.json({ report: await save({ draft_text: text, draft_updated_at: now, draft_by_name: who }) });
    }
    if (action === 'publish') {
      if (!card.client_id) return Response.json({ error: '고객사가 연결된 카드만 공개할 수 있습니다' }, { status: 400 });
      const text = String(body.text ?? report?.draft_text ?? '').slice(0, MAX_TEXT);
      if (!text.trim()) return Response.json({ error: '공개할 보고서 내용이 없습니다' }, { status: 400 });
      const version = (report?.published_version || 0) + 1;
      const sources = report?.draft_sources || null;
      const history = [{ version, text, at: now, by: who, sources }, ...(report?.history || [])].slice(0, 20);
      const saved = await save({ draft_text: text, draft_updated_at: now, published: true, published_text: text, published_version: version, published_at: now, published_by_name: who, published_sources: sources, client_id: card.client_id, history });
      if (card.client_visible === true) {
        const clients = await clientUsersOfCompany(svc, card.client_id);
        await notifyUsers(svc, clients, { type: 'file_shared', title: `[검토 보고서 v${version}] ${card.title}`, body: 'BOM·금형·사출 검토 보고서가 공개되었습니다. 견적서 탭에서 확인하고 의견을 남겨 주세요.', link: `/client/board?card=${card.id}&tab=quotation`, task_card_id: card.id, card_title: card.title });
      }
      return Response.json({ report: saved });
    }
    if (!report) return Response.json({ error: '보고서가 없습니다' }, { status: 404 });
    if (action === 'unpublish') return Response.json({ report: await save({ published: false }) });
    if (action === 'resolve_comment') {
      const comments = (report.comments || []).map((c) => (c.id === body.comment_id ? { ...c, resolved: true, resolved_by: who, reply: String(body.reply || '').slice(0, 2000) || c.reply || '' } : c));
      return Response.json({ report: await save({ comments }) });
    }
    return Response.json({ error: '알 수 없는 동작입니다' }, { status: 400 });
  } catch (error) {
    return serverError(error, req);
  }
}