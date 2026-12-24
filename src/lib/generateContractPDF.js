import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { partiesOf } from '../../base44/shared/contractParties.ts';

const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// **굵은 글씨** — 상대방에게 꼭 설명해야 하는 조항
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b style="font-weight:700;color:#0f172a;">$1</b>');

// 조 제목: 한국어 "제1조 (목적)" · 중국어 "第一条（目的）"
const ARTICLE = /^(제\s?\d+조|第[一二三四五六七八九十百]+条)/;
// 양식이 넣는 표시: "[[다음 쪽]]" 은 쪽 나눔, "# 제목" 은 가운데 큰 제목 (예: 한·중 병기 계약서의 중국어본 시작)
const PAGE_BREAK = /^\[\[다음 쪽\]\]$/;
const SECTION = /^#\s+/;
const HEADING = /^##\s+/;
// 표 한 줄 "| 항목 | 내용 |". 두 칸이면 앞 칸이 항목 이름, 세 칸 이상이면 표의 첫 줄이 머리글
const ROW = /^\|.*\|$/;
const cellsOf = (line) => line.trim().slice(1, -1).split('|').map((c) => c.trim());
const ANNEX = /^\[별첨/;
const CLAUSE_NO = /^[①②③④⑤⑥⑦⑧⑨⑩]/;
const SUB_ITEM = /^\s+\d+\./;
const SIGN = /\((서명\/인|전자서명)\)/;

function renderRow(line, i, lines) {
  const cells = cellsOf(line);
  const first = !ROW.test(String(lines[i - 1] || '').trim());
  const last = !ROW.test(String(lines[i + 1] || '').trim());
  const wide = cells.length > 2;
  const head = wide && first;
  const cont = !wide && !cells[0] && !first; // 앞줄에서 이어지는 값
  const box = `margin:0;${last ? 'margin-bottom:6px;' : ''}display:flex;border:1px solid #cbd5e1;border-bottom-width:${last ? 1 : 0}px;${cont ? 'border-top-color:transparent;' : ''}`;
  const td = cells.map((c, k) => {
    const label = head || (!wide && k === 0);
    const w = wide ? (k === 0 ? 'flex:0 0 18%;' : 'flex:1 1 0;') : (k === 0 ? 'flex:0 0 27%;' : 'flex:1 1 0;');
    return `<div style="${w}min-width:0;box-sizing:border-box;padding:4px 8px;${k ? 'border-left:1px solid #cbd5e1;' : ''}${label ? 'background:#f1f5f9;font-weight:600;color:#0f172a;' : 'color:#1e2a3b;'}font-size:${wide ? 9.5 : 10.5}px;line-height:1.6;word-break:break-word;overflow-wrap:anywhere;">${rich(c) || '&nbsp;'}</div>`;
  }).join('');
  return `<div style="${box}">${td}</div>`;
}

// 계약서 본문 한 줄을 문서 스타일 HTML 블록으로 변환
function renderLine(line, i = 0, lines = []) {
  const text = rich(line.trim());
  if (!line.trim()) return '<div style="height:9px;"></div>';
  if (PAGE_BREAK.test(line.trim())) return '<div data-break="1" style="height:0;"></div>';
  if (SECTION.test(line.trim())) {
    return `<div style="margin:6px 0 22px;padding-bottom:14px;border-bottom:2px solid #2563eb;text-align:center;font-size:19px;font-weight:800;letter-spacing:4px;color:#0f172a;">${esc(line.trim().replace(SECTION, ''))}</div>`;
  }
  if (HEADING.test(line.trim())) {
    return `<div data-head="1" style="margin:14px 0 6px;font-size:12px;font-weight:700;color:#2563eb;">${rich(line.trim().replace(HEADING, ''))}</div>`;
  }
  if (ROW.test(line.trim())) return renderRow(line, i, lines);
  if (ARTICLE.test(line)) {
    return `<div data-head="1" style="margin:16px 0 6px;padding-bottom:4px;border-bottom:1px solid #e2e8f0;font-size:12.5px;font-weight:700;color:#0f172a;letter-spacing:-0.2px;">${text}</div>`;
  }
  if (ANNEX.test(line) || line.trim() === '특약 사항') {
    return `<div data-head="1" style="margin:18px 0 6px;font-size:12px;font-weight:700;color:#2563eb;">${text}</div>`;
  }
  if (CLAUSE_NO.test(line)) {
    return `<div style="margin:3px 0;padding-left:2px;text-indent:-2px;font-size:11px;line-height:1.75;color:#1e2a3b;">${text}</div>`;
  }
  if (SUB_ITEM.test(line)) {
    return `<div style="margin:2px 0 2px 18px;font-size:10.5px;line-height:1.7;color:#475569;">${text}</div>`;
  }
  if (SIGN.test(line)) {
    return `<div style="margin:8px 0;padding:8px 12px;border:1px solid #e2e8f0;border-radius:6px;font-size:11px;color:#0f172a;">${text}</div>`;
  }
  return `<div style="margin:3px 0;font-size:11px;line-height:1.75;color:#1e2a3b;">${text}</div>`;
}

// 제목 아래 한 줄: 당사자 · 날짜 · 금액. 공장이 보는 계약에는 고객에게 파는 금액을, 공장만 보는 계약에는 고객 이름도 넣지 않는다
export function subtitle(contract, original = null) {
  const ps = partiesOf(contract, original);
  return [
    ps.includes('CLIENT') ? contract.client_name : '', ps.includes('FACTORY') ? contract.factory_name : '', contract.contract_date,
    !ps.includes('FACTORY') && contract.amount_usd ? `USD ${Number(contract.amount_usd).toLocaleString()}` : '',
  ].filter(Boolean).join(' · ');
}

// PDF 크기 목표(9MB)와 [축소 비율, JPEG 화질] 단계 — 앞 단계가 목표를 넘으면 다음 단계로 다시 만든다
const PDF_TARGET_BYTES = 9 * 1024 * 1024;
const PDF_PRESETS = [[1, 0.9], [1, 0.75], [0.75, 0.7], [0.6, 0.6]];

function pageJpeg(canvas, shrink, quality) {
  if (shrink === 1) return canvas.toDataURL('image/jpeg', quality);
  const c = document.createElement('canvas');
  c.width = Math.round(canvas.width * shrink);
  c.height = Math.round(canvas.height * shrink);
  c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

// returnFile: true 면 내려받지 않고 { base64, pages } 를 돌려준다 (전자서명 요청 때 서버에 올려 고정)
export async function generateContractPDF(contract, { returnFile = false, original = null } = {}) {
  const PAGE_W = 794;
  const PAGE_H = Math.round((PAGE_W * 297) / 210);
  const PAD = 56;
  const USABLE = PAGE_H - PAD * 2;

  const lines = String(contract.body || '').split('\n');
  const [titleLine, ...rest] = lines;

  const container = document.createElement('div');
  container.style.cssText = 'position:fixed;left:-10000px;top:0;background:#fff;';
  document.body.appendChild(container);

  const measure = document.createElement('div');
  measure.style.cssText = `width:${PAGE_W - PAD * 2}px;font-family:'Noto Sans KR','Noto Sans SC','Malgun Gothic','Microsoft YaHei',sans-serif;color:#0f172a;`;
  measure.innerHTML = `
    <div style="margin-bottom:22px;padding-bottom:14px;border-bottom:2px solid #2563eb;text-align:center;">
      <div style="font-size:19px;font-weight:800;letter-spacing:4px;color:#0f172a;">${rich(titleLine || contract.contract_title)}</div>
      <div style="margin-top:8px;font-size:10px;color:#64748b;letter-spacing:0.5px;">
        ${esc(subtitle(contract, original))}
      </div>
    </div>
    ${rest.map(renderLine).join('')}
  `;
  container.appendChild(measure);

  try {
    await new Promise((r) => setTimeout(r, 60));
    const blocks = Array.from(measure.children);
    const heightOf = (b) => { const st = window.getComputedStyle(b); return b.offsetHeight + (parseFloat(st.marginTop) || 0) + (parseFloat(st.marginBottom) || 0); };
    const pages = [[]];
    let used = 0;
    for (const block of blocks) {
      if (block.dataset.break) {
        if (pages[pages.length - 1].length) { pages.push([]); used = 0; }
        continue;
      }
      const h = heightOf(block);
      if (used + h > USABLE && pages[pages.length - 1].length > 0) {
        // 제목만 앞쪽 끝에 남지 않게, 바로 앞의 제목(과 빈 줄)은 다음 쪽으로 같이 넘긴다
        const prev = pages[pages.length - 1];
        let at = prev.length;
        while (at > 1 && (prev[at - 1].dataset.head || !prev[at - 1].textContent.trim())) at--;
        const carry = prev.slice(at).some((b) => b.dataset.head) ? prev.splice(at) : [];
        while (carry.length && !carry[0].textContent.trim()) carry.shift();
        pages.push(carry);
        used = carry.reduce((n, b) => n + heightOf(b), 0);
      }
      pages[pages.length - 1].push(block);
      used += h;
    }

    const pageDivs = pages.map((list, idx) => {
      const page = document.createElement('div');
      page.style.cssText = `position:relative;width:${PAGE_W}px;height:${PAGE_H}px;padding:${PAD}px;box-sizing:border-box;background:#fff;overflow:hidden;font-family:'Noto Sans KR','Noto Sans SC','Malgun Gothic','Microsoft YaHei',sans-serif;`;
      list.forEach((b) => page.appendChild(b));
      const footer = document.createElement('div');
      footer.style.cssText = 'position:absolute;left:56px;right:56px;bottom:24px;display:flex;justify-content:space-between;font-size:9px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:6px;';
      footer.innerHTML = `<span>${esc(contract.contract_title || '')}</span><span>${idx + 1} / ${pages.length}</span>`;
      page.appendChild(footer);
      container.appendChild(page);
      return page;
    });
    measure.remove();

    const canvases = [];
    for (const div of pageDivs) canvases.push(await html2canvas(div, { scale: 2, backgroundColor: '#ffffff', logging: false }));

    // 쪽 그림을 JPEG 로 넣는다 (PNG 는 쪽마다 수 MB). 그래도 크면 화질·크기를 단계적으로 낮춰 서명 요청 한도(10MB) 안에 맞춘다.
    let pdf;
    for (const [shrink, quality] of PDF_PRESETS) {
      pdf = new jsPDF('p', 'mm', 'a4');
      canvases.forEach((canvas, i) => {
        if (i > 0) pdf.addPage();
        pdf.addImage(pageJpeg(canvas, shrink, quality), 'JPEG', 0, 0, 210, 297);
      });
      if (pdf.output('arraybuffer').byteLength <= PDF_TARGET_BYTES) break;
    }

    if (returnFile) {
      const b64 = pdf.output('datauristring').replace(/^data:[^,]*,/, '');
      return { base64: b64, pages: pageDivs.length };
    }
    const safe = (s) => String(s || '').replace(/[^\w\u3131-\uD79D一-龥]+/g, '_').slice(0, 40);
    pdf.save(`Contract_${safe(contract.contract_title || contract.client_name) || 'draft'}_${new Date().toISOString().slice(0, 10)}.pdf`);
  } finally {
    document.body.removeChild(container);
  }
}
