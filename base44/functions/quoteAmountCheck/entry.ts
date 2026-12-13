import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { auditQuote, summarize, fillPatch } from '../../shared/quoteAmountAudit.ts';

// 견적 금액 점검 — 모든 견적을 예전 읽기 방식과 공용 규칙(quoteAmount.ts)으로 비교해 MaintenanceReport 에 남긴다.
// 점검만 하고 고치지 않는다. 예외: 직전 점검 기록에 approved=true 가 표시돼 있으면(소유자 확인 후 관리자가 표시)
// 그 기록에 있던 견적 중 final_total_usd 가 빈 것만 달러 금액 3개 필드를 채운다. 다른 필드는 건드리지 않는다. master 또는 예약 실행(QuoteAmountCheck, 매월 1일)만. 예약 실행은 10분에 한 번.
export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const caller = await base44.auth.me().catch(() => null);
    if (caller && (caller.account_tier !== 'master' || caller.is_active === false)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const svc = base44.asServiceRole;
    if (!caller) {
      const last = (await svc.entities.MaintenanceReport.filter({ kind: 'quote_amount' }, '-at', 1))[0];
      if (last && Date.now() - Date.parse(last.at) < 10 * 60_000) return Response.json({ ok: true, skipped: 'recent' });
    }
    const quotes: any[] = [];
    for (let skip = 0; ; skip += 200) {
      const page = await svc.entities.Quotation.filter({}, 'created_date', 200, skip);
      quotes.push(...page);
      if (page.length < 200) break;
    }
    // 승인된 채우기
    let filled = 0;
    const approved = (await svc.entities.MaintenanceReport.filter({ kind: 'quote_amount', approved: true }, '-at', 1))[0];
    if (approved && !approved.applied_at) {
      const allowed = new Set((approved.rows || []).filter((r: any) => (r.flags || []).includes('needs_fill')).map((r: any) => r.id));
      for (const q of quotes) {
        const patch = allowed.has(q.id) ? fillPatch(q) : null;
        if (!patch) continue;
        await svc.entities.Quotation.update(q.id, patch);
        Object.assign(q, patch);
        filled += 1;
      }
      await svc.entities.MaintenanceReport.update(approved.id, { applied_at: new Date().toISOString(), applied_count: filled });
    }
    const rows = quotes.map(auditQuote);
    const summary = summarize(rows);
    const rec = await svc.entities.MaintenanceReport.create({ kind: 'quote_amount', at: new Date().toISOString(), trigger: caller ? 'manual' : 'schedule', summary: { ...summary, filled }, rows });
    return Response.json({ ok: true, id: rec.id, summary, filled });
  } catch (error) {
    return serverError(error, req);
  }
}
