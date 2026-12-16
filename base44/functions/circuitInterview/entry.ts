import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { QUESTION_SCHEMA, SPEC_SCHEMA, PARTS_SCHEMA, PRICE_SCHEMA, cleanQa, cleanQuestions, cleanSpec, cleanParts, cleanPrices, cleanPriceItems, questionPrompt, specPrompt, partsPrompt, pricePrompt } from '../../shared/circuitInterview.ts';

// 회로 질의 설계 (워크벤치 기능 정의 단계)
//   questions: { project_id, purpose, context? } → { understanding, questions[] }
//   spec:      { project_id, purpose, qa[{question, answer}], context? } → { spec }
//   parts:     { project_id, purpose, features(글), have[이름], board_mm? } → { parts[] }  (회로 부품표 밖에 더 살 부품 제안, 단가 범위)
//   prices:    { project_id, items[{key, name, part_no, search, qty}] } → { prices[], fx }  (웹 검색으로 현재 단가, 근거 링크)
// 저장하지 않는다. 화면에서 사람이 확인한 뒤 기능 목록에 넣고, 워크벤치 저장으로 남긴다.
const MODEL = 'claude_opus_5_5';
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.is_active === false || !['master', 'service', 'sub'].includes(user.account_tier)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    const { action, project_id } = body;
    const purpose = str(body.purpose, 2000);
    if (!project_id || !['questions', 'spec', 'parts', 'prices'].includes(action)) return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
    if (action !== 'prices' && purpose.length < 5) return Response.json({ error: '제품 용도를 한두 문장 이상 적어 주세요.' }, { status: 400 });

    // 사용자 권한으로 읽어 팀 격리(RLS)를 지킨다
    const project = await base44.entities.ProtoProject.get(project_id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!project?.tenant_id) return Response.json({ error: '시제품을 찾을 수 없습니다.' }, { status: 404 });
    if (user.account_tier !== 'master' && project.tenant_id !== user.tenant_id) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const svc = base44.asServiceRole;
    const context = str(body.context, 1500);
    if (action === 'questions') {
      const raw = await svc.integrations.Core.InvokeLLM({ prompt: questionPrompt(purpose, context), response_json_schema: QUESTION_SCHEMA, model: MODEL });
      const out = cleanQuestions(raw);
      if (!out.questions.length) return Response.json({ error: '질문을 만들지 못했습니다. 용도를 조금 더 자세히 적어 주세요.' }, { status: 502 });
      return Response.json(out);
    }
    if (action === 'parts') {
      const have = (Array.isArray(body.have) ? body.have : []).slice(0, 80).map((h) => str(h, 60)).filter(Boolean);
      const bm = Array.isArray(body.board_mm) && body.board_mm.length === 2 && body.board_mm.every((v) => Number(v) > 0) ? body.board_mm.map(Number) : null;
      const raw = await svc.integrations.Core.InvokeLLM({ prompt: partsPrompt(purpose, str(body.features, 1500), have, bm), response_json_schema: PARTS_SCHEMA, model: MODEL });
      return Response.json({ parts: cleanParts(raw, have) });
    }
    if (action === 'prices') {
      const items = cleanPriceItems(body.items);
      if (!items.length) return Response.json({ error: '단가를 찾을 부품이 없습니다.' }, { status: 400 });
      // 환율: 저장된 최신 환율(ExchangeRate), 없으면 기본값
      const rate = (await svc.entities.ExchangeRate.list('-rate_date', 1).catch(() => []))?.[0];
      const fx = { KRW: 1, USD: Number(rate?.usd_krw) > 0 ? Number(rate.usd_krw) : 1380, CNY: Number(rate?.cny_krw) > 0 ? Number(rate.cny_krw) : 195 };
      const raw = await svc.integrations.Core.InvokeLLM({ prompt: pricePrompt(items), response_json_schema: PRICE_SCHEMA, add_context_from_internet: true });
      return Response.json({ prices: cleanPrices(raw, items.map((i) => i.key), fx), fx, fx_date: rate?.rate_date || null, asked: items.length });
    }
    const qa = cleanQa(body.qa);
    if (!qa.length) return Response.json({ error: '질의 답이 없습니다.' }, { status: 400 });
    const raw = await svc.integrations.Core.InvokeLLM({ prompt: specPrompt(purpose, qa, context), response_json_schema: SPEC_SCHEMA, model: MODEL });
    return Response.json({ spec: cleanSpec(raw) });
  } catch (error) {
    return serverError(error, req);
  }
}
