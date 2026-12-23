// 모양 고르기: AI 없이 바로 시작하는 형상 프로그램. 숫자는 오른쪽 치수 칸(params)이 된다.
import { cleanProgram, cleanProgramParams } from './program.js';

export const SHEET_MATERIALS = ['강판', '스테인리스', '알루미늄'];

const p = (key, label, def, min, max, group, unit = 'mm') => ({ key, label, def, min, max, group, unit });
const sheet = (r) => [p('t', '판 두께', 2, 0.5, 6, '판'), p('r_in', '굽힘 안쪽 R', r, 0, 20, '판'), p('width', '폭', 40, 5, 500, '판'), p('corner', '끝 모서리 R', 3, 0, 50, '판')];
const node = (kind, more) => ({ op: 'bracket', kind, t: 't', r: 'r_in', w: 'width', base: 'base', side: 'side', corner: 'corner', ...more });

export const SHAPES = [
  {
    key: 'bracket_l', name: 'ㄱ자 브래킷', desc: '판을 한 번 굽혀 벽과 바닥을 잇는 고정쇠', materials: SHEET_MATERIALS,
    params: [
      p('base', '밑판 길이 (바깥)', 40, 5, 500, '크기'), p('side', '세운 판 높이 (바깥)', 50, 5, 500, '크기'), ...sheet(2),
      p('bh_n', '밑판 구멍 수', 2, 0, 10, '밑판 구멍', '개'), p('bh_d', '밑판 구멍 지름', 4.5, 1, 60, '밑판 구멍'), p('bh_pitch', '밑판 구멍 간격 (폭 방향)', 20, 2, 480, '밑판 구멍'), p('bh_pos', '밑판 구멍 위치 (굽힌 쪽 끝에서)', 25, 2, 495, '밑판 구멍'),
      p('sh_n', '세운 판 구멍 수', 2, 0, 10, '세운 판 구멍', '개'), p('sh_d', '세운 판 구멍 지름', 4.5, 1, 60, '세운 판 구멍'), p('sh_pitch', '세운 판 구멍 간격 (폭 방향)', 20, 2, 480, '세운 판 구멍'), p('sh_pos', '세운 판 구멍 위치 (바닥에서)', 35, 2, 495, '세운 판 구멍'),
    ],
    shape: node('L', { base_hole: { d: 'bh_d', n: 'bh_n', pitch: 'bh_pitch', pos: 'bh_pos' }, side_hole: { d: 'sh_d', n: 'sh_n', pitch: 'sh_pitch', pos: 'sh_pos' } }),
  },
  {
    key: 'bracket_u', name: 'ㄷ자 브래킷', desc: '판을 두 번 굽혀 양쪽에서 잡는 받침', materials: SHEET_MATERIALS,
    params: [
      p('base', '밑판 길이 (바깥)', 60, 8, 500, '크기'), p('side', '왼쪽 높이 (바깥)', 40, 5, 500, '크기'), p('side2', '오른쪽 높이 (바깥)', 40, 5, 500, '크기'), ...sheet(2),
      p('bh_n', '밑판 구멍 수', 2, 0, 10, '밑판 구멍', '개'), p('bh_d', '밑판 구멍 지름', 4.5, 1, 60, '밑판 구멍'), p('bh_pitch', '밑판 구멍 간격 (길이 방향)', 30, 2, 480, '밑판 구멍'),
      p('sh_n', '옆판 구멍 수 (양쪽)', 1, 0, 10, '옆판 구멍', '개'), p('sh_d', '옆판 구멍 지름', 6.5, 1, 60, '옆판 구멍'), p('sh_pitch', '옆판 구멍 간격 (폭 방향)', 20, 2, 480, '옆판 구멍'), p('sh_pos', '옆판 구멍 위치 (바닥에서)', 28, 2, 495, '옆판 구멍'),
    ],
    shape: node('U', { side2: 'side2', base_hole: { d: 'bh_d', n: 'bh_n', pitch: 'bh_pitch' }, side_hole: { d: 'sh_d', n: 'sh_n', pitch: 'sh_pitch', pos: 'sh_pos' } }),
  },
];

/** 고른 모양 → { title, program, params } */
export function shapeDesign(key, material) {
  const s = SHAPES.find((x) => x.key === key);
  if (!s) throw new Error('모르는 모양입니다');
  const { program, errors } = cleanProgram({ params: s.params, parts: [{ id: 'bracket', name: s.name, material: s.materials.includes(material) ? material : s.materials[0], mold: false, color: '#B7BBC0', shape: s.shape }] });
  if (errors.length) throw new Error(errors.join(' / '));
  return { title: s.name, program, params: cleanProgramParams(program, {}) };
}
