import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { readDwg, writeSvg } from 'npm:nasjidwg@0.19.0';
import { authUser, reply, UPLOAD_MAX_BYTES } from '../../shared/toolingAccess.ts';
import { visibleDrawing } from '../../shared/dwgVisible.ts';

export default async function(req) {
  const user = await authUser(createClientFromRequest(req));
  if (!user) return reply('로그인이 필요합니다.',401);
  if (!user.tenant_id || user.is_active === false || !['master','service','sub'].includes(user.account_tier)) return reply('도면 접근 권한이 없습니다.',403);
  const { data } = await req.json().catch(()=>({}));
  if (typeof data !== 'string' || !data || data.length > Math.ceil(UPLOAD_MAX_BYTES/3)*4) return reply('25MB 이하 DWG 파일을 선택하세요.',400);
  try {
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    if(!/^AC\d{4}/.test(new TextDecoder().decode(bytes.subarray(0,6)))) return reply('DWG 원본 형식을 확인하세요.',400);
    // 꺼진 레이어·숨은 요소·빈 블록은 AutoCAD 에서도 안 보인다. 남겨 두면 멀리 떨어진 요소 때문에 도면이 점처럼 작아진다
    const {drawing,hidden}=visibleDrawing(readDwg(bytes));
    if(!drawing.entities.length) return reply('모델 공간에 표시할 도형이 없습니다.',422);
    if(drawing.entities.length>150000) return reply('미리보기 가능한 도형 수를 초과했습니다.',413);
    const svg=writeSvg(drawing);
    if(svg.length>16000000) return reply('미리보기 용량을 초과했습니다.',413);
    return Response.json({svg,units:drawing.header?.insUnits ?? 0,warnings:drawing.warnings?.length || 0,hidden});
  } catch {
    return reply('DWG를 읽지 못했습니다. 파일 손상, 암호 또는 지원하지 않는 도면 버전을 확인하세요.',422);
  }
}