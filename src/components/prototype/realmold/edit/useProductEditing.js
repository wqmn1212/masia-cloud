import { useEffect, useMemo, useState } from 'react';
import { actorName } from '@/lib/prototypeApi';
import useProductVersion from '../useProductVersion';

const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

// 제품 수정 상태: 편집 중 목록(ops) · 실제로 만든 목록(applied) · 저장된 버전(cfg.versions) · 금형에 쓰는 버전(cfg.active_version)
export default function useProductEditing({ cfg, set, src, part, user, partKey }) {
  const versions = cfg.versions || [];
  const activeNo = cfg.active_version || 0;
  const activeV = versions.find((v) => v.no === activeNo) || null;
  const [ops, setOps] = useState(activeV?.ops || []);
  const [applied, setApplied] = useState(activeV?.ops || []);
  const [base, setBase] = useState(null);
  // 도면 · 부품이 바뀌면 그 부품의 저장 버전으로 다시 맞춘다
  useEffect(() => { setOps(activeV?.ops || []); setApplied(activeV?.ops || []); setBase(null); }, [partKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const pv = useProductVersion(src.blob, part, applied, `PRODUCT_v${activeNo}`);
  const activePart = useMemo(() => {
    if (!part) return null;
    if (!applied.length) return part;
    return pv.out ? { ...part, mesh: pv.out.mesh, molded: true } : null;
  }, [part, applied.length, pv.out]); // eslint-disable-line react-hooks/exhaustive-deps

  const select = (no) => {
    const v = versions.find((x) => x.no === no);
    setOps(v?.ops || []); setApplied(v?.ops || []);
    set({ active_version: no });
  };
  const saveVersion = (reason, counts) => {
    const no = Math.max(0, ...versions.map((v) => v.no)) + 1;
    const v = { no, ops: applied, reason, by: actorName(user), at: new Date().toISOString(), stats: { size: pv.out.size, volume_cm3: pv.out.volume_cm3, ...counts } };
    set({ versions: [...versions, v], active_version: no });
  };
  return {
    versions, activeNo, activeV, ops, setOps, applied, pv, base, setBase, activePart, select, saveVersion,
    apply: () => setApplied(ops),
    stale: !same(ops, applied),
    unsaved: !same(applied, activeV?.ops),
    blob: applied.length ? pv.out?.blob || null : src.blob,
  };
}