import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { authUser, reply, statusOf, uploadFromBrowser } from '../../shared/toolingAccess.ts';

// 공장별 2D 도면 보관소. 대표·팀 관리자, 그리고 '공장 도면 보관소' 메뉴 권한이 있는 팀원만 열람·다운로드·올리기.
// 삭제는 대표·팀 관리자만. 파일 주소(uri)는 화면에 보내지 않고, 열 때마다 서버가 5분짜리 주소를 만든다.
const PATH = '/factory-drawings';
const EXTS = /\.(dwg|dxf|pdf)$/i;
const id = (s: unknown) => typeof s === 'string' && /^[a-z\d-]{8,64}$/i.test(s);
const meta = ({ file_uri, tenant_id, ...rest }: any) => rest;

const allowed = (u: any) => {
  if (!u?.tenant_id || u.is_active === false) return false;
  if (u.account_tier === 'master' || u.account_tier === 'service') return true;
  return u.account_tier === 'sub' && Array.isArray(u.allowed_tabs) && u.allowed_tabs.includes(PATH);
};
const isAdmin = (u: any) => u.account_tier === 'master' || u.account_tier === 'service';

export default async function (req: Request) {
  try {
    const client = createClientFromRequest(req);
    const u = await authUser(client);
    if (!u) return reply('로그인이 필요합니다.', 401);
    if (!allowed(u)) return reply('공장 도면 보관소 권한이 없습니다.', 403);
    const p = await req.json().catch(() => ({}));
    const svc = client.asServiceRole;
    const db = svc.entities;
    // 대표(master)는 모든 팀, 그 밖에는 내 팀 기록만
    const scope = u.account_tier === 'master' ? {} : { tenant_id: u.tenant_id };

    // 없는 ID·형식이 틀린 ID 는 찾을 수 없음으로 본다. 내 팀 것(대표는 전체)만
    const getOwn = async (entity: any, rid: unknown) => {
      if (!id(rid)) return null;
      const r = await entity.get(rid).catch((e: any) => ([400, 404].includes(statusOf(e)) ? null : Promise.reject(e)));
      return r && (u.account_tier === 'master' || r.tenant_id === u.tenant_id) ? r : null;
    };
    const factory = async (cid: unknown) => {
      const c = await getOwn(db.Company, cid);
      return c?.company_type === 'FACTORY' ? c : null;
    };
    const drawing = (did: unknown) => getOwn(db.FactoryDrawing, did);

    if (p.action === 'list') {
      const f = await factory(p.company_id);
      if (!f) return reply('공장을 찾을 수 없습니다.', 404);
      const page = await db.FactoryDrawing.filter({ company_id: f.id, ...scope }, { sort: '-created_date', limit: 30, ...(typeof p.cursor === 'string' && p.cursor.length < 2048 ? { cursor: p.cursor } : {}) });
      return Response.json({ items: page.items.map(meta), next_cursor: page.next_cursor || null, can_delete: isAdmin(u) });
    }

    if (p.action === 'add') {
      const f = await factory(p.company_id);
      if (!f) return reply('공장을 찾을 수 없습니다.', 404);
      let up;
      try {
        up = await uploadFromBrowser(svc, p.upload, { exts: EXTS });
      } catch (e) {
        if (statusOf(e) === 400) return reply((e as Error).message, 400);
        throw e;
      }
      const row = await db.FactoryDrawing.create({
        tenant_id: f.tenant_id, company_id: f.id, company_name: f.company_name || '',
        name: up.name, size: up.size, file_uri: up.file_uri,
        note: typeof p.note === 'string' ? p.note.trim().slice(0, 200) : '',
        uploaded_by_id: u.id, uploaded_by_name: u.full_name || u.email,
      });
      return Response.json({ row: meta(row) });
    }

    if (p.action === 'open') {
      const row = await drawing(p.id);
      if (!row) return reply('도면을 찾을 수 없습니다.', 404);
      const { signed_url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri: row.file_uri, expires_in: 300 });
      return Response.json({ url: signed_url, name: row.name });
    }

    if (p.action === 'delete') {
      if (!isAdmin(u)) return reply('삭제는 대표·팀 관리자만 할 수 있습니다.', 403);
      const row = await drawing(p.id);
      if (!row) return reply('도면을 찾을 수 없습니다.', 404);
      await db.FactoryDrawing.delete(row.id);
      return Response.json({ ok: true });
    }

    return reply('지원하지 않는 작업입니다.', 400);
  } catch (e) {
    console.error('factoryDrawings', statusOf(e), (e as Error)?.message);
    return reply('도면 요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요.', 500);
  }
}