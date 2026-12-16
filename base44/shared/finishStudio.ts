// 사출품 후처리 스튜디오 (서버 공용): 말로 한 지시 → 부품별 후처리 변경(ops)
// 앱 쪽 목록(src/lib/finish/finishes.js)과 열쇠가 같아야 한다 (scripts/check-finish-studio.mjs 가 확인)

export const FINISH_KEYS = [
  'raw_gloss', 'raw_matte', 'texture_fine', 'texture_coarse', 'leather',
  'paint_gloss', 'paint_matte', 'soft_touch', 'metallic', 'pearl',
  'vm_chrome', 'vm_color', 'plating_chrome', 'plating_satin', 'hairline',
  'transparent', 'translucent', 'smoke', 'imd', 'silicone',
];
export const MARK_KINDS = ['silk', 'pad', 'laser', 'hotstamp'];
export const FACES = ['front', 'back', 'top', 'bottom', 'left', 'right'];

// AI 가 고를 때 보는 설명 (이름 · 언제 쓰나 · 제약)
const GUIDE: Record<string, string> = {
  raw_gloss: '무도장 고광택 사출 (금형 경면 연마). 도장비 없음, 흠집·웰드라인이 잘 보임',
  raw_matte: '무도장 무광 사출 (금형 미세 샌딩). 가장 싸고 흠집이 덜 보임',
  texture_fine: '부식(시보) 미세 무늬 MT-11010 급. 손자국·흠집 감춤, 빼기 기울기 1° 이상 필요',
  texture_coarse: '부식(시보) 거친 무늬 MT-11030 급. 그립감, 빼기 기울기 2~3° 필요',
  leather: '가죽 무늬 부식. 고급 그립, 빼기 기울기 3° 이상',
  paint_gloss: '유광 도장 + UV 코팅. 피아노 광택, 흠집 강함',
  paint_matte: '무광 도장. 차분한 고급감, 지문 적음',
  soft_touch: '소프트필(러버) 도장. 만지면 고무처럼 부드러움, 화장품·피부 접촉 시 내화학 확인',
  metallic: '메탈릭 도장 (알루미늄 입자). 금속 느낌, 도금보다 쌈',
  pearl: '펄 도장 (진주 광택, 보는 각도에 따라 색이 살짝 바뀜)',
  vm_chrome: '진공증착 크롬 느낌 + 탑코트. 거울 광택, 도금보다 싸고 수지 제약 적음, 내마모는 도금보다 약함',
  vm_color: '컬러 진공증착 (골드·로즈골드·건메탈 등 색 금속). color 에 금속 색을 준다',
  plating_chrome: '전기 크롬 도금. 가장 단단한 거울 금속. ABS·PC/ABS 도금 등급만 가능, 투명·PP·PC 단독 불가',
  plating_satin: '새틴(무광) 도금. 은은한 금속, ABS·PC/ABS 도금 등급만',
  hairline: '헤어라인 금속 무늬 (증착·IMD 필름). 가전 같은 결 무늬',
  transparent: '투명 사출 (PC·PMMA). 도장 없음, 내부가 보임. 사출 흐름자국·기포 관리 필요',
  translucent: '반투명(유백) 사출. 빛 확산 — LED 창·라이트 가이드',
  smoke: '스모크(어두운 투명) 사출. 꺼지면 검게, 켜지면 빛이 비침',
  imd: 'IMD/IML 필름 인서트 (그래픽·색 일체). 금형 추가비, 수량 많을 때',
  silicone: '실리콘(LSR) 재질 무광. 피부 접촉부·패드. 도장·도금 불가, 실크인쇄는 전용 잉크',
};
const MARK_GUIDE: Record<string, string> = {
  silk: '실크인쇄 (평면·완만한 곡면, 로고·글자)',
  pad: '패드인쇄 (곡면·작은 글자)',
  laser: '레이저 각인 (도장 위 각인하면 바탕색이 드러남, 영구)',
  hotstamp: '핫스탬핑 박 (금·은 박 로고)',
};
const FACE_KO: Record<string, string> = { front: '앞', back: '뒤', top: '위', bottom: '아래', left: '왼쪽', right: '오른쪽' };

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const hex = (v: unknown) => {
  const s = str(v, 9).toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(s)) return s;
  if (/^[0-9A-F]{6}$/.test(s)) return `#${s}`;
  if (/^#[0-9A-F]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return '';
};

const MARK = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: MARK_KINDS },
    text: { type: 'string' },
    face: { type: 'string', enum: FACES },
    color: { type: 'string', description: '#RRGGBB' },
    size_mm: { type: 'number', description: '글자 높이 mm' },
    offset_mm: { type: 'array', items: { type: 'number' }, description: '면 가운데에서 [오른쪽, 위] mm' },
  },
  required: ['kind', 'text', 'face'],
};

export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    understanding: { type: 'string', description: '지시를 어떻게 이해했는지 한 문장' },
    ops: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          parts: { type: 'array', items: { type: 'integer' }, description: '바꿀 부품 번호들' },
          finish: { type: 'string', enum: FINISH_KEYS },
          color: { type: 'string', description: '#RRGGBB (바꿀 때만)' },
          gloss: { type: 'number', description: '광택 0(무광)~100(거울), 바꿀 때만' },
          marks_add: { type: 'array', items: MARK },
          marks_clear: { type: 'boolean', description: '기존 인쇄·각인을 지울 때 true' },
          rename: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['parts'],
      },
    },
    process: {
      type: 'array',
      description: '공장에 넘길 공정 순서',
      items: { type: 'object', properties: { step: { type: 'string' }, parts: { type: 'array', items: { type: 'integer' } }, note: { type: 'string' } }, required: ['step'] },
    },
    warnings: { type: 'array', items: { type: 'string' }, description: '소재·금형·비용·내구 주의' },
    questions: { type: 'array', items: { type: 'string' }, description: '지시가 모호해 확인이 필요한 것' },
  },
  required: ['understanding', 'ops'],
};

export type PartInfo = { i: number; name: string; size: number[]; vol: number; where: string; finish: string; color: string; marks: number };

export function cleanPartInfo(list: unknown): PartInfo[] {
  return (Array.isArray(list) ? list : []).slice(0, 300).map((p: any, k) => ({
    i: Number.isInteger(p?.i) ? p.i : k,
    name: str(p?.name, 60) || `부품 ${k + 1}`,
    size: (Array.isArray(p?.size) ? p.size : []).slice(0, 3).map((v: unknown) => Math.round((num(v) || 0) * 10) / 10),
    vol: Math.round(num(p?.vol) || 0),
    where: str(p?.where, 80),
    finish: FINISH_KEYS.includes(p?.finish) ? p.finish : '',
    color: hex(p?.color),
    marks: Math.max(0, Math.min(50, Math.round(num(p?.marks) || 0))),
  }));
}

export function planPrompt(text: string, parts: PartInfo[], selected: number[], recent: string[] = []) {
  const plist = parts.map((p) => `  ${p.i}. ${p.name} — 크기 ${p.size.join('×')} mm, 부피 ${p.vol} mm³, 위치: ${p.where || '알 수 없음'}, 지금: ${p.finish || '미지정'} ${p.color}${p.marks ? `, 인쇄·각인 ${p.marks}개` : ''}`).join('\n');
  const flist = FINISH_KEYS.map((k) => `  - ${k}: ${GUIDE[k]}`).join('\n');
  const mlist = MARK_KINDS.map((k) => `  - ${k}: ${MARK_GUIDE[k]}`).join('\n');
  const sel = selected.length ? `사용자가 화면에서 고른 부품: ${selected.join(', ')} ("이거·이 부품·선택한 것"은 이 부품들)` : '화면에서 고른 부품 없음';
  return [
    '너는 사출 제품 CMF(색·소재·마감) 디자이너이자 후처리 공정 엔지니어다.',
    '사용자가 3D 도면의 부품들에 후처리·색·광택·인쇄를 어떻게 바꾸고 싶은지 말한다. 이를 부품별 변경(ops)으로 바꿔라. 3D 화면에 바로 적용된다.',
    '',
    `부품 목록 (번호. 이름 — 크기, 부피, 조립체 안 위치, 지금 후처리):\n${plist}`,
    sel,
    recent.length ? `앞서 한 지시 (참고):\n${recent.map((r) => `  - ${r}`).join('\n')}` : '',
    '',
    `후처리 열쇠 (finish):\n${flist}`,
    `인쇄·각인 (marks_add.kind):\n${mlist}`,
    `면 (face): ${FACES.map((f) => `${f}=${FACE_KO[f]}`).join(', ')} — 부품 자기 기준이 아니라 조립체 기준 방향`,
    '',
    '규칙:',
    '- 부품은 이름·크기·위치·부피로 찾는다. "손잡이 뒤 케이스"처럼 말하면 위치가 뒤인 큰 외장 부품. 같은 모양 부품이 여럿이면 모두 넣는다. 애매하면 가장 그럴듯한 부품을 고르고 questions 에 확인 질문을 남긴다.',
    '- 지시에 없는 부품은 건드리지 않는다. 바꾸지 않는 항목(finish·color·gloss)은 비워 둔다.',
    '- 색 이름은 실제 제품 색으로 #RRGGBB 를 고른다 (예: 무광 검정 #1C1C1E, 화이트 #F4F4F2, 로즈골드 #C9A08A, 샴페인골드 #D8C3A0, 건메탈 #4A4D52, 크롬 #E8EAED).',
    '- gloss 는 사용자가 광택 정도를 말했을 때만 (무광 10, 반광 45, 유광 85, 거울 98). finish 를 바꾸면 그 후처리의 기본 광택을 쓰므로 보통 비운다.',
    '- 도금(plating_*)은 ABS·PC/ABS 도금 등급만 된다. 투명·실리콘 부품에 도장·도금을 요청하면 warnings 에 쓰고 가장 가까운 대안(진공증착·IMD 등)을 고른다.',
    '- 부식·가죽 무늬는 빼기 기울기, 도금은 날카로운 모서리·두께 편차, 투명은 흐름자국을 warnings 에 짧게 적는다 (해당될 때만).',
    '- process 에는 공장에 넘길 실제 순서 (예: 사출 → 도장(무광 검정) → 레이저 각인 → UV 코팅) 를 부품별로 짧게.',
    '- 모든 글은 한국어, 짧게.',
    '',
    `사용자 지시: ${text}`,
  ].filter((l) => l !== '').join('\n');
}

export type Mark = { kind: string; text: string; face: string; color: string; size_mm: number; offset_mm: [number, number] };
export type Op = { parts: number[]; finish?: string; color?: string; gloss?: number; marks_add?: Mark[]; marks_clear?: boolean; rename?: string; reason?: string };

export function cleanMark(m: any): Mark | null {
  if (!MARK_KINDS.includes(m?.kind)) return null;
  const text = str(m?.text, 40);
  if (!text) return null;
  const off = Array.isArray(m?.offset_mm) ? m.offset_mm : [];
  return {
    kind: m.kind,
    text,
    face: FACES.includes(m?.face) ? m.face : 'front',
    color: hex(m?.color) || (m.kind === 'hotstamp' ? '#D4AF37' : m.kind === 'laser' ? '#8A8D91' : '#FFFFFF'),
    size_mm: clamp(num(m?.size_mm) || 5, 1, 60),
    offset_mm: [clamp(num(off[0]) || 0, -200, 200), clamp(num(off[1]) || 0, -200, 200)],
  };
}

export function cleanPlan(raw: any, nParts: number) {
  const ints = (a: unknown) => [...new Set((Array.isArray(a) ? a : []).map((v) => num(v)).filter((v): v is number => v != null && Number.isInteger(v) && v >= 0 && v < nParts))];
  const ops: Op[] = [];
  for (const o of (Array.isArray(raw?.ops) ? raw.ops : []).slice(0, 60)) {
    const parts = ints(o?.parts);
    if (!parts.length) continue;
    const op: Op = { parts };
    if (FINISH_KEYS.includes(o?.finish)) op.finish = o.finish;
    if (hex(o?.color)) op.color = hex(o.color);
    if (num(o?.gloss) != null) op.gloss = clamp(Math.round(num(o.gloss) as number), 0, 100);
    const marks = (Array.isArray(o?.marks_add) ? o.marks_add : []).slice(0, 10).map(cleanMark).filter(Boolean) as Mark[];
    if (marks.length) op.marks_add = marks;
    if (o?.marks_clear === true) op.marks_clear = true;
    if (str(o?.rename, 40)) op.rename = str(o.rename, 40);
    if (str(o?.reason, 200)) op.reason = str(o.reason, 200);
    if (Object.keys(op).length > 1 + (op.reason ? 1 : 0)) ops.push(op);
  }
  const strs = (a: unknown, n: number, k: number) => (Array.isArray(a) ? a : []).map((s) => str(s, n)).filter(Boolean).slice(0, k);
  const process = (Array.isArray(raw?.process) ? raw.process : []).slice(0, 20)
    .map((p: any) => ({ step: str(p?.step, 160), parts: ints(p?.parts), note: str(p?.note, 200) }))
    .filter((p: any) => p.step);
  return { understanding: str(raw?.understanding, 300), ops, process, warnings: strs(raw?.warnings, 200, 10), questions: strs(raw?.questions, 200, 5) };
}
