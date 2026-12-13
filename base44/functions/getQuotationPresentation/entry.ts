import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { quotationVisibleToClient } from '../../shared/clientAccess.ts';

// 고객 견적서 표시용 데이터만 반환한다.
// 원가·수수료·마진 필드는 서버 내부 계산에만 사용하고 절대 응답에 포함하지 않는다.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quotation_id } = await req.json();
    if (!quotation_id) return Response.json({ error: 'quotation_id 가 필요합니다' }, { status: 400 });

    // asServiceRole 로 RLS 를 우회하므로 등급을 명시적으로 검사한다
    const ALLOWED = ['master', 'service', 'sub', 'client'];
    if (!ALLOWED.includes(user.account_tier)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (user.is_active === false) return Response.json({ error: '비활성 계정입니다' }, { status: 403 });

    const q = await base44.asServiceRole.entities.Quotation.get(quotation_id);
    if (!q) return Response.json({ error: '견적서를 찾을 수 없습니다' }, { status: 404 });

    if (user.account_tier === 'client') {
      // 고객은 tenant_id 가 다르므로 소유 고객사 + 공개 여부로 검사한다
      if (!quotationVisibleToClient(q, user.company_id)) {
        return Response.json({ error: 'Forbidden' }, { status: 403 });
      }
    } else if (user.account_tier !== 'master' && q.tenant_id !== user.tenant_id) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const usdToKrw = Number(q.exchange_rate_usd) || 0;
    const usdToCny = Number(q.exchange_rate_usd_cny) || 0;
    const legacyCnyToKrw = Number(q.exchange_rate_krw) || 0;
    const modernUSD = usdToCny > 0;

    // 선택 사양(optional)은 합계 줄에서 빼고 따로 돌려준다
    const options = (Array.isArray(q.quote_options) ? q.quote_options : []).filter((o) => !o.optional);
    const baseOf = (o) =>
      o.total_usd ?? (Number(o.quantity) || 0) * (Number(o.unit_price ?? o.unit_price_usd) || 0);

    let lineItems = [];
    let totalDisplay = 0;
    let currency = 'USD';

    const v2 = q.rounding_version === 2 && q.final_total != null;
    if (v2) {
      // 새 규칙: 저장 시 확정된 품목 금액·총액을 그대로 사용 (재계산·재반올림 없음)
      currency = ['CNY', 'KRW'].includes(q.final_currency) ? q.final_currency : 'USD';
      lineItems = (Array.isArray(q.price_lines) ? q.price_lines : []).map((l) => ({
        option_name: l.option_name || '', specification: l.specification || '', quantity: l.quantity ?? null, unit_label: l.unit_label || '',
        unit_price_display: l.unit_price ?? null, total_display: l.total ?? null,
      }));
      totalDisplay = Number(q.final_total) || 0;
    } else if (options.length > 0 && modernUSD) {
      const feeUSD = Number(q.final_price_usd) > 0 ? 0 : (Number(q.masir_fee_amount_cny) || 0) / usdToCny;
      const withMarginUSD = options.reduce((s, o) => s + baseOf(o) * (1 + (Number(o.margin_percent) || 0) / 100), 0);
      const totalUSD = Number(q.final_price_usd) > 0 ? Number(q.final_price_usd) : withMarginUSD + feeUSD;
      const factor = withMarginUSD > 0 ? totalUSD / withMarginUSD : 1;
      currency = 'USD';
      lineItems = options.map((o) => {
        const total = baseOf(o) * (1 + (Number(o.margin_percent) || 0) / 100) * factor;
        const qty = Number(o.quantity) || 0;
        return { option_name: o.option_name || '', specification: o.specification || '', quantity: o.quantity ?? null, unit_price_display: qty > 0 ? total / qty : total, total_display: total };
      });
      totalDisplay = totalUSD;
    } else if (modernUSD) {
      currency = 'USD';
      const totalUSD = Number(q.final_client_price) || Number(q.final_price_usd) || 0;
      lineItems = [{ option_name: q.product_name || '장비 본체 일체', specification: q.model_name || '-', quantity: 1, unit_price_display: totalUSD, total_display: totalUSD }];
      totalDisplay = totalUSD;
    } else {
      // 레거시 경로: CNY 기준 (제품 금액에 수수료 합산, 물류비 별도 행)
      currency = 'CNY';
      const factoryCost = Number(q.factory_total_cost) || 0;
      const logistics = Number(q.logistics_cost) || 0;
      const fee = Number(q.masir_fee_amount_cny) || 0;
      const productTotal = factoryCost + fee;
      lineItems.push({
        option_name: q.product_name || '장비 본체 일체',
        specification: q.model_name || '-',
        quantity: 1,
        unit_price_display: productTotal,
        total_display: productTotal,
      });
      if (logistics > 0) {
        lineItems.push({
          option_name: '물류비 (Logistics & Shipping)',
          specification: q.incoterms || '-',
          quantity: 1,
          unit_price_display: logistics,
          total_display: logistics,
        });
      }
      totalDisplay = Number(q.final_client_price) || factoryCost + logistics + fee;
    }

    // 선택한 최종 표기 통화로 환산 (USD 기준 견적만)
    let totalUsd = currency === 'USD' ? totalDisplay : null;
    const target = ['CNY', 'KRW'].includes(q.final_currency) ? q.final_currency : 'USD';
    const rate = target === 'CNY' ? usdToCny : target === 'KRW' ? usdToKrw : 1;
    if (!v2 && currency === 'USD' && target !== 'USD' && rate > 0) {
      lineItems = lineItems.map((l) => ({ ...l, unit_price_display: l.unit_price_display * rate, total_display: l.total_display * rate }));
      totalDisplay = totalDisplay * rate;
      currency = target;
    }

    const issuer = q.quote_issuer === 'FACTORY' ? 'FACTORY' : 'AEGIS';

    return Response.json({
      id: q.id,
      quote_title: q.quote_title || '',
      product_name: q.product_name || '',
      model_name: q.model_name || '',
      client_name: q.client_name || '',
      incoterms: q.incoterms || '',
      advance_payment_percent: Number(q.advance_payment_percent) || 0,
      balance_payment_percent: Number(q.balance_payment_percent) || 0,
      shipping_days: Number(q.shipping_days) || 0,
      final_currency: currency,
      exchange_rate_date: q.exchange_rate_date || '',
      exchange_rate_usd: usdToKrw,
      exchange_rate_usd_cny: usdToCny,
      exchange_rate_krw: legacyCnyToKrw,
      quote_issuer: issuer,
      issuer_name: issuer === 'FACTORY' ? q.factory_name || '' : 'DONGGUAN AEGIS TRADE CO., LTD',
      remarks: q.remarks || '',
      // 선택 사양 (합계 미포함, 저장 시 확정한 금액만)
      optional_lines: v2 && Array.isArray(q.optional_price_lines) ? q.optional_price_lines.map((l) => ({ option_name: l.option_name || '', specification: l.specification || '', quantity: l.quantity ?? null, unit_label: l.unit_label || '', unit_price_display: l.unit_price ?? null, total_display: l.total ?? null })) : [],
      spec_table: Array.isArray(q.spec_table) ? q.spec_table.filter((r) => r?.label && r?.value).map((r) => ({ label: r.label, value: r.value })) : [],
      lead_time_business_days: Number(q.lead_time_business_days) || 0,
      validity_days: Number(q.validity_days) || 30,
      payment_terms_pending: !!q.payment_terms_pending,
      product_image_url: q.product_image_url || '',
      line_items: lineItems,
      total_display: totalDisplay,
      total_usd: v2 ? null : totalUsd,
      rounding_version: v2 ? 2 : 1,
      separate_logistics: v2 && q.logistics_separate && Number(q.logistics_total) > 0
        ? { amount: Number(q.logistics_total), currency: q.logistics_cost_currency || 'CNY', origin: q.logistics_origin || '', destination: q.logistics_destination || '' }
        : null,
    });
  } catch (error) {
    return serverError(error, req);
  }
}