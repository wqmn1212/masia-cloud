import { useRef, useState } from 'react';
import { guessMaterial } from '@/lib/materialGuess';
import { materialKeyFromGuess } from '@/lib/moldReview/materials';
import { runMoldReview } from '@/lib/moldReview/runMoldReview';

// 도면의 모든 부품을 차례로 검토한다 (워커 하나씩). 사출 부품은 기본 선택, 구매품·전자부품 추정은 선택 해제
export default function useMoldBatch() {
  const [items, setItems] = useState(null);
  const [progress, setProgress] = useState(null);
  const jobRef = useRef(null);
  const stopRef = useRef(false);
  const patch = (index, p) => setItems((l) => l && l.map((it) => (it.index === index ? { ...it, ...p } : it)));

  const run = async (parts, opts, inputOf) => {
    stopRef.current = false;
    setItems(parts.map((p, i) => ({
      index: i, part_name: p.part_name, molded: !!p.molded, reason: p.reason || '',
      materialKey: materialKeyFromGuess(guessMaterial(p.part_name).material).key,
      result: null, error: '', selected: false,
    })));
    for (let k = 0; k < parts.length; k++) {
      if (stopRef.current) break;
      setProgress({ done: k, total: parts.length, label: parts[k].part_name, percent: 0 });
      const job = runMoldReview(inputOf(parts[k]), opts, (p) => setProgress((pr) => pr && { ...pr, percent: p.percent }));
      jobRef.current = job;
      try {
        const result = await job.promise;
        patch(k, { result, selected: !!parts[k].molded });
      } catch (e) {
        if (e.cancelled) break;
        patch(k, { error: e.message });
      }
    }
    jobRef.current = null;
    setProgress(null);
  };

  const cancel = () => { stopRef.current = true; jobRef.current?.cancel(); };
  return {
    items, progress, running: !!progress, run, cancel,
    toggle: (index, selected) => patch(index, { selected }),
    setMaterial: (index, materialKey) => patch(index, { materialKey }),
    setAll: (selected) => setItems((l) => l && l.map((it) => (it.result ? { ...it, selected } : it))),
    reset: () => { cancel(); setItems(null); },
  };
}