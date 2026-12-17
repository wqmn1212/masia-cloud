import { base44 } from '@/api/base44Client';

export const tooling = async (project_id, action, data = {}) => (await base44.functions.invoke('toolingRun', { project_id, action, ...data })).data;
export const drawings = async (project_id, action, data = {}) => (await base44.functions.invoke('privateDrawings', { project_id, action, ...data })).data;
export const stages = { DFM:'DFM·사양', QUOTES:'공장 견적', APPROVAL:'내부 승인', ORDER:'발주 확인', BUILD:'금형 가공', TRIAL:'시사출·수정', HANDOFF:'양산 인계', DONE:'인계 완료' };
export async function upload(file) {
  if (!file?.size || file.size > 100 * 1024 * 1024) throw Error('빈 파일은 올릴 수 없으며 최대 용량은 100MB입니다.');
  const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
  if (!file_uri) throw Error('파일 저장에 실패했습니다.');
  return { file_uri, name: file.name, size: file.size };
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