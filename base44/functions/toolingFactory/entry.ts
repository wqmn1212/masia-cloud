import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { nextTooling, factoryView } from '../../shared/toolingRun.ts';
import { reply, statusOf, uploadFromBrowser } from '../../shared/toolingAccess.ts';
import { sha256Hex, pinHash, validToken, validPin, checkPin } from '../../shared/factoryRequest.ts';
const EVIDENCE = /\.(pdf|png|jpe?g|webp|xlsx|csv|txt|step|stp|stl|zip)$/i;
const NOT_FOUND = '링크를 찾을 수 없습니다 / 找不到此链接';

// 공장 금형 제작 증빙 제출 — 로그인 없음. 발주 때 만든 링크(token)와 PIN 으로만 연다.
//   { token } → { needs_pin } · { token, pin, action: 'get' } → { run } · { token, pin, action: 'submit', revision, note, sample?, test?, upload } → { run }
// 공장에는 일정·검토 의견만 보인다 (사양·견적·도면·다른 공장 없음). PIN 5번 틀리면 30분 잠금.
export default async function(req) {
  try {
    const p = await req.json().catch(() => ({}));
    if (!validToken(p.token)) return reply(NOT_FOUND, 404);
    const svc = createClientFromRequest(req).asServiceRole;
    const db = svc.entities;
    const hash = await sha256Hex(p.token);
    const found = (await db.ToolingRun.filter({ factory_token_hash: hash }, '-created_date', 1))[0];
    if (!found) return reply(NOT_FOUND, 404);
    // 목록 조회가 늦은 값을 줄 수 있어 id 로 다시 읽는다 (재발급으로 바뀐 토큰도 다시 확인)
    const run = await db.ToolingRun.get(found.id).catch(() => found) || found;
    if (run.factory_token_hash !== hash) return reply(NOT_FOUND, 404);
    if (run.stage === 'DONE') return Response.json({ error: '제작이 끝난 링크입니다 / 此链接已结束', code: 'done' }, { status: 410 });
    if (p.pin === undefined) return Response.json({ needs_pin: true });
    if (!validPin(p.pin)) return reply('PIN 6자리를 넣어 주세요 / 请输入6位验证码', 400);
    const lock = { failed_pin_count: run.factory_failed_pin_count, locked_until: run.factory_locked_until };
    const pin = checkPin(lock, (await pinHash(p.token, p.pin)) === run.factory_pin_hash, new Date());
    if (pin.patch) await db.ToolingRun.update(run.id, { factory_failed_pin_count: pin.patch.failed_pin_count, factory_locked_until: pin.patch.locked_until });
    if (!pin.ok) return Response.json(pin.locked ? { error: 'PIN을 여러 번 틀려 잠겼습니다. 30분 뒤 다시 해 주세요 / 验证码错误次数过多，请30分钟后再试', code: 'locked' } : { error: `PIN이 맞지 않습니다 (${pin.left}번 남음) / 验证码错误（还剩${pin.left}次）`, code: 'wrong_pin' }, { status: 403 });
    if (p.action !== 'submit') return Response.json({ run: factoryView(run) }, { headers: { 'Cache-Control': 'no-store' } });
    if (run.revision !== p.revision) return reply('상태가 바뀌었습니다. 새로고침하세요 / 状态已更新，请刷新', 409);
    const input = { ...p, file: null };
    if (p.upload) {
      try { const up = await uploadFromBrowser(svc, p.upload, { exts: EVIDENCE }); input.file = { name: up.name, file_uri: up.file_uri }; }
      catch (e) { if (statusOf(e) === 400) return reply(e.message, 400); throw e; }
    }
    const result = nextTooling(run, input, { id: 'factory', full_name: '공장 (링크 제출)' }, false, true);
    if (!result.change) return reply(result.error, result.status);
    await db.ToolingRun.updateMany({ id: run.id, revision: run.revision }, { $set: result.change });
    const saved = await db.ToolingRun.get(run.id);
    if (saved.history?.at(-1)?.id !== result.change.history.at(-1).id) return reply('다른 변경이 먼저 저장됐습니다 / 已有其他更新，请刷新', 409);
    return Response.json({ run: factoryView(saved) });
  } catch (e) {
    console.error('toolingFactory', statusOf(e));
    return reply('요청을 처리하지 못했습니다 / 处理失败，请稍后再试', 500);
  }
}
