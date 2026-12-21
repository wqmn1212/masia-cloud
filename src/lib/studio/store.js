import { base44 } from '@/api/base44Client';
import { uploadPrivate, storedFileUrl } from '@/lib/storedFile';

export const MAX_UPLOAD = 95 * 1024 * 1024;
export const safeName = (s) => String(s || '작업').trim().replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || '작업';
export function download(blob, name) { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60_000); }
const upload = (blob, name) => {
  if (blob.size > MAX_UPLOAD) throw new Error(`파일이 너무 큽니다 (${Math.round(blob.size / 1048576)}MB). 내 컴퓨터에 저장해 주세요`);
  return uploadPrivate(new File([blob], name, { type: blob.type }));
};

/** 결과물을 업무 카드 파일로 (고객에게는 보이지 않게) */
export async function saveToCard(card, blob, name, user) {
  const file_url = await upload(blob, name);
  return base44.entities.CardAttachment.create({ tenant_id: card.tenant_id, client_visible: false, card_id: card.id, file_name: name, file_type: name.split('.').pop().toLowerCase(), file_url, uploader_name: user?.full_name || '', uploader_role: 'HQ' });
}

export const listWorks = (kinds) => base44.entities.StudioWork.filter({ kind: { $in: kinds } }, '-created_date', 60);
/** 저장할 때마다 새 번호로 쌓는다 (앞 번호는 그대로) */
export async function saveWork({ kind, title, blob, thumb, prev, user }) {
  const file_uri = await upload(blob, `${safeName(title)}.artcraft.json`);
  return base44.entities.StudioWork.create({ tenant_id: user.tenant_id, kind, title, rev: (prev?.rev || 0) + 1, root_id: prev ? prev.root_id || prev.id : '', file_uri, size: blob.size, thumb, created_by_name: user.full_name || '', uploader_id: user.id });
}
export async function fetchStored(value) {
  const res = await fetch(await storedFileUrl(value)); if (!res.ok) throw new Error('파일을 내려받지 못했습니다'); return res.blob();
}
export function thumbOf(canvas) { const k = Math.min(1, 160 / Math.max(canvas.width, canvas.height)); const c = document.createElement('canvas'); c.width = Math.max(1, canvas.width * k); c.height = Math.max(1, canvas.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(canvas, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7); }
