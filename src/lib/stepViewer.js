// 공개 도면 뷰어 (/tools/step-viewer.html) 의 계산과 규칙. 화면·검산이 함께 쓴다.
// 도면 내용은 여기서만 쓰고 밖으로 보내지 않는다. 문의를 보낼 때만 화면이 첨부한다.
// 검산: npm run check:step-viewer

export const PC_LIMIT_MB = 50;
export const PHONE_LIMIT_MB = 10; // 휴대폰은 메모리가 모자라 화면이 꺼질 수 있다
export const SLOW_MB = 10; // 이보다 크면 곡면을 거칠게 읽고 기다림을 안내한다
export const ATTACH_MAX_BYTES = 10 * 1024 * 1024; // 서버(privateAttachments.ts)의 파일당 한도와 같게
export const ATTACH_MAX_FILES = 5;
export const ATTACH_ACCEPT = '.step,.stp,.dwg,.pdf,.jpg,.jpeg,.png,.zip';
export const QUOTE_ACCEPT = `.xlsx,.xls,.csv,.doc,.docx,${ATTACH_ACCEPT}`; // 견적 검증은 견적서 파일도 받는다

// 동의 문구·보관 기간은 base44/shared/viewerInquiry.ts 와 같아야 한다 (검산이 비교)
export const VIEWER_CONSENT = '[필수] 개인정보 수집·이용 동의 — (주)이지스는 제조 문의 상담과 견적 안내를 위해 회사명, 이름, 전화번호, 이메일, 문의 내용과 첨부한 도면을 수집하며, 문의한 날부터 2년 동안 보관한 뒤 파기합니다 (동의를 철회하면 바로 파기). 거래로 이어진 문의는 계약과 법령에 따라 보관합니다. 동의를 거부할 수 있으나, 거부하면 문의를 접수할 수 없습니다.';

export const QUOTE_CONSENT = '[필수] 개인정보 수집·이용 동의 — (주)이지스는 견적 검증 상담과 진행을 위해 회사명, 이름, 전화번호, 이메일, 신청 내용과 첨부한 견적서·도면을 수집하며, 신청한 날부터 2년 동안 보관한 뒤 파기합니다 (동의를 철회하면 바로 파기). 거래로 이어진 신청은 계약과 법령에 따라 보관합니다. 동의를 거부할 수 있으나, 거부하면 신청을 접수할 수 없습니다.';

// 무게를 어림할 재질 (g/cm³)
export const VIEWER_MATERIALS = [
  ['ABS', 1.05], ['PC', 1.2], ['PP', 0.91], ['나일론', 1.14], ['실리콘', 1.15],
  ['알루미늄', 2.7], ['철(강)', 7.85], ['스테인리스', 7.93],
].map(([name, density]) => ({ name, density }));

const PALETTE = ['#7d9cc4', '#c9a06a', '#86b39a', '#b58bb0', '#d08a78', '#8fa3ad', '#a9b36c', '#9a93cf'];
const MB = 1024 * 1024;
export const isStep = (name) => /\.(stp|step)$/i.test(name || '');

/** 고른 파일을 열어도 되는지: 'open' · 'slow'(오래 걸림) · 'attach'(열지 않고 문의에만) · 'type' · 'empty' · 'big' */
export function openPlan(file, phone) {
  if (!isStep(file?.name)) return 'type';
  if (!file.size) return 'empty';
  if (file.size > PC_LIMIT_MB * MB) return 'big';
  if (phone && file.size > PHONE_LIMIT_MB * MB) return 'attach';
  return file.size > SLOW_MB * MB ? 'slow' : 'open';
}

/**
 * 닫힌 도형인지 (면이 빠진 도형은 부피가 틀린다).
 * 닫힌 도형은 x·y·z 세 방향으로 각각 구한 부피가 모두 같다. 면이 빠지면 달라진다.
 */
export function closedVolume(positions, indices) {
  let v = [0, 0, 0];
  let area = 0;
  const o = [positions[0], positions[1], positions[2]]; // 원점에서 먼 도면의 계산 오차를 줄인다
  const s = [0, 0, 0]; // 면적 벡터 합. 닫힌 도형은 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ax = positions[a] - o[0], ay = positions[a + 1] - o[1], az = positions[a + 2] - o[2];
    const bx = positions[b] - o[0], by = positions[b + 1] - o[1], bz = positions[b + 2] - o[2];
    const cx = positions[c] - o[0], cy = positions[c + 1] - o[1], cz = positions[c + 2] - o[2];
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    v[0] += nx * (ax + bx + cx); v[1] += ny * (ay + by + cy); v[2] += nz * (az + bz + cz);
    s[0] += nx; s[1] += ny; s[2] += nz;
    area += Math.hypot(nx, ny, nz);
  }
  v = v.map((x) => x / 6);
  const mean = Math.abs(v[0] + v[1] + v[2]) / 3;
  const spread = Math.max(...v) - Math.min(...v);
  const closed = area > 0 && mean > 1e-7 * (area / 2) ** 1.5 && spread < 0.005 * mean && Math.hypot(...s) / area < 1e-3;
  return { closed, mm3: mean };
}

const hex = (rgb) => `#${rgb.slice(0, 3).map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('')}`;

/** 읽은 부품 → 화면 값. 모두 같은 회색이면 구분되게 색을 나눠 준다 */
export function toViewerParts(raw) {
  const own = new Set(raw.map((p) => (p.color ? hex(p.color) : '')));
  const useOwn = raw.length === 1 || own.size > 1;
  return raw.map((p, i) => {
    const { closed, mm3 } = closedVolume(p.mesh.positions, p.mesh.indices);
    return {
      id: String(i), group: '', material: '', name: String(p.part_name || `부품 ${i + 1}`).slice(0, 80),
      color: useOwn && p.color ? hex(p.color) : PALETTE[i % PALETTE.length],
      size: [p.bbox_x_mm, p.bbox_y_mm, p.bbox_z_mm], closed, volume: mm3 / 1000,
      mesh: { V: p.mesh.positions, F: p.mesh.indices },
    };
  });
}

export function summarize(parts) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { mesh: { V } } of parts) {
    for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { const x = V[i + k]; if (x < min[k]) min[k] = x; if (x > max[k]) max[k] = x; }
  }
  const size = max.map((x, k) => (Number.isFinite(x) ? x - min[k] : 0));
  const open = parts.filter((p) => !p.closed).length;
  return { count: parts.length, size, open, volume: open ? null : parts.reduce((n, p) => n + p.volume, 0), unitWarning: unitWarning(size) };
}

/** 단위(mm·inch·m)를 잘못 내보낸 도면은 크기가 비정상으로 나온다 */
export function unitWarning(size) {
  const big = Math.max(...size);
  if (big > 0 && big < 3) return '전체 크기가 3mm 보다 작습니다. 도면의 단위(mm·inch·m)가 맞는지 확인해 주세요.';
  if (big > 3000) return '전체 크기가 3m 보다 큽니다. 도면의 단위(mm·inch·m)가 맞는지 확인해 주세요.';
  return '';
}

const num = (x) => (x >= 100 ? Math.round(x).toLocaleString('ko-KR') : x >= 10 ? x.toFixed(1) : x.toFixed(2));
export const fmtSize = (s) => `${s.map(num).join(' × ')} mm`;
export const fmtVolume = (v) => `${num(v)} cm³`;
export const fmtWeight = (g) => (g >= 1000 ? `${num(g / 1000)} kg` : `${num(g)} g`);
export const fmtMb = (b) => (b >= MB ? `${(b / MB).toFixed(1)}MB` : `${Math.max(1, Math.round(b / 1024))}KB`);
export const weightOf = (volume, material) => {
  const m = VIEWER_MATERIALS.find((x) => x.name === material);
  return volume != null && m ? volume * m.density : null;
};

/** 문의에 함께 적을 도면 정보 (서버가 다시 정리한다) */
export const drawingFacts = (fileName, sum, material, parts = []) => ({
  name: fileName, size: fmtSize(sum.size), parts: sum.count,
  volume: sum.volume == null ? '' : fmtVolume(sum.volume),
  material: material || '',
  weight: weightOf(sum.volume, material) == null ? '' : fmtWeight(weightOf(sum.volume, material)),
  measured: measuredParts(parts),
});

/** 가견적 계산에 쓰는 부품 수치. 닫히지 않은 도형은 부피를 0 으로 둔다 */
export const measuredParts = (parts) => parts.slice(0, 30).map((p) => ({ name: p.name, size: p.size, volume_cm3: p.closed ? p.volume : 0 }));

/** 붙일 파일 고르기: 종류·개수를 보고, 못 붙인 이유를 돌려준다 */
export function addAttachments(prev, list, accept = ATTACH_ACCEPT) {
  const files = [...prev];
  const refused = [];
  for (const f of Array.from(list || [])) {
    const ext = `.${(f.name.split('.').pop() || '').toLowerCase()}`;
    if (!accept.split(',').includes(ext)) refused.push(`${f.name}: 붙일 수 없는 형식입니다`);
    else if (!f.size) refused.push(`${f.name}: 빈 파일입니다`);
    else if (f.size > PC_LIMIT_MB * MB) refused.push(`${f.name}: ${PC_LIMIT_MB}MB 를 넘습니다`);
    else if (files.some((x) => x.name === f.name && x.size === f.size)) continue;
    else if (files.length >= ATTACH_MAX_FILES) refused.push(`${f.name}: 파일은 ${ATTACH_MAX_FILES}개까지 붙일 수 있습니다`);
    else files.push(f);
  }
  return { files, refused };
}
