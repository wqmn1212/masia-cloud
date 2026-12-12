import { base44 } from '@/api/base44Client';

// 저장된 파일 값: 예전 공개 주소(https://…) 또는 비공개 파일 URI.
// 민감한 파일은 비공개로 올리고(uploadPrivate), 열 때만 10분짜리 서명 주소를 만든다 (openStoredFile).
export const isPublicUrl = (v) => /^https?:\/\//i.test(String(v || ''));

/** 비공개로 올리고 저장할 값(URI)을 돌려준다 */
export async function uploadPrivate(file) {
  const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
  return file_uri;
}

/** 저장 값 → 지금 열 수 있는 주소 (비공개면 10분 서명 주소) */
export async function storedFileUrl(value, expires = 600) {
  if (!value) return '';
  if (isPublicUrl(value)) return value;
  const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: value, expires_in: expires });
  return signed_url || '';
}

/** 새 탭으로 연다. 팝업 차단을 피하려고 창부터 열고 주소를 나중에 넣는다 */
export async function openStoredFile(value) {
  if (isPublicUrl(value)) { window.open(value, '_blank', 'noopener,noreferrer'); return; }
  const w = window.open('', '_blank');
  try {
    const url = await storedFileUrl(value);
    if (w) { w.opener = null; w.location.href = url; } else window.open(url, '_blank', 'noopener,noreferrer');
  } catch (e) {
    if (w) w.close();
    throw e;
  }
}
