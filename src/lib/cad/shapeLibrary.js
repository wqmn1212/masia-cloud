// 모양 고르기: AI 없이 바로 시작하는 형상 프로그램. 숫자는 오른쪽 치수 칸(params)이 된다.
import { cleanProgram, cleanProgramParams } from './program.js';

export const SHEET_MATERIALS = ['강판', '스테인리스', '알루미늄'];
export const GEAR_MATERIALS = ['POM', '나일론', '황동', '강철'];
export const PIPE_MATERIALS = ['스테인리스', '강철', '알루미늄', '구리'];
const MOLDED = new Set(['POM', '나일론']); // 사출하는 재질만 금형 점검을 한다
/** 화면에 묶어 보여 주는 순서 */
export const SHAPE_GROUPS = [
  { key: 'sheet', label: '굽힌 판', materials: SHEET_MATERIALS },
  { key: 'gear', label: '기어·랙', materials: GEAR_MATERIALS },
  { key: 'pipe', label: '배관·손잡이', materials: PIPE_MATERIALS },
];

const p = (key, label, def, min, max, group, unit = 'mm') => ({ key, label, def, min, max, group, unit });
const sheet = (r) => [p('t', '판 두께', 2, 0.5, 6, '판'), p('r_in', '굽힘 안쪽 R', r, 0, 20, '판'), p('width', '폭', 40, 5, 500, '판'), p('corner', '끝 모서리 R', 3, 0, 50, '판')];
const node = (kind, more) => ({ op: 'bracket', kind, t: 't', r: 'r_in', w: 'width', base: 'base', side: 'side', corner: 'corner', ...more });

// 기어: 모듈은 이직각 모듈, 이 사이 틈은 한 쌍의 값
const module_ = p('m', '모듈', 1, 0.3, 10, '이');
const z = (key, label, def) => p(key, label, def, 10, 150, '이', '개');
const slack = p('gap', '한 쌍의 이 사이 틈', 0.1, 0, 1, '이');
const helix = p('helix', '비틀림 각 (0 = 평기어)', 0, -45, 45, '이', '°');
const thick = p('h', '두께', 8, 0.5, 100, '기어');
const base = p('base', '받침 높이 (이 아래)', 5, 0.5, 50, '랙');
const gear = (n, bore, more) => ({ op: 'gear', m: 'm', z: n, h: 'h', bore, helix: 'helix', backlash: 'gap', ...more });
const rack = (more) => ({ op: 'rack', m: 'm', len: 'len', h: 'h', base: 'base', backlash: 'gap', ...more });

// 관·손잡이: 길이는 모두 중심선 기준
const od = (def, label = '바깥지름') => p('d', label, def, 1, 200, '관');
const tube = (d, t, r) => [od(d), p('t', '관 두께 (0 = 속이 찬 봉)', t, 0, 20, '관'), p('r', '굽힘 R (중심선)', r, 1, 500, '관')];
const pipe = (path, more) => ({ op: 'pipe', path, d: 'd', t: 't', r: 'r', ...more });
const screw = [p('eh_d', '끝 나사 밑구멍 지름 (M4 탭 3.3, 0 = 없음)', 3.3, 0, 30, '설치'), p('eh_depth', '끝 구멍 깊이', 10, 1, 100, '설치')];
const grip = { t: 0, end_hole: { d: 'eh_d', depth: 'eh_depth' } };
const spots = [[0, 0, 0], [0, 0, 60], [80, 0, 60], [80, 70, 60], [80, 70, 0], [140, 70, 0]];

export const SHAPES = [
  {
    key: 'bracket_l', group: 'sheet', name: 'ㄱ자 브래킷', desc: '판을 한 번 굽혀 벽과 바닥을 잇는 고정쇠',
    params: [
      p('base', '밑판 길이 (바깥)', 40, 5, 500, '크기'), p('side', '세운 판 높이 (바깥)', 50, 5, 500, '크기'), ...sheet(2),
      p('bh_n', '밑판 구멍 수', 2, 0, 10, '밑판 구멍', '개'), p('bh_d', '밑판 구멍 지름', 4.5, 1, 60, '밑판 구멍'), p('bh_pitch', '밑판 구멍 간격 (폭 방향)', 20, 2, 480, '밑판 구멍'), p('bh_pos', '밑판 구멍 위치 (굽힌 쪽 끝에서)', 25, 2, 495, '밑판 구멍'),
      p('sh_n', '세운 판 구멍 수', 2, 0, 10, '세운 판 구멍', '개'), p('sh_d', '세운 판 구멍 지름', 4.5, 1, 60, '세운 판 구멍'), p('sh_pitch', '세운 판 구멍 간격 (폭 방향)', 20, 2, 480, '세운 판 구멍'), p('sh_pos', '세운 판 구멍 위치 (바닥에서)', 35, 2, 495, '세운 판 구멍'),
    ],
    parts: [{ id: 'bracket', shape: node('L', { base_hole: { d: 'bh_d', n: 'bh_n', pitch: 'bh_pitch', pos: 'bh_pos' }, side_hole: { d: 'sh_d', n: 'sh_n', pitch: 'sh_pitch', pos: 'sh_pos' } }) }],
  },
  {
    key: 'bracket_u', group: 'sheet', name: 'ㄷ자 브래킷', desc: '판을 두 번 굽혀 양쪽에서 잡는 받침',
    params: [
      p('base', '밑판 길이 (바깥)', 60, 8, 500, '크기'), p('side', '왼쪽 높이 (바깥)', 40, 5, 500, '크기'), p('side2', '오른쪽 높이 (바깥)', 40, 5, 500, '크기'), ...sheet(2),
      p('bh_n', '밑판 구멍 수', 2, 0, 10, '밑판 구멍', '개'), p('bh_d', '밑판 구멍 지름', 4.5, 1, 60, '밑판 구멍'), p('bh_pitch', '밑판 구멍 간격 (길이 방향)', 30, 2, 480, '밑판 구멍'),
      p('sh_n', '옆판 구멍 수 (양쪽)', 1, 0, 10, '옆판 구멍', '개'), p('sh_d', '옆판 구멍 지름', 6.5, 1, 60, '옆판 구멍'), p('sh_pitch', '옆판 구멍 간격 (폭 방향)', 20, 2, 480, '옆판 구멍'), p('sh_pos', '옆판 구멍 위치 (바닥에서)', 28, 2, 495, '옆판 구멍'),
    ],
    parts: [{ id: 'bracket', shape: node('U', { side2: 'side2', base_hole: { d: 'bh_d', n: 'bh_n', pitch: 'bh_pitch' }, side_hole: { d: 'sh_d', n: 'sh_n', pitch: 'sh_pitch', pos: 'sh_pos' } }) }],
  },
  {
    key: 'gear', group: 'gear', name: '기어 한 개', desc: '평기어. 비틀림 각을 넣으면 헬리컬 기어',
    params: [module_, z('z1', '잇수', 20), thick, p('bore1', '축 구멍 지름', 5, 0, 200, '기어'), helix, slack],
    parts: [{ id: 'gear', shape: gear('z1', 'bore1') }],
  },
  {
    key: 'gear_pair', group: 'gear', name: '기어 한 쌍', desc: '맞물리는 두 기어. 중심거리와 이 위치는 자동',
    params: [module_, z('z1', '기어 1 잇수', 20), z('z2', '기어 2 잇수', 40), thick, p('bore1', '기어 1 축 구멍 지름', 5, 0, 200, '기어'), p('bore2', '기어 2 축 구멍 지름', 8, 0, 200, '기어'), helix, slack],
    parts: [{ id: 'gear_1', name: '기어 1', shape: gear('z1', 'bore1') }, { id: 'gear_2', name: '기어 2', color: '#D9B36C', shape: gear('z2', 'bore2', { mate: 'z1' }) }],
  },
  {
    key: 'rack', group: 'gear', name: '랙', desc: '곧은 톱니. 같은 모듈의 평기어와 맞물림',
    params: [module_, p('len', '길이', 80, 4, 1000, '랙'), p('h', '두께', 8, 0.5, 100, '랙'), base, slack],
    parts: [{ id: 'rack', shape: rack() }],
  },
  {
    key: 'gear_rack', group: 'gear', name: '랙과 기어', desc: '도는 움직임을 곧은 움직임으로 바꾸는 한 쌍',
    params: [module_, z('z1', '기어 잇수', 20), p('bore1', '기어 축 구멍 지름', 5, 0, 200, '기어'), p('len', '랙 길이', 80, 4, 1000, '랙'), base, { ...thick, label: '두께 (둘 다)' }, slack],
    parts: [{ id: 'gear', name: '기어', shape: gear('z1', 'bore1', { helix: 0 }) }, { id: 'rack', name: '랙', color: '#D9B36C', shape: rack({ mate: 'z1' }) }],
  },
  {
    key: 'handle_u', group: 'pipe', name: 'ㄷ자 손잡이', desc: '문·서랍·기기에 다는 굽힌 봉. 양 끝 나사 구멍',
    params: [p('span', '설치 간격 (구멍 가운데)', 128, 20, 1000, '크기'), p('height', '높이 (바깥 끝까지)', 35, 8, 300, '크기'), od(12, '봉 지름'), p('r', '굽힘 R (중심선)', 14, 1, 200, '관'), ...screw],
    parts: [{ id: 'handle', shape: pipe([['-span/2', 0, 0], ['-span/2', 0, 'height-d/2'], ['span/2', 0, 'height-d/2'], ['span/2', 0, 0]], grip) }],
  },
  {
    key: 'handle_arc', group: 'pipe', name: '활 손잡이', desc: '끊김 없는 곡선 손잡이. 양 끝 나사 구멍',
    params: [p('span', '설치 간격 (구멍 가운데)', 128, 20, 1000, '크기'), p('height', '높이 (바깥 끝까지)', 40, 8, 300, '크기'), od(12, '봉 지름'), ...screw],
    parts: [{ id: 'handle', shape: pipe([['-span/2', 0, 0], [0, 0, 'height-d/2'], ['span/2', 0, 0]], { ...grip, r: undefined, curve: true, start: [0, 0, 1], end: [0, 0, -1] }) }],
  },
  {
    key: 'pipe_l', group: 'pipe', name: 'ㄱ자 배관', desc: '한 번 직각으로 굽힌 관',
    params: [p('a', '세로 길이 (꺾이는 점까지)', 100, 5, 1000, '크기'), p('b', '가로 길이 (꺾이는 점까지)', 80, 5, 1000, '크기'), ...tube(20, 1.5, 40)],
    parts: [{ id: 'pipe', shape: pipe([[0, 0, 0], [0, 0, 'a'], ['b', 0, 'a']]) }],
  },
  {
    key: 'pipe_s', group: 'pipe', name: '단차 배관', desc: '두 번 굽혀 옆으로 비켜 가는 관',
    params: [p('a', '앞 곧은 길이', 60, 5, 1000, '크기'), p('run', '비스듬한 구간 길이', 60, 0, 1000, '크기'), p('rise', '단차 (높이 차이)', 40, 1, 1000, '크기'), p('b', '뒤 곧은 길이', 60, 5, 1000, '크기'), ...tube(16, 1.2, 32)],
    parts: [{ id: 'pipe', shape: pipe([[0, 0, 0], ['a', 0, 0], ['a+run', 0, 'rise'], ['a+run+b', 0, 'rise']]) }],
  },
  {
    key: 'pipe_points', group: 'pipe', name: '점으로 만드는 배관', desc: '지나는 점의 좌표를 넣어 입체로 굽힌 관 (점 6개까지)',
    params: [...tube(12, 1, 20), p('n', '쓸 점의 수', 4, 2, 6, '관', '개'),
      ...spots.flatMap((q, i) => ['x', 'y', 'z'].map((k, j) => p(`${k}${i + 1}`, `점 ${i + 1} ${k.toUpperCase()}`, q[j], -1000, 1000, `점 ${i + 1}`)))],
    parts: [{ id: 'pipe', shape: pipe(spots.map((_, i) => [`x${i + 1}`, `y${i + 1}`, `z${i + 1}`]), { n: 'n' }) }],
  },
];

/** 고른 모양 → { title, program, params } */
export function shapeDesign(key, material) {
  const s = SHAPES.find((x) => x.key === key);
  if (!s) throw new Error('모르는 모양입니다');
  const list = SHAPE_GROUPS.find((g) => g.key === s.group).materials, mat = list.includes(material) ? material : list[0];
  const { program, errors } = cleanProgram({ params: s.params, parts: s.parts.map((q) => ({ name: s.name, color: '#B7BBC0', ...q, material: mat, mold: MOLDED.has(mat) })) });
  if (errors.length) throw new Error(errors.join(' / '));
  return { title: s.name, program, params: cleanProgramParams(program, {}) };
}
