// 검산용 가짜 Base44 SDK: globalThis.__db(엔티티별 배열)·__user·__llm·__connToken 을 쓴다
let seq = 0;
const match = (r, q) => Object.entries(q || {}).every(([k, v]) => (v && typeof v === 'object' && '$in' in v ? v.$in.includes(r[k]) : r[k] === v));
const sortBy = (rows, sort) => { if (!sort) return rows; const d = sort.startsWith('-'); const f = sort.replace(/^-/, ''); return [...rows].sort((a, b) => ((a[f] ?? '') > (b[f] ?? '') ? 1 : (a[f] ?? '') < (b[f] ?? '') ? -1 : 0) * (d ? -1 : 1)); };
// 시험용: globalThis.__realistic 이 켜져 있으면 기록을 복사해 돌려주고 매번 조금 기다린다 (실제 서버처럼 동시에 고칠 때의 어긋남을 흉내)
const real = async (v) => { if (!globalThis.__realistic) return v; await new Promise((r) => setTimeout(r, Math.random() * 3)); return structuredClone(v); };
const entity = (name) => { const e = rawEntity(name); return globalThis.__realistic ? Object.fromEntries(Object.entries(e).map(([k, f]) => [k, async (...a) => { await real(); return real(await f(...a)); }])) : e; };
const rawEntity = (name) => ({
  list: async (sort, limit) => sortBy([...(globalThis.__db[name] ||= [])], sort).slice(0, limit || 1000),
  // filter(q, '정렬', 개수) 는 배열, filter(q, { sort, limit, cursor }) 는 한 쪽 { items, next_cursor } (새 SDK 의 쪽 나누기)
  filter: async (q, sort, limit) => {
    // 시험용: 목록 조회가 늦은 값을 돌려주는 상황 흉내 (globalThis.__staleFilter[엔티티] = 옛 기록 배열)
    if (globalThis.__staleFilter?.[name] && !(sort && typeof sort === 'object')) return globalThis.__staleFilter[name];
    if (sort && typeof sort === 'object') { const rows = sortBy((globalThis.__db[name] ||= []).filter((r) => match(r, q)), sort.sort); return { items: rows.slice(0, sort.limit || 1000), next_cursor: null }; }
    return sortBy((globalThis.__db[name] ||= []).filter((r) => match(r, q)), sort).slice(0, limit || 1000);
  },
  updateMany: async (q, ops) => { const rows = (globalThis.__db[name] ||= []).filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, ops?.$set || {})); return { updated: rows.length, has_more: false }; },
  get: async (id) => { const r = (globalThis.__db[name] || []).find((x) => x.id === id); if (!r) throw Object.assign(new Error('not found'), { status: 404 }); return r; },
  create: async (d) => { const r = { id: `${name}-${++seq}`, created_date: new Date().toISOString(), ...d }; (globalThis.__db[name] ||= []).push(r); return r; },
  update: async (id, d) => { const r = globalThis.__db[name].find((x) => x.id === id); Object.assign(r, d); return r; },
  bulkCreate: async (rows) => Promise.all(rows.map((d) => entity(name).create(d))),
  bulkUpdate: async (rows) => { (globalThis.__bulkUpdates ||= []).push({ name, n: rows.length }); return Promise.all(rows.map(({ id, ...d }) => entity(name).update(id, d))); },
  delete: async (id) => { globalThis.__db[name] = (globalThis.__db[name] || []).filter((x) => x.id !== id); return {}; },
});
export function createClientFromRequest() {
  const entities = new Proxy({}, { get: (_, n) => entity(n) });
  return {
    auth: { me: async () => globalThis.__user },
    users: { inviteUser: async (email, role) => { (globalThis.__invites ||= []).push({ email, role }); return {}; } },
    entities,
    asServiceRole: { entities, connectors: { getConnection: async (type) => ({ accessToken: globalThis.__connToken || `token-${type}` }) }, integrations: { Core: { InvokeLLM: async (a) => globalThis.__llm(a), UploadPrivateFile: async ({ file }) => { if (!globalThis.__files) return { file_uri: `private://${file.name}` }; const uri = `private://${++seq}-${file.name}`; globalThis.__files[uri] = new Uint8Array(await file.arrayBuffer()); return { file_uri: uri }; }, GenerateImage: async (a) => (globalThis.__img ? globalThis.__img(a) : { url: 'https://img.example/render.png' }), CreateFileSignedUrl: async ({ file_uri }) => ({ signed_url: globalThis.__signed ? globalThis.__signed(file_uri) : `https://files.example/${file_uri}` }), SendEmail: async (m) => { (globalThis.__emails ||= []).push(m); return {}; } } } },
  };
}
