export const LEAD_STATUS = [
  { key: 'new', label: '신규', cls: 'bg-primary/15 text-primary' },
  { key: 'contacted', label: '연락함', cls: 'bg-warning/15 text-warning-text' },
  { key: 'quoting', label: '견적 중', cls: 'bg-chart-4/15 text-chart-4' },
  { key: 'converted', label: '전환 완료', cls: 'bg-success/15 text-success-text' },
  { key: 'dropped', label: '종료', cls: 'bg-muted text-muted-foreground' },
];

export const statusMeta = (key) => LEAD_STATUS.find((s) => s.key === key) || LEAD_STATUS[0];

export const formatBytes = (n) => {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
};

// 유입 이름과 개인정보 보관 기한 (기한은 동의 칸이 있는 양식의 문의에만 적혀 있다). 지난 문의는 표시만 하고 지우지 않는다
export const sourceLabel = (lead) => ({ step_viewer: '도면 뷰어', quote_check: '견적 검증', service_page: '서비스 페이지', sketch_tool: '스케치 시안', home_short: '홈 첫 문의', landing: '홈페이지' }[lead?.source] || lead?.source || '-');
export const retentionOver = (lead, now = Date.now()) => {
  // 기한이 안 적힌 홈페이지 문의도 개인정보 처리방침대로 2년(730일)을 넘기면 표시한다
  const made = new Date(lead?.created_date || '').getTime();
  const t = new Date(lead?.viewer_inquiry?.retention_until || (Number.isFinite(made) ? made + 730 * 86400000 : '')).getTime();
  return Number.isFinite(t) && t < now && lead.status !== 'converted';
};
