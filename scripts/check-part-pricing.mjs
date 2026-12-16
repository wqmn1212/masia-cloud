// 요구사항 → 원가 검산: 단가 찾는 순서(직접 → 팀 단가표 → 기본표 → 추정) · 기판 밖 부품 · 원가 합계 · 서버(부품 제안·웹 단가, 가짜 SDK)
// 실행: npm run check:part-pricing
import assert from 'node:assert/strict';
import * as P from '../src/lib/devkit/partPricing.js';
import { estimateCost } from '../src/lib/devkit/cost.js';
import { makeFeature } from '../src/lib/devkit/features.js';
import { buildHwPackage } from '../src/lib/hw/exportHw.js';
import * as LIB from '../src/lib/hw/kicadLib.data.js';

await import('./fnmock/register.mjs');
const S = await import('../base44/shared/circuitInterview.ts');

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('✓', name); };
const F = (k, name, x = {}) => ({ ...makeFeature(k, name), ...x });
const dev = { device_name: 'B1', mcu: 'esp32s3', supply_v: 5, features: [F('button', '전원'), F('rf', 'RF'), F('ems', 'EMS'), F('lcd', '화면'), F('battery', '배터리'), F('motor', '진동')] };
const pkg = buildHwPackage(dev, LIB, { title: 'B1', seed: 's' });
const boms = pkg.boards.map((b) => ({ board: b.name, rows: b.bom }));

await ok('열쇠 정규화와 기본 단가표 (뷰티 부품 포함, 모르는 것은 null)', () => {
  assert.equal(P.normKey(' mt-3608 (SOT) '), 'MT3608SOT');
  assert.equal(P.tablePrice('MT3608'), 150);
  assert.equal(P.tablePrice('UCC27511ADBVR'), 600);
  assert.equal(P.tablePrice('LCD 모듈 ST7789 240×240'), 4500);
  assert.equal(P.tablePrice('알 수 없는 부품 XYZ'), null);
  assert.equal(P.tablePrice('0603 10k 1%', { generic: true }), 2);
});

await ok('단가 순서: 직접 > 팀 단가표 > 기본표 > 추정, 아무것도 없으면 단가 없음', () => {
  const book = P.bookMap([{ key: 'MT3608', unit_krw: 210, source: 'web', url: 'https://lcsc.com/x' }]);
  const est = { XYZ: { unit_krw: 999, source: 'ai' } };
  assert.deepEqual(P.resolvePrice({ typed: 180, keys: ['MT3608'], text: 'MT3608', book, est }), { unit: 180, source: 'typed' });
  const b = P.resolvePrice({ typed: '', keys: ['MT3608'], text: 'MT3608', book, est });
  assert.equal(b.source, 'book'); assert.equal(b.unit, 210); assert.equal(b.url, 'https://lcsc.com/x');
  assert.equal(P.resolvePrice({ keys: ['UCC'], text: 'UCC27511', book, est }).source, 'table');
  assert.deepEqual(P.resolvePrice({ keys: ['XYZ'], text: 'XYZ', book, est }), { unit: 999, source: 'ai', url: '', est_note: '' });
  assert.deepEqual(P.resolvePrice({ keys: ['NONE'], text: 'NONE', book, est }), { unit: null, source: 'none' });
});

await ok('회로 부품표 단가: 커넥터는 부품 번호로만 맞춘다 (값 "진동" 이 모터 가격이 되지 않게)', () => {
  const plan = P.pricePlan({ boms, dev, book: [] });
  const conn = plan.circuit.find((r) => /JST_PH/.test(r.footprint) && /진동/.test(r.name));
  assert.ok(conn, '진동 모터 커넥터');
  assert.equal(conn.unit, 55);
  const mcu = plan.circuit.find((r) => /ESP32-S3/.test(r.name));
  assert.equal(mcu.unit, 4600);
  assert.ok(plan.circuit.every((r) => r.unit == null || r.unit > 0));
  assert.equal(plan.circuitTotal, Math.round(plan.circuit.reduce((a, r) => a + r.total, 0)));
});

await ok('기판 밖 부품: RF 전극 헤드·LCD 모듈·배터리·모터·전극을 모으고 같은 이름은 합친다', () => {
  const off = P.offboardParts(pkg.hw, dev.features);
  const names = off.map((o) => o.name).join(' | ');
  for (const w of ['RF 트랜스', 'LCD 모듈', '리튬 배터리', 'DC 모터', '금속 전극 (EMS)']) assert.ok(names.includes(w), w);
  const merged = P.mergeOffboard([P.newExtra({ name: 'DC 모터' })], off);
  assert.equal(merged.filter((x) => x.name === 'DC 모터').length, 1);
  assert.equal(merged.length, off.length);
});

await ok('원가: 추가 부품이 개당 원가에 들어가고, 단가 없음·AI 추정을 빠진 것으로 알린다', () => {
  const extra = [P.newExtra({ name: '리튬 배터리 1S', qty: 1 }), P.newExtra({ name: '도금 커버', part_no: 'EH-1', qty: 2 }), P.newExtra({ name: '모르는 부품', qty: 1 })];
  const d = { ...dev, extra_parts: extra, cost_est: { EH1: { unit_krw: 500, source: 'ai' } } };
  const pricing = P.pricePlan({ boms, dev: d, book: [] });
  assert.equal(pricing.extrasTotal, 2500 + 1000);
  assert.deepEqual(pricing.unpriced, ['모르는 부품']);
  assert.deepEqual(pricing.estimated, ['도금 커버']);
  const without = estimateCost({ hwPkg: pkg, pricing: P.pricePlan({ boms, dev, book: [] }) });
  const withX = estimateCost({ hwPkg: pkg, pricing });
  assert.equal(withX.unit - without.unit, 3500);
  assert.ok(withX.missing.some((m) => m.includes('단가 없는 부품 1종')) && withX.missing.some((m) => m.includes('AI 추정 단가 1종')));
  // 웹 단가 찾을 목록: 단가 없음·추정·비싼 기본표 부품, 열쇠 하나에 한 번
  const need = P.needPrice(pricing, { includeTable: true });
  assert.ok(need.some((x) => x.name === '모르는 부품') && need.some((x) => x.name === '도금 커버') && need.some((x) => /ESP32-S3/.test(x.name)));
  assert.equal(new Set(need.map((x) => x.key)).size, need.length);
});

await ok('서버 정리: 제안 부품(이미 있는 것 빼기·범위 중간값)·웹 단가(통화 환산·링크 검사·모르는 열쇠 버림)', () => {
  const parts = S.cleanParts({ parts: [{ name: '리튬 배터리 1S', qty: 1 }, { name: 'M2×6 태핑 나사', qty: 4, category: 'mech', unit_krw_low: 10, unit_krw_high: 20 }, { name: '단상자', category: 'xx', unit_krw_low: 600 }] }, ['리튬 배터리 1S']);
  assert.deepEqual(parts.map((p) => p.name), ['M2×6 태핑 나사', '단상자']);
  assert.equal(parts[0].unit_krw, 15); assert.equal(parts[1].category, 'purchase'); assert.equal(parts[1].unit_krw, 600);
  const pr = S.cleanPrices({ prices: [
    { key: 'MT3608', unit_price: 0.105, currency: 'USD', qty_basis: 1000, url: 'https://www.lcsc.com/product-detail/C84817.html', supplier: 'LCSC', confidence: 'HIGH' },
    { key: 'LCD', unit_price: 18, currency: 'CNY', url: 'javascript:alert(1)' },
    { key: 'NOPE', unit_price: 3, currency: 'USD' }, { key: 'MT3608', unit_price: 9, currency: 'USD' },
  ] }, ['MT3608', 'LCD'], { KRW: 1, USD: 1400, CNY: 200 });
  assert.equal(pr.length, 2);
  assert.equal(pr[0].unit_krw, 147); assert.equal(pr[0].fx, 1400); assert.equal(pr[0].qty_basis, 1000);
  assert.equal(pr[1].unit_krw, 3600); assert.equal(pr[1].url, '');
});

// 서버 함수 (가짜 SDK)
globalThis.__db = { ProtoProject: [{ id: 'p1', tenant_id: 't1' }], ExchangeRate: [{ id: 'x', rate_date: '2026-12-01', usd_krw: 1450, cny_krw: 201 }] };
globalThis.__user = { id: 'u1', tenant_id: 't1', account_tier: 'service' };
const calls = [];
globalThis.__llm = async (a) => {
  calls.push(a);
  if (a.response_json_schema === S.PARTS_SCHEMA) return { parts: [{ name: '실리콘 패킹', qty: 1, category: 'mech', unit_krw_low: 50, unit_krw_high: 150 }] };
  return { prices: [{ key: 'MT3608', unit_price: 0.1, currency: 'USD', url: 'https://lcsc.com/a', supplier: 'LCSC', confidence: 'HIGH' }] };
};
const fn = (await import('../base44/functions/circuitInterview/entry.ts')).default;
const call = async (body) => { const r = await fn(new Request('http://x', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };

await ok('서버 parts: 이미 있는 부품을 알려 주고 제안을 받는다 (Opus)', async () => {
  const r = await call({ action: 'parts', project_id: 'p1', purpose: '얼굴용 RF 뷰티 디바이스', features: 'RF, EMS', have: ['리튬 배터리 1S'], board_mm: [40, 110] });
  assert.equal(r.status, 200);
  assert.equal(r.body.parts[0].unit_krw, 100);
  assert.ok(calls.at(-1).prompt.includes('- 리튬 배터리 1S') && calls.at(-1).prompt.includes('40 × 110') && calls.at(-1).model === 'claude_opus_5_5');
});

await ok('서버 prices: 웹 검색을 켜고, 저장된 최신 환율로 원화를 낸다 · 빈 목록·남의 팀은 막는다', async () => {
  const r = await call({ action: 'prices', project_id: 'p1', items: [{ key: 'MT3608', name: 'MT3608', qty: 1 }] });
  assert.equal(r.status, 200);
  assert.equal(calls.at(-1).add_context_from_internet, true);
  assert.equal(r.body.fx.USD, 1450);
  assert.equal(r.body.prices[0].unit_krw, 145);
  assert.equal((await call({ action: 'prices', project_id: 'p1', items: [] })).status, 400);
  globalThis.__user = { ...globalThis.__user, tenant_id: 'other' };
  assert.equal((await call({ action: 'prices', project_id: 'p1', items: [{ key: 'A', name: 'A' }] })).status, 403);
});

console.log(`\n요구사항 → 원가 검산 ${n}개 통과`);
