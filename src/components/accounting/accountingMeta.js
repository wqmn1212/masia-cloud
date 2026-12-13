// 회계 정산 공통 표기 · 산식
// 산식: 유입 = 마진 유입(INFLOW_MARGIN) · 지출 = 샘플비 + 활동비 + 기타 비용 · 조정 = ±조정액
//       잔액 = 유입 − 지출 + 조정  (모두 USD 환산 기준, 원 금액과 환율은 기록마다 따로 보존)
export const TXN_TYPES = {
  INFLOW_MARGIN: { label: '마진 유입', dir: 1, className: 'bg-success/15 text-success-text' },
  OUTFLOW_SAMPLE: { label: '샘플비', dir: -1, className: 'bg-warning/15 text-warning-text' },
  OUTFLOW_ACTIVITY: { label: '활동비', dir: -1, className: 'bg-warning/15 text-warning-text' },
  OUTFLOW_COST: { label: '기타 비용', dir: -1, className: 'bg-destructive/10 text-destructive' },
  ADJUSTMENT: { label: '조정(상계)', dir: 0, className: 'bg-chart-4/15 text-chart-4' },
};

export const PAYMENT_METHODS = {
  BANK: '이지스 계좌',
  AGENT_HK: '홍콩 대행사',
  DIRECT_FACTORY: '공장 직송금',
  CASH: '현금 전달',
};

export const STATUS = {
  DRAFT: { label: '초안', className: 'bg-muted text-muted-foreground' },
  CONFIRMED: { label: '확정', className: 'bg-primary/10 text-primary' },
  REJECTED: { label: '반려', className: 'bg-destructive/10 text-destructive' },
  DELETED: { label: '삭제됨', className: 'bg-muted text-muted-foreground line-through' },
};

export const SOURCES = { AUTO_DONE: '카드 완료 자동', LEDGER: '기존 원장', MANUAL: '직접 입력' };

export const CURRENCIES = ['USD', 'CNY', 'KRW'];

const SYMBOL = { USD: '$', CNY: '¥', KRW: '₩' };
export const money = (v, cur = 'USD') => {
  const n = Number(v) || 0;
  const digits = cur === 'KRW' ? 0 : 2;
  return `${n < 0 ? '−' : ''}${SYMBOL[cur] || ''}${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: cur === 'KRW' ? 0 : 0 })}`;
};

export const hasEvidence = (r) => !!(r?.evidence_attachment_ids?.length || r?.evidence_file_uri);