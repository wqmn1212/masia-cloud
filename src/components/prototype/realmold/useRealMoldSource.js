import { useEffect, useState } from 'react';
import { signProtoFile, errorText } from '@/lib/prototypeApi';
import { parseStepFileFromFile, fetchModelBlob } from '@/lib/stepParser';
import { parseStl } from '@/lib/moldReview/stl';
import { classifyPartForMolding } from '@/lib/moldReview/partFilter';
import { MOLD_REVIEW_DEFLECTION_MM } from '@/lib/moldReview/options';

const volume = (p) => (Number(p.volume_cm3) > 0 ? Number(p.volume_cm3) : ((p.bbox_x_mm || 0) * (p.bbox_y_mm || 0) * (p.bbox_z_mm || 0)) / 1000);

// 프로젝트에 연결된 실제 STEP·STL 을 금형 검토용 정밀도로 읽어 부품으로 나눈다 (사출 부품 · 큰 것 먼저)
export default function useRealMoldSource(projectId, file) {
  const [state, setState] = useState({ parts: null, blob: null, loading: false, percent: 0, error: '' });
  useEffect(() => {
    if (!file) return undefined;
    let alive = true;
    setState({ parts: null, blob: null, loading: true, percent: 0, error: '' });
    let blob = null;
    (async () => {
      const url = await signProtoFile(projectId, file.id);
      blob = await fetchModelBlob(url);
      if (/\.stl$/i.test(file.name)) {
        const mesh = parseStl(await blob.arrayBuffer(), 1);
        return [{ part_name: file.name.replace(/\.stl$/i, ''), triangle_count: mesh.indices.length / 3, mesh, molded: true }];
      }
      const { parts } = await parseStepFileFromFile(new File([blob], file.name), {
        deflection: MOLD_REVIEW_DEFLECTION_MM,
        onProgress: ({ percent }) => alive && setState((s) => ({ ...s, percent })),
      });
      if (!parts.length) throw new Error('이 파일에서 부품 형상을 찾지 못했습니다');
      return parts.map((p) => ({ ...p, ...classifyPartForMolding(p) })).sort((a, b) => (Number(b.molded) - Number(a.molded)) || (volume(b) - volume(a)));
    })()
      .then((parts) => alive && setState({ parts, blob, loading: false, percent: 100, error: '' }))
      .catch((e) => alive && setState({ parts: null, blob: null, loading: false, percent: 0, error: errorText(e) }));
    return () => { alive = false; };
  }, [projectId, file?.id]);
  return state;
}