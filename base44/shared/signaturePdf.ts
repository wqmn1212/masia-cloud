// 완료본 PDF: 원본 PDF 뒤에 '전자서명 확인서'와 '감사 추적' 페이지를 붙인다. 원본 쪽은 한 바이트도 바꾸지 않고 복사만 한다.
// pdf-lib·fontkit 은 인자로 받는다 (서버 함수는 npm: 으로, 검산 스크립트는 로컬 설치본으로 넘긴다).
import { EVENT_LABEL, EVENT_LABEL_ZH, maskEmail, maskIp, partyOf } from './signature.ts';

const W = 595.28, H = 841.89, M = 48;
// pdf-lib 글꼴 서브셋은 한글 글리프를 빠뜨리는 경우가 있어 글꼴을 통째로 넣는다 (보통체 하나 ≈ 2MB).
const SUBSET = false;
const BLUE = [0, 0.4, 1], INK = [0.09, 0.09, 0.1], MUTED = [0.43, 0.45, 0.49], LINE = [0.89, 0.89, 0.91], SOFT = [0.96, 0.96, 0.97];
const METHOD = { DRAW: '직접 그린 서명', TYPE: '이름 입력', SEAL: '회사 직인 이미지' };

export const kst = (iso: string) => {
  if (!iso) return '';
  const d = new Date(Date.parse(iso) + 9 * 3600000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} KST`;
};

export function eventSummary(ev: any) {
  const d = ev.data || {};
  switch (ev.type) {
    case 'SENT': return `버전 ${d.version || 1} · 서명자 ${d.signer_email || ''} · 기한 ${d.due_at ? kst(d.due_at).slice(0, 10) : ''}`;
    case 'OTP_SENT': return `${d.email || ''}로 발송`;
    case 'OTP_FAILED': return `${d.reason === 'LOCKED_NOW' ? '5회 실패로 30분 잠금' : `남은 횟수 ${d.left ?? ''}`}`;
    case 'SIGNED': return `${d.name || ''}${d.title ? ` (${d.title})` : ''} · ${METHOD[d.method as keyof typeof METHOD] || d.method || ''} · 원본 지문값 ${d.hash_check === 'MATCH' ? '일치' : '불일치'}`;
    case 'DECLINED': return String(d.reason || '').slice(0, 60);
    case 'EXTENDED': return `기한 ${d.due_at ? kst(d.due_at).slice(0, 10) : ''}`;
    default: return '';
  }
}

// 글자 폭 기준 줄바꿈 (한글은 글자 단위, 영문·숫자는 단어 단위)
export function wrap(text: string, font: any, size: number, width: number) {
  const out: string[] = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    const tokens = para.match(/[A-Za-z0-9@._\-:/]+|\s+|./gu) || [''];
    for (const tk of tokens) {
      const next = line + tk;
      if (font.widthOfTextAtSize(next, size) <= width) { line = next; continue; }
      if (line.trim()) out.push(line.trimEnd());
      line = tk.trimStart();
      // 한 토큰이 줄보다 길면 (지문값 등) 글자 단위로 자른다
      while (font.widthOfTextAtSize(line, size) > width) {
        let i = line.length;
        while (i > 1 && font.widthOfTextAtSize(line.slice(0, i), size) > width) i--;
        out.push(line.slice(0, i));
        line = line.slice(i);
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

export async function buildCompletedPdf({ lib, fontkit, originalBytes, fonts, request, events, images = {} }: any) {
  const { PDFDocument, rgb } = lib;
  const color = (c: number[]) => rgb(c[0], c[1], c[2]);
  const src = await PDFDocument.load(originalBytes);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const copied = await doc.copyPages(src, src.getPageIndices());
  copied.forEach((p: any) => doc.addPage(p));
  const R = await doc.embedFont(fonts.regular, { subset: SUBSET });
  const Bd = fonts.bold ? await doc.embedFont(fonts.bold, { subset: SUBSET }) : R; // 굵은체가 없으면 보통체
  const embed = async (img: any) => {
    if (!img?.bytes) return null;
    try { return img.type === 'jpg' ? await doc.embedJpg(img.bytes) : await doc.embedPng(img.bytes); } catch (_e) { return null; }
  };
  const seal = await embed(images.seal);
  const signers = request.signers?.length ? request.signers : [{}];
  const withFactory = signers.some((s: any) => partyOf(s) === 'FACTORY');
  const bi = (ko: string, zh: string) => (withFactory ? `${ko} / ${zh}` : ko);

  // 나눔고딕에 없는 중국어 글자(공장 회사명·이름)는 중국어 글꼴의 외곽선으로 그린다. 글꼴을 통째로 넣지 않아 파일이 커지지 않는다
  const zhFont = fonts.zh ? fontkit.create(fonts.zh) : null;
  const HAN = /[\u2E80-\u2FFF\u3000-\u303F\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
  const isZh = (ch: string) => !!zhFont && HAN.test(ch) && zhFont.hasGlyphForCodePoint(ch.codePointAt(0));
  const runs = (str: string) => {
    const out: { zh: boolean; t: string }[] = [];
    for (const ch of str) { const zh = isZh(ch); const last = out[out.length - 1]; if (last && last.zh === zh) last.t += ch; else out.push({ zh, t: ch }); }
    return out;
  };
  const zhWidth = (t: string, size: number) => [...t].reduce((w, ch) => w + (zhFont.glyphForCodePoint(ch.codePointAt(0)).advanceWidth / zhFont.unitsPerEm) * size, 0);
  const mixed = (font: any) => (zhFont ? { widthOfTextAtSize: (str: string, size: number) => runs(str).reduce((w, r) => w + (r.zh ? zhWidth(r.t, size) : font.widthOfTextAtSize(r.t, size)), 0) } : font);
  const Rm = mixed(R);
  const draw = (str: string, { x, y: yy, size, font, color: c }: any) => {
    if (!zhFont) { page.drawText(str, { x, y: yy, size, font, color: c }); return; }
    for (const r of runs(str)) {
      if (!r.zh) { page.drawText(r.t, { x, y: yy, size, font, color: c }); x += font.widthOfTextAtSize(r.t, size); continue; }
      const k = size / zhFont.unitsPerEm;
      for (const ch of r.t) {
        const g = zhFont.glyphForCodePoint(ch.codePointAt(0));
        const d = g.path.scale(1, -1).toSVG(); // 글꼴은 위쪽이 +, SVG 는 아래쪽이 +
        if (d) page.drawSvgPath(d, { x, y: yy, scale: k, color: c, borderWidth: 0 });
        x += g.advanceWidth * k;
      }
    }
  };
  const aegis = request.aegis_signer || {};
  doc.setTitle(`${request.document_title || '계약서'} (체결본)`);
  doc.setSubject(`${request.document_no} · 원본 SHA-256 ${request.original_sha256}`);
  doc.setProducer('AEGIS Cloud e-Signature');
  doc.setCreationDate(new Date(request.completed_at || Date.now()));
  doc.setModificationDate(new Date(request.completed_at || Date.now()));

  let page: any, y = 0, pageNo = 0;
  const newPage = (title: string) => {
    page = doc.addPage([W, H]);
    pageNo += 1;
    page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: color(BLUE) });
    draw('AEGIS Cloud', { x: M, y: H - 40, size: 10, font: Bd, color: color(BLUE) });
    draw(title, { x: M, y: H - 66, size: 17, font: Bd, color: color(INK) });
    draw(`${request.document_no} · ${request.document_title || ''}`.slice(0, 80), { x: M, y: H - 84, size: 8.5, font: R, color: color(MUTED) });
    page.drawLine({ start: { x: M, y: H - 94 }, end: { x: W - M, y: H - 94 }, thickness: 0.8, color: color(LINE) });
    draw(`전자서명 확인서 ${pageNo}`, { x: W - M - R.widthOfTextAtSize(`전자서명 확인서 ${pageNo}`, 8), y: 28, size: 8, font: R, color: color(MUTED) });
    y = H - 118;
  };
  const text = (s: string, { x = M, size = 9.5, bold = false, c = INK, width = W - M * 2, gap = 4 }: any = {}) => {
    const f = bold ? Bd : R;
    for (const ln of wrap(s, mixed(f), size, width)) {
      draw(ln, { x, y, size, font: f, color: color(c) });
      y -= size + gap;
    }
  };
  const kv = (k: string, v: string, w = W - M * 2) => {
    draw(k, { x: M, y, size: 8.5, font: R, color: color(MUTED) });
    const lines = wrap(v, Rm, 9, w - 110);
    lines.forEach((ln, i) => draw(ln, { x: M + 110, y: y - i * 13, size: 9, font: R, color: color(INK) }));
    y -= Math.max(1, lines.length) * 13 + 3;
  };

  // ── 1) 전자서명 확인서 ──
  newPage(bi('전자서명 확인서', '电子签名确认书'));
  kv(bi('문서 번호', '文件编号'), request.document_no || '');
  kv(bi('계약서', '合同'), request.document_title || '');
  kv(bi('원본 쪽수', '原件页数'), `${request.page_count || src.getPageCount()}쪽 (이 확인서 앞)`);
  kv(bi('원본 지문값', '原件指纹'), `SHA-256 ${request.original_sha256}`);
  kv(bi('체결 시각', '签署完成时间'), kst(request.completed_at));
  y -= 10;

  // 당사자마다 한 칸: 이지스, 그다음 서명한 순서가 아니라 요청에 적힌 순서. 두 칸씩 놓는다
  const three = signers.length > 1;
  const boxW = (W - M * 2 - 16) / 2, boxH = three ? 184 : 210;
  let top = y;
  const box = (x: number, heading: string, rows: [string, string][], img: any, imgLabel: string) => {
    page.drawRectangle({ x, y: top - boxH, width: boxW, height: boxH, borderColor: color(LINE), borderWidth: 0.8, color: rgb(1, 1, 1) });
    page.drawRectangle({ x, y: top - 24, width: boxW, height: 24, color: color(SOFT) });
    draw(heading, { x: x + 10, y: top - 16, size: 9.5, font: Bd, color: color(INK) });
    let yy = top - 42;
    for (const [k, v] of rows) {
      draw(k, { x: x + 10, y: yy, size: 8, font: R, color: color(MUTED) });
      const ln = wrap(v || '-', Rm, 9, boxW - 80);
      ln.slice(0, 2).forEach((l, i) => draw(l, { x: x + 70, y: yy - i * 12, size: 9, font: R, color: color(INK) }));
      yy -= Math.min(2, ln.length) * 12 + 4;
    }
    const areaTop = top - (three ? 130 : 132), areaH = three ? 56 : 84;
    draw(imgLabel, { x: x + 10, y: areaTop + 4, size: 8, font: R, color: color(MUTED) });
    if (img) {
      const s = Math.min((boxW - 20) / img.width, (areaH - 10) / img.height, 1);
      page.drawImage(img, { x: x + 10, y: areaTop - img.height * s - 6, width: img.width * s, height: img.height * s });
    } else {
      draw(bi('(이미지 없음)', '无图片'), { x: x + 10, y: areaTop - 30, size: 9, font: R, color: color(MUTED) });
    }
  };
  // 여러 회사가 함께 보는 문서에서는 이메일 일부를 가린다
  const mail = (e: string) => (withFactory ? maskEmail(e) : e || '');
  const boxes: [string, [string, string][], any, string][] = [
    [withFactory ? '이지스 / 艾吉斯' : '이지스 (공급자)', [['회사', aegis.company || 'DONGGUAN AEGIS TRADE CO., LTD'], ['서명자', [aegis.name, aegis.title].filter(Boolean).join(' · ')], ['방식', images.seal ? '요청 발송 시 직인 날인' : '전자서명 요청 발송']], seal, bi('직인', '公章')],
  ];
  for (const s of signers) {
    const factory = partyOf(s) === 'FACTORY';
    boxes.push([
      factory ? '제조사 / 制造方' : withFactory ? '고객 / 客户' : '고객 (서명자)',
      [['회사', s.signed_company || ''], ['서명자', [s.signed_name, s.signed_title].filter(Boolean).join(' · ')], [factory ? '이메일' : '계정', mail(s.email)], ['서명 시각', kst(s.signed_at)], ['방식', METHOD[s.method as keyof typeof METHOD] || '']],
      await embed(images.signers?.[s.user_id] || (factory ? null : images.client)), bi('서명', '签字盖章'),
    ]);
  }
  boxes.forEach(([heading, rows, img, label], i) => {
    if (i && i % 2 === 0) top -= boxH + 12;
    box(M + (i % 2) * (boxW + 16), heading, rows, img, label);
  });
  y = top - boxH - 22;

  text(bi('서명자가 동의한 문구', '签署人同意的内容'), { size: 8.5, c: MUTED, gap: 3 });
  y -= 5;
  for (const consent of [signers.some((s: any) => partyOf(s) === 'CLIENT') ? request.consent_text : '', withFactory ? request.consent_text_zh : ''].filter(Boolean)) {
    const from = y;
    text(consent, { x: M + 10, size: 9, width: W - M * 2 - 10, gap: 4 });
    page.drawRectangle({ x: M, y: y + 6, width: 2, height: from - y + 2, color: color(BLUE) });
    y -= 4;
  }
  y -= 8;
  const how = [
    ...(signers.some((s: any) => partyOf(s) === 'CLIENT') ? ['고객사 계정으로 로그인하고, 계정 이메일로 받은 인증번호로 본인 확인을 한 뒤 서명했습니다'] : []),
    ...(withFactory ? ['제조사는 이지스가 보낸 링크와 비밀번호로 계약서를 열고, 이메일로 받은 인증번호로 본인 확인을 한 뒤 서명했습니다'] : []),
  ];
  text(`이 확인서는 이지스 클라우드가 서명 과정에서 서버에 기록한 내용으로 만들었습니다. ${withFactory ? (how.length > 1 ? `고객은 ${how.join('. ')}` : how[0]) : `서명자는 ${how[0]}`}. 이 파일이 이지스가 발급한 완료본과 같은지는 이지스 클라우드의 '문서 확인'에서 파일을 올려 확인할 수 있습니다.`, { size: 8.5, c: MUTED, gap: 3.5 });
  if (withFactory) text('本确认书由艾吉斯云根据签署过程中服务器记录的内容生成。制造方通过艾吉斯发送的链接及密码打开合同，并以电子邮箱收到的验证码完成身份确认后签署。', { size: 8.5, c: MUTED, gap: 3.5 });

  // ── 2) 감사 추적 ──
  newPage(bi('감사 추적', '审计记录'));
  text('서명 요청부터 서명까지 서버가 기록한 순서입니다. 시각은 모두 서버 시각이며, 각 기록은 앞 기록의 지문값을 포함해 하나라도 빠지거나 바뀌면 드러납니다. IP 는 일부를 가렸습니다.', { size: 8.5, c: MUTED, gap: 3.5 });
  y -= 6;
  const cols = [M, M + 118, M + 200, M + 300, M + 372];
  const header = () => {
    page.drawRectangle({ x: M, y: y - 6, width: W - M * 2, height: 20, color: color(SOFT) });
    ['시각', '기록', '행위자', 'IP', '내용'].forEach((h, i) => draw(h, { x: cols[i] + 4, y: y, size: 8, font: Bd, color: color(MUTED) }));
    y -= 22;
  };
  header();
  const sorted = [...events].sort((a, b) => Number(a.seq) - Number(b.seq));
  for (const ev of sorted) {
    const summary = wrap(eventSummary(ev), Rm, 7.5, W - M - cols[4] - 6);
    const label = [EVENT_LABEL[ev.type] || ev.type, ...(withFactory && EVENT_LABEL_ZH[ev.type] ? [EVENT_LABEL_ZH[ev.type]] : [])];
    const actor = wrap(ev.actor_label || (ev.actor_type === 'SYSTEM' ? '시스템' : ''), Rm, 7.5, cols[3] - cols[2] - 8);
    const rowH = Math.max(summary.length, actor.length, label.length) * 10 + 8;
    if (y - rowH < 70) { newPage(bi('감사 추적 (계속)', '审计记录')); header(); }
    draw(kst(ev.at).replace(' KST', ''), { x: cols[0] + 4, y, size: 7.5, font: R, color: color(INK) });
    label.forEach((l, i) => draw(l, { x: cols[1] + 4, y: y - i * 10, size: 7.5, font: i ? R : Bd, color: color(i ? MUTED : INK) }));
    actor.forEach((l, i) => draw(l, { x: cols[2] + 4, y: y - i * 10, size: 7.5, font: R, color: color(INK) }));
    draw(maskIp(ev.ip || '') || '-', { x: cols[3] + 4, y, size: 7.5, font: R, color: color(MUTED) });
    summary.forEach((l, i) => draw(l, { x: cols[4] + 4, y: y - i * 10, size: 7.5, font: R, color: color(INK) }));
    y -= rowH;
    page.drawLine({ start: { x: M, y: y + 11 }, end: { x: W - M, y: y + 11 }, thickness: 0.4, color: color(LINE) });
  }
  draw(kst(request.completed_at).replace(' KST', ''), { x: cols[0] + 4, y, size: 7.5, font: R, color: color(INK) });
  draw(bi('체결 완료', '签署完成'), { x: cols[1] + 4, y, size: 7.5, font: Bd, color: color(INK) });
  draw(bi('이 완료본 발급', '生成本文件'), { x: cols[4] + 4, y, size: 7.5, font: R, color: color(INK) });
  y -= 26;
  const head = sorted.length ? sorted[sorted.length - 1].hash : '';
  text(`기록 ${sorted.length}건 · 마지막 기록 지문값 ${head}`, { size: 7.5, c: MUTED, gap: 3 });
  text(`원본 지문값 SHA-256 ${request.original_sha256}`, { size: 7.5, c: MUTED, gap: 3 });
  return await doc.save({ useObjectStreams: false });
}
