// 고객 보기 파일: 제품 모양을 화면에 보여 줄 만큼만 줄여 담은 파일. 만드는 쪽(직원 화면)과 확인하는 쪽(서버)이 같이 쓴다.
// 담는 것은 여기에 적힌 것뿐이다: 이름, 자리, 색, 줄인 모양, 버튼을 누르면 무엇이 켜지는지. 단가·제조사·부품 번호·전기값·원본 도면은 담지 않는다.
//   [ 'AGV1' | 머리글 길이(u32) | 머리글 JSON | 모양… ]   모양 = 점 int16×3 · 면 방향 int8×3 · 삼각형 uint16/uint32×3, 저마다 4바이트에 맞춘다
export const MAGIC = 'AGV1';
export const MAX_VIEW_BYTES = 16 * 1024 * 1024, MAX_VIEW_ITEMS = 600, MAX_VIEW_TRIS = 400000;
const pad = (n: number) => (n + 3) & ~3;
/** 모양 하나가 차지하는 바이트 */
export const meshBytes = (m: any) => pad(m.n * 6) + pad(m.n * 3) + pad(m.f * 3 * (m.i / 8));

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const nums = (a: unknown, n: number) => Array.isArray(a) && a.length === n && a.every(num);
const text = (v: unknown, n: number) => typeof v === 'string' && v.length <= n;
const only = (o: any, keys: string[]) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k));

/** 머리글이 정한 모양대로인지. 맞으면 '', 아니면 까닭 */
export function viewProblem(h: any): string {
  if (!only(h, ['v', 'title', 'note', 'date', 'deep', 'items', 'meshes', 'acts', 'always', 'moves']) || h.v !== 1) return '머리글';
  if (!text(h.title, 80) || !text(h.note, 500) || !text(h.date, 20) || typeof h.deep !== 'boolean') return '제목';
  if (!Array.isArray(h.meshes) || !h.meshes.length || h.meshes.length > MAX_VIEW_ITEMS) return '모양 수';
  for (const m of h.meshes) if (!only(m, ['n', 'f', 'i', 'o', 's']) || !Number.isInteger(m.n) || !Number.isInteger(m.f) || m.n < 3 || m.f < 1 || ![16, 32].includes(m.i) || !nums(m.o, 3) || !num(m.s) || m.s <= 0) return '모양';
  if (h.meshes.reduce((a: number, m: any) => a + m.f, 0) > MAX_VIEW_TRIS) return '삼각형 수';
  if (!Array.isArray(h.items) || !h.items.length || h.items.length > MAX_VIEW_ITEMS) return '부품 수';
  for (const i of h.items) if (!only(i, ['n', 'm', 'p', 'q', 'c']) || !text(i.n, 60) || !Number.isInteger(i.m) || i.m < 0 || i.m >= h.meshes.length || !nums(i.p, 3) || !nums(i.q, 4) || !/^#[0-9a-f]{6}$/i.test(i.c || '')) return '부품';
  const at = (a: unknown) => Array.isArray(a) && a.length <= MAX_VIEW_ITEMS && a.every((k) => Number.isInteger(k) && k >= 0 && k < h.items.length);
  const outs = (a: unknown) => Array.isArray(a) && a.length <= 100 && a.every((o: any) => only(o, ['k', 'items', 'rgb', 'lv', 'ax', 'at', 'ids']) && ['glow', 'spin', 'near'].includes(o.k) && at(o.items) && Array.isArray(o.lv) && o.lv.length >= 1 && o.lv.length <= 3 && o.lv.every(num)
    && (o.k !== 'glow' || nums(o.rgb, 3)) && (o.k !== 'spin' || (nums(o.ax, 3) && nums(o.at, 3) && at(o.ids))));
  if (!Array.isArray(h.acts) || h.acts.length > 50 || !h.acts.every((a: any) => only(a, ['n', 'hit', 'cap', 'mode', 'outs', 'on']) && text(a.n, 60) && at(a.hit) && (a.cap === null || at([a.cap])) && nums(a.on, 3) && ['toggle', 'hold', 'steps'].includes(a.mode) && outs(a.outs))) return '버튼';
  if (!outs(h.always)) return '늘 켜진 것';
  if (!Array.isArray(h.moves) || h.moves.length > 50 || !h.moves.every((m: any) => only(m, ['n', 'item', 'ids', 'kind', 'dir', 'at', 'to']) && text(m.n, 60) && at([m.item]) && at(m.ids) && ['swing', 'slide'].includes(m.kind) && nums(m.dir, 3) && (m.at === null || nums(m.at, 3)) && num(m.to))) return '움직임';
  return '';
}

/** 파일 → { head, at: 모양이 시작하는 자리 }. 정한 형식이 아니거나 남는 바이트가 있으면 오류 */
export function readHead(bytes: Uint8Array) {
  const bad = (why: string) => new Error(`고객 보기 파일이 아닙니다 (${why})`);
  if (bytes.length < 12 || bytes.length > MAX_VIEW_BYTES || String.fromCharCode(...bytes.subarray(0, 4)) !== MAGIC) throw bad('형식');
  const len = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true), at = 8 + pad(len);
  if (len < 2 || at > bytes.length) throw bad('길이');
  let head: any;
  try { head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + len))); } catch { throw bad('머리글'); }
  const why = viewProblem(head);
  if (why) throw bad(why);
  if (at + head.meshes.reduce((a: number, m: any) => a + meshBytes(m), 0) !== bytes.length) throw bad('크기');
  return { head, at };
}

/** @param meshes [{ P: Int16Array, N: Int8Array, F: Uint16Array|Uint32Array }] 머리글의 meshes 와 같은 차례 */
export function writeView(head: any, meshes: any[]) {
  const why = viewProblem(head);
  if (why) throw new Error(`고객 보기 파일을 만들지 못했습니다 (${why})`);
  const json = new TextEncoder().encode(JSON.stringify(head)), start = 8 + pad(json.length), out = new Uint8Array(start + head.meshes.reduce((a: number, m: any) => a + meshBytes(m), 0));
  for (let k = 0; k < 4; k++) out[k] = MAGIC.charCodeAt(k);
  new DataView(out.buffer).setUint32(4, json.length, true);
  out.set(json, 8);
  let p = start;
  for (const m of meshes) for (const a of [m.P, m.N, m.F]) { out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), p); p += pad(a.byteLength); }
  return out;
}

/** 파일 → { head, meshes: [{ V, N, F }] } 화면에 그릴 수 있는 값 */
export function readView(bytes: Uint8Array) {
  const { head, at } = readHead(bytes);
  let p = at;
  const take = (n: number) => { const b = bytes.slice(p, p + n); p += pad(n); return b.buffer; };
  const meshes = head.meshes.map((m: any) => {
    const P = new Int16Array(take(m.n * 6)), D = new Int8Array(take(m.n * 3)), raw = take(m.f * 3 * (m.i / 8)), F = Uint32Array.from(m.i === 16 ? new Uint16Array(raw) : new Uint32Array(raw));
    if (F.some((k) => k >= m.n)) throw new Error('고객 보기 파일이 깨졌습니다');
    return { V: Float32Array.from(P, (v, k) => m.o[k % 3] + v * m.s), N: Float32Array.from(D, (v) => v / 127), F };
  });
  return { head, meshes };
}
