// 부품 규격 이름 → 겉 크기(mm). 부품표에 "0603", "SOP-8", "503040" 처럼 규격만 적힌 줄의 크기를 AI 짐작 대신 이 표로 정한다.
// 값은 리드를 포함한 겉 크기의 기준값(높이는 최대에 가까운 값)이다. 제조사마다 조금씩 다르므로 화면에는 '규격 크기'라고 적는다.
export type Pack = { shape: 'box' | 'cyl'; dims: Record<string, number>; pack: string };
const box = (pack: string, l: number, w: number, h: number): Pack => ({ shape: 'box', dims: { l: Math.max(l, w), w: Math.min(l, w), h }, pack });
const cyl = (pack: string, d: number, h: number): Pack => ({ shape: 'cyl', dims: { d, h }, pack });

const CHIP: Record<string, number[]> = { // 가로, 세로, 콘덴서 높이, 저항 높이
  '0201': [0.6, 0.3, 0.3, 0.25], '0402': [1, 0.5, 0.5, 0.35], '0603': [1.6, 0.8, 0.8, 0.45], '0805': [2, 1.25, 1.25, 0.5], '1206': [3.2, 1.6, 1.6, 0.55], '1210': [3.2, 2.5, 2.5, 0.6], '1812': [4.5, 3.2, 2.5, 0.6], '2010': [5, 2.5, 2, 0.6], '2512': [6.4, 3.2, 2, 0.6],
};
const LED: Record<string, number[]> = { 2835: [3.5, 2.8, 0.8], 3528: [3.5, 2.8, 1.9], 5050: [5, 5, 1.6], 5630: [5.7, 3, 0.9], 5730: [5.7, 3, 0.9], 3014: [3, 1.4, 0.8], 4014: [4, 1.4, 0.8], 3030: [3, 3, 0.7], 3535: [3.5, 3.5, 2], 2016: [2, 1.6, 0.7], 1206: [3.2, 1.6, 1.1], '0805': [2, 1.25, 0.8], '0603': [1.6, 0.8, 0.6] };
const XTAL: Record<string, number[]> = { 2016: [2, 1.6, 0.6], 2520: [2.5, 2, 0.6], 3225: [3.2, 2.5, 0.8], 5032: [5, 3.2, 1.2], 7050: [7, 5, 1.4] };
/** [이름 꼴, 가로, 세로, 높이] 위에 있는 것을 먼저 본다 */
const NAMED: [RegExp, number, number, number][] = [
  [/SOT-?23-?(5|6)L?\b|\bTSOP-?(5|6)\b/, 2.9, 2.8, 1.2], [/SOT-?(323|363)\b|\bSC-?70/, 2, 2.1, 0.95], [/SOT-?23\b/, 2.9, 2.4, 1.1], [/SOT-?89/, 4.5, 4.1, 1.5], [/SOT-?223/, 6.5, 7, 1.7],
  [/SOD-?123/, 3.7, 1.6, 1.1], [/SOD-?323/, 2.5, 1.25, 0.95], [/SOD-?523/, 1.6, 0.8, 0.7], [/DO-?214AC|\bSMA\b/, 5.1, 2.6, 2.3], [/DO-?214AA|\bSMB\b/, 5.3, 3.6, 2.3], [/DO-?214AB|\bSMC\b/, 7.9, 5.9, 2.3],
  [/TSSOP-?8\b/, 3, 6.4, 1.2], [/TSSOP-?(14|16)\b/, 5, 6.4, 1.2], [/TSSOP-?20\b/, 6.5, 6.4, 1.2], [/TSSOP-?24\b/, 7.8, 6.4, 1.2], [/TSSOP-?28\b/, 9.7, 6.4, 1.2], [/MSOP-?(8|10)\b/, 3, 4.9, 1.1],
  [/SSOP-?(16|20)\b/, 7.2, 7.8, 2], [/SSOP-?28\b/, 10.2, 7.8, 2], [/\bE?SO(P|IC)?-?8\b/, 4.9, 6, 1.75], [/\bSO(P|IC)?-?14\b/, 8.7, 6, 1.75], [/\bSO(P|IC)?-?16\b/, 9.9, 6, 1.75], [/\bSO(P|IC)?-?20\b/, 12.8, 10.3, 2.65], [/\bSO(P|IC)?-?24\b/, 15.4, 10.3, 2.65], [/\bSO(P|IC)?-?28\b/, 17.9, 10.3, 2.65],
  [/LQFP-?(32|48)\b/, 9, 9, 1.6], [/LQFP-?(44|64)\b/, 12, 12, 1.6], [/LQFP-?100\b/, 16, 16, 1.6], [/LQFP-?144\b/, 22, 22, 1.6],
  [/TO-?252|\bDPAK/, 10, 6.6, 2.4], [/TO-?263|D2PAK/, 15.5, 10.2, 4.6], [/TO-?92\b/, 4.8, 3.8, 5], [/HC-?49S/, 11.5, 4.7, 3.6],
];
const CELL: Record<string, [number, number]> = { 18650: [18.6, 65], 21700: [21.3, 70.5], 14500: [14.2, 50], 16340: [16.5, 34], 26650: [26.2, 65], 14250: [14.5, 25], 18350: [18.5, 35] };
const num = (s: string) => Number(s);

/**
 * 부품 이름·규격 글자에서 겉 크기를 찾는다. 모르면 null
 * @param t    규격·품번·이름을 이어 붙인 글자
 * @param kind 부품 종류 (led · battery · 그 밖). 같은 숫자라도 종류에 따라 크기가 다르다
 * @param about 저항인지 콘덴서인지 가릴 때 볼 글자 (줄 전체)
 */
export function packSize(t: unknown, kind = 'other', about: unknown = t): Pack | null {
  const s = ` ${String(t ?? '').toUpperCase().replace(/[，、]/g, ',')} `;
  if (kind === 'battery') {
    const coin = s.match(/[CBL]I?R(\d{2})(\d{2})\b/), aa = s.match(/\b(AAA|AA)\b/), round = Object.keys(CELL).find((k) => new RegExp(`(^|[^0-9])${k}([^0-9]|$)`).test(s));
    if (coin && num(coin[1]) >= 9 && num(coin[1]) <= 30) return cyl(coin[0].trim(), num(coin[1]), num(coin[2]) / 10);
    if (round) return cyl(round, ...CELL[round]);
    if (aa) return aa[1] === 'AA' ? cyl('AA', 14.5, 50.5) : cyl('AAA', 10.5, 44.5);
    const li = s.match(/(^|[^0-9])(\d{2})(\d{2})(\d{2})(?![0-9])/); // 503040 = 두께 5.0 × 폭 30 × 길이 40
    if (li) { const th = num(li[2]) / 10, w = num(li[3]), l = num(li[4]); if (th >= 1.5 && w >= 8 && l >= 10) return box(`${li[2]}${li[3]}${li[4]}`, l, w, th); }
    return null;
  }
  const code = (tab: Record<string, number[]>) => Object.keys(tab).find((k) => new RegExp(`(^|[^0-9.])${k}(?![0-9.])`).test(s));
  if (kind === 'led') { const k = code(LED); return k ? box(`LED ${k}`, LED[k][0], LED[k][1], LED[k][2]) : null; }
  if (/X-?TAL|CRYSTAL|OSCILLATOR|RESONATOR|수정|발진|晶振/.test(s)) { const k = code(XTAL); if (k) return box(k, XTAL[k][0], XTAL[k][1], XTAL[k][2]); }
  const qfn = s.match(/\b[VUWT]?(?:QFN|DFN|SON|BGA|CSP)[-\s]?\d*[^0-9]{0,4}(\d{1,2}(?:\.\d+)?)\s*[X×*]\s*(\d{1,2}(?:\.\d+)?)/);
  if (qfn) return box(qfn[0].trim(), num(qfn[1]), num(qfn[2]), /BGA|CSP/.test(qfn[0]) ? 1.2 : 0.9);
  const hit = NAMED.find(([re]) => re.test(s));
  if (hit) return box(s.match(hit[0])![0].trim(), hit[1], hit[2], hit[3]);
  const k = code(CHIP);
  if (k) { const c = CHIP[k], a = ` ${String(about ?? '').toUpperCase()} `; return box(k, c[0], c[1], /저항|RES|电阻|(^|\s)R\d|OHM|Ω|\d[KMR]\b/.test(a) && !/콘덴서|커패시터|캐패시터|CAP|电容|UF|NF|PF/.test(a) ? c[3] : c[2]); }
  return null;
}
