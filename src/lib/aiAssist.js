import { base44 } from '@/api/base44Client';

// 화면 → 서버 함수(aiAssist) → AI. 브라우저는 Base44 AI 를 직접 부르지 않는다 (core integration protection).
const call = async (body) => {
  const res = await base44.functions.invoke('aiAssist', body);
  if (res?.data?.error) throw new Error(res.data.error);
  return res?.data;
};

/** items: [{ key, text, lang: 'zh'|'ko' }] → { [key]: 번역문 } */
export const aiTranslate = (items, domain) => call({ action: 'translate', items, domain });

/** 직원 전용: 자유 프롬프트 (+ 비공개 파일 file_uris) → AI 응답 */
export const aiLLM = async ({ prompt, response_json_schema, file_uris, file_urls }) => (await call({ action: 'llm', prompt, response_json_schema, file_uris, file_urls })).result;

/** 직원 전용: 파일에서 표 추출 */
export const aiExtract = async ({ file_uri, file_url, json_schema }) => (await call({ action: 'extract', file_uri, file_url, json_schema })).result;
