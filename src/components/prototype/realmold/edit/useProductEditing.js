import { useEffect, useMemo, useState } from 'react';
import { actorName } from '@/lib/prototypeApi';
import useProductVersion from '../useProductVersion';

const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

// 제품 수정 상태: 편집 중 목록(ops) · 실제로 만든 목록(applied) · 저장된 버전(cfg.versions, 부품별) · 금형에 쓰는 버전(cfg.active_version)
// 수정을 적용해 수정본 STEP 이 만들어지면 바로 새 버전으로 저장하고 금형 설계 기준으로 삼는다
export default function useProductEditing({ cfg, set, src, part, user, partKey }) {
  const all = cfg.versions || [];
  const versions = all.filter((v) => v.part_key === partKey);
  const activeNo = cfg.active_version || 0;
  const activeV = versions.find((v) => v.no === activeNo) || null;
  const [ops, setOps] = useState(activeV?.ops || []);
  const [applied, setApplied] = useState(activeV?.ops || []);
  const [pending, setPending] = useState(false);
  const [base, setBase] = useState(null);
  // 도면 · 부품이 바뀌면 그 부품의 저장 버전으로 다시 맞춘다
  useEffect(() => { setOps(activeV?.ops || []); setApplied(activeV?.ops || []); setPending(false); setBase(null); }, [partKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const pv = useProductVersion(src.blob, part, applied, `PRODUCT_v${activeNo}`);
  const ready = !!pv.out && pv.out.key === JSON.stringify(applied);
  const activePart = useMemo(() => {
    if (!part) return null;
    if (!applied.length) return part;
    return ready ? { ...part, mesh: pv.out.mesh, molded: true } : null;
  }, [part, applied.length, ready, pv.out]); // eslint-disable-line react-hooks/exhaustive-deps

  const select = (no) => {
    const v = versions.find((x) => x.no === no);
    setOps(v?.ops || []); setApplied(v?.ops || []); setPending(false);
    set({ active_version: no });
  };
  const saveVersion = (reason) => {
    const no = Math.max(0, ...versions.map((v) => v.no)) + 1;
    const v = { no, part_key: partKey, ops: applied, reason, by: actorName(user), at: new Date().toISOString(), stats: { size: pv.out.size, volume_cm3: pv.out.volume_cm3 } };
    set({ versions: [...all, v], active_version: no });
  };
  // 적용한 수정본이 만들어지면 자동으로 새 버전 저장 → 금형 설계가 이 버전으로 바로 이어진다
  useEffect(() => {
    if (!pending) return;
    if (pv.error) { setPending(false); return; }
    if (!ready) return;
    setPending(false);
    const hit = versions.find((v) => same(v.ops, applied));
    if (hit) { if (hit.no !== activeNo) set({ active_version: hit.no }); return; }
    saveVersion(`수정 ${applied.length}개 적용`);
  }, [pending, ready, pv.error]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    versions, activeNo, activeV, ops, setOps, applied, pv, base, setBase, activePart, select,
    apply: () => { if (!ops.length) { select(0); return; } setApplied(ops); setPending(true); },
    applying: pending,
    stale: !same(ops, applied),
    unsaved: !same(applied, activeV?.ops),
    blob: applied.length ? (ready ? pv.out.blob : null) : src.blob,
  };
}