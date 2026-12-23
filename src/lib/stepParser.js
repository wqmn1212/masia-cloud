// STEP(.stp/.step) 파싱 래퍼
// 브라우저 Web Worker 에서 occt-import-js(OpenCascade WASM)로 파싱한다.
// Base44 함수(Deno)에서는 처리하지 않는다.

export const MAX_FILE_SIZE_MB = 50;
export const MAX_PART_COUNT = 500;
export const DEFAULT_DEFLECTION_MM = 0.1;

/**
 * STEP 파일을 파싱해 부품별 형상 지표를 반환한다.
 *
 * @param {ArrayBuffer} buffer - STEP 파일 내용
 * @param {object} [options]
 * @param {(progress: {phase: string, percent: number}) => void} [options.onProgress]
 * @param {number} [options.deflection] - 테셀레이션 정밀도(mm). 기본 0.1
 * @param {number} [options.angular] - 곡면을 나누는 각도(라디안). 기본 0.25. 크면 빠르고 거칠다
 * @param {AbortSignal} [options.signal] - 취소하면 작업 스레드를 바로 끝낸다 (AbortError)
 * @returns {Promise<{parts: Array, elapsed_ms: number}>}
 *   parts[i] = { part_name, volume_cm3, bbox_x_mm, bbox_y_mm, bbox_z_mm,
 *                projected_area_cm2, triangle_count, mesh }
 */
export function parseStepFile(buffer, options = {}) {
  const { onProgress, deflection = DEFAULT_DEFLECTION_MM, angular, signal } = options;

  return new Promise((resolve, reject) => {
    const aborted = () => new DOMException('취소했습니다', 'AbortError');
    if (signal?.aborted) { reject(aborted()); return; }
    const worker = new Worker(new URL('./stepWorker.js', import.meta.url), { type: 'module' });
    signal?.addEventListener('abort', () => { worker.terminate(); reject(aborted()); }, { once: true });

    worker.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.type === 'progress') {
        onProgress?.({ phase: msg.phase, percent: msg.percent });
        return;
      }
      if (msg.type === 'done') {
        worker.terminate();
        resolve({ parts: msg.parts, elapsed_ms: msg.elapsed_ms });
        return;
      }
      if (msg.type === 'error') {
        worker.terminate();
        reject(new Error(msg.message));
      }
    };

    worker.onerror = (err) => {
      err?.preventDefault?.();
      worker.terminate();
      const where = err?.filename ? ` (${err.filename}:${err.lineno})` : '';
      reject(new Error(`STEP 변환기를 시작하지 못했습니다: ${err?.message || '브라우저가 작업 스레드를 열지 못함'}${where}. 새로고침 후 다시 시도해 주세요`));
    };
    worker.onmessageerror = () => {
      worker.terminate();
      reject(new Error('STEP 변환 결과를 받지 못했습니다 (형상이 너무 큼). 부품 수를 줄이거나 나눠서 올려 주세요'));
    };

    worker.postMessage(
      { buffer, deflection, angular, maxParts: MAX_PART_COUNT },
      [buffer]
    );
  });
}

/** 저장소 링크에서 도면을 내려받는다 (실패 응답을 도면으로 읽지 않게 상태를 확인) */
export async function fetchModelBlob(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`도면 파일을 내려받지 못했습니다 (HTTP ${res.status}). 링크가 만료됐을 수 있으니 새로고침 후 다시 열어 주세요`);
  return res.blob();
}

/** File 객체를 검증하고 파싱한다. */
export async function parseStepFileFromFile(file, options = {}) {
  const name = (file?.name || '').toLowerCase();
  if (!name.endsWith('.stp') && !name.endsWith('.step')) {
    throw new Error('STEP(.stp/.step) 파일만 지원합니다');
  }
  if (!file.size) throw new Error('빈 파일입니다 (0 바이트). 원본 도면을 다시 올려 주세요');
  const sizeMb = file.size / (1024 * 1024);
  if (sizeMb > MAX_FILE_SIZE_MB) {
    throw new Error(`파일 크기 상한(${MAX_FILE_SIZE_MB}MB)을 초과했습니다: ${sizeMb.toFixed(1)}MB`);
  }
  const buffer = await file.arrayBuffer();
  return parseStepFile(buffer, options);
}