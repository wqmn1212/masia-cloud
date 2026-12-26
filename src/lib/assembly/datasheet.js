// 데이터시트 쪽 고르기와 숫자 찾기 (DOM 없음, Node 검산과 화면이 같이 쓴다)
// 쪽마다 글자를 훑어 치수 도면과 전기 특성이 있는 쪽을 찾고, 읽은 숫자가 그 쪽 글자에 정말 있는지 확인한다.
const many = (t, re) => (t.match(re) || []).length;

const DIM_TITLE = /mechanical\s+(dimensions?|drawings?|data|outline|specifications?)|(package|outline|physical|product|module|overall|board|housing|case)\s+(outline\s+)?(dimensions?|drawings?)|dimensions?\s+(drawing|and\s+tolerances?)|dimensional\s+drawings?|outline\s+drawings?|외형\s*(도|치수|도면)|치수\s*도|기구\s*(도면|치수)|제품\s*치수|外形(图|圖|尺寸)|外观尺寸|尺寸(图|圖)|封装尺寸|結構圖|结构(图|尺寸)|机械(尺寸|特性)|产品尺寸|外形寸法/gi;
const DIM_UNIT = /(units?|dimensions?|measurements?|单位|單位|단위|寸法)[^.\n]{0,24}?\b(mm|millimet(er|re)s?)\b|all\s+(dimensions|measurements)\b|(tolerances?|公差|공차)[^.\n]{0,24}?\d/gi;
const ELEC_TITLE = /absolute\s+maximum|maximum\s+ratings|electrical\s+(characteristics|specifications?|ratings|parameters)|electro-?\s?optical|optical\s+characteristics|general\s+specifications?|최대\s*정격|전기(적)?\s*(특성|사양)|제품\s*사양|绝对最大|極限|额定(参数|值)|电气?(特性|参数|性能)|光电(特性|参数)|技术参数|电性(参数|能)/gi;
const ELEC_WORD = /forward\s+(voltage|current)|(operating|supply|rated|nominal|working|input)\s+(voltage|current)|nominal\s+capacity|(dominant|peak)\s+wavelength|power\s+(dissipation|consumption)|operating\s+(temperature|force)|contact\s+rating|\b(specifications|ratings|characteristics)\b|工作(电压|电流|温度)|额定(电压|电流|容量|功率)|正向(电压|电流)|标称(电压|容量)|동작\s*(전압|전류|온도)|사용\s*(전압|온도)|정격\s*(전압|전류|용량)|공칭\s*(전압|용량)/gi;
const TOC = /table\s+of\s+contents|^\s*contents\s*$|목\s*차|目\s*录/im;
const PACKING = /tape\s*(and|&)?\s*reel|carrier\s+tape|\breel\b|packag(e|ing)\s+(information|specification|method)|\bpacking\b|\bcartons?\b|moisture\s+barrier|릴\s*포장|포장\s*(사양|방법)|包装|载带|编带/gi;
const PROCESS = /reflow|solder(ing)?\s+(profile|condition|temperature)|recommended\s+(land|pad|footprint|solder)|revision\s+history|disclaimer|ordering\s+information|납땜|回流焊/gi;

/** 쪽 하나의 점수 { dim, elec, blank } */
export function scorePage(text) {
  const t = String(text || ''), solid = t.replace(/\s/g, '').length;
  if (solid < 15) return { dim: 0, elec: 0, blank: true };
  if (TOC.test(t) && many(t, /\.{6,}|·{6,}|…{3,}/g) >= 2) return { dim: 0, elec: 0, blank: false }; // 차례: 제목만 있고 내용이 없다
  const mm = many(t, /\bmm\b|㎜/g), nums = many(t, /\b\d{1,3}\.\d{1,2}\b/g), units = many(t, /\d\s*(mAh|mA|mW|V|W|nm|dB|Ω|kHz|Hz|rpm)\b|\b(mAh|mA|mW|nm|Vdc|VDC)\b/g);
  const pack = Math.min(3, many(t, PACKING)), proc = Math.min(3, many(t, PROCESS));
  const table = /\bmin(imum)?\b|최소|最小/i.test(t) && /\bmax(imum)?\b|최대|最大/i.test(t) && /\btyp(ical)?\b|\bnom(inal)?\b|표준|典型|标准/i.test(t) && /unit|单位|단위/i.test(t) && units > 2; // 최소·표준·최대 표
  const dt = many(t, DIM_TITLE), et = many(t, ELEC_TITLE);
  const dim = Math.min(2, dt) * 10 + Math.min(3, many(t, DIM_UNIT)) * 3 + Math.min(6, mm) * 0.8 + Math.min(20, nums) * 0.1 - pack * (dt ? 3 : 6) - proc * (dt ? 0.5 : 2);
  const elec = Math.min(2, et) * 8 + Math.min(4, many(t, ELEC_WORD)) * 2.5 + Math.min(12, units) * 0.5 + (table ? 9 : 0) - Math.min(4, many(t, /\bvs\.?\b/gi)) * 3 - pack * 4 - proc * 2; // 그래프만 있는 쪽은 뒤로
  return { dim: Math.max(0, Math.round(dim * 10) / 10), elec: Math.max(0, Math.round(elec * 10) / 10), blank: false };
}

const norm = (s) => String(s || '').toLowerCase().replace(/[\s_-]+/g, '');
/**
 * AI 에게 보일 쪽 고르기
 * @param texts 쪽 글자 목록 (0번 = 1쪽)
 * @returns { pages: [쪽 번호], tags: { [쪽]: ['치수'|'전기'|'첫 쪽'] }, sure }  sure: 치수 쪽을 확실히 찾았는가
 */
export function pickPages(texts, { query = '', max = 5 } = {}) {
  const n = texts.length, score = texts.map(scorePage), tags = {};
  const tag = (p, t) => { (tags[p] ||= []).push(t); };
  // 품번을 적었으면 그 이름이 나오는 쪽을 앞세운다. 모든 쪽 머리글에 있는 이름은 도움이 되지 않으니 많이 나오는 정도로 본다
  // 거의 모든 쪽에 있는 낱말(시리즈 이름)은 떼고 찾는다: 치수 쪽에는 'EX100 Far Red' 대신 'far red' 만 적혀 있곤 한다
  const plain = texts.map(norm), words = String(query).split(/\s+/).filter((w) => norm(w)), rare = words.filter((w) => plain.filter((t) => t.includes(norm(w))).length <= n * 0.6);
  const q = norm((rare.length ? rare : words).join(' ')), hit = q ? plain.map((t) => t.split(q).length - 1) : null, base = hit ? Math.min(...hit) : 0;
  const rank = (k, floor) => {
    const list = score.map((s, i) => ({ p: i + 1, v: s[k], hit: hit ? Math.min(6, (hit[i] - base) * 3) : 0 })).filter((x) => x.v >= floor);
    const own = list.filter((x) => x.hit > 0); // 품번이 나오는 쪽이 있으면 다른 제품 쪽은 뺀다
    return (own.length ? own : list).sort((a, b) => b.v + b.hit - a.v - a.hit || a.p - b.p);
  };
  const dims = rank('dim', 8), elec = rank('elec', 4);
  dims.slice(0, 2).forEach((x) => tag(x.p, '치수'));
  elec.slice(0, 2).forEach((x) => tag(x.p, '전기'));
  const chosen = new Set([...dims.slice(0, 1), ...elec.slice(0, 1), ...dims.slice(1, 2), ...elec.slice(1, 2)].map((x) => x.p));
  if (n <= max) for (let p = 1; p <= n; p++) chosen.add(p);
  else if (chosen.size < max) { if (!chosen.has(1)) tag(1, '첫 쪽'); chosen.add(1); }
  const pages = [...chosen].slice(0, max).sort((a, b) => a - b);
  return { pages, tags, sure: n <= max || dims.length > 0, blank: score.filter((s) => s.blank).length };
}

const NUM = /\d{1,3}(?:,\d{3})+(?:\.\d+)?(?!\d)|\d+(?:[.,]\d+)?|(?<!\d)\.\d+/g; // 1,200 · 62.0 · 62,0 · .630
/** 글자 조각에서 숫자와 그 자리(조각 안 비율) */
export function numbersIn(str) {
  const out = [];
  for (const m of String(str || '').matchAll(NUM)) {
    const v = Number(/^\d{1,3}(,\d{3})+(\.|$)/.test(m[0]) ? m[0].replace(/,/g, '') : m[0].replace(',', '.'));
    if (Number.isFinite(v)) out.push({ v, from: m.index / str.length, to: (m.index + m[0].length) / str.length });
  }
  return out;
}
/**
 * 쪽 글자에서 값 v 가 적힌 자리들
 * @param items [{ str, x, y, w, h }] 쪽 크기를 1 로 본 상자 (왼쪽 위 기준)
 * @param quote AI 가 옮겨 적은 글자. 같은 글자가 든 조각이 있으면 그것을 앞세운다
 */
export function locate(items, v, quote = '') {
  if (!Number.isFinite(v)) return [];
  const a = Math.abs(v), q = norm(quote), out = [];
  for (const it of items || []) {
    for (const n of numbersIn(it.str)) {
      if (Math.abs(n.v - a) > 1e-6) continue;
      const tall = it.h > it.w * 1.5; // 세워 쓴 치수
      out.push({ x: it.x + (tall ? 0 : it.w * n.from), y: it.y, w: tall ? it.w : it.w * (n.to - n.from), h: it.h, near: !!q && (norm(it.str).includes(q) || q.includes(norm(it.str))) });
    }
  }
  const best = out.filter((b) => b.near);
  return (best.length ? best : out).slice(0, 12);
}
