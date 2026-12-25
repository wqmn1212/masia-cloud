import { base44 } from '@/api/base44Client';

export const callDrawings = async (action, data = {}) => (await base44.functions.invoke('factoryDrawings', { action, ...data })).data;

// 서버가 만든 5분짜리 주소로 받아 원래 파일 이름으로 내려받는다
export async function downloadDrawing(id) {
  const { url, name } = await callDrawings('open', { id });
  const res = await fetch(url);
  if (!res.ok) throw Error('파일을 내려받지 못했습니다.');
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}