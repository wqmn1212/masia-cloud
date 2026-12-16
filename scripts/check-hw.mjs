// 실제 회로도·PCB 내보내기 검산: 기능 목록 → 넷리스트 → KiCad 회로도·기판·DXF
// 실행: npm run check:hw
// KiCad 7(kicad-cli, pcbnew 파이썬)이 있으면 회로도를 KiCad 로 다시 읽어 넷리스트가 같은지, 기판을 열어 DRC 를 돌린다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildHardware, hwBom } from '../src/lib/hw/netlist.js';
import { toKicadPro, toDxf } from '../src/lib/hw/kicad.js';
import { buildHwPackage } from '../src/lib/hw/exportHw.js';
import { parse, kids, kid, str } from '../src/lib/hw/sexpr.js';
import { pinPlan, pinProblems, makeFeature } from '../src/lib/devkit/features.js';
import * as lib from '../src/lib/hw/kicadLib.data.js';

let pass = 0;
const fails = [];
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`✓ ${name}`); } else { fails.push(name); console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`); } };
const has = (cmd) => { try { execFileSync('which', [cmd], { stdio: 'ignore' }); return true; } catch { return false; } };
const kicad = has('kicad-cli');
const pcbnewOk = (() => { try { execFileSync('/usr/bin/python3', ['-c', 'import pcbnew'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hw-'));

const F = (kind, name, extra = {}) => ({ ...makeFeature(kind, name), ...extra });
const lampFeatures = [
  F('light', '전면 기상등', { id: 'f_front', face: 'front', power_w: 5 }), F('light', '후면 수면등', { id: 'f_rear', face: 'rear', power_w: 1.8 }),
  F('display', '호박색 시계', { id: 'f_clock' }), F('encoder', '다이얼 버튼', { id: 'f_dial' }), F('switch', '수면 모드 토글', { id: 'f_sleep' }), F('button', '블루투스 버튼', { id: 'f_bt' }),
  F('temp', '전면 LED 판 온도', { id: 'f_ntc_f', watch: 'f_front' }), F('temp', '후면 LED 판 온도', { id: 'f_ntc_r', watch: 'f_rear' }),
];
const lampRules = [{ id: 'r1', type: 'schedule', src: 'f_sleep', dst: '*' }];
const humidFeatures = [F('heater', '후막 히터 48 W', { power_w: 48 }), F('water', '수위 감지'), F('temp', '히터 온도'), F('button', '전원 버튼'), F('button', '모드 버튼'), F('led', '동작 표시등'), F('tilt', '넘어짐 감지'), F('buzzer', '알림 부저')];
const toyFeatures = [F('battery', '배터리'), F('motor', '구동 모터'), F('servo', '팔 서보'), F('relay', '외부 릴레이'), F('analog', '볼륨 다이얼'), F('lid', '뚜껑'), F('button', '버튼'), F('custom', '명령')];

// 1. 핀 계획
{
  const c3 = pinPlan(lampFeatures, 'esp32c3', lampRules);
  const p3 = pinProblems(c3.features, 'esp32c3', c3.i2c);
  check('무니스 조명 기능(조명 2·시계·다이얼·토글·버튼·NTC 2)은 ESP32-C3 로는 핀이 모자라다고 알린다', p3.some((t) => /핀이 (없|남지)/.test(t)), p3.join(' / '));
  const s3 = pinPlan(lampFeatures, 'esp32s3', lampRules);
  check('ESP32-S3 면 시계 I2C·다이얼 A/B·표시 4핀까지 충돌 없이 배정', pinProblems(s3.features, 'esp32s3', s3.i2c).length === 0 && s3.i2c && s3.features.find((f) => f.kind === 'encoder').pins.a != null, JSON.stringify(s3.i2c));
}

// 뷰티 디바이스: RF + EMS + LCD (S3, 손잡이형 40×110 mm) / 미세전류 + EP + 포토모스 (S3, 기본 사각)
const beautyFeatures = [F('button', '전원 버튼'), F('button', '모드 버튼'), F('led', '모드 표시'), F('rf', 'RF 고주파'), F('ems', 'EMS'), F('lcd', '화면'), F('battery', '배터리'), F('temp', '피부 온도')];
const beauty2Features = [F('button', '전원 버튼'), F('mc', '미세전류', { hv_v: 15 }), F('ep', '일렉트로포레이션'), F('photomos', '전극 전환'), F('led', '동작 표시'), F('battery', '배터리')];
{
  const s3 = pinPlan(beautyFeatures, 'esp32s3');
  check('뷰티(RF·EMS·LCD): S3 에서 출력 전원 핀을 먼저 잡고 감지 핀은 ADC 로, 충돌 없음', s3.hv && Number.isInteger(s3.hv.en) && s3.hv.v === 24 && pinProblems(s3.features, 'esp32s3', s3.i2c, s3.hv).length === 0 && s3.features.filter((f) => f.pins?.sense != null).every((f) => [1, 2, 4, 5, 6, 7, 8, 9, 10].includes(f.pins.sense)), JSON.stringify(s3.hv));
  const c3 = pinPlan(beautyFeatures, 'esp32c3');
  check('뷰티(RF·EMS·LCD): C3 로는 핀이 모자라다고 알린다', pinProblems(c3.features, 'esp32c3', c3.i2c, c3.hv).some((t) => /핀이 (없|남지)/.test(t)));
  const hw = buildHardware({ mcu: 'esp32s3', supply_v: 5, features: beautyFeatures }, { symbols: lib.SYMBOLS });
  const fb = hw.comps.find((c) => c.block === 'hv' && c.conns[1] === '+VHV' && c.conns[2] === 'HV_FB');
  const vout = 0.6 * (1 + parseFloat(fb.value) * (/k$/.test(fb.value) ? 1000 : 1) / 10000);
  check(`뷰티: 승압 MT3608 출력 설정 ${fb.value} → ${vout.toFixed(1)} V (목표 24 V ±5 %), EN 풀다운·블리더, +VHV 전원 플래그`, Math.abs(vout - 24) / 24 < 0.05 && hw.comps.some((c) => c.conns[1] === 'HV_EN' && c.conns[2] === 'GND') && hw.powerFlags.includes('+VHV') && hw.pinMap.some((p) => p.net === 'HV_EN'));
  const ems = hw.comps.filter((c) => c.block.startsWith('f_') && Object.values(c.conns).some((n) => /^EMS1_/.test(n)));
  const pm = ems.filter((c) => c.part.value === 'AO3401A'), nm = ems.filter((c) => c.part.value === 'AO3400A');
  check('뷰티 EMS: H-브리지 P-MOSFET 2(소스 +VHV)·N-MOSFET 2(소스 정전류 싱크) · +방향은 위 A + 아래 B 를 켠다', pm.length === 2 && pm.every((c) => c.conns[2] === '+VHV') && nm.length === 2 && nm.every((c) => c.conns[2] === 'EMS1_CC') && nm.find((c) => c.conns[3] === 'EMS1_OB') && hw.comps.some((c) => c.conns[1] === 'EMS1_PA' && c.conns[2] === 'EMS1_NB'));
  const rf = hw.comps.filter((c) => Object.values(c.conns).some((n) => /^RF1_/.test(n)));
  check('뷰티 RF: 게이트 드라이버 IN−(버스트)는 3.3 V 풀업으로 기본 꺼짐, 100 V MOSFET · 0.1 Ω 감지', rf.some((c) => c.part.value === 'UCC27511ADBVR' && c.conns[5] === 'RF1_OFF') && rf.some((c) => c.conns[1] === '+3V3' && c.conns[2] === 'RF1_OFF') && rf.some((c) => c.part.value === 'IRFR3410') && rf.some((c) => c.value === '0.1'));
}

// nRF52840 · STM32G031: 핀 이름(P0.05 · PA5), 예약 핀, STM32 타이머 주파수, 회로의 리셋·SWD·USB
{
  const fs = [F('button', '전원'), F('led', '상태'), F('motor', '모터'), F('rf', 'RF'), F('lcd', '화면'), F('battery', '배터리'), F('temp', '온도')];
  const n = pinPlan(fs, 'nrf52840');
  check('nRF52840: PWM 기능은 P0 핀, 예약 핀(리셋 P0.18·크리스털 P0.00/01) 피함, 충돌 없음', pinProblems(n.features, 'nrf52840', n.i2c, n.hv).length === 0 && n.features.filter((f) => ['led', 'motor', 'rf'].includes(f.kind)).every((f) => f.pin < 32) && !n.features.some((f) => [0, 1, 18].includes(f.pin)));
  const s = pinPlan(fs, 'stm32g031');
  const sp = pinProblems(s.features, 'stm32g031', s.i2c, s.hv);
  const T = { 8: 'TIM1', 11: 'TIM1', 15: 'TIM2', 19: 'TIM2', 20: 'TIM3', 21: 'TIM3', 24: 'TIM16', 25: 'TIM17' };
  const pw = s.features.flatMap((f) => [f.kind === 'led' || f.kind === 'motor' || f.kind === 'rf' || f.kind === 'lcd' ? [f.pin, f.kind] : null, f.pins?.gate != null ? [f.pins.gate, 'gate'] : null].filter(Boolean));
  check('STM32G031: PWM 기능·RF 버스트는 타이머 핀, 같은 타이머에 다른 주파수 없음, SWD·USB-시리얼 핀 피함', sp.length === 0 && pw.every(([p]) => T[p]) && !s.features.some((f) => [2, 3, 13, 14].includes(f.pin)), `${sp.join(' / ')} ${JSON.stringify(pw)}`);
  const bad = pinProblems([{ ...F('led', 'LED'), pin: 15 }, { ...F('motor', '모터'), pin: 19 }], 'stm32g031');
  check('STM32G031: 직접 고른 핀이 같은 타이머(TIM2)에 1 kHz·20 kHz 면 알린다', bad.some((t) => /TIM2/.test(t)));
  const hn = buildHardware({ mcu: 'nrf52840', supply_v: 5, features: fs.slice(0, 3) }, { symbols: lib.SYMBOLS });
  const mod = hn.comps.find((c) => c.part.value === 'MDBT50Q-1MV2');
  const nm = (name) => mod.conns[lib.SYMBOLS[mod.part.sym].pins.find((p) => p.name === name).num];
  check('nRF52840 회로: VDD·VDDH 3.3 V, USB D±·VBUS 모듈로, SWD 커넥터, 리셋 P0.18, 32 kHz 크리스털', nm('VDD') === '+3V3' && nm('VDDH') === '+3V3' && nm('D+') === 'USB_DP' && nm('VBUS') === 'VBUS' && nm('SWDIO') === 'SWDIO' && nm('P0.18') === 'NRST' && nm('P0.00') === 'XL1' && hn.comps.some((c) => /SWD/.test(c.value)));
  const hs = buildHardware({ mcu: 'stm32g031', supply_v: 5, features: fs.slice(0, 3) }, { symbols: lib.SYMBOLS });
  const st = hs.comps.find((c) => c.part.value === 'STM32G031C8T6');
  const sn = (name) => st.conns[lib.SYMBOLS[st.part.sym].pins.find((p) => p.name === name).num];
  check('STM32G031 회로: VDD·VREF+ 3.3 V, NRST(PF2)·SWD(PA13·PA14), CH340 USB-시리얼(PA2 TX·PA3 RX)', sn('VDD') === '+3V3' && sn('VREF+') === '+3V3' && sn('VSS') === 'GND' && sn('PF2') === 'NRST' && sn('PA13') === 'SWDIO' && sn('PA2') === 'U0TXD' && hs.comps.some((c) => c.part.value === 'CH340C' && c.conns[3] === 'U0TXD'));
}

const lampMd = { template: 'round_lamp', params: {} };
const cases = [
  { name: '무니스 조명 (S3 · 12 V · 원형 받침대, 한 기판)', key: 'lamp', dev: { mcu: 'esp32s3', supply_v: 12, features: lampFeatures, rules: lampRules, mold_design: lampMd }, tight: true },
  { name: '무니스 조명 (S3 · 12 V · LED 구동 기판 분리)', key: 'lamp2', dev: { mcu: 'esp32s3', supply_v: 12, features: lampFeatures, rules: lampRules, mold_design: lampMd, hw: { split: ['light'] } } },
  { name: '가열식 가습기 (C3 · 12 V · 사각 하우징)', key: 'humid', dev: { mcu: 'esp32c3', supply_v: 12, features: humidFeatures, mold_design: { template: 'box', params: { width: 140, depth: 110, pcb_w: 110, pcb_d: 80, usb: 'hole' } } } },
  { name: '배터리 장난감 (ESP32 클래식 · 5 V · 원통)', key: 'toy', dev: { mcu: 'esp32', supply_v: 5, features: toyFeatures, mold_design: { template: 'cylinder', params: { dia: 140, pcb_d: 110, outlet_d: 0 } } } },
  { name: '뷰티 RF·EMS·LCD (S3 · 배터리 · 40×110 mm)', key: 'beauty', dev: { mcu: 'esp32s3', supply_v: 5, features: beautyFeatures, hw: { board_mm: [40, 110] } } },
  { name: '뷰티 미세전류·EP·포토모스 (S3 · 배터리 · 기본 사각)', key: 'beauty2', dev: { mcu: 'esp32s3', supply_v: 5, features: beauty2Features } },
  { name: 'nRF52840 웨어러블 (배터리 · 버튼·LED·진동·온도·EMS)', key: 'nrf', dev: { mcu: 'nrf52840', supply_v: 5, features: [F('button', '전원'), F('led', '상태'), F('motor', '진동'), F('battery', '배터리'), F('temp', '온도'), F('ems', 'EMS')] } },
  { name: 'STM32G031 무선 없는 기기 (12 V · 히터·팬·버튼·LED·온도·부저)', key: 'stm32', dev: { mcu: 'stm32g031', supply_v: 12, features: [F('heater', '히터', { power_w: 24 }), F('motor', '팬'), F('button', '전원'), F('button', '모드'), F('led', '표시등'), F('temp', '온도'), F('buzzer', '부저')] } },
  { name: '외장 없음 (기본 사각 기판)', key: 'plain', dev: { mcu: 'esp32c3', supply_v: 5, features: [F('button', '버튼'), F('led', 'LED')] } },
];

for (const cs of cases) {
  const pkg = buildHwPackage({ device_name: cs.key.toUpperCase(), ...cs.dev }, lib, { title: cs.key, seed: cs.key });
  const hw = pkg.hw;
  const refs = new Set(hw.comps.map((c) => c.ref));
  check(`${cs.name}: 부품 ${hw.comps.length}개·넷 ${hw.nets.size}개·기판 ${pkg.boards.length}장, 참조 번호 중복 없음, 한 곳만 연결된 넷 없음`, refs.size === hw.comps.length && !hw.notes.some((n) => /한 곳에만/.test(n)), hw.notes.join(' / '));
  const badPin = [];
  for (const c of hw.comps) {
    if (!c.part.sym) continue;
    const symPins = c.part.sym.startsWith('custom:') ? null : new Set(lib.SYMBOLS[c.part.sym].pins.map((p) => p.num));
    const pads = new Set(lib.FOOTPRINTS[c.part.fp].pads.map((p) => p.num));
    for (const pin of Object.keys(c.conns)) if ((symPins && !symPins.has(pin)) || !pads.has(pin)) badPin.push(`${c.ref}.${pin}`);
  }
  check(`${cs.name}: 연결한 핀이 모두 기호 핀·실장 패드 번호와 맞다`, badPin.length === 0, badPin.join(', '));
  const smt = pkg.bom.filter((r) => r.smt);
  check(`${cs.name}: 부품표 ${pkg.bom.length}줄, SMT ${smt.length}줄 중 LCSC 번호 ${smt.filter((r) => r.lcsc).length}줄`, pkg.bom.length > 5 && smt.every((r) => !r.lcsc || /^C\d+$/.test(r.lcsc)));
  if (pkg.boards.length > 1) {
    const link = hw.comps.filter((c) => c.block.startsWith('link_'));
    check(`${cs.name}: 두 기판을 잇는 커넥터가 양쪽에 같은 핀 배치로 있다 (${link[0]?.note})`, link.length === 2 && JSON.stringify(link[0].conns) === JSON.stringify(link[1].conns) && link[0].board !== link[1].board);
  }
  for (const b of pkg.boards) {
    const tag = `${cs.name}${pkg.boards.length > 1 ? ` [${b.name}]` : ''}`;
    const dxf = toDxf(b.layout);
    check(`${tag}: DXF 외곽 선 ${b.layout.outline.length}개 + 구멍 ${b.layout.holes.length}개 (mm)`, (dxf.match(/\nLINE\n8\nOUTLINE/g) || []).length === b.layout.outline.length && (dxf.match(/\nCIRCLE\n8\nHOLES/g) || []).length === b.layout.holes.length && /\$INSUNITS\n70\n4/.test(dxf));
    const pl = b.pcb.place;
    console.log(`   기판 ${b.layout.size.join('×')} mm, 면적 ${Math.round(b.layout.area)} mm², 부품 자리 합 ${Math.round(pl.usedArea)} mm² (${Math.round(pl.density * 100)} %), 뒷면 ${pl.bottom.length}개, 못 넣음 ${pl.outside.join(', ') || '없음'}${pl.clash.length ? `, 앵커 겹침 ${pl.clash.join(', ')}` : ''}`);
    if (cs.tight) check(`${tag}: 한 기판이면 부품이 넘친다고 알린다 (LED 구동 기판을 나누라는 근거)`, pl.outside.length > 0 || pl.density > 0.75);
    else check(`${tag}: 부품이 모두 기판 안에 들어가고 외장 구멍 자리끼리 겹치지 않는다`, pl.outside.length === 0 && pl.clash.length === 0, `${pl.outside.join(', ')} | ${pl.clash.join(', ')}`);
    const dir = path.join(tmp, b.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${b.slug}.kicad_sch`), b.sch.text);
    fs.writeFileSync(path.join(dir, `${b.slug}.kicad_pcb`), b.pcb.text);
    fs.writeFileSync(path.join(dir, `${b.slug}.kicad_pro`), toKicadPro(b.slug));
    if (kicad) {
      execFileSync('kicad-cli', ['sch', 'export', 'netlist', '-o', path.join(dir, 'k.net'), path.join(dir, `${b.slug}.kicad_sch`)], { stdio: 'ignore' });
      const net = parse(fs.readFileSync(path.join(dir, 'k.net'), 'utf8'))[0];
      const theirs = {};
      for (const n of kids(kid(net, 'nets'), 'net')) {
        const name = str(kid(n, 'name')[1]).replace(/^\//, '');
        const nodes = kids(n, 'node').map((x) => `${str(kid(x, 'ref')[1])}.${str(kid(x, 'pin')[1])}`).filter((x) => !x.startsWith('#'));
        if (nodes.length && !/^(unconnected|Net-)/.test(name)) theirs[name] = nodes.sort();
      }
      const diff = [];
      for (const [n, list] of b.hw.nets) if (JSON.stringify(list.map((x) => `${x.ref}.${x.pin}`).sort()) !== JSON.stringify(theirs[n] || [])) diff.push(n);
      const extra = Object.keys(theirs).filter((n) => !b.hw.nets.has(n));
      check(`${tag}: KiCad(kicad-cli)가 회로도에서 읽은 넷리스트가 만든 연결과 같다 (넷 ${b.hw.nets.size}개)`, diff.length === 0 && extra.length === 0, `${diff.join(',')} | ${extra.join(',')}`);
    }
    if (pcbnewOk) {
      const py = `
import sys, pcbnew, json
b = pcbnew.LoadBoard(sys.argv[1])
pcbnew.WriteDRCReport(b, sys.argv[2], pcbnew.EDA_UNITS_MILLIMETRES, False)
fps = list(b.GetFootprints())
print(json.dumps({"fps": len(fps), "netted": sum(1 for f in fps for p in f.Pads() if p.GetNetname()), "w": pcbnew.ToMM(b.GetBoardEdgesBoundingBox().GetWidth())}))
`;
      const res = JSON.parse(execFileSync('/usr/bin/python3', ['-c', py, path.join(dir, `${b.slug}.kicad_pcb`), path.join(dir, 'drc.rpt')]).toString().trim().split('\n').pop());
      const rpt = fs.readFileSync(path.join(dir, 'drc.rpt'), 'utf8');
      const kinds = {};
      for (const m of rpt.matchAll(/^\[(\w+)\]/gm)) kinds[m[1]] = (kinds[m[1]] || 0) + 1;
      // 같은 실장 모양 안의 문제(라이브러리 부품 자체의 구멍~패드 간격 등)는 빼고 센다
      const blocks = rpt.split(/\n(?=\[)/).filter((t) => /^\[(clearance|hole_clearance|copper_edge_clearance|solder_mask_bridge|drill_out_of_range|shorting_items)\]/.test(t));
      const hard = blocks.filter((t) => { const owners = [...t.matchAll(/ of ([A-Z]+\d+)/g)].map((m) => m[1]); return !(owners.length >= 2 && owners.every((o) => o === owners[0])); }).length;
      const pads = b.hw.comps.reduce((x, c) => x + Object.keys(c.conns).length, 0);
      check(`${tag}: KiCad(pcbnew)로 열림 — 실장 모양 ${res.fps}개, 넷 붙은 패드 ${res.netted}개, 외곽 폭 ${res.w.toFixed(1)} mm`, res.fps === b.hw.comps.filter((c) => c.part.fp).length + b.layout.holes.filter((h) => h.kind === 'mount').length && res.netted >= pads * 0.9);
      check(`${tag}: DRC 구리 간격·가장자리·솔더마스크 오류 ${hard}개 (2개 이하)`, hard <= 2, JSON.stringify(kinds));
    }
  }
}
if (!kicad || !pcbnewOk) console.log('  (KiCad 7 이 없어 KiCad 재검증은 건너뜀: apt install kicad kicad-symbols kicad-footprints)');
console.log(`\n${pass}개 검산 통과${fails.length ? `, ${fails.length}개 실패` : ''}`);
if (fails.length) process.exit(1);
