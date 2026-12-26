// 조립 검사 워커와 주고받기. 화면을 닫으면 close() 로 끈다
export function openFit() {
  const worker = new Worker(new URL('./fit.worker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let seq = 0, closed = false;
  worker.onmessage = ({ data }) => {
    const job = pending.get(data.id);
    if (!job) return;
    if (data.progress) { job.onProgress?.(data.progress); return; }
    pending.delete(data.id);
    if (data.error) job.reject(new Error(data.error)); else job.resolve(data.result);
  };
  worker.onerror = (e) => { for (const j of pending.values()) j.reject(new Error(e.message || '검사 엔진을 불러오지 못했습니다')); pending.clear(); };
  const call = (cmd, data, onProgress) => new Promise((resolve, reject) => {
    if (closed) { reject(new Error('닫혔습니다')); return; }
    const id = ++seq;
    pending.set(id, { resolve, reject, onProgress });
    worker.postMessage({ id, cmd, ...data });
  });
  return { call, close: () => { closed = true; worker.terminate(); pending.clear(); } };
}
