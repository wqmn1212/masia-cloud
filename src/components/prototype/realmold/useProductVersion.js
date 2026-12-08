import { useEffect, useState } from 'react';
import { splitCall } from '@/lib/realMold/splitClient';
import { errorText } from '@/lib/prototypeApi';

const boxOf = (pos) => {
  const mn = [Infinity, Infinity, Infinity]; const mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  return [mn, mx];
};

// 원본 STEP + 수정 레시피 → 수정본 솔리드(화면 형상 · STEP). 레시피가 비면 원본 그대로
export default function useProductVersion(blob, part, ops, name) {
  const [state, setState] = useState({ out: null, busy: '', error: '' });
  const key = JSON.stringify(ops || []);
  useEffect(() => {
    if (!blob || !part || !ops?.length) { setState({ out: null, busy: '', error: '' }); return undefined; }
    let alive = true;
    setState({ out: null, busy: '준비 중', error: '' });
    (async () => {
      const buffer = await blob.arrayBuffer();
      const r = await splitCall('edit', { buffer, target: boxOf(part.mesh.positions), ops, name }, (p) => alive && setState((s) => ({ ...s, busy: p })), [buffer]);
      return { ...r, blob: new Blob([r.step], { type: 'application/step' }) };
    })()
      .then((out) => alive && setState({ out: { ...out, key }, busy: '', error: '' }))
      .catch((e) => alive && setState({ out: null, busy: '', error: errorText(e) }));
    return () => { alive = false; };
  }, [blob, part, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}