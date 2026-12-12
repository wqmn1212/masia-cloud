import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import AdminAuditPanel from '@/components/admin/AdminAuditPanel';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, UserCog, Loader2, AlertTriangle, Mail, Users } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import UserAccountRow from '@/components/admin/UserAccountRow';

export default function TeamManagement() {
  const [me, setMe] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [label, setLabel] = useState('');
  const [roleId, setRoleId] = useState('');
  const [sendPasswordSetup, setSendPasswordSetup] = useState(true);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    base44.auth.me().then(setMe).catch(() => setMe(false));
  }, []);

  const isServiceAdmin = me && me.account_tier === 'service';

  const { data, isLoading } = useQuery({
    queryKey: ['my-sub-accounts'],
    queryFn: async () => (await base44.functions.invoke('listMySubAccounts', {})).data,
    enabled: !!isServiceAdmin,
  });
  const { data: roleData } = useQuery({
    queryKey: ['team-roles'],
    queryFn: async () => (await base44.functions.invoke('manageTeamRoles', { action: 'list' })).data,
    enabled: !!isServiceAdmin,
  });

  const inviteMutation = useMutation({
    mutationFn: (body) => base44.functions.invoke('inviteSubAccount', body),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['my-sub-accounts'] });
      setInviteOpen(false);
      setEmail('');
      setLabel('');
      setRoleId('');
      setSendPasswordSetup(true);
      const mail = res.data?.password_setup;
      const inviteResult = res.data?.pending ? '초대장이 발송되었습니다.' : '팀원이 추가되었습니다.';
      const mailResult = !mail?.requested ? '비밀번호 설정 메일은 발송하지 않았습니다.' : mail.sent ? '비밀번호 설정 메일도 함께 발송했습니다.' : `비밀번호 설정 메일은 발송하지 못했습니다. ${mail.error || ''}`;
      toast({ title: '초대 완료', description: `${inviteResult} ${mailResult}`, variant: mail?.requested && !mail.sent ? 'destructive' : 'default' });
    },
    onError: (err) =>
      toast({ title: '초대 실패', description: String(err.message || err), variant: 'destructive' }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }) =>
      base44.functions.invoke('toggleUserActive', { target_user_id: id, is_active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['my-sub-accounts'] }),
    onError: (err) =>
      toast({ title: '상태 변경 실패', description: String(err.message || err), variant: 'destructive' }),
  });

  if (me === null) {
    return (
      <div className="py-20 text-center">
        <Loader2 className="w-6 h-6 animate-spin mx-auto text-muted-foreground" />
      </div>
    );
  }

  if (!isServiceAdmin) {
    return (
      <Card className="p-12 text-center max-w-md mx-auto">
        <AlertTriangle className="w-12 h-12 mx-auto text-warning-text" />
        <p className="mt-4 text-title font-semibold">접근 권한이 없습니다</p>
        <p className="text-body text-muted-foreground mt-1">
          서비스 관리자만 팀을 관리할 수 있습니다.
        </p>
      </Card>
    );
  }

  const subs = data?.subs || [];
  const pending = data?.pending || [];
  const roles = roleData?.roles || [];
  const activeCount = subs.filter((u) => u.is_active !== false).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent/15 text-accent flex items-center justify-center">
            <UserCog className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">팀 관리</h1>
            <p className="text-body text-muted-foreground">하위 계정을 초대하고 활성 상태를 관리합니다</p>
          </div>
        </div>
        <Button onClick={() => setInviteOpen(true)}>
          <Plus className="w-4 h-4 mr-2" />팀원 초대
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <StatBox label="전체 팀원" value={subs.length} />
        <StatBox label="활성 계정" value={activeCount} />
        <StatBox label="대기 중인 초대" value={pending.length} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-title flex items-center gap-2">
            <Users className="w-4 h-4" />팀원 ({subs.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 divide-y">
          {isLoading ? (
            <div className="p-8 text-center"><Loader2 className="w-5 h-5 animate-spin mx-auto" /></div>
          ) : subs.length === 0 ? (
            <div className="p-8 text-center text-body text-muted-foreground">
              등록된 팀원이 없습니다. 우측 상단에서 초대해 보세요.
            </div>
          ) : (
            subs.map((u) => (
              <UserAccountRow
                key={u.id}
                user={u}
                onToggle={(is_active) => toggleMutation.mutate({ id: u.id, is_active })}
                onPermissions={() => navigate('/user-permissions')}
                disabled={toggleMutation.isPending}
              />
            ))
          )}
        </CardContent>
      </Card>

      {pending.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-title flex items-center gap-2">
              <Mail className="w-4 h-4" />대기 중인 초대 ({pending.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 divide-y">
            {pending.map((p) => (
              <div key={p.id} className="flex items-center gap-3 p-3">
                <Mail className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-body font-medium truncate">{p.email}</p>
                  {p.account_label && (
                    <p className="text-caption text-muted-foreground truncate">{p.account_label}</p>
                  )}
                </div>
                <span className="text-caption text-warning-text font-medium">가입 대기 중</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>팀원 초대</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              inviteMutation.mutate({ email, account_label: label, team_role_id: roleId, send_password_setup: sendPasswordSetup });
            }}
            className="space-y-4 pt-2"
          >
            <div>
              <Label className="text-caption">이메일</Label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="member@company.com"
              />
            </div>
            <div>
              <Label className="text-caption">표시 이름 (선택)</Label>
              <Input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="예: 영업팀 김OO"
              />
            </div>
            <div>
              <Label className="text-caption">팀 역할</Label>
              <Select value={roleId} onValueChange={setRoleId} required>
                <SelectTrigger><SelectValue placeholder="역할을 선택하세요" /></SelectTrigger>
                <SelectContent>{roles.map((role) => <SelectItem key={role.id} value={role.id}>{role.name}</SelectItem>)}</SelectContent>
              </Select>
              {roles.length === 0 && <p className="mt-1 text-caption text-destructive">사용자 권한 메뉴에서 역할을 먼저 만들어 주세요.</p>}
            </div>
            <div className="flex items-start gap-3 rounded-md border p-3">
              <Checkbox id="team-member-password-mail" checked={sendPasswordSetup} onCheckedChange={(checked) => setSendPasswordSetup(checked === true)} />
              <div><Label htmlFor="team-member-password-mail" className="cursor-pointer">비밀번호 설정 메일도 함께 보내기</Label><p className="mt-1 text-caption text-muted-foreground">초대받은 사용자가 메일 링크에서 직접 비밀번호를 설정합니다.</p></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>취소</Button>
              <Button type="submit" disabled={inviteMutation.isPending || !roleId}>
                {inviteMutation.isPending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                초대 발송
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {isServiceAdmin && <AdminAuditPanel title="우리 팀 관리 작업 기록" />}
    </div>
  );
}

function StatBox({ label, value }) {
  return (
    <Card>
      <CardContent className="pt-5 pb-4 text-center">
        <div className="text-2xl font-bold tracking-tight">{value}</div>
        <div className="text-caption text-muted-foreground mt-1">{label}</div>
      </CardContent>
    </Card>
  );
}