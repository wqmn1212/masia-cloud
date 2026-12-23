// 공개 문의 양식(도면 뷰어·견적 검증)이 첨부 파일을 서버로 보낼 모양으로 바꾼다.
import { makeDeflatedZip } from '@/lib/zipStore';
import { fmtMb, ATTACH_MAX_BYTES } from '@/lib/stepViewer';

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

export const omittedNames = (files) => files.map((f) => `${f.name} (${fmtMb(f.size)})`);

// 10MB 가 넘는 파일은 ZIP 으로 줄인다. 그래도 넘으면 이름만 적어 보내고 담당자가 따로 받는다
export async function prepareAttachments(files) {
  const attachments = [];
  const omitted = [];
  for (const f of files) {
    if (f.size <= ATTACH_MAX_BYTES) { attachments.push({ name: f.name, type: f.type, data: await toBase64(f) }); continue; }
    const zip = /\.zip$/i.test(f.name) ? null : await makeDeflatedZip([{ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }]);
    if (zip && zip.length <= ATTACH_MAX_BYTES) attachments.push({ name: `${f.name}.zip`, type: 'application/zip', data: await toBase64(new Blob([zip])) });
    else omitted.push(...omittedNames([f]));
  }
  return { attachments, omitted };
}
