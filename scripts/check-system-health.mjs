// 시스템 상태 검산: 오류 즉시 알림 규칙 · 오류 묶기 · 일일 요약 · 백업 대상 목록 · 모든 오류 응답이 기록되는지
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { shouldAlert, fnNameOf, URGENT_FNS, BURST, serverError, clientErrorStatus } from '../base44/shared/serverError.ts';
import { groupErrors, healthDigestText } from '../base44/shared/systemHealth.ts';

let fails = 0;
const ok = (name, cond) => { if (!cond) fails += 1; console.log(cond ? 'OK  ' : 'FAIL', name); };
const now = Date.parse('2026-12-13T00:00:00Z');
const ago = (min, alerted = false) => ({ at: new Date(now - min * 60_000).toISOString(), alerted });

// 즉시 알림
ok('급한 함수는 첫 오류에 알림', shouldAlert('parseQuotationFile', [], now));
ok('일반 함수 첫 오류는 알림 없음', !shouldAlert('cardGroup', [], now));
ok(`일반 함수 1시간 ${BURST}번째에 알림`, shouldAlert('cardGroup', Array.from({ length: BURST - 1 }, (_, i) => ago(i + 1)), now));
ok('1시간 지난 오류는 세지 않음', !shouldAlert('cardGroup', Array.from({ length: BURST - 1 }, (_, i) => ago(61 + i)), now));
ok('6시간 안에 알렸으면 다시 안 보냄', !shouldAlert('parseQuotationFile', [ago(120, true)], now));
ok('6시간 지나면 다시 알림', shouldAlert('parseQuotationFile', [ago(400, true)], now));
ok('급한 함수 목록은 실제 함수만', [...URGENT_FNS].every((f) => fs.existsSync(`base44/functions/${f}/entry.ts`)));
ok('함수 이름 추출', fnNameOf(new Request('https://x.app/api/apps/1/functions/cardGroup')) === 'cardGroup' && fnNameOf(undefined) === 'unknown');

// 응답 문구
const r1 = await serverError(new Error('Cannot read properties of undefined (reading "x") at /srv/app.ts:12'));
ok('내부 오류 문구는 숨김', r1.status === 500 && !(await r1.json()).error.includes('/srv'));
const r2 = await serverError(new Error('견적을 찾을 수 없습니다'), undefined, 404);
ok('한국어 안내 문구는 그대로', r2.status === 404 && (await r2.json()).error === '견적을 찾을 수 없습니다');

const r3 = await serverError(new Error('Authentication required to view users'), new Request('https://x.app/functions/toggleUserActive'));
ok('로그인 안 한 호출은 401, 기록 안 함', r3.status === 401);

ok('잘못된 요청 JSON 은 400, 기록 안 함', clientErrorStatus('Unexpected token < in JSON at position 0') === 400);
ok('없는 기록은 404, 기록 안 함', clientErrorStatus('Entity Quotation with id x not found') === 404);
ok('진짜 서버 오류는 기록', clientErrorStatus("Cannot read properties of undefined (reading 'x')") === null && clientErrorStatus('Request timed out') === null);
const r4 = await serverError(new Error('Unexpected end of JSON input'), new Request('https://x.app/functions/cardGroup'));
ok('잘못된 요청은 응답 400', r4.status === 400);
const sh2 = fs.readFileSync('base44/shared/serverError.ts', 'utf8') + fs.readFileSync('base44/functions/systemHealth/entry.ts', 'utf8');
ok('메일 받는 사람은 master 만', (sh2.match(/account_tier: 'master'/g) || []).length >= 2 && !/account_tier: \{ \$in: \['service'/.test(sh2));

// 묶기·요약
const rows = [{ fn: 'a', at: '2026-12-12T10:00:00Z', message: 'x' }, { fn: 'b', at: '2026-12-12T11:00:00Z' }, { fn: 'a', at: '2026-12-12T12:00:00Z', message: 'y' }];
const g = groupErrors(rows);
ok('함수별 묶기 (많은 순, 최근 문구)', g[0].fn === 'a' && g[0].count === 2 && g[0].sample === 'y' && g[1].fn === 'b');
ok('오류 없고 백업 정상이면 메일 안 보냄', healthDigestText([], { at: new Date(now - 86400_000).toISOString(), status: 'READY', records: 10 }, now) === null);
ok('백업이 8일 넘으면 알림', /백업 확인 필요/.test(healthDigestText([], { at: new Date(now - 9 * 86400_000).toISOString(), status: 'READY', records: 10 }, now)?.subject || ''));
ok('백업이 없으면 알림', /한 번도/.test(healthDigestText([], null, now)?.body || ''));
ok('오류가 있으면 건수 포함', /오류 3건/.test(healthDigestText(g, { at: new Date(now).toISOString(), status: 'READY', records: 1 }, now)?.subject || ''));

// 백업 목록이 엔티티와 맞는지, 오류 응답이 모두 기록되는지
try { execFileSync('node', ['scripts/gen-entity-names.mjs', '--check'], { stdio: 'pipe' }); ok('백업 대상 = 전체 엔티티', true); } catch { ok('백업 대상 = 전체 엔티티 (node scripts/gen-entity-names.mjs)', false); }
const fnDir = 'base44/functions';
const noReq = fs.readdirSync(fnDir).filter((d) => fs.existsSync(`${fnDir}/${d}/entry.ts`) && /serverError\((error|e)\)/.test(fs.readFileSync(`${fnDir}/${d}/entry.ts`, 'utf8')));
ok(`serverError 에 req 전달${noReq.length ? ` (${noReq.join(', ')})` : ''}`, noReq.length === 0);
for (const e of ['ServerErrorLog', 'DataBackup']) {
  const r = JSON.parse(fs.readFileSync(`base44/entities/${e}.jsonc`, 'utf8')).rls;
  ok(`${e} 쓰기 서버 전용·읽기 master`, ['create', 'update', 'delete'].every((op) => r[op]?.user_condition?.['data.account_tier'] === 'system') && r.read?.user_condition?.['data.account_tier'] === 'master');
}
const sh = fs.readFileSync(`${fnDir}/systemHealth/entry.ts`, 'utf8');
ok('systemHealth 는 master 만, 예약 실행은 digest·backup 만', sh.includes("caller.account_tier !== 'master'") && sh.includes("['digest', 'backup'].includes(action)"));
ok('예약 백업은 6일에 한 번', sh.includes('6 * DAY'));

console.log(fails ? `${fails} FAIL` : 'system-health ok');
if (fails) process.exit(1);
