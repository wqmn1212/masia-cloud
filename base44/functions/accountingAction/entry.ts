import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { TYPES, METHODS, CURRENCIES, computeAmounts, marginBasis } from './calc.ts';

// 회계 정산 쓰기 전용 창구: 저장 · 확정 · 반려 · 삭제 · 증빙 연결 · 기존 원장 가져오기 · 카드 완료 자동 정산
// 대표(master)와 팀 관리자(service, 자기 팀)만. 카드 완료 자동 정산(card_done)은 워크플로(앱 관리자)도 부른다.
const EDITABLE = ['card_id', 'category', 'transaction_type', 'description', 'txn_date', 'currency', 'amount', 'rate_usd_cny', 'rate_usd_krw', 'payment_method', 'note', 'client_name'];
const PROOF_TYPES = ['REMITTANCE_DOWN', 'REMITTANCE_BALANCE', 'REMITTANCE_INTERIM', 'INVOICE_CI', 'INVOICE_PI'];

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const caller = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    const body = await req.json().catch(() => ({}));
    const action = body.action;
    // 카드 완료 워크플로는 로그인 없이 부를 수 있다 (카드가 실제로 DONE 인지 아래에서 확인)
    if (!caller && action !== 'card_done') return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const user: any = caller || { id: 'workflow', account_tier: 'system', full_name: '자동 정산', tenant_id: '' };
    const staff = ['master', 'service'].includes(user.account_tier) && user.is_active !== false;
    const workflow = action === 'card_done' && (!caller || user.role === 'admin');
    if (!staff && !workflow) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const isMaster = user.account_tier === 'master' || workflow;
    const inScope = (t: string) => isMaster || (!!t && t === user.tenant_id);
    const by = user.full_name || user.email || '관리자';
    const now = () => new Date().toISOString();
    const svc = base44.asServiceRole;
    const E = svc.entities.AccountingMaster;
    const get = async (id: string) => {
      if (typeof id !== 'string' || !id) return null;
      const r = await E.get(id).catch((e: any) => (e.status === 404 ? null : Promise.reject(e)));
      return r && inScope(r.tenant_id) ? r : null;
    };
    const rates = async () => {
      const [x] = await svc.entities.ExchangeRate.list('-rate_date', 1);
      return { rate_usd_cny: Number(x?.usd_cny) || null, rate_usd_krw: Number(x?.usd_krw) || null };
    };
    const log = (r: any, action: string, note: string, after?: any) => [...(r?.history || []), { at: now(), by, action, note, before_usd: r?.signed_usd ?? null, after_usd: after?.signed_usd ?? r?.signed_usd ?? null }].slice(-50);
    const cardInfo = async (cardId: string) => {
      if (!cardId) return {};
      const c = await svc.entities.TaskCard.get(cardId).catch((e: any) => (e.status === 404 ? null : Promise.reject(e)));
      return c ? { card_title: c.title, client_id: c.client_id || '', client_name: c.client_name || '', tenant_id: c.tenant_id, category: c.title } : {};
    };

    if (action === 'save') {
      const d = body.data || {};
      const prev = body.id ? await get(body.id) : null;
      if (body.id && !prev) return Response.json({ error: '기록을 찾을 수 없습니다' }, { status: 404 });
      const next: any = { ...(prev || {}) };
      for (const k of EDITABLE) if (d[k] !== undefined) next[k] = d[k];
      if (!TYPES.includes(next.transaction_type)) return Response.json({ error: '거래 유형을 고르세요' }, { status: 400 });
      if (!CURRENCIES.includes(next.currency)) return Response.json({ error: '통화를 고르세요' }, { status: 400 });
      if (next.payment_method && !METHODS.includes(next.payment_method)) return Response.json({ error: '결제 방식이 올바르지 않습니다' }, { status: 400 });
      if (!Number.isFinite(Number(next.amount)) || !next.txn_date) return Response.json({ error: '금액과 거래일을 입력하세요' }, { status: 400 });
      next.amount = Number(next.amount);
      if (!next.rate_usd_cny || !next.rate_usd_krw) Object.assign(next, { ...(await rates()), ...Object.fromEntries(['rate_usd_cny', 'rate_usd_krw'].filter((k) => next[k]).map((k) => [k, Number(next[k])])) });
      // 환율 표가 비어 있으면 고정값으로 추측하지 않는다
      if ((next.currency === 'CNY' || !next.rate_usd_cny) && !next.rate_usd_cny) return Response.json({ error: 'USD→CNY 환율이 없습니다. 환율을 직접 입력하세요' }, { status: 400 });
      if (next.currency === 'KRW' && !next.rate_usd_krw) return Response.json({ error: 'USD→KRW 환율이 없습니다. 환율을 직접 입력하세요' }, { status: 400 });
      if (next.card_id && next.card_id !== prev?.card_id) {
        const info: any = await cardInfo(next.card_id);
        if (!info.tenant_id || !inScope(info.tenant_id)) return Response.json({ error: '업무 카드를 찾을 수 없습니다' }, { status: 404 });
        Object.assign(next, { card_title: info.card_title, client_id: info.client_id, client_name: d.client_name || info.client_name, tenant_id: info.tenant_id, category: d.category || prev?.category || info.category });
      }
      if (!next.tenant_id) next.tenant_id = isMaster && body.tenant_id ? body.tenant_id : user.tenant_id;
      if (!inScope(next.tenant_id)) return Response.json({ error: 'Forbidden' }, { status: 403 });
      Object.assign(next, computeAmounts(next));
      const wasConfirmed = prev?.status === 'CONFIRMED';
      if (wasConfirmed) Object.assign(next, { status: 'DRAFT', confirmed_by_name: null, confirmed_at: null });
      next.last_edited_by_id = user.id;
      next.history = log(prev, prev ? 'edit' : 'create', wasConfirmed ? '확정 기록 수정 → 초안으로 되돌림' : prev ? '수정' : '직접 입력', next);
      delete next.id; delete next.created_date; delete next.updated_date; delete next.created_by_id; delete next.created_by;
      const saved = prev ? await E.update(prev.id, next) : await E.create({ ...next, source: 'MANUAL', status: 'DRAFT' });
      return Response.json({ record: saved });
    }

    if (action === 'confirm' || action === 'reject') {
      const r = await get(body.id);
      if (!r) return Response.json({ error: '기록을 찾을 수 없습니다' }, { status: 404 });
      const reason = String(body.reason || '').slice(0, 500);
      if (action === 'reject' && !reason) return Response.json({ error: '반려 사유를 입력하세요' }, { status: 400 });
      if (r.status === 'DELETED') return Response.json({ error: '삭제된 기록입니다' }, { status: 400 });
      // 팀 관리자는 자기가 직접 입력·수정한 기록을 스스로 확정하지 않는다 (대표 또는 다른 관리자가 확정)
      if (action === 'confirm' && user.account_tier !== 'master' && r.last_edited_by_id && r.last_edited_by_id === user.id) return Response.json({ error: '직접 입력·수정한 기록은 대표나 다른 관리자가 확정해야 합니다' }, { status: 403 });
      const patch = action === 'confirm'
        ? { status: 'CONFIRMED', needs_review: false, review_reason: '', confirmed_by_name: by, confirmed_at: now(), history: log(r, 'confirm', reason || '정산 확정') }
        : { status: 'REJECTED', needs_review: false, confirmed_by_name: null, confirmed_at: null, history: log(r, 'reject', reason) };
      return Response.json({ record: await E.update(r.id, patch) });
    }

    if (action === 'remove') {
      const r = await get(body.id);
      if (!r) return Response.json({ error: '기록을 찾을 수 없습니다' }, { status: 404 });
      if (r.status === 'CONFIRMED') return Response.json({ error: '확정된 기록은 반려한 뒤 삭제하세요' }, { status: 400 });
      // 회계 기록은 지우지 않고 '삭제됨'으로 남긴다 (변경 이력 보존, 합계·목록에서는 빠짐)
      await E.update(r.id, { status: 'DELETED', needs_review: false, deleted_at: now(), deleted_by_name: by, history: log(r, 'delete', String(body.reason || '삭제').slice(0, 500)) });
      return Response.json({ ok: true });
    }

    if (action === 'link_evidence') {
      const r = await get(body.id);
      if (!r) return Response.json({ error: '기록을 찾을 수 없습니다' }, { status: 404 });
      const patch: any = {};
      if (Array.isArray(body.attachment_ids)) {
        const ids = body.attachment_ids.filter((x: any) => typeof x === 'string').slice(0, 20);
        const found = ids.length ? await svc.entities.CardAttachment.filter({ id: { $in: ids } }) : [];
        patch.evidence_attachment_ids = found.filter((a: any) => a.card_id === r.card_id).map((a: any) => a.id);
      }
      if (body.file_uri !== undefined) {
        if (body.file_uri && (typeof body.file_uri !== 'string' || body.file_uri.length > 500)) return Response.json({ error: '증빙 파일이 올바르지 않습니다' }, { status: 400 });
        patch.evidence_file_uri = body.file_uri || '';
        patch.evidence_file_name = String(body.file_name || '').slice(0, 200);
      }
      if (body.decision_log_id !== undefined) {
        if (body.decision_log_id) {
          const [dl] = await svc.entities.DecisionLog.filter({ id: body.decision_log_id });
          if (!dl || dl.card_id !== r.card_id) return Response.json({ error: '이 카드의 결정 기록이 아닙니다' }, { status: 400 });
        }
        patch.decision_log_id = body.decision_log_id || '';
      }
      const merged = { ...r, ...patch };
      patch.is_verified = computeAmounts(merged).is_verified;
      patch.history = log(r, 'evidence', patch.is_verified ? '증빙 연결' : '증빙 해제');
      return Response.json({ record: await E.update(r.id, patch) });
    }

    if (action === 'card_done') {
      const cardId = body.card_id;
      if (typeof cardId !== 'string' || !cardId) return Response.json({ error: 'card_id is required' }, { status: 400 });
      const card = await svc.entities.TaskCard.get(cardId).catch((e: any) => (e.status === 404 ? null : Promise.reject(e)));
      if (!card || !inScope(card.tenant_id)) return Response.json({ error: '업무 카드를 찾을 수 없습니다' }, { status: 404 });
      if (!caller && card.status !== 'DONE') return Response.json({ skipped: 'card_not_done' });
      const existingMargin = await E.filter({ card_id: cardId, transaction_type: 'INFLOW_MARGIN' });
      if (existingMargin.some((x: any) => x.source === 'LEDGER')) return Response.json({ skipped: 'ledger_margin_exists' });
      const [quotes, ledgers, decisions, atts] = await Promise.all([
        svc.entities.Quotation.filter({ card_id: cardId }),
        svc.entities.FinancialLedger.filter({ card_id: cardId }),
        svc.entities.DecisionLog.filter({ card_id: cardId, category: 'PRICING' }, '-created_date', 20),
        svc.entities.CardAttachment.filter({ card_id: cardId, document_type: { $in: PROOF_TYPES } }, '-created_date', 20),
      ]);
      const basis = marginBasis(quotes, ledgers);
      const dl = decisions.find((x: any) => !['REVERSED', 'SUPERSEDED'].includes(x.status));
      const auto = existingMargin.find((x: any) => x.auto_key === `done:${cardId}`);
      if (auto?.status === 'DELETED') return Response.json({ skipped: 'auto_margin_deleted' });
      const calc = { client_total_usd: basis.client_total_usd ?? null, factory_cost_usd: basis.factory_cost_usd ?? null, from: basis.from, quotes: basis.quotes || [], at: now() };
      if (auto?.status === 'CONFIRMED') {
        if (basis.margin === null || basis.margin === auto.amount_usd) return Response.json({ record: auto, unchanged: true });
        const upd = await E.update(auto.id, { needs_review: true, review_reason: `카드가 다시 완료됨: 재계산 $${basis.margin} (확정 $${auto.amount_usd}) — 확정 금액은 그대로 둠`, calc_basis: { ...(auto.calc_basis || {}), recalc: calc, recalc_margin: basis.margin }, history: log(auto, 'recalc', `재계산 $${basis.margin}, 확정값 유지`) });
        return Response.json({ record: upd, flagged: true });
      }
      const latest = await rates();
      const rate = basis.rate_usd_cny || latest.rate_usd_cny;
      const base: any = {
        tenant_id: card.tenant_id, card_id: cardId, card_title: card.title, client_id: card.client_id || '', client_name: card.client_name || '',
        category: auto?.category || card.title, transaction_type: 'INFLOW_MARGIN', description: '카드 완료 자동 마진 (고객 최종가 − 공장 원가 − 포함된 물류비)',
        txn_date: auto?.txn_date || (card.completed_date || now().slice(0, 10)), currency: 'USD', amount: basis.margin ?? 0,
        rate_usd_cny: rate, rate_usd_krw: auto?.rate_usd_krw || latest.rate_usd_krw,
        payment_method: auto?.payment_method || (card.client_pays_factory ? 'DIRECT_FACTORY' : 'BANK'),
        quotation_ids: basis.quotation_ids, calc_basis: calc, source: 'AUTO_DONE', auto_key: `done:${cardId}`, status: 'DRAFT',
        decision_log_id: auto?.decision_log_id || dl?.id || '',
        evidence_attachment_ids: auto?.evidence_attachment_ids?.length ? auto.evidence_attachment_ids : atts[0] ? [atts[0].id] : [],
        evidence_file_uri: auto?.evidence_file_uri || '',
        needs_review: true,
        review_reason: basis.margin === null
          ? ((basis.quotes || []).length ? `원가를 알 수 없는 견적이 있어 마진을 계산하지 못했습니다 (${(basis.quotes || []).filter((x: any) => x.cost_usd == null).map((x: any) => x.title || x.quotation_id).join(', ')})` : '견적 · 원장에 고객가와 공장 원가가 없어 마진을 계산하지 못했습니다')
          : basis.margin < 0 ? '마진이 음수입니다. 견적을 확인하세요'
          : `자동 계산 초안: 견적 ${(basis.quotes || []).length || 0}건 합산${(basis.quotes || []).some((x: any) => x.logistics_included) ? ' (물류비 포함 견적은 물류비를 원가로 뺌)' : ''} — 근거를 확인하고 확정하세요`,
      };
      Object.assign(base, computeAmounts(base));
      base.history = log(auto, auto ? 'recalc' : 'auto', basis.margin === null ? '계산 근거 부족' : `${basis.from === 'quotation' ? '견적' : '원장'} 기준 마진 $${basis.margin}`, base);
      const rec = auto ? await E.update(auto.id, base) : await E.create(base);
      return Response.json({ record: rec });
    }

    if (action === 'import_ledger') {
      const tenantId = isMaster && body.tenant_id ? body.tenant_id : user.tenant_id;
      if (!tenantId) return Response.json({ error: '팀 정보가 없습니다' }, { status: 400 });
      const ledgers = await svc.entities.FinancialLedger.filter({ tenant_id: tenantId }, '-project_date', 500);
      if (!ledgers.length) return Response.json({ created: 0, ledgers: 0 });
      const cardIds = [...new Set(ledgers.map((l: any) => l.card_id).filter(Boolean))];
      const [cards, existing, doneMargins, rt] = await Promise.all([
        cardIds.length ? svc.entities.TaskCard.filter({ id: { $in: cardIds } }) : [],
        E.filter({ tenant_id: tenantId, source: 'LEDGER' }, '-created_date', 2000),
        E.filter({ tenant_id: tenantId, source: 'AUTO_DONE' }, '-created_date', 2000),
        rates(),
      ]);
      const titles = Object.fromEntries(cards.map((c: any) => [c.id, c]));
      const have = new Set(existing.map((x: any) => x.auto_key));
      const doneCards = new Set(doneMargins.map((x: any) => x.card_id));
      const out: any[] = [];
      for (const l of ledgers) {
        const c = titles[l.card_id];
        const common = {
          tenant_id: tenantId, card_id: l.card_id || '', card_title: c?.title || l.machine_description || '', client_id: l.client_id || c?.client_id || '', client_name: l.client_name || c?.client_name || '',
          category: l.machine_description || c?.title || '미분류', txn_date: l.payout_date || l.project_date, rate_usd_cny: Number(l.exchange_rate) || rt.rate_usd_cny, rate_usd_krw: rt.rate_usd_krw,
          payment_method: Number(l.client_to_factory_usd) > 0 ? 'DIRECT_FACTORY' : 'BANK', source: 'LEDGER', source_ref: l.id, status: 'DRAFT', quotation_ids: l.quotation_ids || [],
        };
        const items: any[] = [];
        if (!(l.card_id && doneCards.has(l.card_id))) {
          if (Number(l.actual_kickback_rmb) > 0) items.push({ k: 'margin', transaction_type: 'INFLOW_MARGIN', currency: 'CNY', amount: Number(l.actual_kickback_rmb), description: '기존 원장: 실제 커미션 수금 (RMB)' });
          else if (Number(l.quote_amount_usd) > 0 && Number(l.factory_base_cost_usd) > 0) items.push({ k: 'margin', transaction_type: 'INFLOW_MARGIN', currency: 'USD', amount: Math.round((l.quote_amount_usd - l.factory_base_cost_usd) * 100) / 100, description: '기존 원장: 견적가 − 공장 원가' });
          else if (Number(l.expected_kickback_usd) > 0) items.push({ k: 'margin', transaction_type: 'INFLOW_MARGIN', currency: 'USD', amount: Number(l.expected_kickback_usd), description: '기존 원장: 예상 마진' });
          else items.push({ k: 'margin', transaction_type: 'INFLOW_MARGIN', currency: 'USD', amount: 0, description: '기존 원장: 마진 정보 없음', needs_review: true, review_reason: '원장에 마진 금액이 없습니다. 금액을 입력하세요' });
        }
        if (Number(l.logistics_cost_usd) > 0) items.push({ k: 'logistics', transaction_type: 'OUTFLOW_COST', currency: 'USD', amount: Number(l.logistics_cost_usd), description: '기존 원장: 물류 · 통관비' });
        if (Number(l.adjustment_rmb)) items.push({ k: 'adjust', transaction_type: 'ADJUSTMENT', currency: 'CNY', amount: Number(l.adjustment_rmb), description: `기존 원장 조정: ${l.adjustment_note || ''}`.trim() });
        for (const it of items) {
          const key = `ledger:${l.id}:${it.k}`;
          if (have.has(key)) continue;
          const { k, ...rest } = it;
          const rec: any = { ...common, ...rest, auto_key: key };
          Object.assign(rec, computeAmounts(rec));
          rec.history = [{ at: now(), by, action: 'import', note: '기존 정산 원장에서 가져옴', before_usd: null, after_usd: rec.signed_usd }];
          out.push(rec);
        }
      }
      if (out.length) await E.bulkCreate(out);
      return Response.json({ created: out.length, ledgers: ledgers.length });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return serverError(error, req);
  }
}