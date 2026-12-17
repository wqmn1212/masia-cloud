import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { isWorkday, shiftDate } from '../../shared/chinaHoliday.ts';
import { notifyUsers } from '../../shared/notify.ts';
import { cardSummary, deliveryMilestone } from '../../shared/milestoneSummary.ts';

// 마일스톤 수정 단일 경로. 권한:
// - 단계 완료·지연 사유: 그 단계 담당자 또는 master·service
// - 계획일·담당 변경, 카드 책임자 지정: master·service
const addWorkdays = (d: string, n: number, hs: any[]) => { let x = d, c = 0; while (c < n) { x = shiftDate(x, 1); if (isWorkday(x, hs)) c++; } return x; };
const countWorkdays = (a: string, b: string, hs: any[]) => { let x = a, c = 0; while (x < b) { x = shiftDate(x, 1); if (isWorkday(x, hs)) c++; } return c; };
const validDate = (s: any) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.is_active === false || !['master', 'service', 'sub'].includes(user.account_tier)) return Response.json({ error: '직원만 변경할 수 있습니다.' }, { status: 403 });
    const input = await req.json();
    const db = base44.asServiceRole.entities;
    const card = await db.TaskCard.get(input.card_id).catch(() => null);
    if (!card || (user.account_tier !== 'master' && card.tenant_id !== user.tenant_id)) return Response.json({ error: '카드 접근 권한이 없습니다.' }, { status: 403 });
    const manager = ['master', 'service'].includes(user.account_tier);
    const deny = (msg: string) => Response.json({ error: msg }, { status: 403 });
    const team = async () => (await db.User.filter({ tenant_id: card.tenant_id })).filter((u) => ['service', 'sub'].includes(u.account_tier) && u.is_active !== false);

    if (input.action === 'team') return Response.json({ users: (await team()).map((u) => ({ id: u.id, name: u.full_name || u.email, tier: u.account_tier })) });

    if (input.action === 'set_card_owner') {
      if (!manager) return deny('책임자는 대표·팀 관리자만 지정할 수 있습니다.');
      const owner = input.owner_id ? (await team()).find((u) => u.id === input.owner_id) : null;
      if (input.owner_id && !owner) return Response.json({ error: '팀 사용자가 아닙니다.' }, { status: 400 });
      const prevOwner = card.owner_id || '';
      await db.TaskCard.update(card.id, { owner_id: owner?.id || null, owner_name: owner ? owner.full_name || owner.email : null });
      // 새 책임자에게 알린다 (자기 자신을 지정했거나 그대로면 생략)
      if (owner && owner.id !== prevOwner && owner.id !== user.id) {
        try {
          await notifyUsers(base44.asServiceRole, [owner], {
            type: 'card_assigned', title: `[책임자 지정] ${card.title}`,
            body: `${user.full_name || user.email} 님이 이 카드의 책임자로 지정했습니다.${card.quote_deadline ? `\n견적 기한 ${card.quote_deadline}` : ''}${card.next_action ? `\n다음 할 일: ${card.next_action}` : ''}`,
            link: `/task-board?card=${card.id}`, task_card_id: card.id, card_title: card.title,
          });
        } catch (_e) { /* 알림 실패가 지정을 막지 않는다 */ }
      }
      return Response.json({ saved: true });
    }

    const list = await db.CardMilestone.filter({ card_id: card.id }, 'seq', 200);

    if (input.action === 'move_process_stage') {
      if (user.account_tier === 'sub' && (!user.tenant_id || !user.allowed_tabs?.includes('/process-board'))) return deny('공정 현황판 접근 권한이 없습니다.');
      const conflict = (error: string) => Response.json({ error }, { status: 409 });
      if (['DONE', 'CANCELLED'].includes(card.status)) return conflict('완료·취소된 프로젝트는 이동할 수 없습니다.');
      const from = list.findIndex((step) => step.status !== 'done' && step.status !== 'skipped');
      if (from < 0 || list[from].id !== input.current_id) return conflict('현재 단계가 바뀌었습니다. 현황판에서 다시 확인하세요.');
      const to = list.findIndex((step) => step.id === input.target_id && step.status !== 'skipped');
      if (to < 0 || to === from) return Response.json({ error: '이 프로젝트에서 이동할 수 있는 단계를 선택하세요.' }, { status: 400 });
      const forward = to > from;
      const affected = forward
        ? list.slice(from, to).filter((step) => !['done', 'skipped'].includes(step.status))
        : list.slice(to, from + 1).filter((step, i) => i === 0 || ['done', 'in_progress'].includes(step.status));
      const target = list[to];
      if (forward && target.status === 'done') return conflict('이미 완료된 단계는 상세 화면에서 완료를 취소한 뒤 이동하세요.');
      if (!manager && (!forward || affected.some((step) => step.owner_id !== user.id && !(step.owner_ids || []).includes(user.id)))) {
        return deny('해당 단계 담당자 또는 대표·팀 관리자만 앞으로 이동할 수 있으며, 이전 단계 이동은 대표·팀 관리자만 할 수 있습니다.');
      }
      const delivery = deliveryMilestone(list);
      if (affected.some((step) => step.id === delivery?.id)) return conflict('납품 단계의 완료·취소는 프로젝트 상세에서 처리하세요.');
      if (forward && affected.some((step) => step.needs_qc_report)) return conflict('QC 보고서가 필요한 단계는 프로젝트 상세에서 완료한 뒤 이동하세요.');
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
      const snapshot = list.map((step) => ({ ...step })); // 바꾸기 전 상태 (감사 기록용)
      // QC 보고서 연결은 어느 방향이든 지우지 않는다. 바뀌는 단계의 이전 상태·완료일은 감사 기록에 그대로 남긴다.
      const patches = affected.filter((step) => step.id !== target.id).map((step) => ({
        id: step.id, status: forward ? 'done' : 'pending', actual_date: forward ? today : null,
      }));
      patches.push({ id: target.id, status: 'in_progress', actual_date: null });
      const byId = new Map(patches.map((patch) => [patch.id, patch]));
      const next = list.map((step) => ({ ...step, ...byId.get(step.id) }));
      const actor = user.full_name || user.email || '';
      const changed = patches.map((patch) => {
        const before = snapshot.find((step) => step.id === patch.id);
        return `${before.label}: ${before.status}${before.actual_date ? `(${before.actual_date})` : ''} → ${patch.status}${patch.actual_date ? `(${patch.actual_date}, 현황판 일괄 처리)` : ''}${before.qc_report_id ? ` · QC ${before.qc_report_id} 유지` : ''}`;
      });
      await db.CardMilestone.bulkUpdate(patches);
      await db.TaskCard.update(card.id, cardSummary(next, today, !!card.plan_confirmed_at));
      await db.ProjectAuditLog.create({
        tenant_id: card.tenant_id, card_id: card.id, event_type: 'PROCESS_STAGE_MOVED', actor_id: user.id, actor_name: actor,
        details: `공정 현황판에서 '${snapshot[from].label}' → '${target.label}' (${forward ? '앞으로' : '뒤로'}) 이동\n${changed.join('\n')}`,
      }).catch((e) => console.error('PROCESS_STAGE_MOVED 기록 실패', e?.message));
      // 바뀐 단계의 담당자에게 알린다 (옮긴 사람 본인은 빼고). 알림 실패가 이동을 막지 않는다
      const ownerIds = new Set(patches.flatMap((patch) => { const step = snapshot.find((x) => x.id === patch.id); return [step.owner_id, ...(step.owner_ids || [])]; }).filter((id) => id && id !== user.id));
      if (ownerIds.size) {
        try {
          const owners = (await team()).filter((u) => ownerIds.has(u.id));
          if (owners.length) await notifyUsers(base44.asServiceRole, owners, {
            type: 'schedule_changed', title: `[단계 이동] ${card.title}`,
            body: `${actor} 님이 공정 현황판에서 '${snapshot[from].label}' → '${target.label}' 단계로 옮겼습니다.\n${changed.join('\n')}`,
            link: `/task-board?card=${card.id}`, task_card_id: card.id, card_title: card.title,
          });
        } catch (_e) { /* 알림 실패가 이동을 막지 않는다 */ }
      }
      return Response.json({ list: next });
    }

    if (input.action === 'add') {
      if (!manager) return deny('단계 추가는 대표·팀 관리자만 할 수 있습니다.');
      const label = String(input.label || '').trim().slice(0, 100);
      if (!label) return Response.json({ error: '단계 이름을 입력하세요.' }, { status: 400 });
      if (input.planned_date && !validDate(input.planned_date)) return Response.json({ error: '계획일을 확인하세요.' }, { status: 400 });
      const seq = list.length ? Math.max(...list.map((x) => Number(x.seq) || 0)) + 1 : 0;
      const row = await db.CardMilestone.create({ tenant_id: card.tenant_id, card_id: card.id, client_id: card.client_id, template_key: list[0]?.template_key, seq, key: `custom_${Date.now()}`, label, label_cn: String(input.label_cn || '').slice(0, 100), planned_date: input.planned_date || null, baseline_date: card.plan_confirmed_at ? input.planned_date || null : null, status: 'pending', client_visible: input.client_visible !== false, needs_qc_report: !!input.needs_qc_report });
      return Response.json({ list: [...list, row] });
    }

    if (input.action === 'reorder') {
      if (!manager) return deny('단계 순서 변경은 대표·팀 관리자만 할 수 있습니다.');
      const ids = Array.isArray(input.order) ? input.order.map(String) : [];
      if (ids.length !== list.length || new Set(ids).size !== ids.length || ids.some((id) => !list.find((x) => x.id === id))) {
        return Response.json({ error: '단계 목록이 바뀌었습니다. 새로고침 후 다시 시도하세요.' }, { status: 400 });
      }
      const next = ids.map((id, i) => ({ ...list.find((x) => x.id === id), seq: i }));
      const changed = next.filter((x) => list.find((y) => y.id === x.id).seq !== x.seq);
      if (changed.length) await db.CardMilestone.bulkUpdate(changed.map((x) => ({ id: x.id, seq: x.seq })));
      return Response.json({ list: next });
    }

    const m = list.find((x) => x.id === input.milestone_id);
    if (!m) return Response.json({ error: '단계를 찾을 수 없습니다.' }, { status: 404 });
    const isOwner = (m.owner_id && m.owner_id === user.id) || (m.owner_ids || []).includes(user.id);

    if (input.action === 'update') {
      const p = input.patch || {}, patch: any = {};
      const meta = ['label', 'label_cn', 'client_visible', 'needs_qc_report'].filter((k) => k in p);
      if (meta.length) {
        if (!manager) return deny('단계 정보 수정은 대표·팀 관리자만 할 수 있습니다.');
        if ('label' in p) { const l = String(p.label || '').trim().slice(0, 100); if (!l) return Response.json({ error: '단계 이름을 입력하세요.' }, { status: 400 }); patch.label = l; }
        if ('label_cn' in p) patch.label_cn = String(p.label_cn || '').slice(0, 100);
        if ('client_visible' in p) patch.client_visible = !!p.client_visible;
        if ('needs_qc_report' in p) patch.needs_qc_report = !!p.needs_qc_report;
      }
      if ('owner_ids' in p) {
        if (!manager) return deny('계획일·담당 변경은 대표·팀 관리자만 할 수 있습니다.');
        const members = await team();
        const ids = Array.isArray(p.owner_ids) ? [...new Set(p.owner_ids.map(String))] : [];
        const owners = ids.map((id) => members.find((u) => u.id === id));
        if (owners.some((o) => !o)) return Response.json({ error: '팀 사용자가 아닙니다.' }, { status: 400 });
        patch.owner_ids = owners.map((o) => o.id);
        patch.owner_names = owners.map((o) => o.full_name || o.email);
        patch.owner_id = patch.owner_ids[0] || null; patch.owner_name = patch.owner_names[0] || null;
      }
      if ('start_date' in p) {
        if (!manager) return deny('계획일·담당 변경은 대표·팀 관리자만 할 수 있습니다.');
        if (p.start_date && !validDate(p.start_date)) return Response.json({ error: '시작일을 확인하세요.' }, { status: 400 });
        patch.start_date = p.start_date || null;
      }
      if ('planned_date' in p || 'owner_id' in p) { if (!manager) return deny('계획일·담당 변경은 대표·팀 관리자만 할 수 있습니다.'); }
      else if (!meta.length && !('owner_ids' in p) && !manager && !isOwner) return deny('이 단계의 담당자가 아닙니다.');
      if ('planned_date' in p) { if (!validDate(p.planned_date)) return Response.json({ error: '계획일을 확인하세요.' }, { status: 400 }); patch.planned_date = p.planned_date; }
      if ('actual_date' in p) {
        if (!manager) return deny('완료일 변경은 대표·팀 관리자만 할 수 있습니다.');
        if (m.status !== 'done' || !validDate(p.actual_date)) return Response.json({ error: '완료된 단계의 완료일만 바꿀 수 있습니다.' }, { status: 400 });
        patch.actual_date = p.actual_date;
      }
      if ('owner_id' in p) {
        const owner = p.owner_id ? (await team()).find((u) => u.id === p.owner_id) : null;
        if (p.owner_id && !owner) return Response.json({ error: '팀 사용자가 아닙니다.' }, { status: 400 });
        patch.owner_id = owner?.id || null; patch.owner_name = owner ? owner.full_name || owner.email : null;
      }
      if ('delay_reason' in p) patch.delay_reason = String(p.delay_reason || '').slice(0, 500);
      if ('delay_reason_public' in p) patch.delay_reason_public = !!p.delay_reason_public;
      await db.CardMilestone.update(m.id, patch);
      return Response.json({ list: list.map((x) => (x.id === m.id ? { ...x, ...patch } : x)) });
    }

    if (input.action === 'remove') {
      if (!manager) return deny('단계 삭제는 대표·팀 관리자만 할 수 있습니다.');
      if (list.length <= 1) return Response.json({ error: '마지막 단계는 삭제할 수 없습니다. 다시 만들기를 사용하세요.' }, { status: 400 });
      await db.CardMilestone.delete(m.id);
      const rest = list.filter((x) => x.id !== m.id).map((x) => (x.seq > m.seq ? { ...x, seq: x.seq - 1 } : x));
      const moved = rest.filter((x) => x.seq >= m.seq);
      if (moved.length) await db.CardMilestone.bulkUpdate(moved.map((x) => ({ id: x.id, seq: x.seq })));
      return Response.json({ list: rest });
    }

    if (input.action === 'reopen') {
      if (!manager) return deny('완료 취소는 대표·팀 관리자만 할 수 있습니다.');
      await db.CardMilestone.update(m.id, { status: 'pending', actual_date: null, qc_report_id: null });
      return Response.json({ list: list.map((x) => (x.id === m.id ? { ...x, status: 'pending', actual_date: null, qc_report_id: null } : x)) });
    }

    if (input.action === 'complete') {
      if (!manager && !isOwner) return deny('이 단계의 담당자 또는 대표·팀 관리자만 완료할 수 있습니다.');
      if (m.status === 'done') return Response.json({ error: '이미 완료된 단계입니다.' }, { status: 400 });
      if (!validDate(input.actual_date)) return Response.json({ error: '실제 완료일을 입력하세요.' }, { status: 400 });
      let qcId = m.qc_report_id || null;
      if (m.needs_qc_report) {
        const qc = input.qc_report_id ? await db.QCReport.get(input.qc_report_id).catch(() => null) : null;
        if (!qc || qc.card_id !== card.id) return Response.json({ error: '이 카드의 QC 보고서를 연결해야 완료할 수 있습니다.' }, { status: 400 });
        if (qc.qc_result === 'FAIL') return Response.json({ error: '불합격 보고서로는 완료할 수 없습니다.' }, { status: 400 });
        qcId = qc.id;
      }
      const holidays = await db.ChinaHoliday.list('-start_date', 500);
      const late = m.planned_date && input.actual_date > m.planned_date ? countWorkdays(m.planned_date, input.actual_date, holidays) : 0;
      const next = list.map((x) => {
        if (x.id === m.id) return { ...x, status: 'done', actual_date: input.actual_date, qc_report_id: qcId };
        if (input.shift && late && x.seq > m.seq && x.status !== 'done' && x.status !== 'skipped' && x.planned_date) return { ...x, planned_date: addWorkdays(x.planned_date, late, holidays) };
        return x;
      });
      const changed = next.filter((x, i) => x.id === m.id || x.planned_date !== list[i].planned_date);
      await db.CardMilestone.bulkUpdate(changed.map((x) => ({ id: x.id, status: x.status, actual_date: x.actual_date || null, planned_date: x.planned_date, qc_report_id: x.qc_report_id || null })));
      return Response.json({ list: next, late });
    }
    return Response.json({ error: '알 수 없는 작업입니다.' }, { status: 400 });
  } catch (error) {
    return serverError(error, req);
  }
});