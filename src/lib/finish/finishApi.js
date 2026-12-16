import { base44 } from '@/api/base44Client';

// 후처리 스튜디오 서버 호출: 말로 한 지시 → { understanding, ops, process, warnings, questions }
export const finishPlan = async (body) => (await base44.functions.invoke('finishStudio', { action: 'plan', ...body })).data;
