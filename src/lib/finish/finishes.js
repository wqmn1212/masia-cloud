// 사출품 후처리 목록 (색·소재·마감): 이름 · 공정 묶음 · 3D 재질 값 · 비용 정도 · 주의
// 서버(base44/shared/finishStudio.ts)의 FINISH_KEYS 와 열쇠가 같아야 한다.
//
// mat: 3D 재질 (MeshPhysicalMaterial 값). gloss(0~100)는 roughness 로 바뀐다: roughness = 1 - gloss/100 (최소 0.02)
// grain: 표면 무늬 (fine·coarse·leather·hairline) — 상자 투영 UV 로 요철을 입힌다
// cost: 1(무도장)~5(도금·IMD) 상대 비용, days: 사출 뒤 더 걸리는 날짜(대략)

export const FINISH_GROUPS = [
  ['mold', '사출 그대로'],
  ['paint', '도장'],
  ['metal', '금속 느낌 (증착·도금)'],
  ['clear', '투명·반투명'],
  ['other', '기타'],
];

export const FINISHES = {
  raw_gloss: { label: '무도장 고광택', group: 'mold', gloss: 88, color: '#F4F4F2', cost: 1, days: 0, mat: { clearcoat: 0.3, clearcoatRoughness: 0.1 }, note: '금형 경면 연마. 흠집·웰드라인이 잘 보입니다' },
  raw_matte: { label: '무도장 무광', group: 'mold', gloss: 30, color: '#F4F4F2', cost: 1, days: 0, mat: {}, note: '금형 미세 샌딩. 가장 싸고 흠집이 덜 보입니다' },
  texture_fine: { label: '부식 미세 무늬', group: 'mold', gloss: 22, color: '#2B2B2D', cost: 1, days: 0, grain: 'fine', mat: {}, note: '시보 MT-11010 급. 빼기 기울기 1° 이상' },
  texture_coarse: { label: '부식 거친 무늬', group: 'mold', gloss: 15, color: '#2B2B2D', cost: 1, days: 0, grain: 'coarse', mat: {}, note: '시보 MT-11030 급. 빼기 기울기 2~3°' },
  leather: { label: '가죽 무늬 부식', group: 'mold', gloss: 18, color: '#3A2F2A', cost: 1, days: 0, grain: 'leather', mat: {}, note: '그립감. 빼기 기울기 3° 이상' },
  paint_gloss: { label: '유광 도장 + UV', group: 'paint', gloss: 94, color: '#F6F6F4', cost: 3, days: 3, mat: { clearcoat: 1, clearcoatRoughness: 0.04 }, note: '피아노 광택. 도장 → UV 코팅' },
  paint_matte: { label: '무광 도장', group: 'paint', gloss: 14, color: '#1C1C1E', cost: 2, days: 2, mat: {}, note: '지문이 적고 차분합니다' },
  soft_touch: { label: '소프트필(러버) 도장', group: 'paint', gloss: 6, color: '#2A2A2C', cost: 3, days: 3, mat: { sheen: 0.6, sheenRoughness: 0.8 }, note: '고무처럼 부드러운 촉감. 화장품 닿으면 내화학 시험' },
  metallic: { label: '메탈릭 도장', group: 'paint', gloss: 62, color: '#A8ADB4', cost: 3, days: 3, grain: 'flake', mat: { metalness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.1 }, note: '알루미늄 입자. 도금보다 쌉니다' },
  pearl: { label: '펄 도장', group: 'paint', gloss: 80, color: '#F3EEE8', cost: 3, days: 3, mat: { iridescence: 0.7, iridescenceIOR: 1.4, clearcoat: 1, clearcoatRoughness: 0.06 }, note: '보는 각도에 따라 은은한 무지개 빛' },
  vm_chrome: { label: '진공증착 (크롬 느낌)', group: 'metal', gloss: 97, color: '#E8EAED', cost: 4, days: 4, mat: { metalness: 1 }, note: '거울 광택. 도금보다 싸고 수지 제약이 적지만 내마모는 약합니다' },
  vm_color: { label: '컬러 진공증착', group: 'metal', gloss: 90, color: '#C9A08A', cost: 4, days: 4, mat: { metalness: 1 }, note: '골드·로즈골드·건메탈 같은 색 금속' },
  plating_chrome: { label: '전기 크롬 도금', group: 'metal', gloss: 99, color: '#ECEEF1', cost: 5, days: 5, mat: { metalness: 1 }, note: 'ABS·PC/ABS 도금 등급만 됩니다. 투명·PP 불가' },
  plating_satin: { label: '새틴(무광) 도금', group: 'metal', gloss: 55, color: '#D9DCE0', cost: 5, days: 5, mat: { metalness: 1 }, note: '은은한 금속. ABS·PC/ABS 도금 등급만' },
  hairline: { label: '헤어라인 금속', group: 'metal', gloss: 70, color: '#C4C8CE', cost: 4, days: 4, grain: 'hairline', mat: { metalness: 1 }, note: '증착·IMD 필름으로 결 무늬' },
  transparent: { label: '투명 사출', group: 'clear', gloss: 96, color: '#F2F6FA', cost: 2, days: 0, mat: { transmission: 0.95, thickness: 2, ior: 1.49 }, note: 'PC·PMMA. 흐름자국·기포 관리' },
  translucent: { label: '반투명(유백)', group: 'clear', gloss: 55, color: '#F7F7F5', cost: 2, days: 0, mat: { transmission: 0.6, thickness: 3, ior: 1.49 }, note: '빛 확산 — LED 창·라이트 가이드' },
  smoke: { label: '스모크 투명', group: 'clear', gloss: 94, color: '#3A3D42', cost: 2, days: 0, mat: { transmission: 0.8, thickness: 2, ior: 1.58 }, note: '꺼지면 검게, 켜지면 빛이 비칩니다' },
  imd: { label: 'IMD/IML 필름', group: 'other', gloss: 90, color: '#FFFFFF', cost: 5, days: 2, mat: { clearcoat: 1, clearcoatRoughness: 0.05 }, note: '그래픽·색 일체 성형. 금형 추가비, 대량에 유리' },
  silicone: { label: '실리콘 (LSR)', group: 'other', gloss: 20, color: '#EDEDEA', cost: 2, days: 0, mat: { sheen: 0.4, sheenRoughness: 0.6 }, note: '피부 접촉부. 도장·도금 불가' },
};
export const FINISH_KEYS = Object.keys(FINISHES);

export const MARKS = {
  silk: { label: '실크인쇄', color: '#FFFFFF', cost: 1 },
  pad: { label: '패드인쇄', color: '#FFFFFF', cost: 1 },
  laser: { label: '레이저 각인', color: '#8A8D91', cost: 1 },
  hotstamp: { label: '핫스탬핑 박', color: '#D4AF37', cost: 2 },
};
export const MARK_KINDS = Object.keys(MARKS);

export const FACES = { front: '앞', back: '뒤', top: '위', bottom: '아래', left: '왼쪽', right: '오른쪽' };

// 이 프로젝트에서 "앞·위"가 어느 축인지 (도면마다 다르다)
export const AXES = { '+X': [1, 0, 0], '-X': [-1, 0, 0], '+Y': [0, 1, 0], '-Y': [0, -1, 0], '+Z': [0, 0, 1], '-Z': [0, 0, -1] };

/** 광택(0~100) → 거칠기 */
export const roughnessOf = (gloss) => Math.max(0.02, Math.min(1, 1 - (Number(gloss) || 0) / 100));

/** 지정이 없는 부품의 기본 마감 (무도장 무광, 밝은 회색) */
export const defaultSpec = (name = '') => ({ name, finish: 'raw_matte', color: '#D9DADC', gloss: null, marks: [] });

/** 재질 값 (three 없이 계산해 둔다 — 검산에서도 본다) */
export function materialParams(spec) {
  const f = FINISHES[spec?.finish] || FINISHES.raw_matte;
  const gloss = spec?.gloss == null ? f.gloss : spec.gloss;
  return { color: spec?.color || f.color, roughness: roughnessOf(gloss), metalness: 0, ...f.mat, grain: f.grain || null };
}

export const costMark = (n) => '₩'.repeat(Math.max(1, Math.min(5, n || 1)));
