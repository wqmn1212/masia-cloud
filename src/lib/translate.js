import { aiTranslate } from '@/lib/aiAssist';

/**
 * 한국어(또는 자유 입력 텍스트)를 간체 중국어로 번역하여 동일한 키 구조로 반환합니다.
 * 빈 값은 자동으로 제외되며, 실패 시 빈 객체를 반환합니다 (저장 자체는 막지 않음).
 *
 * @param {Record<string, string | undefined | null>} fields
 * @returns {Promise<Record<string, string>>}
 */
export const translateFieldsToCN = (fields) => translateFields(fields, 'zh');
export const translateFieldsToKO = (fields) => translateFields(fields, 'ko');

async function translateFields(fields, target) {
  const entries = Object.entries(fields || {}).filter(
    ([, v]) => v !== undefined && v !== null && String(v).trim().length > 0
  );
  if (entries.length === 0) return {};

  try {
    const result = await aiTranslate(entries.map(([key, text]) => ({ key, text: String(text), lang: target })));
    if (!result || entries.some(([key]) => typeof result[key] !== 'string' || !result[key].trim())) throw new Error('Incomplete translation');
    return Object.fromEntries(entries.map(([key]) => [key, result[key]]));
  } catch (error) {
    window.dispatchEvent(new CustomEvent('translation-unavailable', { detail: error?.message || 'translation unavailable' }));
    return { __translation_failed: true, __translation_error: error?.message || 'translation unavailable' };
  }
}