// ESP32 가 아닌 MCU 의 펌웨어 (Arduino): nRF52840(Adafruit nRF52 코어 + Bluefruit BLE) · STM32G031(STM32duino, 무선 없음 → 시리얼 명령)
// ESP32 펌웨어(firmware.js)와 같은 규칙·안전 조건·표시등·버튼 동작·뷰티 출력 코드를 쓰고, 핀·PWM·ADC·블루투스만 플랫폼에 맞춘다.
// 아직 없는 것(무선 업데이트·인증 시험 송신·조명 감광·시계·수면 일정·센서 보정 저장)은 firmwareGaps 가 알린다.
import { FEATURE_KINDS, MCUS, ALL_TARGET_KINDS, isOutput, pinPlan, mcuFamily, pinLabel } from './features.js';
import { buildGatt, TYPE_BYTES } from './ble.js';
import { validRules, defaultRules, ALL } from './rules.js';
import { cType, nm, PIN, hasPin, beautyLines, refreshLines, pressLines } from './firmware.js';

/** UUID 문자열 → Bluefruit BLEUuid 용 16바이트 (리틀 엔디언) */
export const uuidBytes = (u) => (String(u).replace(/-/g, '').match(/../g) || []).reverse().map((h) => `0x${h}`).join(', ');

const PWM_KINDS = { led: [1000, 10], motor: [20000, 10], heater: [1000, 10], light: [20000, 10], lcd: [5000, 10] };

function setupCode(c) {
  if (!hasPin(c)) return `  // ${c.name}: 핀이 없습니다 (MCU 를 바꾸거나 핀을 정하세요)`;
  const P = PIN(c);
  switch (c.kind) {
    case 'button': case 'lid': case 'tilt': case 'water': case 'switch': case 'encoder': return `  pinMode(${P}, INPUT_PULLUP);`;
    case 'relay': case 'photomos': return `  pinMode(${P}, OUTPUT);\n  digitalWrite(${P}, LOW);`;
    case 'led': case 'motor': case 'heater': case 'light': return `  pwmBegin(${P}, ${PWM_KINDS[c.kind][0]}, 10);`;
    case 'buzzer': return `  pinMode(${P}, OUTPUT);\n  noTone(${P});`;
    case 'servo': return `  pwmBegin(${P}, 50, 14);\n  servoWrite(${P}, 0);`;
    case 'display': return `  pinMode(${P}, OUTPUT);\n  digitalWrite(${P}, HIGH);  // 시간 표시는 이 MCU 펌웨어에 아직 없음 (OE 높음 = 꺼짐)`;
    case 'rf': return `  pwmBegin(${P}, 1000000, 6);  // 1 MHz 반송파\n  pwmBegin(${PIN(c, 'gate')}, 200, 10);  // 버스트: 드라이버 IN− 높음 = 꺼짐\n  pwmSet(${PIN(c, 'gate')}, 1023);`;
    case 'ems': case 'mc': case 'ep': return `  pwmBegin(${P}, 20000, 10);  // 전류 설정 (RC → 정전류 싱크)\n  pinMode(${PIN(c, 'pa')}, OUTPUT); digitalWrite(${PIN(c, 'pa')}, LOW);\n  pinMode(${PIN(c, 'pb')}, OUTPUT); digitalWrite(${PIN(c, 'pb')}, LOW);`;
    case 'lcd': return `  pwmBegin(${P}, 5000, 10);  // 백라이트\n  lcdInit${c.index}();`;
    default: return '';
  }
}

function driveCode(c) {
  if (!hasPin(c)) return '';
  const P = PIN(c);
  switch (c.kind) {
    case 'relay': case 'photomos': return `digitalWrite(${P}, v ? HIGH : LOW);`;
    case 'led': case 'motor': case 'heater': case 'light': case 'lcd': return `pwmSet(${P}, (uint32_t)(v > 100 ? 100 : v) * 1023 / 100);`;
    case 'buzzer': return `if (v) tone(${P}, v); else noTone(${P});`;
    case 'servo': return `servoWrite(${P}, v > 180 ? 180 : v);`;
    case 'rf': return `if (v > 100) v = 100;\n  pwmSet(${P}, v ? 25 : 0);  // 반송파 듀티 약 40 %\n  pwmSet(${PIN(c, 'gate')}, v ? 1023 - (uint32_t)v * 1023 / 100 : 1023);  // 세기 = 버스트 비율\n  hvUpdate();`;
    case 'ems': case 'mc': case 'ep': return `if (v > 100) v = 100;\n  pwmSet(${P}, v ? (uint32_t)((0.65f + 0.009f * v) * 2.0f / 3.3f * 1023) : 0);  // 베이스 0.65 V + 세기\n  if (!v) { digitalWrite(${PIN(c, 'pa')}, LOW); digitalWrite(${PIN(c, 'pb')}, LOW); }\n  hvUpdate();`;
    default: return '';
  }
}

function readCode(c) {
  if (!hasPin(c)) return '0';
  const P = PIN(c);
  switch (c.kind) {
    case 'button': case 'switch': case 'encoder': return `(uint8_t)(digitalRead(${P}) == LOW)`;
    case 'lid': case 'tilt': case 'water': return `(uint8_t)(digitalRead(${P}) == HIGH)`;
    case 'temp': return `readNtcTenths(${P})`;
    case 'analog': return `(uint16_t)readMv(${P})`;
    case 'battery': return `(uint8_t)batteryPercent(${P})`;
    default: return '0';
  }
}

// 플랫폼 기본 함수: PWM(핀마다 주파수·분해능) · ADC(mV)
const PLATFORM = {
  nrf52: [
    '// PWM: nRF52840 의 PWM 모듈 4개(모듈마다 4채널, 같은 모듈은 같은 주파수). 16 MHz ÷ 분주 ÷ 최댓값',
    'struct PwmSlot { int pin; HardwarePWM* hw; uint16_t top; uint8_t bits; };',
    'PwmSlot pwmSlots[16]; int pwmN = 0; uint32_t pwmFreqOf[HWPWM_MODULE_NUM] = {0};',
    'void pwmBegin(int pin, uint32_t freq, uint8_t bits) {',
    '  for (int i = 0; i < HWPWM_MODULE_NUM; i++) {',
    '    if (pwmFreqOf[i] != 0 && pwmFreqOf[i] != freq) continue;',
    '    uint32_t top = 16000000UL / freq; uint8_t div = 0;',
    '    while (top > 32767 && div < 7) { top >>= 1; div++; }',
    '    if (pwmFreqOf[i] == 0) { HwPWMx[i]->setClockDiv(div); HwPWMx[i]->setMaxValue((uint16_t)top); }',
    '    if (!HwPWMx[i]->addPin(pin)) continue;',
    '    pwmFreqOf[i] = freq;',
    '    pwmSlots[pwmN++] = {pin, HwPWMx[i], (uint16_t)top, bits};',
    '    HwPWMx[i]->writePin(pin, 0);',
    '    return;',
    '  }',
    '  Serial.printf("PWM 모듈이 모자랍니다: 핀 %d (%lu Hz)\\n", pin, (unsigned long)freq);',
    '}',
    'void pwmSet(int pin, uint32_t duty) {',
    '  for (int i = 0; i < pwmN; i++) if (pwmSlots[i].pin == pin) { PwmSlot& s = pwmSlots[i]; s.hw->writePin(pin, (uint16_t)((uint64_t)duty * s.top / ((1UL << s.bits) - 1))); }',
    '}',
    '// ADC: 12비트, 기준 3.0 V',
    'uint32_t readMv(int pin) { return (uint32_t)analogRead(pin) * 3000UL / 4095UL; }',
  ],
  stm32: [
    '// PWM: 핀의 타이머 채널을 찾아 쓴다 (같은 타이머의 핀은 같은 주파수 — 워크벤치 핀 계획이 맞춘다)',
    'struct PwmSlot { uint32_t pin; HardwareTimer* t; uint32_t ch; uint8_t bits; };',
    'PwmSlot pwmSlots[16]; int pwmN = 0;',
    'void pwmBegin(uint32_t pin, uint32_t freq, uint8_t bits) {',
    '  PinName pn = digitalPinToPinName(pin);',
    '  TIM_TypeDef* inst = (TIM_TypeDef*)pinmap_peripheral(pn, PinMap_PWM);',
    '  if (!inst) { Serial.printf("PWM 이 안 되는 핀 %lu\\n", (unsigned long)pin); return; }',
    '  uint32_t ch = STM_PIN_CHANNEL(pinmap_function(pn, PinMap_PWM));',
    '  HardwareTimer* t = nullptr;',
    '  for (int i = 0; i < pwmN; i++) if (pwmSlots[i].t->getHandle()->Instance == inst) t = pwmSlots[i].t;',
    '  if (!t) { t = new HardwareTimer(inst); t->setOverflow(freq, HERTZ_FORMAT); }',
    '  t->setMode(ch, TIMER_OUTPUT_COMPARE_PWM1, pin);',
    '  t->setCaptureCompare(ch, 0, (TimerCompareFormat_t)bits);',
    '  t->resume();',
    '  pwmSlots[pwmN++] = {pin, t, ch, bits};',
    '}',
    'void pwmSet(uint32_t pin, uint32_t duty) {',
    '  for (int i = 0; i < pwmN; i++) if (pwmSlots[i].pin == pin) pwmSlots[i].t->setCaptureCompare(pwmSlots[i].ch, duty, (TimerCompareFormat_t)pwmSlots[i].bits);',
    '}',
    '// ADC: 12비트, VDDA 3.3 V',
    'uint32_t readMv(uint32_t pin) { return (uint32_t)analogRead(pin) * 3300UL / 4095UL; }',
  ],
};

export function portableSketch(dev, { version = '0.2.0' } = {}) {
  const mcu = MCUS[dev?.mcu] ? dev.mcu : 'nrf52840';
  const M = MCUS[mcu];
  const fam = mcuFamily(mcu);
  const ble = !!M.ble;
  const plan = pinPlan((dev?.features || []).filter((f) => FEATURE_KINDS[f.kind]), mcu, dev?.rules);
  const g = buildGatt({ ...dev, features: plan.features });
  const byFeature = new Map(plan.features.map((f) => [f.id, f]));
  const chars = g.chars.map((c) => ({ ...c, pins: byFeature.get(c.feature_id)?.pins }));
  const byId = new Map(chars.map((c) => [c.feature_id, c]));
  const rules = validRules(dev?.rules ?? defaultRules(plan.features), plan.features).filter((r) => r.type !== 'schedule');
  const outs = chars.filter((c) => isOutput(c.kind));
  const ins = chars.filter((c) => !isOutput(c.kind) && c.type !== 'bytes');
  const targets = (dst) => (dst === ALL ? outs.filter((c) => ALL_TARGET_KINDS.includes(c.kind)) : outs.filter((c) => c.feature_id === dst));
  const pinDef = (n) => (fam === 'stm32' ? pinLabel(mcu, n) : String(n));
  const L = [];

  L.push(`// ${g.device_name} 펌웨어 — AEGIS 시제품 개발 워크벤치에서 만듦 (v${version})`);
  L.push(`// 보드: ${M.board} (${M.fqbn})`);
  L.push(ble ? '// 블루투스: Adafruit Bluefruit (UUID·값 형식은 ESP32 펌웨어와 같다). 시리얼 명령도 쓸 수 있다.' : '// 무선 없음: 앱 대신 시리얼(USB-시리얼 115200) 명령으로 값을 읽고 쓴다.');
  L.push('#include <Arduino.h>');
  if (fam === 'nrf52') L.push('#include <bluefruit.h>');
  if (fam === 'stm32') L.push('#include <HardwareTimer.h>');
  L.push('', `#define DEVICE_NAME   "${g.device_name}"`, `#define FW_VERSION    "${version}"`);
  chars.forEach((c) => {
    if (Number.isInteger(c.pin)) L.push(`#define ${PIN(c)}  ${pinDef(c.pin)}  // ${c.name} (${pinLabel(mcu, c.pin)})`);
    Object.entries(c.pins || {}).forEach(([k, v]) => { if (Number.isInteger(v)) L.push(`#define ${PIN(c, k)}  ${pinDef(v)}  // ${pinLabel(mcu, v)}`); });
  });
  if (plan.hv && Number.isInteger(plan.hv.en)) L.push(`#define PIN_HV_EN  ${pinDef(plan.hv.en)}  // 출력 전원(승압 ${plan.hv.v} V) 켜기 (${pinLabel(mcu, plan.hv.en)})`);
  L.push('');
  if (ble) {
    L.push(`const uint8_t UUID_SVC[16] = {${uuidBytes(g.service)}};`, `const uint8_t UUID_INFO[16] = {${uuidBytes(g.info.uuid)}};`, 'BLEService svc(UUID_SVC);', 'BLECharacteristic chInfo(UUID_INFO);');
    const ping = (g.sys || []).find((x) => x.key === 'ping');
    if (ping) L.push(`const uint8_t UUID_PING[16] = {${uuidBytes(ping.uuid)}};  // ${ping.name}`, 'BLECharacteristic chPing(UUID_PING);');
    chars.forEach((c) => L.push(`const uint8_t UUID_${nm(c)}[16] = {${uuidBytes(c.uuid)}};  // ${c.name} ${c.uuid}`, `BLECharacteristic ch${c.index}(UUID_${nm(c)});`));
    L.push('bool connected = false;');
  }
  L.push('', '// 입력 (센서·버튼)');
  ins.forEach((c) => L.push(`${cType[c.type]} in${c.index} = 0;  // ${c.name}`));
  chars.filter((c) => c.kind === 'button').forEach((c) => L.push(`uint8_t prev${c.index} = 0;`));
  if (outs.length) {
    L.push('// 출력: lvl = 버튼·앱(시리얼)이 요청한 값, out = 안전 조건을 거쳐 실제로 내보내는 값');
    outs.forEach((c) => L.push(`uint16_t lvl${c.index} = 0, out${c.index} = 0xFFFF;  // ${c.name}`));
  }
  L.push('', ...PLATFORM[fam], '');
  if (chars.some((c) => c.kind === 'servo')) L.push('// 서보: 0~180° → 500~2500 µs 펄스 (50 Hz, 14비트)', 'void servoWrite(int pin, int deg) {', '  uint32_t us = 500 + (uint32_t)deg * 2000 / 180;', '  pwmSet(pin, us * 16383 / 20000);', '}', '');
  if (chars.some((c) => c.kind === 'temp')) L.push('// NTC 10k B3950 (아래쪽) + 10k (위쪽, 3.3 V) 분압 → 온도 ×0.1 °C', 'int16_t readNtcTenths(int pin) {', '  float mv = readMv(pin);', '  if (mv <= 1 || mv >= 3299) return INT16_MIN;', '  float r = 10000.0f * mv / (3300.0f - mv);', '  float t = 1.0f / (1.0f / 298.15f + logf(r / 10000.0f) / 3950.0f) - 273.15f;', '  return (int16_t)lroundf(t * 10);', '}', '');
  if (chars.some((c) => c.kind === 'battery')) L.push('// 100k/100k 분압 → 배터리 전압 → 잔량 % (3.3~4.2 V 직선 근사)', 'int32_t batteryPercent(int pin) {', '  int mv = readMv(pin) * 2;', '  return constrain((mv - 3300) * 100 / 900, 0, 100);', '}', '');
  if (rules.some((r) => r.type === 'event' && r.action === 'cycle')) L.push('uint16_t nextStep(const uint16_t* s, int n, uint16_t cur) {', '  for (int i = 0; i < n; i++) if (s[i] == cur) return s[(i + 1) % n];', '  for (int i = 0; i < n; i++) if (s[i] > cur) return s[i];', '  return s[0];', '}', '');

  const { hvOuts, elOuts, lcds, guards } = beautyLines(L, { outs, plan, mv: (p) => `readMv(${p})` });

  // 출력 구동 + 알림
  outs.forEach((c) => {
    const d = driveCode(c);
    L.push(`void drive${c.index}(uint16_t v) {  // ${c.name}`, d ? `  ${d}` : '  // 핀 없음');
    if (ble) L.push(`  ${cType[c.type]} b = (${cType[c.type]})v;`, `  ch${c.index}.write((uint8_t*)&b, sizeof(b));`, `  if (connected) ch${c.index}.notify((uint8_t*)&b, sizeof(b));`);
    L.push('}');
  });
  if (outs.length) L.push('');
  refreshLines(L, { outs, rules, byId, targets });
  pressLines(L, { chars, rules, targets, pair: ble ? ['  Bluefruit.Advertising.start(0);  // 블루투스 페어링: 앱 연결 대기', '  Serial.println("페어링 광고 시작");'] : ['  Serial.println("이 MCU 에는 블루투스가 없습니다");'] });

  // 블루투스 쓰기 (nRF52)
  if (ble) {
    L.push('void onConnect(uint16_t) { connected = true; }', 'void onDisconnect(uint16_t, uint8_t) { connected = false; }');
    if ((g.sys || []).some((x) => x.key === 'ping')) L.push('void onPing(uint16_t, BLECharacteristic* chr, uint8_t* data, uint16_t len) { chPing.write(data, len); if (connected) chPing.notify(data, len); }');
    chars.filter((c) => c.access.includes('write')).forEach((c) => {
      L.push(`void onWrite${c.index}(uint16_t, BLECharacteristic*, uint8_t* b, uint16_t n) {  // ${c.name}`);
      if (c.type === 'bytes') L.push('  Serial.printf("명령 %u바이트\\n", (unsigned)n);', `  ch${c.index}.write(b, n);`, `  if (connected) ch${c.index}.notify(b, n);`);
      else { const k = TYPE_BYTES[c.type]; L.push(`  if (n < ${k}) return;`, `  lvl${c.index} = ${k === 1 ? 'b[0]' : '(uint16_t)(b[0] | (b[1] << 8))'};`, '  refreshOutputs();'); }
      L.push('}');
    });
    L.push('');
  }

  // 시리얼 명령
  L.push('// 시리얼 명령 (115200): "info" · "read" = 입력값 · "out <번호> <값>" = 출력 켜기 · "selftest" = 출하 검사 한 줄 JSON', 'void serialCommands() {', '  if (!Serial.available()) return;', "  String line = Serial.readStringUntil('\\n');", '  line.trim();',
    '  if (line == "info") Serial.printf("AEGIS %s %s\\n", DEVICE_NAME, FW_VERSION);',
    `  else if (line == "read") { Serial.printf("${ins.map((c) => `${nm(c)}=%d`).join(' ') || 'no-input'}\\n"${ins.map((c) => `, (int)in${c.index}`).join('')}); }`,
    '  else if (line == "selftest") {', '    Serial.printf("{\\"selftest\\":1,\\"name\\":\\"%s\\",\\"fw\\":\\"%s\\",\\"chip\\":\\"%s\\"", DEVICE_NAME, FW_VERSION, "' + M.module + '");',
    ...ins.map((c) => `    Serial.printf(",\\"in${c.index}\\":%d", (int)${readCode(c)});`), '    Serial.println("}");', '  }',
    '  else if (line.startsWith("out ")) {', '    int i = 0, v = 0;', '    if (sscanf(line.c_str() + 4, "%d %d", &i, &v) == 2) {', ...outs.map((c) => `      if (i == ${c.index}) lvl${c.index} = (uint16_t)v;`), ...(outs.length ? ['      refreshOutputs();'] : []), '      Serial.printf("out %d %d\\n", i, v);', '    }', '  }', '}', '');

  // setup
  L.push('void setup() {', '  Serial.begin(115200);');
  if (fam === 'nrf52') L.push('  analogReadResolution(12);', '  analogReference(AR_INTERNAL_3_0);');
  if (fam === 'stm32') L.push('  analogReadResolution(12);');
  if (hvOuts.length && plan.hv && Number.isInteger(plan.hv.en)) L.push('  pinMode(PIN_HV_EN, OUTPUT);', '  digitalWrite(PIN_HV_EN, LOW);  // 출력 전원은 꺼진 채로 시작');
  chars.forEach((c) => { const s = setupCode(c); if (s) L.push(s); });
  if (ble) {
    L.push('', '  Bluefruit.begin();', '  Bluefruit.setName(DEVICE_NAME);', '  Bluefruit.Periph.setConnectCallback(onConnect);', '  Bluefruit.Periph.setDisconnectCallback(onDisconnect);', '  svc.begin();',
      '  chInfo.setProperties(CHR_PROPS_READ);', '  chInfo.setPermission(SECMODE_OPEN, SECMODE_NO_ACCESS);', '  chInfo.setMaxLen(20);', '  chInfo.begin();', '  chInfo.write(FW_VERSION);');
    if ((g.sys || []).some((x) => x.key === 'ping')) L.push('  chPing.setProperties(CHR_PROPS_WRITE | CHR_PROPS_NOTIFY);', '  chPing.setPermission(SECMODE_OPEN, SECMODE_OPEN);', '  chPing.setMaxLen(20);', '  chPing.setWriteCallback(onPing);', '  chPing.begin();');
    const PROP = { read: 'CHR_PROPS_READ', write: 'CHR_PROPS_WRITE', notify: 'CHR_PROPS_NOTIFY' };
    chars.forEach((c) => {
      L.push(`  ch${c.index}.setProperties(${c.access.map((a) => PROP[a]).join(' | ')});`, `  ch${c.index}.setPermission(SECMODE_OPEN, ${c.access.includes('write') ? 'SECMODE_OPEN' : 'SECMODE_NO_ACCESS'});`, `  ch${c.index}.setMaxLen(${c.type === 'bytes' ? 20 : TYPE_BYTES[c.type]});`);
      if (c.access.includes('write')) L.push(`  ch${c.index}.setWriteCallback(onWrite${c.index});`);
      L.push(`  ch${c.index}.begin();`);
      if (c.type !== 'bytes') L.push(`  { ${cType[c.type]} z = 0; ch${c.index}.write((uint8_t*)&z, sizeof(z)); }`);
    });
    L.push('  Bluefruit.Advertising.addFlags(BLE_GAP_ADV_FLAGS_LE_ONLY_GENERAL_DISC_MODE);', '  Bluefruit.Advertising.addTxPower();', '  Bluefruit.Advertising.addService(svc);', '  Bluefruit.ScanResponse.addName();', '  Bluefruit.Advertising.restartOnDisconnect(true);', '  Bluefruit.Advertising.start(0);');
  }
  if (outs.length) L.push('  refreshOutputs();  // 부팅 직후 출력은 모두 꺼진 상태');
  L.push('  Serial.printf("AEGIS %s %s 시작\\n", DEVICE_NAME, FW_VERSION);', '}', '');

  // loop
  L.push('void loop() {', '  static uint32_t lastScan = 0;', '  serialCommands();');
  if (elOuts.length) L.push('  electrodeTick();');
  L.push('  if (millis() - lastScan >= 30) {  // 30 ms 마다 입력 읽기 (버튼 채터링 제거 겸용)', '    lastScan = millis();');
  ins.forEach((c) => {
    const thr = c.kind === 'analog' ? `abs((int)v - (int)in${c.index}) > 20` : c.kind === 'temp' ? `abs(v - in${c.index}) >= 2` : `v != in${c.index}`;
    L.push(`    { ${cType[c.type]} v = ${readCode(c)};  // ${c.name}`, `      if (${thr}) { in${c.index} = v;${ble ? ` ch${c.index}.write((uint8_t*)&v, sizeof(v)); if (connected) ch${c.index}.notify((uint8_t*)&v, sizeof(v));` : ''} } }`);
  });
  chars.filter((c) => c.kind === 'button').forEach((c) => L.push(`    if (in${c.index} && !prev${c.index}) onPress${c.index}();`, `    prev${c.index} = in${c.index};`));
  if (outs.length) L.push('    refreshOutputs();');
  if (guards.length) L.push('    overCurrentCheck();');
  lcds.forEach((c) => L.push(`    lcdDraw${c.index}();`));
  L.push('  }', '  delay(1);', '}', '');
  return L.join('\n');
}

/** ESP32 가 아닌 MCU 에서 아직 펌웨어에 없는 것 */
export function portableGaps(dev) {
  const fam = mcuFamily(dev?.mcu);
  if (fam === 'esp32') return [];
  const f = dev?.features || [];
  const gaps = [];
  gaps.push(fam === 'nrf52' ? '무선 업데이트(OTA)는 이 펌웨어에 없습니다. nRF52 는 Adafruit 부트로더의 USB(UF2)·nRF Connect DFU 로 업데이트하세요.' : 'STM32 는 무선이 없어 펌웨어 업데이트는 SWD(ST-Link) 로 합니다.');
  gaps.push('센서 보정값 저장·시각 맞추기·수면 일정은 ESP32 펌웨어에만 있습니다.');
  if (fam === 'stm32') gaps.push('블루투스가 없어 앱 대신 시리얼 명령(read · out · selftest)으로 시험합니다. 사용자 정의 명령(custom)은 쓰지 않습니다.');
  if (f.some((x) => x.kind === 'light')) gaps.push('조명은 단순 PWM 밝기만 됩니다 (감마 감광·디더링·서서히 따라가기는 ESP32 펌웨어에만).');
  if (f.some((x) => x.kind === 'display')) gaps.push('시간 표시(7세그먼트)는 이 MCU 펌웨어에 아직 없습니다.');
  if (f.some((x) => x.kind === 'encoder')) gaps.push('다이얼은 누름 스위치만 읽습니다.');
  if (f.some((x) => x.kind === 'buzzer')) gaps.push('부저 tone() 이 PWM 타이머 하나를 함께 쓸 수 있습니다. 소리와 다른 PWM 이 함께 이상하면 핀을 옮기세요.');
  return gaps;
}
