// 바로 설계: AI 분석 결과 + 사람이 잰 치수 → 금형용 설계(dev.mold_design) 값
// 사진만으로는 실제 크기를 모르므로, 잰 치수가 하나라도 있으면 그 비율로 어림 치수 전체를 맞추고, 잰 치수는 그 값 그대로 쓴다.
import { TEMPLATES, defaultParams, cleanParams } from '@/lib/cad/catalog';
import { cleanProgram, cleanProgramParams } from '@/lib/cad/program';
import { exprNames } from '@/lib/cad/expr';

// 비율로 늘리고 줄이지 않는 치수: 살두께·구배·각도·개수·비율·재질 (실제 제품에서 크기와 상관없이 정하는 값)
const FIXED = new Set(['_bosses', '_lip', 'wall', 'draft', 'plate_t', 'tilt', 'face_tilt', 'rim_open', 'split', 'buttons', 'bosses', 'material', 'usb', 'hole_style']);
export const BASIS_LABEL = { WRITTEN: '사진에 적힌 값', REFERENCE: '같이 찍힌 물건 기준', TEXT: '문장에 적은 값', GUESS: '어림' };
export const QUICK_TEMPLATE_KEYS = ['box', 'handheld', 'cylinder', 'round_lamp', 'sphere_lamp'];

/** 분석 결과의 형상 프로그램 검사 (화면에서 고르기 전에) */
export function checkProgram(result) {
  if (result?.template !== 'program') return { program: null, errors: [] };
  if (!result.program) return { program: null, errors: [result.program_error || '형상 프로그램이 없습니다'] };
  return cleanProgram(result.program);
}

/** 길이(mm) 치수인지: 템플릿은 unit 이 mm, 프로그램은 unit 이 mm 이고 살두께가 아닌 것 */
// 형상 프로그램에서 규격으로 정하는 값(기어 모듈·이 사이 틈·판 두께·굽힘 R·관 두께·나사 구멍)에 쓰인 치수 이름: 사진 크기에 맞춰 늘리면 규격에서 벗어난다
function standardKeys(program) {
  const out = new Set(), names = (e) => (typeof e === 'string' ? exprNames(e).forEach((k) => out.add(k)) : null);
  const walk = (n) => {
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (!n || typeof n !== 'object') return;
    if (n.op === 'gear' || n.op === 'rack') { names(n.m); names(n.backlash); }
    if (n.op === 'bracket') { names(n.t); names(n.r); }
    if (n.op === 'pipe') { names(n.t); names(n.end_hole?.d); names(n.end_hole?.depth); }
    Object.values(n).forEach(walk);
  };
  walk(program?.parts);
  return out;
}
function lengthKeys(template, program) {
  const std = template === 'program' ? standardKeys(program) : null;
  if (std) return new Set((program?.params || []).filter((q) => (q.unit || 'mm') === 'mm' && !FIXED.has(q.key) && !std.has(q.key)).map((q) => q.key));
  return new Set((TEMPLATES[template]?.params || []).filter((q) => q.unit === 'mm' && !FIXED.has(q.key)).map((q) => q.key));
}

/** 잰 값들로 배율을 구한다: 어림·물건 기준 치수 중 잰 값이 있는 것들의 (잰 값 / 어림 값) 가운데 값 */
export function scaleFactor(dims, measured) {
  const ratios = (dims || [])
    .filter((d) => Number(measured?.[d.key]) > 0 && d.value_mm > 0 && !['WRITTEN', 'TEXT'].includes(d.basis))
    .map((d) => Number(measured[d.key]) / d.value_mm)
    .sort((a, b) => a - b);
  if (!ratios.length) return 1;
  const m = Math.floor(ratios.length / 2);
  return ratios.length % 2 ? ratios[m] : (ratios[m - 1] + ratios[m]) / 2;
}

/**
 * 설계 값 만들기
 * @param result 서버 분석 결과 (cleanQuick)
 * @param template 고른 형태 ('program' 또는 템플릿 key)
 * @param measured { key: 잰 값(mm) }
 * @returns {{ template, params, program, factor, clamped: string[] }}
 */
export function designFrom(result, template, measured = {}, program = null) {
  const dims = result?.dims || [];
  const factor = scaleFactor(dims, measured);
  const lens = lengthKeys(template, program);
  const fixedBasis = new Set(dims.filter((d) => ['WRITTEN', 'TEXT'].includes(d.basis)).map((d) => d.key));
  let raw;
  if (template === 'program') {
    raw = Object.fromEntries((program?.params || []).map((q) => [q.key, q.def]));
  } else {
    raw = { ...defaultParams(template), ...(template === result?.template ? result.params : {}) };
    // 다른 템플릿으로 바꿨으면 같은 이름의 치수만 옮긴다 (예: width·height)
    if (template !== result?.template) for (const [k, v] of Object.entries(result?.params || {})) if (k in raw && typeof raw[k] === typeof v) raw[k] = v;
  }
  // 치수선 어림값을 기본으로 (템플릿 값보다 사진에 맞춘 값이 낫다)
  for (const d of dims) if (d.key in raw && d.value_mm > 0) raw[d.key] = d.value_mm;
  if (factor !== 1) for (const k of Object.keys(raw)) if (lens.has(k) && !fixedBasis.has(k) && typeof raw[k] === 'number') raw[k] = Math.round(raw[k] * factor * 10) / 10;
  for (const [k, v] of Object.entries(measured || {})) if (Number(v) > 0 && k in raw) raw[k] = Number(v);
  const params = template === 'program' ? cleanProgramParams(program, raw) : cleanParams(template, raw);
  const clamped = Object.keys(params).filter((k) => typeof raw[k] === 'number' && Math.abs(params[k] - raw[k]) > 0.05);
  return { template, params, program: template === 'program' ? program : null, factor, clamped };
}

/** 저장·워크벤치용 mold_design */
export function moldDesignOf(design, title) {
  return {
    template: design.template, params: design.params,
    ...(design.template === 'program' ? { program: design.program, program_params: design.params, program_title: title } : {}),
    source: 'quick', updated_at: new Date().toISOString(),
  };
}

/** 파일 → { name, type, data(base64), url(미리보기) }. 큰 사진은 긴 변 2000 px JPEG 로 줄인다 (AI 분석에 충분, 업로드가 빠르다) */
export async function imageInput(file, maxSide = 2000) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(`${file.name}: 이미지를 열지 못했습니다`)); i.src = url; });
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  const dataUrl = c.toDataURL('image/jpeg', 0.9);
  const base = String(file.name || 'image').replace(/\.[^.]+$/, '').replace(/[\\/]/g, '_').slice(0, 60) || 'image';
  return { name: `${base}.jpg`, type: 'image/jpeg', data: dataUrl.split(',')[1], url: dataUrl, w: c.width, h: c.height };
}
