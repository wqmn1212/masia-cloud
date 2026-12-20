// 회로설계 스킬 트리: LV1~LV20 단계. 단계마다 회로 시뮬레이터 예제(examples.js의 key)를 연다.
import { EXAMPLES } from './examples.js';
import { PARTS } from './parts.js';

export const LAYERS = [
  { key: 'basic', name: '전기 기초', color: '#16a34a', note: '전압·전류·저항과 LED' },
  { key: 'time', name: '시간과 주파수', color: '#0891b2', note: '콘덴서·코일·필터' },
  { key: 'power', name: '다이오드와 전원', color: '#ca8a04', note: '정류·정전압' },
  { key: 'switch', name: '스위칭', color: '#ea580c', note: '트랜지스터·MOSFET·PWM' },
  { key: 'amp', name: '증폭과 신호', color: '#7c3aed', note: 'OP 앰프·비교기·증폭' },
  { key: 'app', name: '응용', color: '#db2777', note: '스스로 움직이는 회로' },
];

// learn: 배우는 것, task: 시뮬레이터에서 해볼 것, use: 제품에서 쓰이는 곳
export const LEVELS = [
  { lv: 1, layer: 'basic', key: 'led', name: 'LED 켜기', learn: '전원·저항·LED로 닫힌 회로를 만든다', task: '저항을 220 Ω → 1 kΩ으로 바꿔 밝기 비교', use: '상태 표시등, 충전 표시' },
  { lv: 2, layer: 'basic', key: 'ohm', name: '옴의 법칙', learn: 'I = V/R, 전류계는 직렬·전압계는 병렬', task: '전압을 바꾸고 전류계 값 예상해 보기', use: '전류 제한 저항 계산' },
  { lv: 3, layer: 'basic', key: 'series-parallel', name: '직렬·병렬 저항', learn: '합성 저항과 전류가 나뉘는 방식', task: '병렬 저항 하나를 지우고 전압 변화 보기', use: '전류 감지 저항, 부하 분배' },
  { lv: 4, layer: 'basic', key: 'pot', name: '분압과 가변저항', learn: '두 저항으로 원하는 전압 만들기', task: '와이퍼 위치를 0.2, 0.8로 바꿔 보기', use: '배터리 전압 측정, 세기 조절 다이얼' },
  { lv: 5, layer: 'basic', key: 'parallel-led', name: 'LED 여러 개', learn: 'LED마다 저항이 따로 필요한 이유', task: '파란 LED 저항을 150 Ω으로 바꿔 밝기 비교', use: '단계 표시 LED, 링 조명' },
  { lv: 6, layer: 'time', key: 'rc', name: 'RC 충전·방전', learn: '시정수 τ = RC', task: '콘덴서를 10 µF로 키워 파형 비교', use: '전원 안정화, 버튼 떨림 제거' },
  { lv: 7, layer: 'time', key: 'rl', name: 'RL 회로', learn: '코일은 전류 변화를 막는다 (τ = L/R)', task: '코일 전류를 스코프에 띄워 보기', use: '모터·진동자, 승압 회로' },
  { lv: 8, layer: 'time', key: 'lowpass', name: '저역 통과 필터', learn: '차단 주파수 f = 1/(2πRC)', task: '주파수를 100 Hz·10 kHz로 바꾸거나 보드 선도 그리기', use: '센서 잡음 제거, PWM 평활' },
  { lv: 9, layer: 'time', key: 'rlc', name: 'RLC 공진', learn: '공진 주파수와 감쇠', task: '저항을 200 Ω으로 키워 출렁임 없애기', use: 'RF 정합 회로, 초음파 구동' },
  { lv: 10, layer: 'power', key: 'rectifier', name: '반파 정류', learn: '다이오드는 한 방향으로만 흐른다', task: '부하 저항을 줄여 리플 변화 보기', use: '어댑터 입력, 신호 검출' },
  { lv: 11, layer: 'power', key: 'bridge', name: '브리지 전파 정류', learn: '다이오드 4개로 양쪽 반주기 쓰기', task: '반파 정류와 리플 크기 비교', use: '교류 전원부, 무선 충전 수신' },
  { lv: 12, layer: 'power', key: 'zener', name: '제너 정전압', learn: '역방향 항복으로 전압 고정', task: '전원을 9 V·15 V로 바꿔도 출력 유지 확인', use: '기준 전압, 입력 보호' },
  { lv: 13, layer: 'switch', key: 'npn', name: '트랜지스터 스위치', learn: '작은 베이스 전류로 큰 전류 켜기', task: '베이스 저항을 100 kΩ으로 키워 보기', use: 'MCU 핀으로 LED·부저 켜기' },
  { lv: 14, layer: 'switch', key: 'pwm', name: 'MOSFET PWM', learn: '듀티비로 평균 전력 조절', task: '듀티비를 0.1, 0.8로 바꿔 밝기 비교', use: 'LED 밝기, EMS·히터 세기 조절' },
  { lv: 15, layer: 'switch', key: 'flyback', name: '코일 구동·환류 다이오드', learn: '코일을 끊을 때 생기는 역전압 막기', task: '드레인 전압을 스코프로 보고 다이오드 역할 확인', use: '진동 모터, 릴레이, 솔레노이드' },
  { lv: 16, layer: 'amp', key: 'opamp', name: 'OP 앰프 비반전 증폭', learn: '이득 = 1 + Rf/Rg', task: '2 kΩ을 9 kΩ으로 바꿔 10배 만들기', use: '센서 신호 키우기' },
  { lv: 17, layer: 'amp', key: 'inverting', name: 'OP 앰프 반전 증폭', learn: '이득 = −Rf/Rin, 가상 접지', task: '입력·출력 파형 위상 비교', use: '전류 감지 증폭, 신호 합산' },
  { lv: 18, layer: 'amp', key: 'comparator', name: '비교기', learn: '기준 전압을 넘으면 켜기', task: '가변저항으로 켜지는 구간 조절', use: '과열 차단, 배터리 부족 경고' },
  { lv: 19, layer: 'amp', key: 'ce-amp', name: '트랜지스터 증폭', learn: '바이어스와 공통 이미터 이득', task: '이미터 저항을 470 Ω으로 줄여 이득 변화 보기', use: '마이크·센서 전치 증폭' },
  { lv: 20, layer: 'app', key: 'oscillator', name: '발진기 (스스로 깜빡이기)', learn: '되먹임과 히스테리시스로 스스로 진동', task: '콘덴서를 2.2 µF로 줄여 두 배 빠르게', use: '타이머, 신호 발생, 경고음·진동 패턴' },
];

const EX = new Map(EXAMPLES.map((e) => [e.key, e]));

/** 단계에 쓰인 부품 이름 (전선·접지·측정 도구 제외, 중복 없이) */
export function levelParts(level) {
  const ex = EX.get(level.key);
  if (!ex) return [];
  const skip = new Set(['wire', 'ground', 'probe', 'voltmeter', 'ammeter']);
  const seen = new Map();
  ex.parts().forEach((p) => {
    if (skip.has(p.type)) return;
    const label = PARTS[p.type]?.label || p.type;
    seen.set(label, (seen.get(label) || 0) + 1);
  });
  return [...seen].map(([label, n]) => (n > 1 ? `${label} ${n}` : label));
}

export const levelByKey = (key) => LEVELS.find((l) => l.key === key) || null;
export const layerOf = (level) => LAYERS.find((l) => l.key === level.layer);

// ── 진행 기록 (이 브라우저에만 저장) ──
const storeKey = (userId) => `circuitSkill:${userId || 'guest'}`;

export function loadProgress(userId) {
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey(userId)) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter((k) => EX.has(k)) : []);
  } catch {
    return new Set();
  }
}

export function saveProgress(userId, done) {
  try { localStorage.setItem(storeKey(userId), JSON.stringify([...done])); } catch { /* 저장 못 해도 화면은 동작 */ }
}

/** 다음에 할 단계: 아직 안 끝낸 가장 낮은 단계 */
export const nextLevel = (done) => LEVELS.find((l) => !done.has(l.key)) || null;
