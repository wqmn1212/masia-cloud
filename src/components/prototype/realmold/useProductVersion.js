import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { splitCall } from '@/lib/realMold/splitClient';
import { errorText } from '@/lib/prototypeApi';
import { parseStepFileFromFile, fetchModelBlob } from '@/lib/stepParser';
import { MOLD_REVIEW_DEFLECTION_MM } from '@/lib/moldReview/options';

const boxOf = (pos) => {
  const mn = [Infinity, Infinity, Infinity]; const mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  return [mn, mx];
};

// 저장해 둔 수정본 STEP(비공개 저장소)을 내려받아 형상만 읽는다 — 원본 솔리드에 레시피를 다시 적용하지 않는다
async function loadCached(cached, name) {
  const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: cached.step_uri });
  const blob = await fetchModelBlob(signed_url);
  const { parts } = await parseStepFileFromFile(new File([blob], `${name}.step`), { deflection: MOLD_REVIEW_DEFLECTION_MM });
  const p = [...parts].sort((a, b) => b.mesh.indices.length - a.mesh.indices.length)[0];
  if (!p) throw new Error('저장된 수정본에서 형상을 찾지 못했습니다');
  return { mesh: p.mesh, blob, size: cached.size, volume_cm3: cached.volume_cm3, log: cached.log || null, cached: true };
}

// 원본 STEP + 수정 레시피 → 수정본 솔리드(화면 형상 · STEP). 레시피가 비면 원본 그대로. 저장된 수정본이 있으면 그것을 쓴다
export default function useProductVersion(blob, part, ops, name, cached = null) {
  const [state, setState] = useState({ out: null, busy: '', error: '' });
  const key = JSON.stringify(ops || []);
  useEffect(() => {
    if (!blob || !part || !ops?.length) { setState({ out: null, busy: '', error: '' }); return undefined; }
    let alive = true;
    const compute = async () => {
      const buffer = await blob.arrayBuffer();
      const r = await splitCall('edit', { buffer, target: boxOf(part.mesh.positions), ops, name }, (p) => alive && setState((s) => ({ ...s, busy: p })), [buffer]);
      return { ...r, blob: new Blob([r.step], { type: 'application/step' }) };
    };
    setState({ out: null, busy: cached ? '저장된 수정본 불러오는 중' : '준비 중', error: '' });
    (cached ? loadCached(cached, name).catch(compute) : compute())
      .then((out) => alive && setState({ out: { ...out, key }, busy: '', error: '' }))
      .catch((e) => alive && setState({ out: null, busy: '', error: errorText(e) }));
    return () => { alive = false; };
  }, [blob, part, key, cached?.step_uri]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}