import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import jpeg from 'npm:jpeg-js@0.4.4';
import { decode as decodePng } from 'npm:fast-png@6.4.0';
import { serverError } from '../../shared/serverError.ts';
import { MAX_TILES_PER_CALL, READ_SCHEMA, cleanTiles, cropTile, jpegOrientation, mapItems, orientedView, readPrompt } from '../../shared/pcbRead.ts';

// 기판 사진 배치도 2단계: 프로젝트에 올린 기판 사진에서 조각을 잘라 부품 글자(실크 참조)를 읽는다.
// 저장은 하지 않고 읽은 결과만 돌려준다 — 적용 여부는 화면에서 사람이 고른다.
const MODEL = 'gpt_6_astra';
const MAX_BYTES = 30 * 1024 * 1024;
const str = (v, n = 40) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

function decodeImage(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 60, maxMemoryUsageInMB: 700 });
    return { data: img.data, w: img.width, h: img.height, orient: jpegOrientation(bytes) };
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    const p = decodePng(bytes);
    const n = p.width * p.height;
    if (n > 60e6) throw new Error('too large');
    const out = new Uint8Array(n * 4);
    const ch = p.channels, src = p.data, deep = p.depth === 16;
    for (let i = 0; i < n; i++) {
      const g = (c) => (deep ? src[i * ch + c] >> 8 : src[i * ch + c]);
      const v0 = g(0);
      out[i * 4] = v0; out[i * 4 + 1] = ch >= 3 ? g(1) : v0; out[i * 4 + 2] = ch >= 3 ? g(2) : v0; out[i * 4 + 3] = 255;
    }
    return { data: out, w: p.width, h: p.height, orient: 1 };
  }
  return null;
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.is_active === false || !['master', 'service', 'sub'].includes(user.account_tier)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    const { project_id, file_id } = body;
    if (!project_id || !file_id) return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });

    // 사용자 권한으로 읽어 팀 격리(RLS)를 지킨다. 사진은 그 프로젝트 파일 목록에 있는 것만 연다.
    const project = await base44.entities.ProtoProject.get(project_id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!project?.tenant_id) return Response.json({ error: '시제품을 찾을 수 없습니다.' }, { status: 404 });
    if (user.account_tier !== 'master' && project.tenant_id !== user.tenant_id) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const file = (project.files || []).find((f) => f.id === file_id);
    if (!file?.uri || file.category !== 'PHOTO') return Response.json({ error: '기판 사진을 찾을 수 없습니다.' }, { status: 404 });

    const svc = base44.asServiceRole;
    const { signed_url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri: file.uri, expires_in: 300 });
    const res = await fetch(signed_url);
    if (!res.ok) return Response.json({ error: '기판 사진을 내려받지 못했습니다.' }, { status: 502 });
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_BYTES) return Response.json({ error: '사진이 너무 큽니다 (30MB 이하).' }, { status: 413 });
    let img;
    try { img = decodeImage(bytes); } catch { img = null; }
    if (!img) return Response.json({ error: 'JPG · PNG 사진만 읽을 수 있습니다. (HEIC 는 JPG 로 바꿔 올려 주세요)' }, { status: 415 });

    // 화면이 본 사진 크기와 다르면(회전 미반영 브라우저 등) 비율로 맞춘다
    const view = orientedView(img.w, img.h, img.orient);
    const dw = Number(body.display_w) || view.W, dh = Number(body.display_h) || view.H;
    const fx = view.W / dw, fy = view.H / dh;
    const rects = cleanTiles((Array.isArray(body.tiles) ? body.tiles : []).map((t) => (Array.isArray(t) ? [t[0] * fx, t[1] * fy, t[2] * fx, t[3] * fy] : t)), view.W, view.H);
    if (!rects.length) return Response.json({ error: `읽을 조각이 없습니다 (한 번에 ${MAX_TILES_PER_CALL}개까지).` }, { status: 400 });
    const refs = (Array.isArray(body.refs) ? body.refs : []).map((r) => str(r, 12).toUpperCase()).filter((r) => /^[A-Z]{1,4}\d{1,4}[A-Z]?$/.test(r)).slice(0, 400);
    const prompt = readPrompt(refs);

    const results = await Promise.all(rects.map(async (rect, k) => {
      try {
        const tile = cropTile(img.data, img.w, img.h, img.orient, rect);
        const enc = jpeg.encode({ data: tile.data, width: tile.width, height: tile.height }, 88);
        const up = await svc.integrations.Core.UploadPrivateFile({ file: new File([enc.data], `pcb-read-${project.id}-${Date.now()}-${k}.jpg`, { type: 'image/jpeg' }) });
        const { signed_url: url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri: up.file_uri, expires_in: 900 });
        const raw = await svc.integrations.Core.InvokeLLM({ prompt, response_json_schema: READ_SCHEMA, model: MODEL, file_urls: [url] });
        // 화면 좌표로 되돌린다
        const items = mapItems(raw, rect, k).map((it) => ({ ...it, label_px: scale(it.label_px), part_px: scale(it.part_px) }));
        return { ok: true, items, notes: str(raw?.notes, 300) };
      } catch (e) {
        return { ok: false, items: [], error: String(e?.message || e).slice(0, 120) };
      }
    }));
    function scale(b) { return b ? [b[0] / fx, b[1] / fy, b[2] / fx, b[3] / fy].map((v) => Math.round(v * 10) / 10) : null; }

    return Response.json({
      items: results.flatMap((r) => r.items),
      tiles: results.map((r, k) => ({ index: k, ok: r.ok, count: r.items.length, notes: r.notes || '', error: r.error || '' })),
      image: { w: view.W, h: view.H, orient: img.orient },
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return serverError(error, req);
  }
}
