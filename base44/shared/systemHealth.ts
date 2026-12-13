// 시스템 상태: 서버 오류 요약과 데이터 백업 (순수 계산 부분 — 검산에서 그대로 쓴다)

export type ErrorRow = { fn: string; message?: string; at: string; status?: number };

/** 오류 기록을 함수별로 묶는다 (많은 순) */
export function groupErrors(rows: ErrorRow[]) {
  const by = new Map<string, { fn: string; count: number; last: string; sample: string }>();
  for (const r of rows) {
    const g = by.get(r.fn) || { fn: r.fn, count: 0, last: '', sample: '' };
    g.count += 1;
    if (r.at > g.last) { g.last = r.at; g.sample = (r.message || '').slice(0, 160); }
    by.set(r.fn, g);
  }
  return [...by.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}

/** 일일 요약 메일 본문. 보낼 것이 없으면 null */
export function healthDigestText(groups: ReturnType<typeof groupErrors>, backup: { at?: string; status?: string; records?: number } | null, nowMs: number) {
  const backupAgeDays = backup?.at ? (nowMs - Date.parse(backup.at)) / 86400_000 : Infinity;
  const backupStale = !backup || backup.status !== 'READY' || backupAgeDays > 8;
  if (!groups.length && !backupStale) return null;
  const total = groups.reduce((s, g) => s + g.count, 0);
  const lines = [`지난 24시간 서버 오류 ${total}건${groups.length ? ` (함수 ${groups.length}개)` : ''}`];
  for (const g of groups.slice(0, 15)) lines.push(`- ${g.fn}: ${g.count}건 · 마지막 ${new Date(g.last).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} · ${g.sample}`);
  if (groups.length > 15) lines.push(`- 그 밖에 ${groups.length - 15}개 함수`);
  lines.push('');
  if (!backup) lines.push('데이터 백업: 아직 한 번도 성공한 적이 없습니다.');
  else if (backup.status !== 'READY') lines.push('데이터 백업: 마지막 백업이 실패했습니다.');
  else lines.push(`데이터 백업: ${new Date(backup.at!).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} · ${backup.records}건${backupStale ? ' — 8일 넘게 새 백업이 없습니다' : ''}`);
  lines.push('', '관리자 화면 > 시스템 상태에서 자세히 볼 수 있습니다.');
  return { subject: `[AEGIS] 시스템 상태 — 오류 ${total}건${backupStale ? ' · 백업 확인 필요' : ''}`, body: lines.join('\n') };
}

export const BACKUP_KEEP = 12; // 목록에 남기는 백업 기록 수 (약 3개월)
export const BACKUP_PAGE = 500;
