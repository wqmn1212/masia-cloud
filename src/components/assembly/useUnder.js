import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { dwgImage } from '@/components/cad2d/DwgView';
import { fileToBase64 } from '@/lib/clientFileUpload';
import { openSheet } from '@/lib/assembly/sheetFile';
import { errorText, signProtoFile } from '@/lib/prototypeApi';
import { dxfGeo } from '@/lib/sketch/under';

const UNIT = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 };
const urlOf = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(URL.createObjectURL(b)) : no(new Error('도면 그림을 만들지 못했습니다'))), 'image/png'));

/** 흰 종이를 투명하게: 선만 남아 밑의 부품이 비쳐 보인다 */
function clearPaper(c) {
  const g = c.getContext('2d'), img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = 255 - Math.min(d[i], d[i + 1], d[i + 2]);
    if (a) for (let k = 0; k < 3; k++) d[i + k] = 255 - ((255 - d[i + k]) * 255) / a;
    d[i + 3] = a;
  }
  g.putImageData(img, 0, 0);
  return c;
}

async function load(projectId, file, page) {
  const url = await signProtoFile(file.project_id || projectId, file.id), n = file.name.toLowerCase();
  if (/\.(dxf|dwg)$/.test(n)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('도면을 불러오지 못했습니다. 다시 열어 주세요.');
    const blob = await res.blob();
    if (n.endsWith('.dxf')) { const d = dxfGeo(await blob.arrayBuffer()); return { kind: 'dxf', ...d, mm: d.scale }; }
    const out = await base44.functions.invoke('previewDwg', { data: await fileToBase64(blob) }), img = out.data?.svg && dwgImage(out.data.svg, '#1f2937');
    if (!img) throw new Error('DWG 미리보기를 만들지 못했습니다.');
    return { kind: 'image', url: URL.createObjectURL(new Blob([img.body], { type: 'image/svg+xml' })), w: img.w, h: img.h, mm: UNIT[out.data.units] || 1, known: !!UNIT[out.data.units], count: 1 };
  }
  const doc = await openSheet(url, file.name);
  try {
    const p = Math.min(page, doc.count), c = await doc.render(p, 2600, 3200), mm = doc.widthMm ? (await doc.widthMm(p)) / c.width : null;
    return { kind: 'image', url: await urlOf(clearPaper(c)), w: c.width, h: c.height, mm, known: false, count: doc.count };
  } finally { doc.close(); }
}

/** 깔아 둘 도면 열기. sheet: { kind: 'image'|'dxf', url?, geo?, w, h, mm: 도면 1 이 몇 mm, known: 단위를 아는지, count } */
export default function useUnder(projectId, file, page = 1) {
  const [state, setState] = useState({ sheet: null, loading: false, error: '' });
  useEffect(() => {
    if (!file) { setState({ sheet: null, loading: false, error: '' }); return undefined; }
    let alive = true, made = null;
    setState({ sheet: null, loading: true, error: '' });
    load(projectId, file, page).then((s) => { made = s.url; if (alive) setState({ sheet: { ...s, file: file.id, page }, loading: false, error: '' }); else if (made) URL.revokeObjectURL(made); })
      .catch((e) => { if (alive) setState({ sheet: null, loading: false, error: errorText(e) }); });
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [projectId, file?.id, page]);
  return state;
}
