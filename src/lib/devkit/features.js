// 시제품 개발 파이프라인: "원하는 기능" 목록이 회로 블록·부품·블루투스 항목·외장 구멍으로 이어진다.
// 한 기능 = MCU 핀 하나 + 그 핀에 붙는 작은 회로 + 앱에서 읽고 쓰는 블루투스 값 하나.

/**
 * ble.access: read(앱이 읽기) · write(앱이 쓰기) · notify(장치가 바뀔 때 알림)
 * ble.type: u8 · u16 · i16 · bytes (모두 리틀 엔디언), scale: 실제 값 = 정수 × scale
 * pin: gpio(디지털) · pwm · adc · none
 */
export const FEATURE_KINDS = {
  button: {
    label: '버튼 입력', group: 'in', pin: 'gpio',
    block: '내부 풀업 + 택트 스위치(누르면 0 V). 채터링은 펌웨어에서 30 ms 로 거릅니다.',
    ble: { access: ['read', 'notify'], type: 'u8', unit: '', min: 0, max: 1, desc: '1 = 눌림, 0 = 뗌' },
    bom: [['택트 스위치 6×6', 1], ['저항 10 kΩ (풀업, 선택)', 1]],
    housing: { kind: 'hole', d: 12, note: '버튼 구멍' },
  },
  led: {
    label: '표시 LED (밝기)', group: 'out', pin: 'pwm', freq: 1000,
    block: 'GPIO → 330 Ω → LED → GND. PWM 듀티로 밝기를 바꿉니다 (3.3 V 핀에서 약 4 mA).',
    ble: { access: ['read', 'write'], type: 'u8', unit: '%', min: 0, max: 100, desc: '밝기 0~100 %' },
    bom: [['LED 0603', 1], ['저항 330 Ω', 1]],
    housing: { kind: 'hole', d: 3.2, note: '빛 구멍(라이트 파이프)' },
  },
  motor: {
    label: 'DC 모터 (속도)', group: 'out', pin: 'pwm', freq: 20000,
    block: '로직 레벨 N-MOSFET 로우사이드 스위치 + 환류 다이오드. 20 kHz PWM 으로 속도를 바꿉니다.',
    ble: { access: ['read', 'write'], type: 'u8', unit: '%', min: 0, max: 100, desc: '속도 0~100 %' },
    bom: [['N-MOSFET AO3400 (SOT-23)', 1], ['쇼트키 다이오드 1N5819', 1], ['저항 100 Ω (게이트)', 1], ['저항 100 kΩ (풀다운)', 1], ['DC 모터', 1]],
    housing: { kind: 'mount', note: '모터 고정 보스·리브' },
  },
  heater: {
    label: '히터 (세기)', group: 'out', pin: 'pwm', freq: 1000, power_w: 20,
    block: 'N-MOSFET 로우사이드 스위치. 온도 센서와 함께 펌웨어에서 과열을 끊고, 온도 퓨즈를 직렬로 넣으세요.',
    ble: { access: ['read', 'write'], type: 'u8', unit: '%', min: 0, max: 100, desc: '세기 0~100 %' },
    bom: [['N-MOSFET IRLZ44N 또는 AO3400', 1], ['저항 100 Ω (게이트)', 1], ['저항 100 kΩ (풀다운)', 1], ['온도 퓨즈', 1]],
    housing: { kind: 'vent', note: '방열 통풍구' },
  },
  buzzer: {
    label: '부저 (소리)', group: 'out', pin: 'pwm', freq: 2000,
    block: 'NPN 트랜지스터로 부저를 구동합니다. 앱이 보낸 주파수로 소리를 냅니다 (0 = 끔).',
    ble: { access: ['read', 'write'], type: 'u16', unit: 'Hz', min: 0, max: 8000, desc: '주파수, 0 = 끔' },
    bom: [['패시브 부저 12 mm', 1], ['NPN S8050', 1], ['저항 1 kΩ (베이스)', 1]],
    housing: { kind: 'grille', d: 12, note: '소리 구멍' },
  },
  servo: {
    label: '서보 (각도)', group: 'out', pin: 'pwm', freq: 50,
    block: '50 Hz 신호선만 MCU 에 연결합니다. 서보 전원은 5 V 에서 따로 받습니다.',
    ble: { access: ['read', 'write'], type: 'u8', unit: '°', min: 0, max: 180, desc: '각도 0~180°' },
    bom: [['마이크로 서보 SG90', 1], ['전해 콘덴서 100 µF (서보 전원)', 1]],
    housing: { kind: 'mount', note: '서보 고정부' },
  },
  relay: {
    label: '릴레이 (켜고 끄기)', group: 'out', pin: 'gpio',
    block: 'NPN 트랜지스터로 릴레이 코일을 구동하고 코일 양단에 환류 다이오드를 둡니다.',
    ble: { access: ['read', 'write'], type: 'u8', unit: '', min: 0, max: 1, desc: '1 = 켬, 0 = 끔' },
    bom: [['릴레이 5 V', 1], ['NPN S8050', 1], ['저항 1 kΩ (베이스)', 1], ['다이오드 1N4148', 1]],
    housing: { kind: 'none' },
  },
  tilt: {
    label: '기울기 감지', group: 'in', pin: 'gpio',
    block: '볼 타입 기울기 스위치(SW-520D) + 내부 풀업. 바로 서 있으면 닫힘(0 V), 약 45° 넘게 기울면 열림(3.3 V).',
    ble: { access: ['read', 'notify'], type: 'u8', unit: '', min: 0, max: 1, desc: '1 = 기울어짐·넘어짐, 0 = 바로 섬' },
    bom: [['기울기 스위치 SW-520D', 1]],
    housing: { kind: 'none' },
  },
  lid: {
    label: '뚜껑 열림 감지', group: 'in', pin: 'gpio',
    block: '리드 스위치 + 뚜껑 쪽 자석 + 내부 풀업. 닫히면 0 V, 열면 3.3 V.',
    ble: { access: ['read', 'notify'], type: 'u8', unit: '', min: 0, max: 1, desc: '1 = 열림, 0 = 닫힘' },
    bom: [['리드 스위치 (또는 홀 센서)', 1], ['네오디뮴 자석 Ø5×2', 1]],
    housing: { kind: 'mount', note: '리드 스위치·자석 고정 리브' },
  },
  water: {
    label: '수위 감지 (물 부족)', group: 'in', pin: 'gpio',
    block: '자석 플로트 + 리드 스위치 + 내부 풀업. 물이 있으면 플로트가 떠서 닫힘(0 V), 물이 부족하면 열림(3.3 V).',
    ble: { access: ['read', 'notify'], type: 'u8', unit: '', min: 0, max: 1, desc: '1 = 물 부족, 0 = 물 있음' },
    bom: [['플로트 스위치 (리드 스위치 + 자석 플로트)', 1]],
    housing: { kind: 'mount', note: '플로트 가이드·리드 스위치 고정 리브' },
  },
  temp: {
    label: '온도 센서 (NTC)', group: 'in', pin: 'adc',
    block: '3.3 V → 10 kΩ → (측정점) → NTC 10 kΩ → GND. 측정점 전압으로 온도를 계산합니다.',
    ble: { access: ['read', 'notify'], type: 'i16', unit: '°C', min: -400, max: 1250, scale: 0.1, desc: '온도 ×0.1 °C (예: 253 = 25.3 °C)' },
    bom: [['NTC 10 kΩ B3950', 1], ['저항 10 kΩ 1 %', 1], ['콘덴서 100 nF', 1]],
    housing: { kind: 'vent', note: '센서 통기 구멍' },
  },
  analog: {
    label: '다이얼·아날로그 센서', group: 'in', pin: 'adc',
    block: '가변저항(또는 아날로그 센서) 출력 전압을 ADC 로 읽습니다 (0~3.3 V).',
    ble: { access: ['read', 'notify'], type: 'u16', unit: 'mV', min: 0, max: 3300, desc: '전압 mV' },
    bom: [['가변저항 10 kΩ', 1], ['콘덴서 100 nF', 1]],
    housing: { kind: 'hole', d: 7, note: '다이얼 축 구멍' },
  },
  battery: {
    label: '배터리 잔량', group: 'in', pin: 'adc',
    block: '배터리(최대 4.2 V)를 100 kΩ/100 kΩ 로 반으로 나눠 ADC 로 읽습니다.',
    ble: { access: ['read', 'notify'], type: 'u8', unit: '%', min: 0, max: 100, desc: '잔량 % (3.3~4.2 V 직선 근사)' },
    bom: [['저항 100 kΩ', 2], ['콘덴서 100 nF', 1], ['리튬 배터리 1S', 1], ['충전 IC TP4056 또는 동급', 1]],
    housing: { kind: 'compartment', note: '배터리 자리·커버' },
  },
  light: {
    label: '조명 LED 모듈 (밝기)', group: 'out', pin: 'pwm', freq: 20000, power_w: 5, cct: 4000, lm_per_w: 130, trans: 70, fade_s: 0.8, cutoff_c: 85,
    block: '구동 전원(12 V) → 정전류 벅 LED 드라이버 → LED 판(미드파워 2835 직렬·병렬, 알루미늄 MCPCB). MCU 는 드라이버 DIM 에 20 kHz PWM 과 아날로그 조광을 함께 줘서 깜빡임 없이 1 % 아래까지 낮춥니다. LED 판 NTC + 비교기가 MCU 와 상관없이 85 °C 에서 드라이버 EN 을 끊습니다.',
    ble: { access: ['read', 'write'], type: 'u8', unit: '%', min: 0, max: 100, desc: '밝기 0~100 % (감마 2.2 로 실제 광량 계산)' },
    bom: [['정전류 벅 LED 드라이버 (PWM+아날로그 조광)', 1], ['미드파워 LED 2835 (CRI 90)', 12], ['알루미늄 MCPCB', 1], ['NTC 10 kΩ (LED 판)', 1], ['비교기 + 래치 (85 °C 하드웨어 차단)', 1]],
    housing: { kind: 'vent', note: 'LED 판 → 방열판 → 외장 열 경로' },
  },
  display: {
    label: '시간 표시 (7세그먼트)', group: 'out', pin: 'gpio',
    block: '4자리 7세그먼트를 정전류 LED 드라이버로 정적 구동합니다(깜빡임 없음). MCU 는 켜고 끄기와 숫자만 보냅니다 (3.3 V, 약 60 mA).',
    ble: { access: ['read', 'write'], type: 'u8', unit: '', min: 0, max: 1, desc: '1 = 표시, 0 = 끔' },
    bom: [['4자리 7세그먼트 (호박색)', 1], ['정전류 LED 표시 드라이버', 1]],
    housing: { kind: 'window', note: '표시 창 (패브릭 투과)' },
  },
  switch: {
    label: '토글 스위치 (켜짐 유지)', group: 'in', pin: 'gpio',
    block: '슬라이드 스위치 + 내부 풀업. 켜면 0 V, 끄면 3.3 V. 눌렀다 떼는 버튼과 달리 위치가 유지됩니다.',
    ble: { access: ['read', 'notify'], type: 'u8', unit: '', min: 0, max: 1, desc: '1 = 켜짐, 0 = 꺼짐' },
    bom: [['슬라이드 스위치 SS12D', 1]],
    housing: { kind: 'hole', d: 8, note: '스위치 슬롯' },
  },
  encoder: {
    label: '다이얼 (돌리기·누르기)', group: 'in', pin: 'gpio',
    block: '로터리 엔코더(A·B상) + 누름 스위치, 모두 내부 풀업. 돌리면 밝기를 올리고 내리며, 짧게 누르면 켜기·끄기, 길게 누르면 켜는 면을 바꿉니다 (핀 3개: A, B, 누름).',
    ble: { access: ['read', 'notify'], type: 'u8', unit: '%', min: 0, max: 100, desc: '다이얼로 정한 밝기 %' },
    bom: [['로터리 엔코더 (누름 스위치 포함)', 1], ['콘덴서 10 nF (채터링)', 2]],
    housing: { kind: 'hole', d: 12, note: '다이얼 구멍' },
  },
  custom: {
    label: '사용자 정의 명령', group: 'cmd', pin: 'none',
    block: '앱 ↔ 장치 사이의 자유 형식 바이트 명령입니다. 펌웨어의 TODO 에 동작을 넣으세요.',
    ble: { access: ['write', 'notify'], type: 'bytes', unit: '', desc: '자유 형식 바이트 (최대 20바이트)' },
    bom: [],
    housing: { kind: 'none' },
  },
  // ── 뷰티 디바이스 출력: 고전압 출력은 공용 승압(MT3608, +VHV)에서 받고, MCU 의 출력 전원 핀(HV_EN)이 승압을 켜고 끈다 ──
  rf: {
    label: 'RF 고주파 (피부 온열)', group: 'out', pin: 'pwm', freq: 1000000, hv_v: 12, power_w: 5, max_ma: 600,
    block: '1 MHz 단일 스위치 공진 구동: MCU 1 MHz PWM → 게이트 드라이버(UCC27511) → 100 V N-MOSFET → RF 트랜스 1차(승압 전원). 세기는 버스트(IN−, 200 Hz) 비율로 바꾸고, 소스 전류 감지 저항으로 과전류면 끕니다. 트랜스·직류 차단 콘덴서·전극(바이폴라 2극)은 전극 헤드 쪽에 둡니다.',
    ble: { access: ['read', 'write'], type: 'u8', unit: '%', min: 0, max: 100, desc: '출력 세기 0~100 %' },
    bom: [['게이트 드라이버 UCC27511', 1], ['N-MOSFET 100 V DPAK (IRFR3410)', 1], ['전류 감지 저항 0.1 Ω 1206', 1], ['공진 콘덴서 2.2 nF 100 V', 1], ['RF 트랜스 1 MHz (전극 헤드)', 1], ['직류 차단 콘덴서 + 전극 2개', 1]],
    housing: { kind: 'mount', note: '전극 헤드 (금속 전극 2개, 피부 접촉면)' },
  },
  ems: {
    label: 'EMS 저주파 (근육 자극)', group: 'out', pin: 'pwm', freq: 20000, hv_v: 24, max_ma: 30, re: '27', wave: { hz: 50, us: 250 },
    block: '양방향(바이폴라) 펄스: 승압 전원 → H-브리지(P-MOSFET 위 · N-MOSFET 아래) → 전극 2개. 아래쪽 정전류 싱크(160 V NPN + 27 Ω)가 전류를 최대 30 mA 로 묶고, MCU 는 PWM 으로 전류(세기)를, +·− 방향 핀으로 50 Hz · 250 µs 펄스를 만듭니다. 두 방향 핀이 같이 켜져도 정전류 싱크가 전류를 막습니다.',
    ble: { access: ['read', 'write'], type: 'u8', unit: '%', min: 0, max: 100, desc: '자극 세기 0~100 % (최대 30 mA)' },
    bom: [['P-MOSFET AO3401A', 2], ['N-MOSFET AO3400A', 2], ['NPN MMBT5551', 3], ['전류 설정 저항 27 Ω', 1], ['전극 보호 저항 100 Ω 1206', 2], ['전극 커넥터', 1]],
    housing: { kind: 'mount', note: '전극 2개 (피부 접촉면, 젤 패드)' },
  },
  mc: {
    label: '미세전류 MC', group: 'out', pin: 'pwm', freq: 20000, hv_v: 15, max_ma: 0.6, re: '1.6k', wave: { hz: 0.5, us: 0 },
    block: '1 mA 이하 미세전류: EMS 와 같은 H-브리지 + 정전류 싱크(1.6 kΩ, 최대 0.6 mA). 1 초마다 +·− 방향을 바꿔 한쪽으로만 흐르지 않게 합니다. MCU 는 PWM 으로 전류를 정하고, 감지 핀으로 실제 전류(피부 접촉)를 읽습니다.',
    ble: { access: ['read', 'write'], type: 'u8', unit: '%', min: 0, max: 100, desc: '전류 0~100 % (최대 600 µA)' },
    bom: [['P-MOSFET AO3401A', 2], ['N-MOSFET AO3400A', 2], ['NPN MMBT5551', 3], ['전류 설정 저항 1.6 kΩ', 1], ['전극 보호 저항 100 Ω 1206', 2], ['전극 커넥터', 1]],
    housing: { kind: 'mount', note: '전극 2개 (금속 롤러·헤드)' },
  },
  ep: {
    label: '일렉트로포레이션 EP', group: 'out', pin: 'pwm', freq: 20000, hv_v: 24, max_ma: 10, re: '91', wave: { hz: 1000, us: 100 },
    block: '고주파 버스트 펄스: EMS 와 같은 H-브리지 + 정전류 싱크(91 Ω, 최대 10 mA). 1 kHz · 100 µs 양방향 펄스를 0.2 초 켜고 0.2 초 쉬는 버스트로 내보냅니다.',
    ble: { access: ['read', 'write'], type: 'u8', unit: '%', min: 0, max: 100, desc: '출력 세기 0~100 % (최대 10 mA)' },
    bom: [['P-MOSFET AO3401A', 2], ['N-MOSFET AO3400A', 2], ['NPN MMBT5551', 3], ['전류 설정 저항 91 Ω', 1], ['전극 보호 저항 100 Ω 1206', 2], ['전극 커넥터', 1]],
    housing: { kind: 'mount', note: '전극 헤드 (도포면)' },
  },
  photomos: {
    label: '포토모스 릴레이 (절연 스위치)', group: 'out', pin: 'gpio',
    block: 'GPIO → 330 Ω → 포토모스 LED (약 6 mA). 출력은 MCU 와 절연된 60 V · 0.5 A 스위치로, 전극 채널 바꾸기·외부 회로 켜기에 씁니다. 기계 접점이 없어 소리·마모가 없습니다.',
    ble: { access: ['read', 'write'], type: 'u8', unit: '', min: 0, max: 1, desc: '1 = 켬(닫힘), 0 = 끔' },
    bom: [['포토모스 릴레이 AQY212GS', 1], ['저항 330 Ω', 1]],
    housing: { kind: 'none' },
  },
  lcd: {
    label: 'LCD 화면 (SPI 컬러)', group: 'out', pin: 'pwm', freq: 5000,
    block: 'ST7789 컬러 LCD 모듈(1.3~1.69") 을 8핀 케이블로 연결합니다. 클럭·데이터·D/C·CS 4핀으로 그리고, 기본 핀은 백라이트 밝기(PWM)입니다. 리셋은 RC 로 전원이 들어올 때 한 번. 출력 세기를 막대로 보여 줍니다.',
    ble: { access: ['read', 'write'], type: 'u8', unit: '%', min: 0, max: 100, desc: '화면 밝기 0~100 %' },
    bom: [['LCD 모듈 ST7789 240×240 SPI', 1], ['8핀 케이블', 1]],
    housing: { kind: 'window', note: 'LCD 창' },
  },
};

export const FEATURE_GROUPS = { in: '입력·센서', out: '출력·구동', cmd: '명령' };

// MCU 모듈별로 쓸 수 있는 핀 (부팅 설정 핀·플래시 핀은 뒤로 미루거나 뺐다)
export const MCUS = {
  esp32c3: { label: 'ESP32-C3 (RISC-V, BLE 5)', module: 'ESP32-C3-WROOM-02', board: 'ESP32C3 Dev Module', fqbn: 'esp32:esp32:esp32c3:CDCOnBoot=cdc,PartitionScheme=min_spiffs', adc: [0, 1, 3, 4], io: [5, 6, 7, 10, 20, 21, 3, 4, 2], i2c: [8, 2], boot: 9, usb: [18, 19] },
  esp32s3: { label: 'ESP32-S3 (BLE 5, 여유 핀 많음)', module: 'ESP32-S3-WROOM-1', board: 'ESP32S3 Dev Module', fqbn: 'esp32:esp32:esp32s3:CDCOnBoot=cdc,PartitionScheme=min_spiffs', adc: [1, 2, 4, 5, 6, 7, 8, 9, 10], io: [11, 12, 13, 14, 15, 16, 17, 18, 38, 39, 40, 41, 42, 21], i2c: [47, 48], boot: 0, usb: [19, 20] },
  esp32: { label: 'ESP32 (클래식)', module: 'ESP32-WROOM-32E', board: 'ESP32 Dev Module', fqbn: 'esp32:esp32:esp32:PartitionScheme=min_spiffs', adc: [32, 33, 34, 35, 36, 39], io: [16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 13, 14], i2c: [21, 22], boot: 0, usb: null },
  // nRF52840 (Raytac MDBT50Q 인증 모듈): 핀 번호 = 포트 × 32 + 번호 (P0.05 = 5, P1.02 = 34). Adafruit nRF52 코어(pca10056 변형)의 핀 번호와 같다.
  // P1 핀은 저속(10 kHz 이하)용이라 PWM·빠른 신호는 P0 핀(pwm)에 먼저 둔다. P0.18 = 리셋, P0.09·P0.10 = NFC, P0.00·P0.01 = 32.768 kHz 크리스털(BLE 저전력 시계)이라 뺐다.
  nrf52840: { label: 'nRF52840 (BLE 5, 저전력, USB)', module: 'MDBT50Q-1MV2', board: 'nRF52840 (Adafruit nRF52 코어, pca10056)', fqbn: 'adafruit:nrf52:pca10056', family: 'nrf52', ble: true,
    adc: [2, 3, 4, 5, 28, 29, 30, 31], io: [6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 24, 25, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47],
    pwm: [6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 24, 25], i2c: [26, 27], boot: null, usb: null, reserved: [[18, '리셋'], [0, '32.768 kHz 크리스털'], [1, '32.768 kHz 크리스털']] },
  // STM32G031C8 (무선 없음): 핀 번호 = 포트 × 16 + 번호 (PA5 = 5, PB3 = 19, PF2 = 82). PA2·PA3 = USB-시리얼(CH340), PA13·PA14 = SWD
  stm32g031: { label: 'STM32G031 (무선 없음, 저가)', module: 'STM32G031C8T6', board: 'Generic STM32G031C8Tx (STM32duino)', fqbn: 'STMicroelectronics:stm32:GenG0:pnum=GENERIC_G031C8TX', family: 'stm32', ble: false,
    adc: [0, 1, 4, 5, 6, 7, 16, 17, 18], io: [8, 11, 15, 19, 20, 21, 24, 25, 12, 26, 27, 28, 29, 30, 31, 38, 39, 48, 49, 50, 51],
    pwm: [8, 11, 15, 19, 20, 21, 24, 25], timers: { 8: 'TIM1', 11: 'TIM1', 15: 'TIM2', 19: 'TIM2', 20: 'TIM3', 21: 'TIM3', 24: 'TIM16', 25: 'TIM17' },
    i2c: [23, 22], boot: null, usb: null, uart: [2, 3], reserved: [[2, 'USB-시리얼 TX'], [3, 'USB-시리얼 RX'], [13, 'SWDIO'], [14, 'SWCLK']] },
};
export const mcuFamily = (mcu) => MCUS[mcu]?.family || 'esp32';
/** 핀 이름: ESP32 GPIO5 · nRF52 P0.05 · STM32 PA5 */
export function pinLabel(mcu, n) {
  if (!Number.isInteger(n)) return '-';
  const f = mcuFamily(mcu);
  if (f === 'nrf52') return `P${n >> 5}.${String(n & 31).padStart(2, '0')}`;
  if (f === 'stm32') return `P${'ABCDEF'[n >> 4]}${n & 15}`;
  return `GPIO${n}`;
}
// ADC 전용(입력만) 핀: 출력·풀업이 필요한 기능에 쓰면 안 된다
export const INPUT_ONLY = { esp32: [34, 35, 36, 39] };

// 구동 전원이 6 V 를 넘으면 LDO 대신 벅 컨버터 (LDO 는 입력 최대 6.5 V 이고 (입력 − 3.3 V) × 전류가 다 열이 된다)
export const BASE_BOM = (mcu, supplyV = 5) => [
  [`MCU 모듈 ${MCUS[mcu]?.module || 'ESP32-C3-MINI-1'}`, 1],
  Number(supplyV) > 6 ? [`벅 컨버터 ${Number(supplyV)} V → 3.3 V (MP1584 · TPS62933 등)`, 1] : ['LDO 3.3 V 600 mA (ME6211 · AP2112K)', 1],
  ['USB-C 커넥터 (전원·프로그래밍)', 1],
  ['콘덴서 10 µF ×2, 100 nF ×4', 1],
  ['리셋·부트 버튼', 2],
];

const ID = () => Math.random().toString(36).slice(2, 10);
export const makeFeature = (kind, name) => ({ id: ID(), kind, name: name || FEATURE_KINDS[kind]?.label || kind, pin: null, note: '', ...(kind === 'heater' ? { power_w: FEATURE_KINDS.heater.power_w } : {}), ...(kind === 'light' ? { power_w: FEATURE_KINDS.light.power_w, cct: FEATURE_KINDS.light.cct, face: 'front' } : {}), ...(HV_KINDS.includes(kind) ? { hv_v: FEATURE_KINDS[kind].hv_v } : {}), ...(kind === 'rf' ? { power_w: FEATURE_KINDS.rf.power_w } : {}) });
// 승압 전원(+VHV)을 쓰는 뷰티 출력. 전극 출력(H-브리지 + 정전류)은 EMS·MC·EP
export const HV_KINDS = ['rf', 'ems', 'mc', 'ep'];
export const ELECTRODE_KINDS = ['ems', 'mc', 'ep'];
export const HV_MAX = 28; // MT3608 최대 출력
/** 출력 전압 (기능에 적은 값, 없으면 기본값). 공용 승압은 기능 중 가장 높은 값으로 맞춘다 */
export const hvVolts = (f) => Math.min(HV_MAX, Number(f?.hv_v) > 0 ? Number(f.hv_v) : FEATURE_KINDS[f?.kind]?.hv_v || 12);
export const hvRail = (features) => { const hv = (features || []).filter((f) => HV_KINDS.includes(f.kind)); return hv.length ? Math.max(...hv.map(hvVolts)) : 0; };
/** 조명 LED 모듈 값 (기능에 적힌 값이 없으면 기본값) */
export const lightSpec = (f) => {
  const d = FEATURE_KINDS.light;
  const n = (k) => (Number(f?.[k]) > 0 ? Number(f[k]) : d[k]);
  return { power_w: n('power_w'), cct: n('cct'), lm_per_w: n('lm_per_w'), trans: n('trans'), fade_s: n('fade_s'), cutoff_c: n('cutoff_c'), face: f?.face === 'rear' ? 'rear' : 'front' };
};
/** 히터 정격 전력 (W). 기능에 적은 값, 없으면 기본값 */
export const heaterWatts = (f) => (Number(f?.power_w) > 0 ? Number(f.power_w) : FEATURE_KINDS.heater.power_w);

// 핀이 더 필요한 기능: 다이얼(A·B상), 시간 표시(데이터·클럭·래치, 기본 핀은 밝기·끄기 OE)
// 뷰티 출력: RF(버스트 게이트·전류 감지), 전극 출력(+·− 방향·전류 감지), LCD(클럭·데이터·D/C·CS). 'sense' 는 ADC 핀
export const EXTRA_PINS = {
  encoder: { a: '엔코더 A상', b: '엔코더 B상' }, display: { sdi: '표시 데이터', clk: '표시 클럭', le: '표시 래치' },
  rf: { gate: 'RF 버스트(켜기)', sense: 'RF 전류 감지' },
  ems: { pa: '+방향', pb: '−방향', sense: '전류 감지' }, mc: { pa: '+방향', pb: '−방향', sense: '전류 감지' }, ep: { pa: '+방향', pb: '−방향', sense: '전류 감지' },
  lcd: { clk: 'LCD 클럭', mosi: 'LCD 데이터', dc: 'LCD D/C', cs: 'LCD CS' },
};
export const ADC_EXTRA = ['sense'];
// PWM 이 필요한 추가 핀 (주파수): RF 버스트 200 Hz
export const PWM_EXTRA = { gate: 200 };
/** 기능 하나가 쓰는 MCU 핀 수 */
export const pinsOf = (kind) => (FEATURE_KINDS[kind]?.pin === 'none' ? 0 : 1) + Object.keys(EXTRA_PINS[kind] || {}).length;
/** 시계(RTC)가 필요한가: 시간 표시나 수면 일정이 있으면 (규칙을 모르면 조명 + 토글이면 기본 수면 일정이 생긴다) */
export const needsClock = (features, rules) => features.some((f) => f.kind === 'display')
  || (Array.isArray(rules) ? rules.some((r) => r.type === 'schedule') : features.some((f) => f.kind === 'light') && features.some((f) => f.kind === 'switch'));

/**
 * 핀 계획: 사용자가 고른 핀(숫자)은 그대로 두고 빈 것만 채운다. 시계가 필요하면 I2C(SDA·SCL)를 먼저 잡는다.
 * 돌려줌 { features: [{..., pin, pins:{a,b}}], i2c: {sda, scl} | null, hv: {en, v} | null }
 */
export function pinPlan(features, mcu = 'esp32c3', rules) {
  const m = MCUS[mcu] || MCUS.esp32c3;
  const used = new Set();
  features.forEach((f) => {
    if (Number.isInteger(f.pin)) used.add(f.pin);
    Object.values(f.pins || {}).forEach((p) => Number.isInteger(p) && used.add(p));
  });
  const pool = [...new Set([...m.io, ...m.adc])];
  const take = (list) => { const p = list.find((x) => !used.has(x)); if (p != null) used.add(p); return p ?? null; };
  // PWM 핀이 따로 정해진 MCU(nRF52·STM32)는 디지털 기능에 PWM 핀을 아껴 둔다
  const digital = () => (m.pwm ? take(m.io.filter((p) => !m.adc.includes(p) && !m.pwm.includes(p))) : null) ?? take(m.io.filter((p) => !m.adc.includes(p))) ?? take(m.io) ?? take(pool.filter((p) => !(INPUT_ONLY[mcu] || []).includes(p)));
  // STM32: 같은 타이머의 핀은 주파수가 같아야 하므로, 비어 있거나 같은 주파수를 쓰는 타이머의 핀을 고른다
  const timerFreq = {};
  if (m.timers) features.forEach((f) => { const t = m.timers[f.pin]; if (t && FEATURE_KINDS[f.kind]?.pin === 'pwm') timerFreq[t] ??= FEATURE_KINDS[f.kind].freq; });
  const pwmPin = (freq) => {
    if (!m.pwm) return digital();
    const free = m.pwm.filter((p) => !used.has(p));
    const p = m.timers ? free.find((x) => timerFreq[m.timers[x]] == null || timerFreq[m.timers[x]] === freq) ?? free[0] : free[0];
    if (p == null) return digital();
    used.add(p);
    if (m.timers?.[p]) timerFreq[m.timers[p]] ??= freq;
    return p;
  };
  let i2c = null;
  if (needsClock(features, rules)) {
    const sda = used.has(m.i2c[0]) ? digital() : take([m.i2c[0]]);
    const scl = used.has(m.i2c[1]) ? digital() : take([m.i2c[1]]);
    i2c = { sda, scl };
  }
  // 뷰티 출력이 있으면 공용 승압을 켜고 끄는 출력 전원 핀을 먼저 잡는다 (안전 핀: 부팅 중에는 풀다운으로 꺼짐)
  const hvEn = features.some((f) => HV_KINDS.includes(f.kind)) ? digital() : null;
  const out = features.map((f) => {
    const k = FEATURE_KINDS[f.kind];
    if (!k || k.pin === 'none') return { ...f, pin: null };
    const pin = Number.isInteger(f.pin) ? f.pin : k.pin === 'adc' ? take(m.adc) : k.pin === 'pwm' && m.pwm ? pwmPin(k.freq) : digital();
    const extra = EXTRA_PINS[f.kind];
    if (!extra) return { ...f, pin };
    const pins = { ...(f.pins || {}) };
    Object.keys(extra).forEach((key) => { if (!Number.isInteger(pins[key])) pins[key] = ADC_EXTRA.includes(key) ? take(m.adc) : PWM_EXTRA[key] && m.pwm ? pwmPin(PWM_EXTRA[key]) : digital(); });
    return { ...f, pin, pins };
  });
  const hv = out.some((f) => HV_KINDS.includes(f.kind)) ? { en: hvEn, v: hvRail(out) } : null;
  return { features: out, i2c, hv };
}

/** 핀을 정한다 (pinPlan 의 기능 목록) */
export const assignPins = (features, mcu = 'esp32c3', rules) => pinPlan(features, mcu, rules).features;

/** 핀 충돌·부족 점검 */
export function pinProblems(features, mcu = 'esp32c3', i2c = null, hv = null) {
  const m = MCUS[mcu] || MCUS.esp32c3;
  const out = [];
  const seen = new Map();
  const claim = (pin, who) => {
    if (seen.has(pin)) out.push(`${pinLabel(mcu, pin)} 을 ${seen.get(pin)} 와 ${who} 이 함께 씁니다.${/부트|USB/.test(seen.get(pin)) ? ' 기능 정의에서 핀을 ‘자동’으로 바꾸세요.' : ''}`);
    else seen.set(pin, who);
  };
  // 시스템이 쓰는 핀 (부트 버튼, USB D−·D+, 클래식은 UART0) — 기능이 쓰면 굽기·부팅이 안 된다
  if (m.reserved) m.reserved.forEach(([p, who]) => claim(p, who));
  else {
    claim(m.boot, '부트 버튼');
    if (m.usb) { claim(m.usb[0], 'USB D−'); claim(m.usb[1], 'USB D+'); } else { claim(1, 'USB-시리얼 TX'); claim(3, 'USB-시리얼 RX'); }
  }
  const pool = new Set([...m.io, ...m.adc, ...(m.i2c || [])]);
  const notInPool = (pin, who) => { if (!pool.has(pin)) out.push(`${who}: ${pinLabel(mcu, pin)} 은 ${m.label} 에서 쓸 수 있는 핀 목록에 없습니다. 기능 정의에서 핀을 ‘자동’으로 바꾸세요.`); };
  if (i2c) {
    if (!Number.isInteger(i2c.sda) || !Number.isInteger(i2c.scl)) out.push('시계(RTC)용 I2C 핀이 남지 않았습니다. 더 큰 MCU(ESP32-S3)를 고르세요.');
    else { claim(i2c.sda, '시계 I2C SDA'); claim(i2c.scl, '시계 I2C SCL'); }
  }
  if (hv) {
    if (!Number.isInteger(hv.en)) out.push('출력 전원(승압) 켜기 핀이 남지 않았습니다. 더 큰 MCU(ESP32-S3)를 고르세요.');
    else claim(hv.en, '출력 전원 켜기');
  }
  features.forEach((f) => {
    const k = FEATURE_KINDS[f.kind];
    if (!k || k.pin === 'none') return;
    if (!Number.isInteger(f.pin)) { out.push(`${f.name}: 남은 핀이 없습니다. 더 큰 MCU(ESP32-S3)를 고르세요.`); return; }
    claim(f.pin, f.name);
    notInPool(f.pin, f.name);
    if (k.pin === 'adc' && !m.adc.includes(f.pin)) out.push(`${f.name}: ${pinLabel(mcu, f.pin)} 은 ADC 핀이 아닙니다 (ADC: ${m.adc.map((x) => pinLabel(mcu, x)).join(', ')}).`);
    if (k.pin !== 'adc' && (INPUT_ONLY[mcu] || []).includes(f.pin) && k.group === 'out') out.push(`${f.name}: ${pinLabel(mcu, f.pin)} 은 입력 전용 핀이라 출력에 쓸 수 없습니다.`);
    Object.entries(EXTRA_PINS[f.kind] || {}).forEach(([key, label]) => {
      const p = f.pins?.[key];
      if (!Number.isInteger(p)) out.push(`${f.name}: ${label} 핀이 남지 않았습니다. 더 큰 MCU(ESP32-S3)를 고르세요.`);
      else {
        claim(p, `${f.name} ${label}`);
        if (ADC_EXTRA.includes(key) && !m.adc.includes(p)) out.push(`${f.name}: ${label} ${pinLabel(mcu, p)} 은 ADC 핀이 아닙니다 (ADC: ${m.adc.map((x) => pinLabel(mcu, x)).join(', ')}).`);
      }
    });
  });
  // PWM 핀: nRF52 는 P1(저속) 핀, STM32 는 타이머 채널이 없는 핀이면 알린다. STM32 는 같은 타이머의 핀끼리 주파수가 같아야 한다
  if (m.pwm) {
    const byTimer = {};
    features.forEach((f) => {
      const k = FEATURE_KINDS[f.kind];
      if (k?.pin !== 'pwm' || !Number.isInteger(f.pin)) return;
      if (!m.pwm.includes(f.pin)) out.push(`${f.name}: ${pinLabel(mcu, f.pin)} 은 PWM 에 맞지 않는 핀입니다 (PWM: ${m.pwm.map((x) => pinLabel(mcu, x)).join(', ')}).`);
      const t = m.timers?.[f.pin];
      if (t) (byTimer[t] ||= []).push(f);
    });
    Object.entries(byTimer).forEach(([t, list]) => {
      const fq = new Set(list.map((f) => FEATURE_KINDS[f.kind].freq));
      if (fq.size > 1) out.push(`${list.map((f) => f.name).join(', ')}: 같은 타이머(${t})를 쓰는데 PWM 주파수가 다릅니다. 핀을 다른 타이머로 옮기세요.`);
    });
  }
  return out;
}

/** 부품 목록 (MCU 기본 + 기능별), 같은 이름은 합친다 */
export function featureBom(features, mcu = 'esp32c3', supplyV = 5) {
  const map = new Map();
  const add = (name, qty, from) => {
    const cur = map.get(name) || { name, qty: 0, used_by: [] };
    cur.qty += qty;
    if (from && !cur.used_by.includes(from)) cur.used_by.push(from);
    map.set(name, cur);
  };
  BASE_BOM(mcu, supplyV).forEach(([n, q]) => add(n, q, '공통'));
  features.forEach((f) => (FEATURE_KINDS[f.kind]?.bom || []).forEach(([n, q]) => add(n, q, f.name)));
  return [...map.values()];
}

// 컨셉 부품 이름 → 기능 추정 (미팅에서 만든 컨셉으로 기능 목록을 빨리 시작하려고)
// 구체적인 것부터 (센서 이름에 '히터'가 들어가도 온도 센서로), 수동 부품·구조물은 건너뛴다
const HINTS = [
  [/수위|물\s*부족|플로트|float|water\s*level/i, 'water'],
  [/기울|전도|tilt/i, 'tilt'],
  [/뚜껑\s*(감지|센서)|분리\s*감지|리드|reed|lid\s*sensor/i, 'lid'],
  [/온도\s*센서|서미스터|NTC|temp(erature)?\s*sensor/i, 'temp'],
  [/버튼|스위치|button|switch|key/i, 'button'],
  [/LED|표시등|라이트|조명|light|indicator/i, 'led'],
  [/모터|팬|펌프|motor|fan|pump/i, 'motor'],
  [/RF|고주파|radio\s*freq/i, 'rf'],
  [/EMS|저주파|근육\s*자극/i, 'ems'],
  [/미세\s*전류|마이크로\s*커런트|micro\s*current|\bMC\b/i, 'mc'],
  [/일렉트로\s*포레이션|electroporation|\bEP\b/i, 'ep'],
  [/포토\s*모스|photo\s*mos|SSR/i, 'photomos'],
  [/LCD|TFT|OLED|화면|디스플레이/i, 'lcd'],
  [/히터|열선|heater|heating/i, 'heater'],
  [/부저|스피커|buzzer|speaker/i, 'buzzer'],
  [/서보|servo/i, 'servo'],
  [/릴레이|relay/i, 'relay'],
  [/온도|temp/i, 'temp'],
  [/다이얼|노브|볼륨|가변|knob|dial/i, 'analog'],
  [/배터리|전지|battery|cell/i, 'battery'],
];
// 회로 기능이 아닌 부품: 퓨즈·챔버·기판·커넥터·노즐 등 (이름에 감지·센서·스위치가 없을 때)
const PASSIVE = /퓨즈|fuse|챔버|chamber|기판|pcb|잭|jack|커넥터|connector|노즐|nozzle|탱크|tank|발$|foot/i;
const SENSORISH = /감지|센서|스위치|sensor|switch/i;
export function suggestFeatures(parts, existing = []) {
  const have = new Set(existing.map((f) => `${f.kind}:${f.name}`));
  const out = [];
  (parts || []).forEach((p) => {
    // 이름으로 먼저 찾고, 이름에 단서가 없으면 조작·내부 부품만 설명(role)으로 찾는다 (기판·외장 설명의 '버튼' 언급 등은 무시)
    if (PASSIVE.test(p.name || '') && !SENSORISH.test(p.name || '')) return;
    const hit = HINTS.find(([re]) => re.test(p.name || ''))
      || (['UI', 'INTERNAL'].includes(p.layer) ? HINTS.find(([re]) => re.test(p.role || '')) : null);
    if (!hit) return;
    const name = String(p.name || FEATURE_KINDS[hit[1]].label).slice(0, 40);
    if (have.has(`${hit[1]}:${name}`)) return;
    have.add(`${hit[1]}:${name}`);
    const f = { ...makeFeature(hit[1], name), part_id: p.id || null };
    // 이름에 적힌 전력 (예: '후막 히터 48 W')
    const w = hit[1] === 'heater' && String(p.name || '').match(/(\d+(?:\.\d+)?)\s*W\b/i);
    if (w) f.power_w = Number(w[1]);
    out.push(f);
  });
  return out;
}

// 출력(구동부) 종류별 값: 켰을 때 값, 단계 바꾸기 순서
export const OUTPUT_LEVELS = {
  led: { on: 100, steps: [0, 30, 100] },
  motor: { on: 100, steps: [0, 40, 70, 100] },
  heater: { on: 100, steps: [0, 50, 100] },
  buzzer: { on: 2000, steps: [0, 1000, 2000] },
  servo: { on: 180, steps: [0, 90, 180] },
  relay: { on: 1, steps: [0, 1] },
  light: { on: 100, steps: [0, 30, 100] },
  display: { on: 1, steps: [0, 1] },
  rf: { on: 50, steps: [0, 30, 60, 100] },
  ems: { on: 30, steps: [0, 20, 40, 60] },
  mc: { on: 50, steps: [0, 30, 60, 100] },
  ep: { on: 50, steps: [0, 30, 60, 100] },
  photomos: { on: 1, steps: [0, 1] },
  lcd: { on: 80, steps: [0, 40, 80] },
};
export const isOutput = (kind) => !!OUTPUT_LEVELS[kind];
// 넘어짐·뚜껑 열림 같은 안전 조건에서 "모든 구동부"로 함께 끄는 대상 (표시등·부저는 알림으로 남긴다)
export const DRIVE_KINDS = ['motor', 'heater', 'relay', 'rf', 'ems', 'mc', 'ep'];
// 규칙의 '모든 구동부'가 가리키는 대상 (조명도 포함: 과열·수면 일정이 함께 끈다)
export const ALL_TARGET_KINDS = [...DRIVE_KINDS, 'light'];

/** 컨셉 부품 중 뚜껑으로 보이는 것 (외장, 이름에 뚜껑·커버·상부·lid) */
export function findLidPart(parts) {
  return (parts || []).find((p) => p.layer === 'SHELL' && /뚜껑|커버|상부|상단|lid|cover|cap/i.test(p.name || '')) || null;
}
