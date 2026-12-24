import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { History } from 'lucide-react';

// 관리 작업 기록: 계정 켜고 끄기·역할 변경·초대·비밀번호 재설정·팀 중지/삭제.
// 마스터는 전체, 팀 관리자는 자기 팀 기록만 보인다 (데이터 접근 규칙). 기록은 서버 함수만 남기고 아무도 고치지 못한다.
const LABEL = {
  'user.deactivate': '사용 중지', 'user.activate': '사용 재개', 'user.delete': '계정 삭제', 'user.tier': '역할 변경',
  'member.role': '팀원 역할', 'role.create': '역할 만듦', 'role.update': '역할 고침', 'role.delete': '역할 삭제',
  'invite.sub': '팀원 초대', 'invite.service': '팀 관리자 초대', 'password.reset': '비밀번호 재설정',
  'client.member_active': '고객 담당자 사용', 'client.member_role': '고객 담당자 역할',
  'tenant.suspend': '팀 중지', 'tenant.resume': '팀 재개', 'tenant.delete': '팀 삭제', 'search.notify': '검색 알림',
};

export default function AdminAuditPanel({ title = '관리 작업 기록' }) {
  const [q, setQ] = useState('');
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['admin-audit-log'],
    queryFn: () => base44.entities.AdminAuditLog.list('-at', 200),
  });
  const needle = q.trim().toLowerCase();
  const rows = needle ? logs.filter((l) => [l.summary, l.actor_email, l.target_email, LABEL[l.action] || l.action].join(' ').toLowerCase().includes(needle)) : logs;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-body"><History className="h-4 w-4" />{title}</CardTitle>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이메일·내용 검색" className="h-8 w-48 text-caption" />
      </CardHeader>
      <CardContent>
        {isLoading ? <p className="text-caption text-muted-foreground">불러오는 중...</p>
          : !rows.length ? <p className="text-caption text-muted-foreground">기록이 없습니다. 계정·권한을 바꾸면 여기에 남습니다.</p>
            : (
              <div className="max-h-96 overflow-y-auto divide-y">
                {rows.map((l) => (
                  <div key={l.id} className="grid grid-cols-[120px_110px_1fr] gap-2 py-1.5 text-caption">
                    <span className="text-muted-foreground tabular-nums">{l.at ? new Date(l.at).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</span>
                    <span className="font-medium">{LABEL[l.action] || l.action}</span>
                    <span className="min-w-0"><span className="break-words">{l.summary}</span> <span className="text-muted-foreground">· {l.actor_email}</span></span>
                  </div>
                ))}
              </div>
            )}
      </CardContent>
    </Card>
  );
}
