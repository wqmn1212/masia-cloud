import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { TYPES, METHODS, CURRENCIES, computeAmounts, marginBasis } from '../../shared/accountingCalc.ts';
import { ledgerMargin, planMarginSync } from '../../shared/ledgerAccounting.ts';
import { syncCardLedger } from '../../shared/cardLedger.ts';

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
      const latest = await rates();
      // 수익은 정산 원장의 실제 마진만 넣는다. 견적으로 계산한 값은 예상으로만 남긴다 (입력 전에는 0원)
      const real = ledgerMargin(ledgers, latest.rate_usd_cny);
      const calc = { client_total_usd: basis.client_total_usd ?? null, factory_cost_usd: basis.factory_cost_usd ?? null, expected_usd: basis.margin, from: basis.from, quotes: basis.quotes || [], at: now() };
      if (auto?.status === 'CONFIRMED') {
        if (!real.amount || Math.abs(real.amount - (Number(auto.signed_cny) || 0)) <= 0.05) return Response.json({ record: auto, unchanged: true });
        const upd = await E.update(auto.id, { needs_review: true, review_reason: `카드가 다시 완료됨: 정산 원장의 실제 마진 ¥${real.amount} (확정 ¥${auto.signed_cny}) — 확정 금액은 그대로 둠`, calc_basis: { ...(auto.calc_basis || {}), recalc: calc, recalc_margin_rmb: real.amount }, history: log(auto, 'recalc', `원장 실제 마진 ¥${real.amount}, 확정값 유지`) });
        return Response.json({ record: upd, flagged: true });
      }
      if (auto?.last_edited_by_id) return Response.json({ record: auto, unchanged: true });
      const expected = basis.margin === null ? '예상 마진을 계산할 견적이 없습니다' : `견적 기준 예상 $${basis.margin}`;
      const base: any = {
        tenant_id: card.tenant_id, card_id: cardId, card_title: card.title, client_id: card.client_id || '', client_name: card.client_name || '',
        category: auto?.category || card.title, transaction_type: 'INFLOW_MARGIN', description: '카드 완료: 정산 원장의 실제 마진',
        txn_date: ledgers[0]?.project_date || auto?.txn_date || (card.completed_date || now().slice(0, 10)), currency: 'CNY', amount: real.amount,
        rate_usd_cny: real.rate_usd_cny || basis.rate_usd_cny || latest.rate_usd_cny, rate_usd_krw: auto?.rate_usd_krw || latest.rate_usd_krw,
        payment_method: auto?.payment_method || (card.client_pays_factory ? 'DIRECT_FACTORY' : 'BANK'),
        quotation_ids: basis.quotation_ids, calc_basis: calc, source: 'AUTO_DONE', auto_key: `done:${cardId}`, status: 'DRAFT',
        decision_log_id: auto?.decision_log_id || dl?.id || '',
        evidence_attachment_ids: auto?.evidence_attachment_ids?.length ? auto.evidence_attachment_ids : atts[0] ? [atts[0].id] : [],
        evidence_file_uri: auto?.evidence_file_uri || '',
        needs_review: true,
        review_reason: real.amount ? `정산 원장의 실제 마진입니다 (${expected}). 근거를 확인하고 확정하세요` : `실제 마진이 비어 있습니다 (${expected}). 정산 대시보드에서 입력하세요`,
      };
      Object.assign(base, computeAmounts(base));
      base.history = log(auto, auto ? 'recalc' : 'auto', real.amount ? `원장 실제 마진 ¥${real.amount}` : `실제 마진 입력 전 · ${expected}`, base);
      const rec = auto ? await E.update(auto.id, base) : await E.create(base);
      return Response.json({ record: rec });
    }

    if (action === 'import_ledger') {
      const tenantId = isMaster && body.tenant_id ? body.tenant_id : user.tenant_id;
      if (!tenantId) return Response.json({ error: '팀 정보가 없습니다' }, { status: 400 });
      if (!inScope(tenantId)) return Response.json({ error: 'Forbidden' }, { status: 403 });
      const [mine, orphans] = await Promise.all([
        svc.entities.FinancialLedger.filter({ tenant_id: tenantId }, '-project_date', 500),
        svc.entities.FinancialLedger.filter({ tenant_id: { $in: [null, ''] } }, '-project_date', 200),
      ]);
      // 팀 표시가 비어 있는 옛 원장은 연결된 카드의 팀으로 채운다 (금액은 건드리지 않는다)
      const orphanCards = [...new Set(orphans.map((l: any) => l.card_id).filter(Boolean))];
      const own = new Set((orphanCards.length ? await svc.entities.TaskCard.filter({ id: { $in: orphanCards } }) : []).filter((c: any) => c.tenant_id === tenantId).map((c: any) => c.id));
      const adopted = orphans.filter((l: any) => own.has(l.card_id));
      for (const l of adopted) await svc.entities.FinancialLedger.update(l.id, { tenant_id: tenantId });
      const ledgers = [...mine, ...adopted];
      if (!ledgers.length) return Response.json({ created: 0, updated: 0, flagged: 0, ledgers: 0 });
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
          category: l.machine_description || c?.title || '미분류', txn_date: l.project_date || l.payout_date, rate_usd_cny: Number(l.exchange_rate) || rt.rate_usd_cny, rate_usd_krw: rt.rate_usd_krw,
          payment_method: Number(l.client_to_factory_usd) > 0 ? 'DIRECT_FACTORY' : 'BANK', source: 'LEDGER', source_ref: l.id, status: 'DRAFT', quotation_ids: l.quotation_ids || [],
        };
        const items: any[] = [];
        if (!(l.card_id && doneCards.has(l.card_id))) {
          const m = ledgerMargin([l], rt.rate_usd_cny);
          items.push({ k: 'margin', transaction_type: 'INFLOW_MARGIN', currency: 'CNY', amount: m.amount, description: '정산 원장: 실제 마진', needs_review: m.needs_review, review_reason: m.review_reason, calc_basis: { expected_usd: m.expected_usd } });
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
      // 이미 가져온 기록은 원장의 실제 마진에 맞춘다 (초안만. 확정하거나 직접 고친 기록은 확인 표시만)
      const plan = planMarginSync(ledgers, [...existing, ...doneMargins], rt.rate_usd_cny);
      for (const p of plan) await E.update(p.id, { ...p.patch, history: log(p.record, 'sync', p.kind === 'flag' ? '원장과 금액이 다름: 확인 필요' : '정산 원장의 실제 마진에 맞춤', p.patch) });
      const flagged = plan.filter((p) => p.kind === 'flag').length;
      return Response.json({ created: out.length, updated: plan.length - flagged, flagged, ledgers: ledgers.length });
    }

    // 입금 확인은 됐는데 정산 원장이 없는 카드(원장 자동 생성이 없던 때의 거래)의 원장을 사람이 골라 만든다
    if (action === 'create_ledger') {
      if (typeof body.card_id !== 'string' || !body.card_id) return Response.json({ error: 'card_id is required' }, { status: 400 });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.project_date || ''))) return Response.json({ error: '거래일을 입력하세요' }, { status: 400 });
      const card = await svc.entities.TaskCard.get(body.card_id).catch((e: any) => (e.status === 404 ? null : Promise.reject(e)));
      if (!card || !inScope(card.tenant_id)) return Response.json({ error: '업무 카드를 찾을 수 없습니다' }, { status: 404 });
      const [have] = await svc.entities.FinancialLedger.filter({ card_id: card.id }, '-created_date', 1);
      if (have) return Response.json({ ledger: have, existing: true });
      const ledger = await syncCardLedger(svc, card, { project_date: body.project_date });
      if (!ledger) return Response.json({ error: '입금이 확인된 결제 단계가 없습니다' }, { status: 400 });
      return Response.json({ ledger });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return serverError(error, req);
  }
}
