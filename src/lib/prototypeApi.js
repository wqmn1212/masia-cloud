import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

export const protoKeys = {
  list: ['proto-projects'],
  project: (id) => ['proto-project', id],
  versions: (id) => ['proto-versions', id],
  tests: (id) => ['proto-tests', id],
  reviews: (id) => ['proto-reviews', id],
  sims: (id) => ['proto-sims', id],
};

export const useProtoSims = (id) => useQuery({ queryKey: protoKeys.sims(id), queryFn: () => base44.entities.ProtoSimulation.filter({ project_id: id }, '-updated_date', 50), enabled: !!id });

/** 시뮬레이션 실행 — 화면 요청이 끊겨도 request_id 가 기록된 결과를 3분간 찾는다 */
export async function runSimulation(simId, onWaiting) {
  const request_id = newId();
  try {
    return (await base44.functions.invoke('prototypeSimulate', { action: 'run', sim_id: simId, request_id })).data;
  } catch (e) {
    const status = e?.response?.status;
    if (status && status < 500) throw e;
    onWaiting?.();
    for (let i = 0; i < 18; i++) {
      await sleep(10000);
      const sim = await base44.entities.ProtoSimulation.get(simId).catch(() => null);
      if (sim?.result?.request_id === request_id) return { sim, recovered: true };
    }
    throw e;
  }
}

export const useProtoReviews = (id) => useQuery({ queryKey: protoKeys.reviews(id), queryFn: () => base44.entities.ProtoDesignReview.filter({ project_id: id }, '-created_date', 50), enabled: !!id });

export const useProtoProject = (id) => useQuery({ queryKey: protoKeys.project(id), queryFn: () => base44.entities.ProtoProject.get(id), enabled: !!id });
export const useProtoVersions = (id) => useQuery({ queryKey: protoKeys.versions(id), queryFn: () => base44.entities.ProtoDesignVersion.filter({ project_id: id }, '-version_no', 50), enabled: !!id });
export const useProtoTests = (id) => useQuery({ queryKey: protoKeys.tests(id), queryFn: () => base44.entities.ProtoTest.filter({ project_id: id }, '-created_date', 100), enabled: !!id });

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
export const actorName = (user) => user?.full_name || user?.email || '';

// 업로드 파일은 비공개 저장소에 두고 레코드에는 uri·메타데이터만 남긴다
export async function uploadProtoFile(file, user, extra = {}) {
  const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
  return { id: newId(), name: file.name, uri: file_uri, size: file.size, uploaded_at: new Date().toISOString(), uploaded_by_name: actorName(user), ...extra };
}

export async function signProtoFile(projectId, fileId, testId) {
  const res = await base44.functions.invoke('prototypeAction', { action: 'sign_file', project_id: projectId, file_id: fileId, test_id: testId });
  return res.data.url;
}

export async function openProtoFile(projectId, fileId, testId) {
  const win = window.open('', '_blank');
  const url = await signProtoFile(projectId, fileId, testId);
  if (win) win.location.href = url; else window.location.href = url;
}

export const errorText = (e) => e?.response?.data?.error || e?.message || '처리하지 못했습니다';

export const protoAction = async (action, body) => (await base44.functions.invoke('prototypeAction', { action, ...body })).data;

// 파일 목록은 서버에서 최신 목록에 더하고 뺀다 (동시에 올려도 한쪽이 사라지지 않게)
export const addProtoFiles = (projectId, files) => protoAction('add_files', { project_id: projectId, files });
export const removeProtoFile = (projectId, fileId) => protoAction('remove_file', { project_id: projectId, file_id: fileId });
export const syncProtoRisk = (projectId) => protoAction('sync_risk', { project_id: projectId }).catch(() => null);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** AI 설계 검토 실행 — 화면 요청이 먼저 끊겨도 request_id 로 만들어진 검토를 3분간 찾는다 */
export async function runReview(params, onWaiting) {
  const request_id = newId();
  try {
    return (await base44.functions.invoke('prototypeReview', { action: 'run', ...params, request_id })).data;
  } catch (e) {
    const status = e?.response?.status;
    if (status && status < 500) throw e;
    onWaiting?.();
    for (let i = 0; i < 18; i++) {
      await sleep(10000);
      const found = await base44.entities.ProtoDesignReview.filter({ project_id: params.project_id, request_id }, '-created_date', 1).catch(() => []);
      if (found[0]) return { review: found[0], recovered: true };
    }
    throw e;
  }
}

/**
 * AI 설계 초안 만들기. 오래 걸려 화면 쪽 요청이 먼저 끊겨도 서버는 초안을 끝까지 만들 수 있으므로,
 * 요청 번호(request_id)로 만들어진 버전을 3분 동안 찾아본다. 다시 눌러도 같은 번호면 새로 만들지 않는다.
 */
export async function runDraft(params, onWaiting) {
  const request_id = params.request_id || newId();
  try {
    return await protoAction('draft', { ...params, request_id });
  } catch (e) {
    const status = e?.response?.status;
    if (status && status < 500) throw e; // 400·403·404 같은 확실한 실패는 바로 알린다
    onWaiting?.();
    for (let i = 0; i < 18; i++) {
      await sleep(10000);
      const found = await base44.entities.ProtoDesignVersion.filter({ project_id: params.project_id, request_id }, '-created_date', 1).catch(() => []);
      if (found[0]) return { version: found[0], recovered: true };
    }
    throw e;
  }
}
// 기판 사진 배치도: 사진 조각에서 부품 글자 읽기 (저장하지 않고 결과만)
export const readPcbPhoto = async (body) => (await base44.functions.invoke('pcbPhotoRead', body)).data;
// 회로 질의 설계: 용도 → 질문(action questions) / 질문·답 → 사양(action spec). 저장하지 않는다
export const circuitInterview = async (body) => (await base44.functions.invoke('circuitInterview', body)).data;
// 팀 단가표 (PartPrice): 다른 제품에서 확정한 단가·웹에서 찾은 단가. 같은 열쇠(key)는 고쳐 쓴다
export const usePriceBook = () => useQuery({ queryKey: ['partPrices'], queryFn: () => base44.entities.PartPrice.list('-updated_date', 2000), staleTime: 60_000 });
export async function savePriceBook(rows, user, existing = []) {
  const byKey = new Map((existing || []).map((r) => [r.key, r]));
  const at = new Date().toISOString();
  let saved = 0;
  for (const r of rows) {
    if (!r.key || !(Number(r.unit_krw) > 0)) continue;
    const data = { key: r.key, name: r.name || '', part_no: r.part_no || '', unit_krw: Math.round(Number(r.unit_krw)), qty_basis: r.qty_basis || null, currency: r.currency || 'KRW', unit_orig: r.unit_orig ?? null, fx: r.fx ?? null, source: r.source || 'typed', supplier: r.supplier || '', url: r.url || '', note: r.note || '', checked_at: at, by_name: actorName(user) };
    const cur = byKey.get(r.key);
    if (cur) await base44.entities.PartPrice.update(cur.id, data);
    else await base44.entities.PartPrice.create({ ...data, tenant_id: user?.tenant_id });
    saved++;
  }
  return saved;
}
