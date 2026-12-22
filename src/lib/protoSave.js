// STEP 분석·금형 검토 결과를 시제품 파일로 만들기 (업무 카드 저장과 함께 쓴다)
import { writeXlsx } from './xlsxLite.js';

const safe = (s) => String(s || '').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || 'design';
const r2 = (n) => (Number.isFinite(Number(n)) ? Math.round(Number(n) * 100) / 100 : '');

/** 부품표 → 엑셀 표 (첫 줄은 머리글) */
export const bomSheet = (parts) => [
  ['번호', '부품', '원래 이름', '수량', '구분', '재질', '재질 확인', '중량 (g)', '부피 (cm³)', '가로 (mm)', '세로 (mm)', '높이 (mm)', '마감', '인서트', '캐비티', '사이클 (초)', '사출기'],
  ...parts.map((p, i) => [i + 1, p.display_name || p.part_name, p.part_name, p.quantity || 1, p.is_purchased ? '구매품' : '제작품', p.material || '', p.is_purchased ? '' : p.material_confirmed ? '확인' : '추정', r2(p.weight_g), r2(p.volume_cm3), r2(p.bbox_x_mm), r2(p.bbox_y_mm), r2(p.bbox_z_mm), p.finish || 'RAW', p.insert_count || 0, p.is_purchased ? '' : p.cavity_count ?? '', p.is_purchased ? '' : p.cycle_time_sec ?? '', p.is_purchased ? '' : p.machine_class ?? '']),
];
export const bomFile = (parts, sourceName) => new File([writeXlsx([{ name: '부품표', rows: bomSheet(parts), widths: [6, 24, 24, 6, 8, 12, 8, 10, 10, 10, 10, 10, 8, 8, 8, 10, 10] }])], `${safe(sourceName)}-부품표.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

const LEVEL = { hi: '높음', mid: '주의', ok: '양호', info: '참고' };
/** 금형 검토 결과 → 한·중 텍스트 한 장 (검토 항목 + 금형 설계 지시서) */
export const moldReviewText = (records) => records.map((r) => [
  `금형 사전 검토 · ${r.part_name}`, `도면: ${r.source_file_name || '샘플'} · 재질 ${r.material} · 빼기 방향 ${r.pull_direction}`,
  `높음 ${r.high_count} · 주의 ${r.caution_count}`, ...(r.note ? [`비고: ${r.note}`] : []), '', '[검토 항목]',
  ...r.issues.map((i) => `- [${LEVEL[i.level] || i.level}] ${i.title_ko}: ${i.text_ko}\r\n  ${i.title_zh}: ${i.text_zh}`), '', '[금형 설계 지시서]', r.spec_ko, '', '[模具设计要求]', r.spec_zh,
].join('\r\n')).join('\r\n\r\n────────────────────\r\n\r\n');
export const moldReviewFile = (records, sourceName) => new File(['\ufeff', moldReviewText(records)], `${safe(records.length === 1 ? records[0].part_name : sourceName)}-금형검토.txt`, { type: 'text/plain;charset=utf-8' });
