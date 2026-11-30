// 말로 고치기 요청 (서버 quickCad edit) — 말로 고치기 칸과 공장 DFM 반영이 같이 쓴다
import { base44 } from '@/api/base44Client';

/** @returns 서버 cleanEdit 결과 { kind, summary, notes, params, program, std, error, question } */
export async function requestEdit({ md, instruction, pin = null, parts = [], viewImage = null }) {
  const res = await base44.functions.invoke('quickCad', {
    action: 'edit', instruction, view_image: viewImage,
    mold_design: { template: md.template, params: md.params, program: md.program, std: md.std || [] },
    pin: pin ? { part_id: pin.id, part_name: parts.find((p) => p.id === pin.id)?.name || pin.id, point: pin.point, normal: pin.normal || [0, 0, 1] } : null,
    parts: parts.map((p) => ({ id: p.id, name: p.name, bbox: p.bbox })),
  });
  return res.data.edit;
}
