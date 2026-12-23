// 문의 가견적: 부품(크기·무게·재질)으로 금형비와 개당 단가를 어림한다. 금액은 이 파일의 식으로만 계산하고 AI 는 부품을 읽는 일만 한다.
// 원가 계수가 들어 있으므로 서버에서만 쓴다.
import { estimatePart, mergeCostModel } from './bomCost.ts';

export const DENSITY: Record<string, number> = { ABS: 1.05, PC: 1.2, 'PC/ABS': 1.15, PP: 0.91, PE: 0.95, PMMA: 1.18, POM: 1.41, NYLON: 1.14, TPU: 1.2, 실리콘: 1.15, LSR: 1.12 };
export const MATERIALS = Object.keys(DENSITY);
const ALIAS: Record<string, string> = { 나일론: 'NYLON', PA: 'NYLON', PA6: 'NYLON', PA66: 'NYLON', HDPE: 'PE', LDPE: 'PE', 아크릴: 'PMMA', SILICONE: '실리콘' };

// 받아 둔 공장 견적과 맞춘 보정값 (2026-12: 금형 5건 -16~+12%, 개당 단가 8건 -22~+37%). scripts/check-inquiry-estimate.mjs 가 같은 자료로 다시 본다.
// 기본 계수만 쓰면 공장 관리비·검사·포장이 빠져 단가가 크게 낮게 나온다.
const EXTRA_PRICE = { PE: 10.5 };
const MOLD_FACTOR = 1.15;
const UNIT_FACTOR = 1.2;
const UNIT_FIXED = 0.2; // 위안/개
export const BAND = { STEP: 0.25, STAFF: 0.25, AI: 0.45 }; // 크기를 어디서 알았는지에 따른 ± 범위

export const PROCESS = ['MOLDED', 'QUOTE']; // MOLDED 사출·실리콘 성형(계산) / QUOTE 구매품·전자·금속 등(공장 금액을 넣어야 함)
const num = (v: unknown, max: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; };
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
export const materialOf = (v: unknown) => { const m = str(v, 40); const up = m.toUpperCase(); return ALIAS[m] || ALIAS[up] || MATERIALS.find((x) => x.toUpperCase() === up) || ''; };

export function cleanParts(input: any) {
  return (Array.isArray(input) ? input : []).slice(0, 60).map((p: any) => {
    const size = (Array.isArray(p?.size) ? p.size : []).slice(0, 3).map((x: unknown) => Math.round(num(x, 5000) * 100) / 100);
    return {
      name: str(p?.name, 80) || '부품',
      process: p?.process === 'QUOTE' ? 'QUOTE' : 'MOLDED',
      material: p?.process === 'QUOTE' ? '' : materialOf(p?.material) || 'ABS',
      qty: Math.max(1, Math.round(num(p?.qty, 999))),
      size: size.length === 3 && size.every((x: number) => x > 0) ? size : null,
      weight_g: Math.round(num(p?.weight_g, 50000) * 100) / 100,
      cavity: Math.round(num(p?.cavity, 64)) || null,
      source: ['STEP', 'STAFF'].includes(p?.source) ? p.source : 'AI',
      unit_cny: num(p?.unit_cny, 1e7) || null, // 공장에서 받은 금액이 있으면 계산값 대신 쓴다
      mold_cny: num(p?.mold_cny, 1e8) || null,
      note: str(p?.note, 200),
    };
  });
}

export const cleanQtys = (input: any) => {
  const q = [...new Set((Array.isArray(input) ? input : []).map((x: unknown) => Math.round(num(x, 1e7))).filter(Boolean))].sort((a, b) => a - b).slice(0, 4);
  return q.length ? q : [1000, 3000, 5000];
};

/** "3000", "5,000개", "월 1만 개" → 숫자 (못 읽으면 0) */
export function qtyOf(text: unknown) {
  const m = String(text || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(만|천)?/);
  return m ? Math.round(Number(m[1]) * (m[2] === '만' ? 10000 : m[2] === '천' ? 1000 : 1)) : 0;
}

/** 캐비티·사이클·기계 등급 (화면 쪽 src/lib/moldEstimate.js 와 같은 규칙) */
export function moldParams(weight: number, size: number[], model: any, cavity: number | null) {
  const edge = Math.max(...size);
  return {
    cavity_count: cavity || (edge > 100 ? 1 : edge >= 20 ? 2 : 4),
    cycle_time_sec: (model.cycle_base_sec ?? 18) + (model.cycle_per_gram_sec ?? 0.4) * weight,
    machine_class: weight >= 30 || edge >= 150 ? 'MEDIUM' : 'SMALL',
  };
}

const nice = (n: number) => { const step = n >= 1e7 ? 1e5 : n >= 1e6 ? 1e5 : n >= 1e5 ? 1e4 : n >= 1e4 ? 100 : n >= 1000 ? 50 : 10; return Math.round(n / step) * step; };

/** 부품 목록 → 공장 원가(위안)와 고객 금액 범위(원) */
export function estimateInquiry(input: any) {
  const parts = cleanParts(input.parts);
  const qtys = cleanQtys(input.qtys);
  const fx = num(input.cny_krw, 10000);
  const pct = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(200, n)) : 20; };
  const moldMargin = pct(input.mold_margin), unitMargin = pct(input.unit_margin);
  const base = mergeCostModel(input.model);
  const model: any = { ...base, material_price_per_kg: { ...EXTRA_PRICE, ...base.material_price_per_kg } };

  // 20mm 보다 작은 부품은 같은 재질의 큰 부품 금형에 함께 앉힌다고 본다 (금형 한 벌 값 대신 자리 하나 값만 더한다). 캐비티를 직접 적으면 따로 계산한다
  const edge = (p: any) => (p.size ? Math.max(...p.size) : 0);
  const shares = (p: any) => !p.cavity && edge(p) > 0 && edge(p) < 20 && parts.some((o: any) => o.process === 'MOLDED' && o.material === p.material && edge(o) >= 20 && o.weight_g > 0);

  const lines = parts.map((p: any) => {
    const calc = p.process === 'MOLDED' && p.size && p.weight_g > 0
      ? estimatePart({ material: p.material, weight_g: p.weight_g, projected_area_cm2: areaOf(p.size), ...moldParams(p.weight_g, p.size, model, p.cavity) }, model) : null;
    const unit = p.unit_cny ?? (calc ? calc.unit_cost * UNIT_FACTOR + UNIT_FIXED : null);
    const shared = !!calc && !p.mold_cny && shares(p);
    const mold = p.mold_cny ?? (shared ? model.mold_cost_per_cavity * MOLD_FACTOR : calc ? calc.mold_cost * MOLD_FACTOR : p.process === 'QUOTE' ? 0 : null);
    return { ...p, unit, mold, shared_mold: shared, unit_from: p.unit_cny ? 'FACTORY' : calc ? 'CALC' : 'NONE', mold_from: p.mold_cny ? 'FACTORY' : calc ? 'CALC' : 'NONE' };
  });
  const missing = lines.filter((l: any) => l.unit == null || l.mold == null).map((l: any) => l.name);
  // 범위: 계산한 금액에만 크기 출처별 폭을 준다. 공장에서 받은 금액은 그대로 더한다
  const range = (pick: (l: any) => number, calcd: (l: any) => boolean) => lines.reduce((s: number[], l: any) => {
    const v = pick(l); const b = calcd(l) ? BAND[l.source as 'AI'] : 0;
    return [s[0] + v * (1 - b), s[1] + v, s[2] + v * (1 + b)];
  }, [0, 0, 0]);
  const mold = range((l) => l.mold || 0, (l) => l.mold_from === 'CALC');
  const unit = range((l) => (l.unit || 0) * l.qty, (l) => l.unit_from === 'CALC');
  const krw = (r: number[], m: number) => (fx ? { low: nice(r[0] * (1 + m / 100) * fx), high: nice(r[2] * (1 + m / 100) * fx) } : null);
  return {
    parts, qtys, lines, missing, mold_margin: moldMargin, unit_margin: unitMargin, cny_krw: fx || null,
    factory: { mold_cny: mold[1], unit_cny: unit[1] },
    client: {
      mold: krw(mold, moldMargin), unit: krw(unit, unitMargin),
      totals: qtys.map((q) => ({ qty: q, ...krw([0, 1, 2].map((i) => mold[i] * (1 + moldMargin / 100) + unit[i] * q * (1 + unitMargin / 100)), 0) })),
    },
    ready: lines.length > 0 && unit[1] > 0 && fx > 0,
  };
}

/** 금형 분할면에 놓이는 넓이: 가장 큰 두 변의 곱 (cm²) */
export const areaOf = (size: number[]) => { const [a, b] = [...size].sort((x, y) => y - x); return (a * b) / 100; };

const won = (n: number) => (n >= 1e8 ? `${(n / 1e8).toFixed(n % 1e8 ? 2 : 0).replace(/\.?0+$/, '')}억원` : n >= 1e4 && n % 1e4 === 0 ? `${(n / 1e4).toLocaleString('ko-KR')}만원` : `${n.toLocaleString('ko-KR')}원`);
const span = (r: any) => (r.low === r.high ? `약 ${won(r.low)}` : `약 ${won(r.low)} ~ ${won(r.high)}`);

/** 담당자가 확인한 뒤 고객에게 보낼 글. 공장 원가와 마진은 넣지 않는다 */
export function clientText(e: any, lead: any) {
  if (!e.ready) return '';
  const molded = e.lines.filter((l: any) => l.unit != null);
  const measured = molded.some((l: any) => l.source === 'STEP');
  return [
    `안녕하세요, ${str(lead?.contact_name, 60) || '고객'}님. (주)이지스입니다.`,
    `보내 주신 ${measured ? '3D 도면을' : '자료를'} 바탕으로 계산한 가견적을 안내드립니다.`,
    '',
    ...(e.client.mold.high > 0 ? [`- 금형비: ${span(e.client.mold)}`] : []),
    `- 제품 단가: 1개 ${span(e.client.unit)}`,
    ...e.client.totals.map((t: any) => `- ${t.qty.toLocaleString('ko-KR')}개 생산 시 합계${e.client.mold.high > 0 ? '(금형비 포함)' : ''}: ${span(t)}`),
    '',
    `계산에 넣은 부품: ${molded.map((l: any) => `${l.name}${l.material ? ` ${l.material}` : ''}${l.qty > 1 ? ` ${l.qty}개` : ''}`).join(', ')}`,
    ...(e.missing.length ? [`아직 넣지 않은 항목: ${e.missing.join(', ')} (공장 확인 뒤 안내)`] : []),
    '부가세, 국제 운송비와 관세, 인증 비용은 들어 있지 않습니다.',
    '도면과 재질을 공장과 확인하기 전의 어림 금액이라 정식 견적에서 달라질 수 있습니다.',
  ].join('\n');
}

/** 공개 도면 뷰어가 보낸 부품 수치 (문의에 저장). 브라우저가 보낸 값이라 다시 걸러 담는다 */
export function cleanDrawingParts(drawings: any) {
  const out: any[] = [];
  for (const d of (Array.isArray(drawings) ? drawings : []).slice(0, 5)) {
    for (const p of (Array.isArray(d?.measured) ? d.measured : []).slice(0, 30)) {
      const size = (Array.isArray(p?.size) ? p.size : []).slice(0, 3).map((x: unknown) => Math.round(num(x, 5000) * 100) / 100);
      if (size.length < 3 || size.some((x: number) => !x)) continue;
      out.push({ file: str(d.name, 150), name: str(p.name, 80) || '부품', size, volume_cm3: Math.round(num(p.volume_cm3, 1e6) * 1000) / 1000, material: str(d.material, 30) });
    }
  }
  return out.slice(0, 60);
}

/** 도면에서 잰 부품 → 가견적 부품. 같은 모양이 여러 번 나오면 개수로 묶는다 */
export function partsFromDrawing(measured: any[], fallback = 'ABS') {
  const map = new Map<string, any>();
  for (const m of measured || []) {
    const metal = /알루미늄|철|강|스테인리스|AL|SUS|steel/i.test(m.material || '');
    const material = materialOf(m.material) || fallback;
    const key = `${m.file}|${m.size.map((x: number) => x.toFixed(1)).join('x')}|${Number(m.volume_cm3).toFixed(2)}`;
    const hit = map.get(key);
    if (hit) { hit.qty += 1; continue; }
    map.set(key, {
      name: m.name, process: metal || !m.volume_cm3 ? (metal ? 'QUOTE' : 'MOLDED') : 'MOLDED', material: metal ? '' : material, qty: 1, size: m.size,
      weight_g: metal ? 0 : Math.round(m.volume_cm3 * (DENSITY[material] || 1.05) * 100) / 100, source: 'STEP',
      note: metal ? `금속 부품(${m.material}) · 공장 금액이 필요합니다` : m.volume_cm3 ? '' : '도면이 열린 면이라 무게를 읽지 못했습니다',
    });
  }
  return cleanParts([...map.values()]);
}
