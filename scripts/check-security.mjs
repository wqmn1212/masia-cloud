// 보안 즉시 조치 회귀 검사 (2026-12 점검 S-1~S-4). npm run check:security
import fs from 'node:fs';
import { tierOf, activePatch, withTier } from '../base44/shared/accountStatus.ts';

let fails = 0;
const ok = (name, cond) => { if (!cond) fails += 1; console.log(cond ? 'OK  ' : 'FAIL', name); };

// S-1 본인이 바꾸면 안 되는 User 필드는 잠겨 있어야 한다 (함수는 서비스 권한이라 영향 없음)
const user = JSON.parse(fs.readFileSync('base44/entities/User.jsonc', 'utf8'));
for (const f of ['account_tier', 'tenant_id', 'company_id', 'service_admin_id', 'team_role_id', 'team_role_name', 'team_role', 'allowed_tabs', 'is_active', 'disabled_tier', 'account_label']) {
  ok(`User.${f} 잠김`, user.properties[f]?.rls?.update?.user_condition?.collaborator_role === 'editor');
}
// 화면에서 본인 정보로 고치는 필드는 알림 설정·언어뿐이어야 한다
const src = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? src(`${d}/${e.name}`) : /\.(jsx?|tsx?)$/.test(e.name) ? [`${d}/${e.name}`] : []));
const writes = src('src').flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/updateMe\(\{\s*([a-z_]+)/g)].map((m) => m[1]));
ok('updateMe 는 notification_prefs·preferred_language 만', writes.every((k) => ['notification_prefs', 'preferred_language'].includes(k)));

// S-2 직원은 사용 중지하면 역할이 빠지고, 다시 켜면 돌아온다. 고객은 역할 유지
ok('직원 중지 → disabled', JSON.stringify(activePatch({ account_tier: 'sub' }, false)) === JSON.stringify({ is_active: false, account_tier: 'disabled', disabled_tier: 'sub' }));
ok('직원 재개 → 원래 역할', JSON.stringify(activePatch({ account_tier: 'disabled', disabled_tier: 'service' }, true)) === JSON.stringify({ is_active: true, account_tier: 'service', disabled_tier: '' }));
ok('고객 중지 → 역할 유지', JSON.stringify(activePatch({ account_tier: 'client' }, false)) === JSON.stringify({ is_active: false }));
ok('tierOf', tierOf({ account_tier: 'disabled', disabled_tier: 'sub' }) === 'sub' && tierOf({ account_tier: 'client' }) === 'client');
ok('withTier', withTier({ account_tier: 'disabled', disabled_tier: 'sub', id: 'x' }).account_tier === 'sub');
ok('disabled 는 어떤 데이터 규칙에도 없음', fs.readdirSync('base44/entities').every((f) => !fs.readFileSync(`base44/entities/${f}`, 'utf8').includes('"data.account_tier": "disabled"')));
ok('toggleUserActive 가 activePatch 사용', fs.readFileSync('base44/functions/toggleUserActive/entry.ts', 'utf8').includes('activePatch(target, is_active)'));

// S-3 PDF.js 4.2.67 이상 + eval 끔
const [maj, min, pat] = JSON.parse(fs.readFileSync('node_modules/pdfjs-dist/package.json', 'utf8')).version.split('.').map(Number);
ok('pdfjs-dist >= 4.2.67', maj * 1e6 + min * 1e3 + pat >= 4002067);
ok('PdfViewer isEvalSupported: false', fs.readFileSync('src/components/signature/PdfViewer.jsx', 'utf8').includes('isEvalSupported: false'));

// S-4 앱 MCP 서버는 로그인 없이 열지 않는다
ok('MCP auth != none', JSON.parse(fs.readFileSync('base44/mcp/config.json', 'utf8')).auth !== 'none');


// 5 화면은 AI(InvokeLLM·추출)를 직접 부르지 않는다 → aiAssist 서버 함수 (로그인·역할·활성 확인)
const srcText = src('src').map((f) => fs.readFileSync(f, 'utf8')).join('\n');
ok('화면에 InvokeLLM·ExtractData 직접 호출 없음', !/Core\.(InvokeLLM|ExtractDataFromUploadedFile|SendEmail|GenerateImage)/.test(srcText));
const ai = fs.readFileSync('base44/functions/aiAssist/entry.ts', 'utf8');
ok('aiAssist 가 비활성·역할을 확인', ai.includes("is_active === false") && ai.includes("if (!staff) return"));

// 6 공장 원가가 적힌 견적 원본·채팅 첨부·QC 증빙·사업자등록증은 비공개 업로드
for (const f of ['src/components/taskcard/QuotationTab.jsx', 'src/pages/AgentQuotes.jsx', 'src/components/taskcard/ChatTab.jsx', 'src/components/taskcard/QCReportPanel.jsx', 'src/pages/Clients.jsx', 'src/lib/classifyFile.js', 'src/pages/Requirements.jsx']) {
  const t = fs.readFileSync(f, 'utf8');
  const publicUploads = (t.match(/Core\.UploadFile\(/g) || []).length;
  ok(`${f} 민감 파일 비공개`, f.endsWith('QuotationTab.jsx') ? publicUploads === 1 /* 제품 사진만 공개 */ : publicUploads === 0);
}

// 8 관리 작업 기록: 서버만 쓰고, 관리 함수마다 남긴다
const audit = JSON.parse(fs.readFileSync('base44/entities/AdminAuditLog.jsonc', 'utf8'));
ok('AdminAuditLog 쓰기는 서버 전용', ['create', 'update', 'delete'].every((op) => audit.rls[op]?.user_condition?.['data.account_tier'] === 'system'));
for (const fn of ['toggleUserActive', 'updateMemberPermissions', 'manageTeamRoles', 'inviteSubAccount', 'inviteServiceAdmin', 'resetClientPassword', 'masterAdminControl', 'manageClientTeam']) {
  ok(`${fn} 감사 기록`, fs.readFileSync(`base44/functions/${fn}/entry.ts`, 'utf8').includes('adminAudit('));
}

console.log(fails ? `${fails} FAIL` : 'ALL OK');
if (fails) process.exit(1);
