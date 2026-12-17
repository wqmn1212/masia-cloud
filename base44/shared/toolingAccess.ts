export const reply = (error, status) => Response.json({ error }, { status });
export const statusOf = (e) => e?.status || e?.response?.status;
export const authUser = (client) => client.auth.me().catch(e => statusOf(e) === 401 ? null : Promise.reject(e));
export async function accessProject(client, user, projectId) {
  const project = (await client.entities.ProtoProject.filter({ id: projectId }, '-created_date', 1))[0];
  return project?.tenant_id && (user.account_tier === 'master' || project.tenant_id === user.tenant_id) ? project : null;
}
export const privateUri = (s) => typeof s === 'string' && s.length <= 1024 && /^[\w:/.-]+$/.test(s) && !/^https?:|^\/\/|\.\./i.test(s);
// 화면이 보낸 저장소 주소는 믿지 않는다: 파일 내용(base64)을 받아 서버가 직접 비공개 저장소에 올린다.
// upload = { name, type, data(base64) } → { name, size, file_uri } (형식·크기가 맞지 않으면 Error.status = 400)
export const UPLOAD_MAX_BYTES = 25 * 1024 * 1024;
const bad = (msg: string) => Object.assign(new Error(msg), { status: 400 });
export async function uploadFromBrowser(svc, upload, { maxBytes = UPLOAD_MAX_BYTES, exts = null } = {}) {
  const name = typeof upload?.name === 'string' ? upload.name.trim().slice(0, 240) : '';
  const data = typeof upload?.data === 'string' ? upload.data : '';
  if (!name || !data) throw bad('파일을 다시 선택하세요.');
  if (exts && !exts.test(name)) throw bad('지원하지 않는 파일 형식입니다.');
  // 풀기 전에 base64 길이로 먼저 거른다 (4글자 = 3바이트)
  if (Math.floor(data.length * 3 / 4) > maxBytes + 3) throw bad(`파일은 ${Math.round(maxBytes / 1048576)}MB 이하여야 합니다. 더 크면 zip 으로 압축해 올리세요.`);
  let bytes;
  try { bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)); } catch { throw bad('파일 내용을 읽지 못했습니다.'); }
  if (!bytes.length || bytes.length > maxBytes) throw bad(`파일은 비어 있지 않고 ${Math.round(maxBytes / 1048576)}MB 이하여야 합니다.`);
  const type = typeof upload?.type === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(upload.type) ? upload.type : 'application/octet-stream';
  const up = await svc.integrations.Core.UploadPrivateFile({ file: new File([bytes], name, { type }) });
  if (!up?.file_uri) throw Object.assign(new Error('파일 저장에 실패했습니다.'), { status: 502 });
  return { name, size: bytes.length, file_uri: up.file_uri };
}
