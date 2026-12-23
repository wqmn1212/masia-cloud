// 바로 설계: 사진·손그림·문장 → 형태 분류 · 치수 추정 · 사진 위 치수선 · (템플릿 밖이면) 형상 프로그램
// quickCad 함수와 검산(check-quick-cad)이 같이 쓴다.
//
// AI 는 ① 우리 템플릿 중 맞는 것을 고르고 치수를 어림하거나 ② 맞는 템플릿이 없으면 도형 조립(형상 프로그램)을 적는다.
// 사진만으로는 실제 크기를 알 수 없으므로 치수마다 근거(WRITTEN 적힌 값 · REFERENCE 같이 찍힌 물건 · TEXT 문장 · GUESS 어림)를 남기고,
// 화면은 사진 위에 치수선을 그려 사람이 잰 값으로 바꾸게 한다. 기준 치수 하나만 넣으면 나머지는 비율로 맞춘다.
//
// 템플릿 치수 이름은 src/lib/cad/catalog.js 와 같아야 한다 (검산이 비교한다).

export const QUICK_TEMPLATES = ['box', 'handheld', 'cylinder', 'round_lamp', 'sphere_lamp', 'program'];
export const MAX_QUICK_IMAGES = 4;
export const MAX_QUICK_TEXT = 1500;
const BASIS = ['WRITTEN', 'REFERENCE', 'TEXT', 'GUESS'];
const SOURCES = ['PHOTO', 'SKETCH', 'DRAWING', 'TEXT', 'MIXED'];

// 템플릿별 치수 이름과 뜻 (프롬프트용). 각 줄: key(단위) 설명
export const TEMPLATE_GUIDE: Record<string, { label: string; use: string; keys: Record<string, string> }> = {
  box: {
    label: '사각 하우징 (상·하 케이스)', use: 'rounded-rectangle box products split into upper/lower cases: chargers, speakers, hubs, controllers, small appliances',
    keys: { width: 'mm, left-right (X)', depth: 'mm, front-back (Y)', height: 'mm, total height (Z)', corner: 'mm, plan-view corner radius', split: '%, lower case height ratio 20-80', buttons: 'count 0-6 on top', button_d: 'mm', usb: "'parting' | 'hole' | 'none' side USB-C", pcb_w: 'mm', pcb_d: 'mm', battery: 'mm thickness, 0 = none', wall: 'mm 1.2-4', draft: 'deg', edge_r: 'mm outer edge fillet', material: "'ABS' | 'PC' | 'PC/ABS' | 'PP'" },
  },
  handheld: {
    label: '손잡이형 (리모컨·휴대 기기)', use: 'long rounded handheld bodies: remotes, pointers, trimmers, hand warmers shaped like a long pill',
    keys: { length: 'mm (Y)', width: 'mm (X)', height: 'mm thickness (Z)', split: '%', buttons: 'count 0-8', button_d: 'mm', usb: "'parting' | 'hole' | 'none' end USB-C", battery: 'mm', wall: 'mm', draft: 'deg', edge_r: 'mm', material: "'ABS' | 'PC' | 'PC/ABS' | 'PP'" },
  },
  cylinder: {
    label: '원통형 (몸통·윗뚜껑)', use: 'upright cylinders with a top cap: humidifiers, diffusers, air purifiers, speakers, tumblers with electronics',
    keys: { dia: 'mm', height: 'mm total', cap_h: 'mm top cap height', outlet_d: 'mm top outlet, 0 = none', buttons: 'count 0-6', button_d: 'mm', pcb_d: 'mm round board', wall: 'mm', draft: 'deg', edge_r: 'mm', material: "'ABS' | 'PC' | 'PC/ABS' | 'PP'" },
  },
  round_lamp: {
    label: '원형 양면 조명 (받침대·회전축)', use: 'a round disc lamp standing on a base and tilting on a pivot',
    keys: { dia: 'mm disc diameter', thick: 'mm disc thickness', bezel: 'mm', base_w: 'mm', base_d: 'mm', base_h: 'mm', gap: 'mm', pivot_h: 'mm', tilt: 'deg', wall: 'mm', draft: 'deg', edge_r: 'mm', material: "'ABS' | 'PC' | 'PC/ABS' | 'PP'" },
  },
  sphere_lamp: {
    label: '구형 셸 조명', use: 'a ball-shaped lamp cut by a tilted front plane with a flat bottom',
    keys: { dia: 'mm ball diameter', face_tilt: 'deg', flat_d: 'mm flat bottom diameter', wall: 'mm', draft: 'deg', material: "'ABS' | 'PC' | 'PC/ABS' | 'PP'" },
  },
};

export const PROGRAM_GUIDE = `Shape program (template "program"), written as JSON in program_json. Units mm, Z up, front = -Y, the product sits on z = 0.
{
  "params": [{ "key": "length", "label": "길이", "def": 100, "min": 60, "max": 160, "group": "크기" }, ...],   // every number the user may want to change; always include "wall" when a part is hollow
  "parts": [{ "id": "body", "name": "케이스", "material": "ABS", "mold": true, "shape": NODE,
              "split": { "at": "height*0.45", "lower": "아래 케이스", "upper": "위 케이스" },   // optional: cut into lower/upper molded cases at height z
              "hollow": { "wall": "wall", "open": "bottom" },                                   // optional: hollow out, open at the split plane (or bottom/top when not split)
              "cuts": [NODE, ...] }]                                                            // openings: button holes, ports, vents, windows — cut AFTER split and hollow
}
Values are numbers or expressions over param keys with + - * / ( ) min max abs sqrt round, e.g. "width/2 - wall".
NODE is one of:
  {"op":"box","w":..,"d":..,"h":..,"r":plan corner radius,"at":[x,y,z]}            centered on x,y, bottom at z
  {"op":"cylinder","d":..,"h":..,"at":[x,y,z],"axis":"z"|"x"|"y"}                  starts at "at", grows along +axis
  {"op":"cone","d1":bottom,"d2":top,"h":..,"at":[x,y,z]}
  {"op":"sphere","d":..,"at":[center]}
  {"op":"extrude","profile":PROFILE,"h":..,"at":[x,y,z]}                           profile in the XY plane, extruded up from z
  {"op":"revolve","points":[[r,z],...],"at":[x,y,z]}                                closed half-section (radius r >= 0, height z) turned around the Z axis: bottles, knobs, lamp shades
  {"op":"loft","sections":[{"profile":PROFILE,"z":..},...],"at":[x,y,0]}            smooth blend through 2+ horizontal sections: tapering or organic bodies
  {"op":"union","of":[NODE,...]}  {"op":"cut","from":NODE,"tools":[NODE,...]}  {"op":"intersect","of":[NODE,NODE]}
  {"op":"fillet"|"chamfer","of":NODE,"r":..,"edges":"all"|"top"|"bottom"|"vertical"}
  {"op":"move","of":NODE,"by":[x,y,z]}  {"op":"rotate","of":NODE,"axis":"x"|"y"|"z","deg":..,"about":[x,y,z]}
  {"op":"mirror","of":NODE,"plane":"YZ"|"XZ"|"XY"}  (keeps the original and adds the mirror)
  {"op":"array","of":NODE,"count":n,"step":[dx,dy,dz]}  {"op":"polar","of":NODE,"count":n,"deg":360}   (count up to 60)
  {"op":"bracket","kind":"L"|"U","t":sheet thickness,"r":inside bend radius,"w":width along Y,"base":outside length along X,"side":outside height,"side2":right side height (U only),"corner":free corner radius,
   "base_hole":HOLE,"side_hole":HOLE,"at":[x,y,z]}   bent sheet-metal bracket. Outer face of the base on z = 0, centered on x,y. L: the upright is at the -X end. U: uprights at both X ends, side_hole goes through both
   HOLE: {"d":diameter,"n":count,"pitch":spacing,"pos":distance from the outer face of the bend to the hole centers}   holes are spaced along the width; the base holes of a U run along its length and are always centered (no pos)
  {"op":"gear","m":normal module,"z":teeth 10-150,"h":face width,"bore":shaft hole diameter,"helix":helix angle deg (0 = spur),"backlash":total play of the pair (default 0.1),"mate":teeth of the partner gear,"at":[x,y,z]}   real 20 deg involute gear, axis Z, bottom at z
   Without "mate" the gear sits at "at". With "mate" it places itself to mesh with the gear of that many teeth standing at "at": center distance m*(z+mate)/2 (divided by cos(helix)) toward +X, tooth phase and opposite helix are automatic, so give both gears the same m, h, helix, backlash and "at"
  {"op":"rack","m":module,"len":length along X,"h":face width,"base":height under the teeth,"backlash":0.1,"mate":teeth of the partner gear,"at":[x,y,z]}   straight rack, teeth toward +Y. With "mate" it places itself on the -Y side of the spur gear standing at "at"
  {"op":"pipe","path":[[x,y,z],...],"d":outside diameter,"t":tube wall (0 or omitted = solid bar),"r":bend radius at the centerline,"at":[x,y,z]}   round tube or bar along 2-24 corner points, every corner rounded with r (r > d/2; use r >= 1.5*d for tubes)
   Smooth curve instead of bends: "curve":true (no r), optional end directions "start":[dx,dy,dz], "end":[dx,dy,dz]. Solid bars may have "end_hole":{"d":..,"depth":..}: a screw hole in both ends
PROFILE: {"shape":"rrect","w":..,"d":..,"r":..} | {"shape":"circle","d":..} | {"shape":"ellipse","w":..,"d":..} | {"shape":"slot","w":..,"d":..} | {"shape":"polygon","points":[[x,y],...]}
Automatic reinforcement: a part with both "split" and "hollow" automatically gets M2.6 screw bosses (lower: through hole and head recess from below, upper: pilot hole) and a tongue-and-groove lip at the split. They are controlled by the params "_bosses" (count 0, 2, 4 or 6, default 4) and "_lip" (mm, 0 = none, default 1.2); you may add these params to change the defaults, but never model bosses or lips yourself.
A program that came from a three-view drawing may also have "hollow.inner" (the inner cavity as a NODE). Keep it, and when you change the outer shape change "inner" the same way (smaller by the wall on every side), or remove "inner".
Rules: "shape" is only the closed outer form (proportions from the image); put every opening (buttons, ports, vents, windows) in "cuts", never inside "shape", because hollowing fails on shapes that already have holes. Keep it under 60 nodes,
use fillet edges "all" with a radius smaller than half the thinnest dimension, split molded housings at a natural parting line and hollow them with "wall" (1.5-2.5 mm for ABS/PC),
make separate parts for separately molded or bought pieces (lid, button, lens, base).
Bent sheet metal (ㄱ자/ㄷ자 브래킷, 고정쇠, 받침쇠): always use the "bracket" op as its own part with "mold": false and material "강판", "스테인리스" or "알루미늄"; never build the bend from boxes or polygons, never add "split" or "hollow" to it. Make t, r, w, base, side and the hole sizes params. Default inside radius = sheet thickness. Rotate or move the bracket node to place it; repeat it with array or polar and set "multi": true on that part.
Gears and racks (기어, 톱니바퀴, 랙): always use the "gear" and "rack" ops, one part per gear or rack; never draw teeth with polygons, polar or array, and never compute the center distance or phase yourself, use "mate". Make the module, tooth counts, width, bores and backlash params (module param key "m", unit "mm"; tooth counts unit "개"). Plastic gears: material "POM" or "나일론" with "mold": true; metal: "황동" or "강철" with "mold": false. To put a meshing pair elsewhere, change "at" of both or wrap both in the same move/rotate.
Pipes, tubes, bent bars, wire forms and grab handles (배관, 파이프, 손잡이, 굽힌 봉): always use one "pipe" op with the centerline points; never build bends from cylinders and spheres. Metal tube or bar: "mold": false, material "스테인리스", "강철", "알루미늄" or "구리". A pull handle is a solid bar whose first and last path segments are perpendicular to the mounting face, with "end_hole". Make d, t, r and the main lengths params.
Threads are never modeled: make the hole or shaft and write the size (e.g. M4) in the part name or param label.
A part made on purpose of separate pieces (rubber feet, a pair of brackets) needs "multi": true, otherwise the app warns about loose pieces.
Never model weapons, weapon parts, accessories for weapons, or replicas of them; if asked, leave the shape program empty or unchanged and say in Korean that it cannot be made. Never write code, only this JSON.`;

const num = { type: 'number' };
const pt = { type: 'array', items: num };
export const QUICK_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    source_kind: { type: 'string', enum: SOURCES },
    template: { type: 'string', enum: QUICK_TEMPLATES },
    template_reason: { type: 'string' },
    confidence: num,
    scale_basis: { type: 'string', enum: BASIS },
    scale_note: { type: 'string' },
    template_params: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, value: { type: 'string' } } } },
    program_json: { type: 'string' },
    dims: { type: 'array', items: { type: 'object', properties: {
      key: { type: 'string' }, label: { type: 'string' }, image_index: { type: 'integer' }, a: pt, b: pt, value_mm: num, basis: { type: 'string', enum: BASIS },
    } } },
    features: { type: 'array', items: { type: 'string' } },
    unknowns: { type: 'array', items: { type: 'string' } },
  },
};

const templateList = () => Object.entries(TEMPLATE_GUIDE).map(([k, t]) => `- ${k}: ${t.label} — ${t.use}\n  keys: ${Object.entries(t.keys).map(([n, d]) => `${n} (${d})`).join('; ')}`).join('\n');

export function quickPrompt({ text, imageCount }: { text: string; imageCount: number }) {
  return `You turn a product photo, a rough hand sketch or a short description into a first 3D CAD draft for an injection-molded product, during a client meeting.
${imageCount ? `${imageCount} image(s) are attached in order; image_index starts at 0.` : 'No image is attached; work from the description only.'}
${text ? `Description / instructions from the user (Korean, may contain known dimensions — they override your estimates):\n"""${text}"""` : ''}

1. Decide the form. Prefer one of our parametric templates when the product clearly fits (they add bosses, ribs, split cases and openings automatically):
${templateList()}
If no template fits the overall form well, use "program" and write a shape program:
${PROGRAM_GUIDE}

2. Dimensions. Real size cannot be known from a picture alone. Use, in this order: dimensions written on the image or in the description (WRITTEN or TEXT),
a known object in the photo (credit card 85.6 x 54 mm, A4 paper, coin, hand ~ 85 mm wide, USB-C plug 8.3 mm wide) (REFERENCE), else typical sizes for this kind of product (GUESS).
scale_basis is the best basis you had overall; scale_note says in Korean what you used.
- template_params: for a template, every key you can estimate, as strings ("120", "parting", "ABS"). For "program", leave it empty and put defaults in the program's params.
- dims: 3 to 6 key dimensions the user should measure, each with key = the template key or program param key it drives, a Korean label (예: "전체 길이"),
  value_mm your estimate, basis, and where to draw it on the image: image_index and the two end points a and b as [x, y] in 0-1000 relative to that image's width and height (origin top-left),
  placed exactly on the product's edges along that dimension. If there is no image, use image_index -1 and empty points. Put the overall size dimensions first.

3. title (Korean product name, short), summary (Korean, one sentence on what was recognised), source_kind, template_reason (Korean), confidence 0-1,
features (Korean: visible buttons, ports, windows, vents...), unknowns (Korean: what must be checked or measured before tooling — hidden inner structure, wall thickness, fasteners, tolerances).
Be precise with the image coordinates; the app draws them over the photo.`;
}

const str = (v: unknown, n = 300) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const strList = (v: unknown, n: number, max = 200) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const pick = (v: any, allowed: string[], d: string) => (allowed.includes(v) ? v : d);
const point = (p: unknown) => (Array.isArray(p) && p.length >= 2 && p.slice(0, 2).every((x) => Number.isFinite(Number(x))) ? [clamp(Math.round(Number(p[0])), 0, 1000), clamp(Math.round(Number(p[1])), 0, 1000)] : null);
const KEY = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/;

/** AI 결과 정리. 형상 프로그램은 JSON 으로 읽기만 한다 (도형 검사는 화면의 cleanProgram 이 한다) */
export function cleanQuick(ai: any, imageCount: number) {
  const template = pick(ai?.template, QUICK_TEMPLATES, 'box');
  let program: any = null;
  let programError = '';
  if (template === 'program') {
    const raw = str(ai?.program_json, 60000);
    try {
      program = JSON.parse(raw);
      if (!program || typeof program !== 'object' || !Array.isArray(program.parts)) { program = null; programError = '형상 프로그램에 부품이 없습니다'; }
    } catch { programError = '형상 프로그램을 읽지 못했습니다'; }
  }
  const allowed = template === 'program' ? new Set((program?.params || []).map((p: any) => p?.key).filter((k: any) => typeof k === 'string')) : new Set(Object.keys(TEMPLATE_GUIDE[template]?.keys || {}));
  const params: Record<string, string | number> = {};
  if (template !== 'program') {
    for (const kv of Array.isArray(ai?.template_params) ? ai.template_params.slice(0, 40) : []) {
      const k = str(kv?.key, 32);
      if (!allowed.has(k)) continue;
      const raw = str(kv?.value, 20);
      const n = Number(raw.replace(/[^0-9.+-]/g, ''));
      params[k] = /^[A-Za-z/]+$/.test(raw) ? raw : Number.isFinite(n) && raw !== '' ? n : raw;
    }
  }
  const dims = [];
  const used = new Set();
  for (const d of Array.isArray(ai?.dims) ? ai.dims.slice(0, 8) : []) {
    const key = str(d?.key, 32);
    if (!KEY.test(key) || !allowed.has(key) || used.has(key)) continue;
    const value = Number(d?.value_mm);
    if (!(value > 0 && value < 5000)) continue;
    let idx = Number.isInteger(d?.image_index) ? d.image_index : -1;
    let a = point(d?.a), b = point(d?.b);
    if (idx < 0 || idx >= imageCount || !a || !b || (a[0] === b[0] && a[1] === b[1])) { idx = -1; a = null; b = null; }
    used.add(key);
    dims.push({ key, label: str(d?.label, 30) || key, image_index: idx, a, b, value_mm: Math.round(value * 10) / 10, basis: pick(d?.basis, BASIS, 'GUESS') });
  }
  return {
    title: str(ai?.title, 40) || '새 제품',
    summary: str(ai?.summary, 300),
    source_kind: pick(ai?.source_kind, SOURCES, imageCount ? 'PHOTO' : 'TEXT'),
    template,
    template_reason: str(ai?.template_reason, 300),
    confidence: clamp(Number(ai?.confidence) || 0, 0, 1),
    scale_basis: pick(ai?.scale_basis, BASIS, 'GUESS'),
    scale_note: str(ai?.scale_note, 300),
    params,
    program,
    program_error: programError,
    dims,
    features: strList(ai?.features, 12, 80),
    unknowns: strList(ai?.unknowns, 10, 160),
  };
}

/** 입력 정리: 사진·손그림 최대 4장(png·jpg·webp, 8MB), 문장 1,500자. 둘 다 없으면 오류 */
export function cleanQuickInput(body: any) {
  const text = str(body?.text, MAX_QUICK_TEXT);
  const uploads = (Array.isArray(body?.uploads) ? body.uploads : [])
    .filter((u: any) => /\.(png|jpe?g|webp)$/i.test(str(u?.name, 200)) && typeof u?.data === 'string' && u.data.length > 100)
    .slice(0, MAX_QUICK_IMAGES)
    .map((u: any) => ({ name: str(u.name, 120).replace(/[\\/]/g, '_'), type: str(u.type, 40) || 'image/png', data: String(u.data).replace(/^data:image\/[a-z]+;base64,/, '') }));
  const tooBig = uploads.find((u: any) => Math.floor((u.data.length * 3) / 4) > 8 * 1024 * 1024);
  if (tooBig) return { error: `${tooBig.name}: 이미지는 8MB 이하여야 합니다` };
  if (!text && !uploads.length) return { error: '사진·손그림을 올리거나 만들 제품을 적어 주세요' };
  return { value: { text, uploads } };
}

// ── 말로 고치기 (edit): 3D 에 찍은 위치 + 요청 → 치수 변경 · 형상 프로그램 수정 · 표준 부품
// 표준 부품 key 는 src/lib/cad/stdParts.js 와 같아야 한다 (검산이 비교한다)
export const STD_GUIDE: Record<string, string> = {
  screw_m2x6: 'M2x6 screw', screw_m2x8: 'M2x8 screw', screw_m2_6x8: 'M2.6x8 self-tapping screw for plastic bosses', screw_m3x6: 'M3x6 screw', screw_m3x8: 'M3x8 screw', screw_m3x10: 'M3x10 screw', screw_m3x12: 'M3x12 screw',
  insert_m3: 'M3 heat-set insert OD4.6 x 5.7', nut_m3: 'M3 hex nut 5.5AF x 2.4', nut_m2: 'M2 hex nut 4AF x 1.6',
  magnet_d6x3: 'neodymium magnet D6x3', magnet_d10x2: 'neodymium magnet D10x2', bearing_608: 'ball bearing 608 D22x7 bore 8', bearing_625: 'ball bearing 625 D16x5 bore 5',
  usb_c: 'USB-C receptacle 8.94x3.26 depth 7.3 (origin at the opening)', tact_6x6: 'tact switch 6x6 h5', tact_12x12: 'tact switch 12x12 h7.3', led_5mm: 'LED 5mm', led_3mm: 'LED 3mm',
  coin_cr2032: 'coin cell CR2032 D20x3.2', cell_18650: '18650 cell D18.6x65', cell_21700: '21700 cell D21x70', lipo_503040: 'LiPo 503040 5x30x40', lipo_103450: 'LiPo 103450 10x34x50',
  vib_motor_10x3: 'coin vibration motor D10x3', speaker_28: 'speaker D28x5',
};
const STD_DIRS = ['-z', 'z', '-x', 'x', '-y', 'y'];
export const MAX_EDIT_TEXT = 800;

export const EDIT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    kind: { type: 'string', enum: ['params', 'program', 'none'] },
    params: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, value: { type: 'string' } } } },
    program_json: { type: 'string' },
    std_changed: { type: 'boolean' },
    std_parts: { type: 'array', items: { type: 'object', properties: { std: { type: 'string', enum: Object.keys(STD_GUIDE) }, name: { type: 'string' }, at: { type: 'array', items: { type: 'array', items: num } }, dir: { type: 'string', enum: STD_DIRS } } } },
    notes: { type: 'array', items: { type: 'string' } },
    question: { type: 'string' },
  },
};

export function editPrompt({ md, instruction, pin, parts, hasImage }: any) {
  const isProgram = md.template === 'program';
  const guide = isProgram ? PROGRAM_GUIDE : `Template "${md.template}" (${TEMPLATE_GUIDE[md.template]?.label || ''}). Allowed keys: ${Object.entries(TEMPLATE_GUIDE[md.template]?.keys || {}).map(([k, d]) => `${k} (${d})`).join('; ')}`;
  return `You edit a first CAD draft of an injection-molded product during a client meeting. Units mm, Z up, front = -Y, the product sits on z = 0.
Current design:
${isProgram ? `program_json = ${JSON.stringify(md.program).slice(0, 30000)}` : `template = ${md.template}`}
params = ${JSON.stringify(md.params || {})}
standard parts placed = ${JSON.stringify(md.std || [])}
Parts in the 3D view (id, name, bounding box [x0,y0,z0,x1,y1,z1]): ${JSON.stringify(parts || []).slice(0, 4000)}
${pin ? `The user pointed at part "${pin.part_name}" (${pin.part_id}) at point ${JSON.stringify(pin.point)} with outward surface normal ${JSON.stringify(pin.normal)}. "here" means this point.` : 'The user did not point at a location.'}
${hasImage ? 'The attached image is the current 3D view (the pin, if any, is the blue marker).' : ''}
Request (Korean): """${instruction}"""

How to answer:
${guide}
- For a template, change only the allowed keys: kind "params" and params [{key, value}] with the new values as strings. If the request cannot be done with these keys, kind "none" and explain in notes.
- For a program, return the whole updated program in program_json (kind "program"). Keep ids, names and everything not asked for unchanged; add new params when a new size should stay adjustable; put openings in "cuts".
- Standard parts (screws, inserts, nuts, magnets, bearings, USB-C, switches, LEDs, cells): when the request adds, moves or removes one, set std_changed true and return the FULL list in std_parts. Each entry: std key, Korean name, at = list of [x,y,z] points where the part touches the surface, dir = insertion direction (the part body extends along dir from the point; a screw driven down from the top uses "-z"; on a pointed surface use the opposite of the normal). Catalog:
${Object.entries(STD_GUIDE).map(([k, d]) => `${k}: ${d}`).join('\n')}
- summary: Korean, one or two sentences on what changed with the numbers (예: "버튼 구멍 지름 9 → 12 mm, 위치는 그대로").
- notes: Korean, side effects or checks (예: 살두께가 얇아짐, 금형 슬라이드 필요). question: Korean, only if the request is ambiguous and you made no change (kind "none").`;
}

const KEYRE = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/;
/** AI 수정 결과 정리 (형상 프로그램 도형 검사는 화면의 cleanProgram 이 한다) */
export function cleanEdit(ai: any, md: any) {
  const kind = ['params', 'program', 'none'].includes(ai?.kind) ? ai.kind : 'none';
  const out: any = { kind, summary: str(ai?.summary, 300), notes: strList(ai?.notes, 6, 200), question: str(ai?.question, 300), params: null, program: null, std: null, error: '' };
  if (kind === 'params') {
    if (md.template === 'program') { out.kind = 'none'; out.error = '형상 프로그램 설계는 치수만 바꾸는 대신 프로그램을 고쳐야 합니다'; }
    const allowed = new Set(Object.keys(TEMPLATE_GUIDE[md.template]?.keys || {}));
    const p: Record<string, string | number> = {};
    for (const kv of Array.isArray(ai?.params) ? ai.params.slice(0, 30) : []) {
      const k = str(kv?.key, 32);
      if (!allowed.has(k)) continue;
      const raw = str(kv?.value, 20);
      const n = Number(raw.replace(/[^0-9.+-]/g, ''));
      p[k] = /^[A-Za-z/]+$/.test(raw) ? raw : Number.isFinite(n) && raw !== '' ? n : raw;
    }
    out.params = p;
  }
  if (kind === 'program') {
    try {
      const prog = JSON.parse(str(ai?.program_json, 60000));
      if (!prog || !Array.isArray(prog.parts)) throw new Error('x');
      out.program = prog;
    } catch { out.kind = 'none'; out.error = 'AI 가 고친 형상 프로그램을 읽지 못했습니다'; }
  }
  if (ai?.std_changed) {
    out.std = (Array.isArray(ai?.std_parts) ? ai.std_parts : []).slice(0, 20)
      .filter((s: any) => STD_GUIDE[s?.std])
      .map((s: any, i: number) => ({ id: `std_${i + 1}`, std: s.std, name: str(s.name, 40), dir: STD_DIRS.includes(s.dir) ? s.dir : '-z',
        at: (Array.isArray(s.at) ? s.at : []).filter((p: any) => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every((x: any) => Number.isFinite(Number(x)) && Math.abs(Number(x)) < 5000)).slice(0, 24).map((p: any) => p.slice(0, 3).map((x: any) => Math.round(Number(x) * 10) / 10)) }))
      .filter((s: any) => s.at.length);
  }
  if (out.kind === 'none' && !out.std && !out.error && !out.question) out.error = '바꿀 내용을 찾지 못했습니다. 위치를 찍고 더 구체적으로 적어 주세요';
  return out;
}

/** 수정 요청 입력 정리 */
export function cleanEditInput(body: any) {
  const instruction = str(body?.instruction, MAX_EDIT_TEXT);
  if (!instruction) return { error: '무엇을 고칠지 적거나 말해 주세요' };
  const md = body?.mold_design && typeof body.mold_design === 'object' ? body.mold_design : null;
  if (!md || !QUICK_TEMPLATES.includes(md.template)) return { error: '고칠 설계가 없습니다' };
  if (md.template === 'program' && (!md.program || JSON.stringify(md.program).length > 60000)) return { error: '형상 프로그램이 비었거나 너무 큽니다' };
  const params = Object.fromEntries(Object.entries(md.params && typeof md.params === 'object' ? md.params : {}).slice(0, 60).filter(([k, v]) => KEYRE.test(k) && (typeof v === 'number' || typeof v === 'string')));
  const p = body?.pin;
  const vec = (v: any) => (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((x: any) => Number.isFinite(Number(x))) ? v.slice(0, 3).map((x: any) => Math.round(Number(x) * 100) / 100) : null);
  const pin = p && vec(p.point) ? { part_id: str(p.part_id, 40), part_name: str(p.part_name, 40), point: vec(p.point), normal: vec(p.normal) || [0, 0, 1] } : null;
  const parts = (Array.isArray(body?.parts) ? body.parts : []).slice(0, 40).map((q: any) => ({ id: str(q?.id, 40), name: str(q?.name, 40), bbox: Array.isArray(q?.bbox) ? q.bbox.slice(0, 6).map((x: any) => Math.round(Number(x) * 10) / 10) : null }));
  const image = typeof body?.view_image === 'string' ? body.view_image.replace(/^data:image\/[a-z]+;base64,/, '') : '';
  if (image && Math.floor((image.length * 3) / 4) > 4 * 1024 * 1024) return { error: '3D 화면 이미지가 너무 큽니다' };
  return { value: { instruction, md: { template: md.template, params, program: md.template === 'program' ? md.program : null, std: Array.isArray(md.std) ? md.std.slice(0, 20) : [] }, pin, parts, image } };
}

// ── 공장 DFM 회신 반영: 금형 업체·공장이 보낸 수정 요청(PDF·사진·위챗 문장) → 항목별 정리 → (화면) 말로 고치기 적용 → 중국어 회신서
export const DFM_CATS = ['DRAFT', 'UNDERCUT', 'THICKNESS', 'RIB_BOSS', 'GATE', 'PARTING', 'EJECT', 'TOLERANCE', 'SURFACE', 'ASSEMBLY', 'MATERIAL', 'COST', 'OTHER'];
export const DFM_SEV = ['HIGH', 'MEDIUM', 'LOW'];
export const MAX_DFM_FILES = 5;
export const MAX_DFM_TEXT = 4000;
const DFM_FILE = /\.(pdf|png|jpe?g|webp)$/i;

export const DFM_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    factory: { type: 'string' },
    items: { type: 'array', items: { type: 'object', properties: {
      original: { type: 'string' }, title: { type: 'string' }, category: { type: 'string', enum: DFM_CATS }, severity: { type: 'string', enum: DFM_SEV },
      part_id: { type: 'string' }, location: { type: 'string' }, point: { type: 'array', items: num },
      proposal: { type: 'string' }, proposal_zh: { type: 'string' }, instruction: { type: 'string' },
      auto: { type: 'boolean' }, decision_needed: { type: 'string' },
    } } },
  },
};

export function dfmPrompt({ md, parts, text, fileCount }: any) {
  return `A mold maker / factory in China reviewed our injection-molded product design (DFM review) and sent change requests. ${fileCount ? `${fileCount} file(s) are attached (PDF reports, marked-up screenshots or photos).` : ''}
${text ? `Messages from the factory (often Chinese, e.g. WeChat):\n"""${text}"""` : ''}
Our current design: ${md.template === 'program' ? `shape program ${JSON.stringify(md.program).slice(0, 12000)}` : `template ${md.template}`}; params ${JSON.stringify(md.params || {})}.
Parts (id, name, bounding box [x0,y0,z0,x1,y1,z1], mm, Z up, front = -Y): ${JSON.stringify(parts || []).slice(0, 4000)}

List every separate request as one item:
- original: the factory's own words (keep the original language, shortened if long).
- title: short Korean title. category and severity (HIGH = blocks tooling or causes defects, MEDIUM = quality/cost risk, LOW = suggestion).
- part_id: the matching part id from the list ("" if unclear); location: Korean description of where; point: [x,y,z] on that part if you can tell, else [].
- proposal: Korean, the concrete design change you recommend with numbers (예: "보스 뿌리 살두께 2.4 → 1.6 mm, 주변 리브 0.6t 추가"). proposal_zh: the same in Chinese, written for the factory.
- instruction: a Korean request for our CAD edit assistant that makes exactly this change (예: "위 케이스 오른쪽 아래 보스 둘레 살두께를 1.6 으로 줄여 줘"). Empty if it is not a geometry change.
- auto: true only if the change can be made by editing the CAD model (dimensions, draft, holes, ribs, wall). false for cost, schedule, material grade, surface texture, process or tool questions.
- decision_needed: Korean, what our side must decide if auto is false or there is a trade-off (예: "슬라이드 추가로 금형비 증가 vs 형상 변경").
summary: Korean, 2-3 sentences. factory: the company or person name if shown.
Do not invent requests that are not in the material.`;
}

/** 공장 DFM 결과 정리 */
export function cleanDfm(ai: any, partIds: string[]) {
  const ids = new Set(partIds);
  const items = (Array.isArray(ai?.items) ? ai.items : []).slice(0, 40).map((it: any, i: number) => {
    const p = Array.isArray(it?.point) && it.point.length >= 3 && it.point.slice(0, 3).every((x: any) => Number.isFinite(Number(x)) && Math.abs(Number(x)) < 5000) ? it.point.slice(0, 3).map((x: any) => Math.round(Number(x) * 100) / 100) : null;
    const partId = ids.has(str(it?.part_id, 60)) ? str(it.part_id, 60) : '';
    return {
      no: i + 1, original: str(it?.original, 600), title: str(it?.title, 80) || `요청 ${i + 1}`, category: pick(it?.category, DFM_CATS, 'OTHER'), severity: pick(it?.severity, DFM_SEV, 'MEDIUM'),
      part_id: partId, location: str(it?.location, 160), point: partId ? p : null,
      proposal: str(it?.proposal, 600), proposal_zh: str(it?.proposal_zh, 600), instruction: str(it?.instruction, MAX_EDIT_TEXT),
      auto: !!it?.auto && !!str(it?.instruction, 10), decision_needed: str(it?.decision_needed, 300),
    };
  }).filter((it: any) => it.original || it.proposal);
  return { summary: str(ai?.summary, 600), factory: str(ai?.factory, 80), items };
}

/** 공장 회신 입력 정리: 파일(pdf·png·jpg·webp, 최대 5개·각 8MB)과 문장 */
export function cleanDfmInput(body: any) {
  const text = str(body?.text, MAX_DFM_TEXT);
  const files = (Array.isArray(body?.uploads) ? body.uploads : [])
    .filter((u: any) => DFM_FILE.test(str(u?.name, 200)) && typeof u?.data === 'string' && u.data.length > 100)
    .slice(0, MAX_DFM_FILES)
    .map((u: any) => ({ name: str(u.name, 120).replace(/[\\/]/g, '_'), type: str(u.type, 60) || (/\.pdf$/i.test(u.name) ? 'application/pdf' : 'image/png'), data: String(u.data).replace(/^data:[^;]+;base64,/, '') }));
  const big = files.find((u: any) => Math.floor((u.data.length * 3) / 4) > 8 * 1024 * 1024);
  if (big) return { error: `${big.name}: 파일은 8MB 이하여야 합니다` };
  if (!text && !files.length) return { error: '공장이 보낸 파일을 올리거나 메시지를 붙여 넣어 주세요' };
  const md = body?.mold_design && typeof body.mold_design === 'object' ? body.mold_design : null;
  if (!md || !QUICK_TEMPLATES.includes(md.template)) return { error: '설계가 없습니다' };
  const parts = (Array.isArray(body?.parts) ? body.parts : []).slice(0, 40).map((q: any) => ({ id: str(q?.id, 60), name: str(q?.name, 40), bbox: Array.isArray(q?.bbox) ? q.bbox.slice(0, 6).map((x: any) => Math.round(Number(x) * 10) / 10) : null })).filter((q: any) => q.id);
  return { value: { text, files, md: { template: md.template, params: md.params || {}, program: md.template === 'program' ? md.program : null }, parts } };
}

// 회신서: 항목별 결정(반영·보류·반영 안 함)과 우리 메모 → 중국어 회신 문장
export const REPLY_SCHEMA = {
  type: 'object',
  properties: { intro_zh: { type: 'string' }, items: { type: 'array', items: { type: 'object', properties: { no: { type: 'integer' }, reply_zh: { type: 'string' } } } }, closing_zh: { type: 'string' } },
};
export function replyPrompt({ title, items }: any) {
  return `Write a polite, concise reply in Simplified Chinese from our product development team (AEGIS) to the mold maker about their DFM review of "${title}".
For each item write reply_zh: what we decided and why, with the numbers. Decisions: APPLIED = we changed the design as described (mention the change and the new design version), HOLD = we will decide later (say what we are checking), REJECTED = we keep the design (give our reason from the note).
Items: ${JSON.stringify(items).slice(0, 12000)}
intro_zh: one sentence thanking them and saying the updated STEP/drawings are attached when anything was applied. closing_zh: ask them to confirm and send the updated mold quotation/schedule if affected.`;
}
export function cleanReply(ai: any, nos: number[]) {
  const ok = new Set(nos);
  const items = (Array.isArray(ai?.items) ? ai.items : []).filter((x: any) => ok.has(Number(x?.no))).map((x: any) => ({ no: Number(x.no), reply_zh: str(x?.reply_zh, 800) })).filter((x: any) => x.reply_zh);
  return { intro_zh: str(ai?.intro_zh, 400), items, closing_zh: str(ai?.closing_zh, 400) };
}
export function cleanReplyInput(body: any) {
  const title = str(body?.title, 80) || '제품';
  const items = (Array.isArray(body?.items) ? body.items : []).slice(0, 40).map((x: any) => ({
    no: Number(x?.no) || 0, title: str(x?.title, 80), original: str(x?.original, 400), decision: pick(x?.decision, ['APPLIED', 'HOLD', 'REJECTED'], 'HOLD'),
    change: str(x?.change, 400), version: str(x?.version, 10), note: str(x?.note, 400),
  })).filter((x: any) => x.no > 0);
  if (!items.length) return { error: '회신할 항목이 없습니다' };
  return { value: { title, items } };
}

// ── 이미 있는 시제품에 새 설계 붙이기 ─────────────────────────────
// 앞 설계는 지우지 않는다: 통째로 mold_design_old 에 쌓고, 수정 기록(history)에도 한 버전으로 남겨 '되돌리기'로 꺼낼 수 있게 한다.
const OLD_MAX_BYTES = 1_500_000;
const snapOf = (md: any) => ({ template: md.template, params: md.params || {}, program: md.template === 'program' ? md.program || null : null, std: Array.isArray(md.std) ? md.std : [] });
export function attachDesign(dev: any, md: any, { by = '', at = new Date().toISOString() } = {}) {
  const prev = dev?.mold_design?.template ? dev.mold_design : null;
  if (!prev) return { ...(dev || {}), mold_design: md, updated_at: at, updated_by_name: by };
  const { history: prevHistory = [], ...rest } = prev;
  const before = Array.isArray(prevHistory) ? prevHistory : [];
  let n = Math.max(-1, ...before.map((h: any) => Number(h?.n) || 0));
  const next = (h: any) => ({ ...h, n: ++n });
  const mine = Array.isArray(md.history) && md.history.length ? md.history : [{ at, by, request: md.three_view?.title ? `3면도 ‘${md.three_view.title}’ 에서 넘긴 설계` : '도면·3D 만들기에서 붙인 설계', summary: '', ...snapOf(md) }];
  const merged = [...before, next({ at, by, request: '새 설계를 붙이기 전', summary: '', ...snapOf(prev) }), ...mine.map(next)];
  const old = [...(Array.isArray(dev.mold_design_old) ? dev.mold_design_old : []), { ...rest, history: before, replaced_at: at, replaced_by: by }];
  if (JSON.stringify(old).length > OLD_MAX_BYTES) throw Object.assign(new Error('이 시제품에 쌓인 앞 설계가 너무 많아 더 붙일 수 없습니다. 새 시제품으로 저장해 주세요.'), { status: 400 });
  const dfm = [...(Array.isArray(prev.dfm) ? prev.dfm : []), ...(Array.isArray(md.dfm) ? md.dfm : [])].slice(-10);
  return { ...dev, mold_design: { ...md, history: merged.slice(-20), ...(dfm.length ? { dfm } : {}) }, mold_design_old: old, updated_at: at, updated_by_name: by };
}
