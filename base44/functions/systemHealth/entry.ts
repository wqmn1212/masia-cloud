import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { serverError } from '../../shared/serverError.ts';
import { FROM_NAME } from '../../shared/notify.ts';
import { kstToday } from '../../shared/chinaHoliday.ts';
import { ENTITY_NAMES } from '../../shared/entityNames.ts';
import { groupErrors, healthDigestText, BACKUP_KEEP, BACKUP_PAGE } from '../../shared/systemHealth.ts';
import { emailLayout, textToHtml } from '../../shared/emailLayout.ts';

// 시스템 상태 (master 전용 + 예약 실행)
//  summary  : 최근 7일 서버 오류(함수별)·최근 오류 100건·백업 목록
//  digest   : 지난 24시간 오류와 백업 상태를 master 에게 메일 (예약 SystemHealthDigest, 하루 한 번)
//  backup   : 모든 엔티티를 gzip JSON 하나로 묶어 비공개 파일로 보관 (예약 WeeklyDataBackup)
//  download : 백업 파일 10분 서명 주소
// 로그인 없는 호출(예약 실행)은 digest·backup 만 되고, backup 은 6일 안에 성공한 백업이 있으면 건너뛴다.
const DAY = 86400_000;

async function readAll(svc: any, name: string) {
  const out: any[] = [];
  for (let skip = 0; ; skip += BACKUP_PAGE) {
    const page = await svc.entities[name].filter({}, 'created_date', BACKUP_PAGE, skip);
    out.push(...page);
    if (page.length < BACKUP_PAGE) return out;
  }
}

async function gzip(text: string) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function runBackup(svc: any, trigger: string) {
  const at = new Date().toISOString();
  try {
    const data: Record<string, any[]> = {};
    const counts: Record<string, number> = {};
    for (const name of ENTITY_NAMES) {
      try { data[name] = await readAll(svc, name); counts[name] = data[name].length; } catch (_e) { counts[name] = -1; }
    }
    const records = Object.values(counts).filter((n) => n > 0).reduce((s, n) => s + n, 0);
    const bytes = await gzip(JSON.stringify({ app: 'aegis', version: 1, at, counts, data }));
    const name = `aegis-backup-${at.slice(0, 10)}.json.gz`;
    const { file_uri } = await svc.integrations.Core.UploadPrivateFile({ file: new File([bytes], name, { type: 'application/gzip' }) });
    return await svc.entities.DataBackup.create({ at, status: 'READY', file_uri, bytes: bytes.length, records, counts, trigger });
  } catch (e) {
    await svc.entities.DataBackup.create({ at, status: 'FAILED', error: String((e as Error)?.message || e).slice(0, 300), trigger }).catch(() => {});
    throw e;
  }
}

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const caller = await base44.auth.me().catch(() => null);
    if (caller && (caller.account_tier !== 'master' || caller.is_active === false)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const svc = base44.asServiceRole;
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || 'summary');
    if (!caller && !['digest', 'backup'].includes(action)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const now = Date.now();
    const lastBackup = async () => (await svc.entities.DataBackup.filter({ status: 'READY' }, '-at', 1))[0] || null;

    if (action === 'summary') {
      const week = await svc.entities.ServerErrorLog.filter({ at: { $gte: new Date(now - 7 * DAY).toISOString() } }, '-at', 2000);
      const backups = await svc.entities.DataBackup.list('-at', BACKUP_KEEP);
      return Response.json({
        groups_7d: groupErrors(week),
        groups_24h: groupErrors(week.filter((r: any) => now - Date.parse(r.at) < DAY)),
        recent: week.slice(0, 100).map((r: any) => ({ id: r.id, fn: r.fn, message: r.message, status: r.status, at: r.at, alerted: !!r.alerted })),
        backups: backups.map((b: any) => ({ id: b.id, at: b.at, status: b.status, bytes: b.bytes, records: b.records, trigger: b.trigger, error: b.error, counts: b.counts })),
      });
    }

    if (action === 'download') {
      const b = (await svc.entities.DataBackup.filter({ id: String(body?.id || '') }))[0];
      if (!b?.file_uri) return Response.json({ error: '백업 파일이 없습니다' }, { status: 404 });
      const { signed_url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri: b.file_uri, expires_in: 600 });
      return Response.json({ url: signed_url });
    }

    if (action === 'backup') {
      if (!caller) {
        const last = await lastBackup();
        if (last && now - Date.parse(last.at) < 6 * DAY) return Response.json({ ok: true, skipped: 'recent' });
      }
      const rec = await runBackup(svc, caller ? 'manual' : 'schedule');
      return Response.json({ ok: true, id: rec.id, records: rec.records, bytes: rec.bytes });
    }

    if (action === 'digest') {
      const today = kstToday();
      const masters = (await svc.entities.User.filter({ account_tier: 'master' })).filter((u: any) => u.is_active !== false && u.email && (caller || u.health_digest_sent_for !== today));
      if (!masters.length) return Response.json({ ok: true, sent: 0 });
      const day = await svc.entities.ServerErrorLog.filter({ at: { $gte: new Date(now - DAY).toISOString() } }, '-at', 2000);
      const text = healthDigestText(groupErrors(day), await lastBackup(), now);
      if (!text) return Response.json({ ok: true, sent: 0, quiet: true });
      let sent = 0;
      for (const m of masters) {
        try {
          // 줄바꿈이 살아 있도록 HTML 로 보낸다
          await svc.integrations.Core.SendEmail({ to: m.email, from_name: FROM_NAME, subject: text.subject, body: emailLayout({ kind: 'system', eyebrow: '시스템 상태', title: text.subject.replace('[AEGIS] ', ''), body: textToHtml(text.body) }) });
          await svc.entities.User.update(m.id, { health_digest_sent_for: today });
          sent += 1;
        } catch (_e) { /* 한 사람 실패가 다른 사람을 막지 않는다 */ }
      }
      return Response.json({ ok: true, sent });
    }

    return Response.json({ error: '알 수 없는 작업' }, { status: 400 });
  } catch (error) {
    return serverError(error, req);
  }
}
