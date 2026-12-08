// 코어 · 캐비티 분할 워커와 주고받기
let worker = null;
let seq = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./split.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const { id, progress, done, result, error } = e.data || {};
    const job = pending.get(id);
    if (!job) return;
    if (progress) { job.onProgress?.(progress); return; }
    pending.delete(id);
    if (error) job.reject(new Error(error)); else if (done) job.resolve(result);
  };
  worker.onerror = (err) => {
    for (const job of pending.values()) job.reject(new Error(`CAD 엔진을 불러오지 못했습니다: ${err?.message || '원인 불명'}`));
    pending.clear(); worker?.terminate(); worker = null;
  };
  return worker;
}

export function splitCall(cmd, data = {}, onProgress, transfer = []) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    getWorker().postMessage({ id, cmd, ...data }, transfer);
  });
}