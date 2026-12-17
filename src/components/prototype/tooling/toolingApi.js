import { base44 } from '@/api/base44Client';
import { fileToBase64 } from '@/lib/clientFileUpload';

export const tooling = async (project_id, action, data = {}) => (await base44.functions.invoke('toolingRun', { project_id, action, ...data })).data;
export const factoryCall = async (data) => (await base44.functions.invoke('toolingFactory', data)).data;
export const drawings = async (project_id, action, data = {}) => (await base44.functions.invoke('privateDrawings', { project_id, action, ...data })).data;
export const stages = { DFM:'DFM·사양', QUOTES:'공장 견적', APPROVAL:'내부 승인', ORDER:'발주 확인', BUILD:'금형 가공', TRIAL:'시사출·수정', HANDOFF:'양산 인계', DONE:'인계 완료' };
// 파일은 저장소 주소가 아니라 내용(base64)을 서버 함수로 보낸다. 서버가 직접 비공개 저장소에 올린다.
export const UPLOAD_MAX_BYTES = 25 * 1024 * 1024;
export async function upload(file) {
  if (!file?.size || file.size > UPLOAD_MAX_BYTES) throw Error('빈 파일은 올릴 수 없으며 최대 용량은 25MB입니다. 더 크면 zip 으로 압축해 올리세요.');
  return { name: file.name, type: file.type, size: file.size, data: await fileToBase64(file) };
}
export const sign = async (file_uri) => (await base44.integrations.Core.CreateFileSignedUrl({ file_uri })).signed_url;
export async function openFile(url) {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const href = await url();
    if (tab) tab.location.href = href; else window.location.assign(href);
  } catch (e) { tab?.close(); throw e; }
}