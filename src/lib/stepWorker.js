// STEP 파싱 Web Worker
// 42부품 파싱에 수 초가 걸리므로 메인 스레드에서 실행하지 않는다.
import occtimportjs from 'occt-import-js';
import occtWasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url';
import { analyzeMesh } from '@/lib/meshVolume';

let occtPromise = null;

function loadOcct() {
  if (!occtPromise) {
    if (typeof occtimportjs !== 'function') {
      throw new Error('STEP 변환기(occt-import-js)를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요');
    }
    occtPromise = occtimportjs({ locateFile: () => occtWasmUrl }).catch((e) => {
      occtPromise = null;
      throw new Error(`STEP 변환기(WASM) 로드 실패: ${e?.message || e}`);
    });
  }
  return occtPromise;
}

// 저장 방식이 다른 STEP(gzip 압축 · UTF-16 텍스트)을 변환기가 읽는 일반 텍스트로 바꾼다
async function normalize(bytes) {
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const le = bytes[0] === 0xff && bytes[1] === 0xfe; const be = bytes[0] === 0xfe && bytes[1] === 0xff;
  const noBomLe = bytes[1] === 0 && bytes[3] === 0 && bytes[0] !== 0;
  if (le || be || noBomLe) {
    const text = new TextDecoder(be ? 'utf-16be' : 'utf-16le').decode(bytes);
    return new TextEncoder().encode(text.replace(/^\uFEFF/, ''));
  }
  return bytes;
}

// 확실히 STEP 이 아닌 경우만 미리 막는다. 애매하면 변환기에 맡긴다
function checkHeader(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  if (/ISO-10303-21/i.test(head)) return;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new Error('압축(zip/stpZ) 파일입니다. 압축을 푼 .step/.stp 파일을 올려 주세요');
  const start = head.replace(/^\uFEFF|^\u00EF\u00BB\u00BF/, '').trimStart();
  if (/^<(\?xml|!doctype|html|error)/i.test(start) && !/ISO-10303-28|iso_10303_28/i.test(start)) throw new Error('도면 대신 오류 응답(웹 문서)이 들어 있습니다. 원본 도면을 다시 내려받아 올려 주세요');
  if (/ISO-10303-28|iso_10303_28/i.test(start)) throw new Error('STEP-XML(ISO-10303-28) 형식은 지원하지 않습니다. CAD 에서 AP214/AP242 STEP(.step)으로 다시 내보내 주세요');
}

// 파일이 실제로 무엇으로 시작하는지 (원인 확인용)
function startOf(bytes) {
  const text = new TextDecoder('latin1').decode(bytes.subarray(0, 40)).replace(/[^\x20-\x7e]/g, '·');
  const hex = Array.from(bytes.subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join(' ');
  return `파일 시작: "${text}" [${hex}]`;
}

// OpenCascade 내부 오류는 숫자 포인터나 Aborted(...) 로 오므로 읽을 수 있는 문장으로 바꾼다
function describe(e) {
  const msg = String(e?.message ?? e ?? '');
  if (/out of memory|OOM|Cannot enlarge memory|Array buffer allocation failed/i.test(msg)) return '메모리 부족 (형상이 너무 크거나 복잡함)';
  if (/^\d+$/.test(msg)) return `OpenCascade 내부 예외 (코드 ${msg})`;
  return msg || '원인 불명';
}

function readStep(occt, bytes, deflection, angular) {
  return occt.ReadStepFile(bytes, {
    linearUnit: 'millimeter',
    linearDeflectionType: 'absolute_value',
    linearDeflection: deflection,
    angularDeflection: angular,
  });
}

self.onmessage = async (event) => {
  const { buffer, deflection = 0.1, angular = 0.25, maxParts = 500 } = event.data || {};

  try {
    const startedAt = performance.now();
    const bytes = await normalize(new Uint8Array(buffer));
    checkHeader(bytes);

    let occt = await loadOcct();
    self.postMessage({ type: 'progress', phase: 'parsing', percent: 10 });

    let result = null;
    let failure = '';
    try {
      result = readStep(occt, bytes, deflection, angular);
    } catch (e) {
      failure = describe(e);
    }
    // 실패하면 변환기를 새로 띄워 한 단계 거칠게 한 번 더 읽는다 (내부 예외 · 메모리 부족 대응)
    if (!result?.success) {
      occtPromise = null;
      occt = await loadOcct();
      try {
        result = readStep(occt, bytes, Math.max(deflection * 5, 0.5), angular);
      } catch (e) {
        failure = describe(e);
        result = null;
      }
    }
    if (!result?.success) {
      throw new Error(failure
        ? `STEP 변환 중 오류: ${failure}`
        : `STEP 내용을 해석하지 못했습니다. 손상된 파일이거나 STEP 이 아닌 파일일 수 있습니다. CAD 에서 AP214/AP242 STEP 으로 다시 내보내 주세요 (${startOf(bytes)})`);
    }

    const meshes = result.meshes || [];
    if (meshes.length > maxParts) {
      throw new Error(`부품 수가 상한(${maxParts}개)을 초과했습니다: ${meshes.length}개`);
    }

    const parts = [];
    // 메시는 TypedArray 로 담아 buffer 를 transfer 한다 —
    // 일반 배열로 복사하면 42부품 규모에서 메모리가 폭증해 탭이 죽는다.
    const transfers = [];

    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i];
      const rawPositions = mesh.attributes?.position?.array || [];
      const rawIndices = mesh.index?.array || [];

      if (rawPositions.length === 0 || rawIndices.length === 0) continue;

      const positions = rawPositions instanceof Float32Array ? rawPositions : new Float32Array(rawPositions);
      const indices = rawIndices instanceof Uint32Array ? rawIndices : new Uint32Array(rawIndices);

      const metrics = analyzeMesh(positions, indices);

      parts.push({
        part_name: mesh.name || `PART_${i + 1}`,
        ...metrics,
        ...(Array.isArray(mesh.color) ? { color: mesh.color } : {}), // 도면에 저장된 색 (0~1 RGB)
        mesh: { positions, indices },
      });
      transfers.push(positions.buffer, indices.buffer);

      self.postMessage({
        type: 'progress',
        phase: 'analyzing',
        percent: 10 + Math.round(((i + 1) / meshes.length) * 85),
      });
    }

    if (!parts.length) {
      throw new Error('도면은 읽었지만 3D 솔리드 형상이 없습니다 (선·면만 있는 도면). 솔리드가 들어 있는 STEP 으로 내보내 주세요');
    }

    self.postMessage({
      type: 'done',
      parts,
      elapsed_ms: Math.round(performance.now() - startedAt),
    }, transfers);
  } catch (error) {
    self.postMessage({ type: 'error', message: error?.message || `STEP 파싱 실패: ${describe(error)}` });
  }
};