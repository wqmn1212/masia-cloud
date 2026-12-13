import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Shield, Loader2, AlertTriangle, Mail, Users, UserPlus } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import UserAccountRow from '@/components/admin/UserAccountRow';
import TeamAccessCard from '@/components/admin/TeamAccessCard';
import TeamAdminInviteDialog from '@/components/admin/TeamAdminInviteDialog';
import PendingInviteRow from '@/components/admin/PendingInviteRow';
import { useAuth } from '@/lib/AuthContext';
import TeamDeleteDialog from '@/components/admin/TeamDeleteDialog';
import MasterAccountsPanel from '@/components/admin/MasterAccountsPanel';
import AdminAuditPanel from '@/components/admin/AdminAuditPanel';
import SystemHealthPanel from '@/components/admin/SystemHealthPanel';

export default function MasterAdminDashboard() {
  const [setupStatus, setSetupStatus] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [label, setLabel] = useState('');
  const [sendPasswordSetup, setSendPasswordSetup] = useState(true);
  const [adminInviteOpen, setAdminInviteOpen] = useState(false);
  const [deleteTenant, setDeleteTenant] = useState(null);
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // 마스터 셋업 / 권한 체크
  useEffect(() => {
    base44.functions.invoke('setupMasterAdmin', {})
      .then((res) => setSetupStatus(res.data?.status || 'error'))
      .catch(() => setSetupStatus('error'));
  }, []);

  const isMaster = setupStatus === 'is_master' || setupStatus === 'became_master';

  const { data, isLoading } = useQuery({
    queryKey: ['service-admins'],
    queryFn: async () => (await base44.functions.invoke('listServiceAdmins', {})).data,
    enabled: isMaster,
  });

  const inviteMutation = useMutation({
    mutationFn: (body) => base44.functions.invoke('inviteServiceAdmin', body),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['service-admins'] });
      setInviteOpen(false);
      setEmail('');
      setLabel('');
      setSendPasswordSetup(true);
      const mail = res.data?.password_setup;
      const inviteResult = res.data?.pending ? '초대장이 발송되었습니다.' : '팀 마스터 지정이 완료되었습니다.';
      const mailResult = !mail?.requested ? '비밀번호 설정 메일은 발송하지 않았습니다.' : mail.sent ? '비밀번호 설정 메일도 함께 발송했습니다.' : `비밀번호 설정 메일은 발송하지 못했습니다. ${mail.error || ''}`;
      toast({ title: '초대 완료', description: `${inviteResult} ${mailResult}`, variant: mail?.requested && !mail.sent ? 'destructive' : 'default' });
    },
    onError: (err) =>
      toast({ title: '초대 실패', description: String(err.message || err), variant: 'destructive' }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }) =>
      base44.functions.invoke('toggleUserActive', { target_user_id: id, is_active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['service-admins'] }),
    onError: (err) =>
      toast({ title: '상태 변경 실패', description: String(err.message || err), variant: 'destructive' }),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['service-admins'] });
    queryClient.invalidateQueries({ queryKey: ['master-all-accounts'] });
  };
  const errText = (err) => err?.response?.data?.error || String(err.message || err);

  const tenantToggle = useMutation({
    mutationFn: (body) => base44.functions.invoke('masterAdminControl', { action: 'set_tenant_active', ...body }),
    onSuccess: (_, v) => { refreshAll(); toast({ title: v.is_active ? '팀을 활성화했습니다' : '팀을 중지했습니다' }); },
    onError: (err) => toast({ title: '팀 상태 변경 실패', description: errText(err), variant: 'destructive' }),
  });

  const tenantDelete = useMutation({
    mutationFn: (confirm) => base44.functions.invoke('masterAdminControl', { action: 'delete_tenant', tenant_id: deleteTenant.id, confirm }),
    onSuccess: () => { toast({ title: '팀을 삭제했습니다', description: deleteTenant?.name }); setDeleteTenant(null); refreshAll(); },
    onError: (err) => toast({ title: '팀 삭제 실패', description: errText(err), variant: 'destructive' }),
  });

  if (setupStatus === null) {
    return (
      <div className="py-20 text-center">
        <Loader2 className="w-6 h-6 animate-spin mx-auto text-muted-foreground" />
      </div>
    );
  }

  if (setupStatus === 'master_exists' || setupStatus === 'not_eligible' || setupStatus === 'error') {
    return (
      <Card className="p-12 text-center max-w-md mx-auto">
        <AlertTriangle className="w-12 h-12 mx-auto text-warning-text" />
        <p className="mt-4 text-title font-semibold">접근 권한이 없습니다</p>
        <p className="text-body text-muted-foreground mt-1">
          {setupStatus === 'master_exists'
            ? '이미 다른 사용자가 SaaS 마스터로 지정되어 있습니다.'
            : 'SaaS 마스터 권한이 없습니다.'}
        </p>
      </Card>
    );
  }

  const serviceAdmins = data?.serviceAdmins || [];
  const pending = data?.pending || [];
  const activeCount = serviceAdmins.filter((u) => u.is_active !== false).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">SaaS 마스터 관리</h1>
            <p className="text-body text-muted-foreground">새 팀을 만들고 각 팀의 마스터 계정을 지정합니다</p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" onClick={() => setAdminInviteOpen(true)}>
            <UserPlus className="w-4 h-4 mr-2" />팀 관리자 초대
          </Button>
          <Button onClick={() => setInviteOpen(true)}>
            <Plus className="w-4 h-4 mr-2" />새 팀 만들기
          </Button>
        </div>
      </div>

      <TeamAdminInviteDialog
        open={adminInviteOpen}
        onOpenChange={setAdminInviteOpen}
        tenants={data?.tenants || []}
        defaultTenantId={(data?.tenants || []).find((t) => t.is_hq)?.id || me?.tenant_id}
        onDone={() => queryClient.invalidateQueries({ queryKey: ['service-admins'] })}
      />

      {setupStatus === 'became_master' && (
        <Card className="bg-success/10 border-success/30">
          <CardContent className="pt-4 text-body text-success-text">
            ✅ 마스터 관리자로 지정되었습니다.
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-3 gap-4">
        <StatBox label="전체 팀" value={data?.tenants?.length || 0} />
        <StatBox label="활성 팀 마스터" value={activeCount} />
        <StatBox label="대기 중인 초대" value={pending.length} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-title flex items-center gap-2">
            <Users className="w-4 h-4" />전체 팀 ({data?.tenants?.length || 0})
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(data?.tenants || []).map((tenant) => (
            <TeamAccessCard
              key={tenant.id}
              tenant={tenant}
              admin={serviceAdmins.find((user) => user.tenant_id === tenant.id)}
              isOwnTeam={tenant.id === me?.tenant_id}
              disabled={tenantToggle.isPending}
              onToggle={(is_active) => tenantToggle.mutate({ tenant_id: tenant.id, is_active })}
              onDelete={() => setDeleteTenant(tenant)}
            />
          ))}
        </CardContent>
      </Card>

      <TeamDeleteDialog
        tenant={deleteTenant}
        onOpenChange={(o) => !o && setDeleteTenant(null)}
        pending={tenantDelete.isPending}
        onConfirm={(confirm) => tenantDelete.mutate(confirm)}
      />

      <MasterAccountsPanel />

      <SystemHealthPanel />

      <AdminAuditPanel />

      <Card>
        <CardHeader>
          <CardTitle className="text-title flex items-center gap-2">
            <Users className="w-4 h-4" />팀 마스터 ({serviceAdmins.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 divide-y">
          {isLoading ? (
            <div className="p-8 text-center"><Loader2 className="w-5 h-5 animate-spin mx-auto" /></div>
          ) : serviceAdmins.length === 0 ? (
            <div className="p-8 text-center text-body text-muted-foreground">
              지정된 팀 마스터가 없습니다
            </div>
          ) : (
            serviceAdmins.map((u) => (
              <UserAccountRow
                key={u.id}
                user={u}
                onToggle={(is_active) => toggleMutation.mutate({ id: u.id, is_active })}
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
              <PendingInviteRow key={p.id} invite={{ ...p, team_role_name: `팀 관리자 · ${(data?.tenants || []).find((t) => t.id === p.tenant_id)?.name || p.account_label || ''}` }} />
            ))}
          </CardContent>
        </Card>
      )}

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>새 팀 및 팀 마스터 생성</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              inviteMutation.mutate({ email, team_name: label, send_password_setup: sendPasswordSetup });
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
                placeholder="admin@company.com"
              />
            </div>
            <div>
              <Label className="text-caption">팀/회사 이름</Label>
              <Input
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="예: AEGIS"
              />
            </div>
            <div className="flex items-start gap-3 rounded-md border p-3">
              <Checkbox id="service-admin-password-mail" checked={sendPasswordSetup} onCheckedChange={(checked) => setSendPasswordSetup(checked === true)} />
              <div><Label htmlFor="service-admin-password-mail" className="cursor-pointer">비밀번호 설정 메일도 함께 보내기</Label><p className="mt-1 text-caption text-muted-foreground">팀 마스터가 메일 링크에서 직접 비밀번호를 설정합니다.</p></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>취소</Button>
              <Button type="submit" disabled={inviteMutation.isPending}>
                {inviteMutation.isPending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                팀 생성 및 초대
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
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