// 웹 소개서(public/brochure/) 검산: 깨진 그림·링크·목차, 미리보기 태그, 짧은 주소, 요금·법인명·기능 수가 앱과 같은지 본다.
import assert from 'node:assert/strict';
import { access, readFile, stat } from 'node:fs/promises';
import { brochurePath } from '../src/lib/brochurePath.js';

const DIR = 'public/brochure/';
const html = Object.fromEntries(await Promise.all(['service', 'company'].map(async (k) => [k, await readFile(`${DIR}${k}.html`, 'utf8')])));
const templates = await readFile('src/lib/contractTemplates.js', 'utf8');
const css = await readFile(`${DIR}brochure.css`, 'utf8');
let n = 0;
const ok = (v, msg) => { assert.ok(v, msg); n += 1; };

for (const [k, h] of Object.entries(html)) {
  const url = `https://aegistrade.biz/brochure/${k}.html`;
  ok(h.includes(`<link rel="canonical" href="${url}">`) && h.includes(`property="og:url" content="${url}"`), `${k}: 대표 주소`);
  ok(h.includes('name="robots" content="noindex'), `${k}: 검색 제외`);
  ok(h.includes(`content="https://aegistrade.biz/brochure/img/og-${k}.jpg"`), `${k}: 미리보기 그림`);
  const size = (await stat(`${DIR}img/og-${k}.jpg`)).size;
  ok(size > 10_000 && size < 300_000, `${k}: 미리보기 그림 크기 ${size}`);
  const ids = [...h.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  ok(new Set(ids).size === ids.length, `${k}: 겹치는 id`);
  for (const [, href] of h.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (href.startsWith('#')) ok(ids.includes(href.slice(1)), `${k}: 목차 ${href}`);
    else if (!/^(https?:|mailto:|\/)/.test(href)) { await access(DIR + href); n += 1; }
  }
  for (const [tag] of h.matchAll(/<img[^>]*>/g)) ok(/ alt="[^"<>]+"/.test(tag) && / width="\d+" height="\d+"/.test(tag), `${k}: 그림 설명·크기 ${tag}`);
  ok(h.includes(`utm_source=brochure&amp;utm_medium=web&amp;utm_campaign=${k}#contact`), `${k}: 문의 버튼`);
  ok(h.includes('mailto:lee@aegistrade.biz'), `${k}: 이메일`);
}
const list = html.service.slice(html.service.indexOf('id="all"'), html.service.indexOf('id="process"'));
ok(html.service.includes(`전체 기능 ${(list.match(/<li/g) || []).length}가지`), '제목의 기능 수가 목록과 같아야 한다');
for (const price of ['150만원', '300만원', '500만원', '50만원', '40만원', '30만원']) ok(html.service.includes(price), `요금 ${price}`);
const zh = /[\u4e00-\u9fff]+有限公司/.exec(html.company)?.[0];
ok(zh && templates.includes(zh), '중국 법인명이 계약서 양식과 같아야 한다');
ok(css.includes('@media print'), '인쇄 모양');
assert.equal(brochurePath('/brochure'), '/brochure/service.html');
assert.equal(brochurePath('/brochure/company/'), '/brochure/company.html');
for (const p of ['/brochure/service.html', '/brochure/x', '/brochures', '/']) assert.equal(brochurePath(p), null, p);
console.log(`웹 소개서 검산 ${n + 6}개 통과`);
