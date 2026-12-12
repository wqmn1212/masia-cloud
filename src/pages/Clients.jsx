import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '@/lib/LanguageContext';
import { base44 } from '@/api/base44Client';
import { uploadPrivate, openStoredFile } from '@/lib/storedFile';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Users, Mail, Phone, MapPin, FileText, Upload, Loader2, ExternalLink, Pencil, LayoutDashboard } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { Link } from 'react-router-dom';
import CreateClientTeamButton from '@/components/client/CreateClientTeamButton';
import ClientPortalSettingsPanel from '@/components/client/ClientPortalSettingsPanel';
import DemoEnvironmentPanel from '@/components/client/DemoEnvironmentPanel';
import ClientTeamPanel, { ClientApprovalRulesPanel } from '@/components/client/team/ClientTeamPanel';

const emptyClient = {
  company_type: 'CLIENT',
  company_name: '',
  billing_mode: 'TURNKEY',
  contact_person: '',
  address: '',
  phone: '',
  email: '',
  memo: '',
  business_registration_url: '',
};

export default function Clients() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState(emptyClient);
  const [uploading, setUploading] = useState(false);
  const [teamOf, setTeamOf] = useState(null); // 계정·역할 창을 연 고객사
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: clients = [], isLoading } = useQuery({
    queryKey: ['clients'],
    queryFn: () => base44.entities.Company.filter({ company_type: 'CLIENT' }, 'company_name'),
  });

  const { data: clientTenants = [] } = useQuery({
    queryKey: ['client-tenants'],
    queryFn: () => base44.entities.Tenant.filter({ tenant_type: 'client' }),
  });

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.Company.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      handleClose();
      toast({ title: t('clients.add') });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Company.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      handleClose();
      toast({ title: t('clients.form.save') });
    },
  });

  const handleClose = () => {
    setOpen(false);
    setEditTarget(null);
    setForm(emptyClient);
  };

  const openEdit = (client) => {
    setEditTarget(client);
    setForm({ ...emptyClient, ...client });
    setOpen(true);
  };

  const handleChange = (field, value) => setForm(prev => ({ ...prev, [field]: value }));

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    // 사업자등록증은 비공개로 둔다
    const file_url = await uploadPrivate(file);
    setForm(f => ({ ...f, business_registration_url: file_url }));
    setUploading(false);
    toast({ title: t('common.upload') });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (editTarget) {
      // 역할·결재 규칙은 manageClientTeam 만 쓴다 (열어 둔 사이 고객이 바꾼 값을 덮지 않도록 빼고 저장)
      const { client_roles: _r, approval_rules: _a, client_team_updated_at: _u, client_team_updated_by_name: _b, ...data } = form;
      updateMutation.mutate({ id: editTarget.id, data });
    } else {
      createMutation.mutate(form);
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('clients.title')}</h1>
          <p className="text-body text-muted-foreground mt-1">{t('clients.subtitle')}</p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="w-4 h-4 mr-2" />{t('clients.add')}
        </Button>
      </div>

      <DemoEnvironmentPanel />
      <ClientPortalSettingsPanel />

      <Dialog open={!!teamOf} onOpenChange={(o) => !o && setTeamOf(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{teamOf?.company_name} · 고객 계정과 사내 결재</DialogTitle></DialogHeader>
          {teamOf && (
            <div className="space-y-6">
              <ClientTeamPanel companyId={teamOf.id} staff />
              <section className="space-y-2">
                <h3 className="text-body font-semibold">결재 규칙</h3>
                <ClientApprovalRulesPanel companyId={teamOf.id} />
              </section>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 등록/수정 다이얼로그 */}
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editTarget ? t('clients.form.edit') : t('clients.form.new')}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 pt-1">
            <div>
              <Label className="text-caption">{t('clients.form.company')}</Label>
              <Input value={form.company_name} onChange={(e) => handleChange('company_name', e.target.value)} placeholder={t('clients.form.company.placeholder')} required />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-caption">{t('clients.form.contact')}</Label>
                <Input value={form.contact_person} onChange={(e) => handleChange('contact_person', e.target.value)} placeholder="홍길동" />
              </div>
              <div>
                <Label className="text-caption">{t('clients.form.phone')}</Label>
                <Input value={form.phone} onChange={(e) => handleChange('phone', e.target.value)} placeholder="010-0000-0000" />
              </div>
            </div>

            <div>
              <Label className="text-caption">{t('clients.form.email')}</Label>
              <Input type="email" value={form.email} onChange={(e) => handleChange('email', e.target.value)} placeholder="contact@company.com" />
            </div>

            <div>
              <Label className="text-caption">{t('clients.form.address')}</Label>
              <Input value={form.address} onChange={(e) => handleChange('address', e.target.value)} placeholder="서울특별시 강남구 ..." />
            </div>

            <div>
              <Label className="text-caption">{t('clients.form.brn')}</Label>
              <div className="flex items-center gap-2 mt-1">
                <label className="flex items-center gap-1.5 cursor-pointer border rounded-lg px-3 py-2 text-body hover:bg-muted transition-colors">
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {uploading ? t('common.uploading') : t('clients.form.fileselect')}
                  <input type="file" className="hidden" onChange={handleFileUpload} accept=".pdf,.jpg,.jpeg,.png" />
                </label>
                {form.business_registration_url && (
                  <button type="button" onClick={() => openStoredFile(form.business_registration_url).catch(() => {})}
                    className="flex items-center gap-1 text-caption text-primary hover:underline">
                    <ExternalLink className="w-3.5 h-3.5" />{t('clients.form.fileview')}
                  </button>
                )}
              </div>
            </div>

            <div>
              <Label className="text-caption">과금 방식</Label>
              <select className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-body" value={form.billing_mode || 'TURNKEY'} onChange={(e) => handleChange('billing_mode', e.target.value)}>
                <option value="TURNKEY">턴키 납품 (기본) · 공장 원가에 마진을 얹어 납품</option>
                <option value="MONTHLY">월정액 제조팀 · 공장 가격 그대로, 월 관리 비용</option>
              </select>
              <p className="mt-1 text-micro text-muted-foreground">견적을 만들 때 이 방식에 맞는 기준이 들어갑니다. 고객 화면에는 보이지 않습니다.</p>
            </div>

            <div>
              <Label className="text-caption">{t('clients.form.memo')}</Label>
              <Input value={form.memo} onChange={(e) => handleChange('memo', e.target.value)} placeholder={t('clients.form.memo.placeholder')} />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={handleClose}>{t('common.cancel')}</Button>
              <Button type="submit" disabled={isPending || uploading}>
                {editTarget ? t('clients.form.save') : t('common.register')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* 고객사 목록 */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1,2,3].map(i => <Card key={i} className="h-40 animate-pulse bg-muted" />)}
        </div>
      ) : clients.length === 0 ? (
        <Card className="p-12 text-center">
          <Users className="w-12 h-12 mx-auto text-muted-foreground/40" />
          <p className="mt-4 text-title font-semibold">{t('clients.empty')}</p>
          <p className="text-body text-muted-foreground mt-1">{t('clients.empty.hint')}</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {clients.map((c) => (
            <Card key={c.id} className="hover:shadow-lg transition-shadow group">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle className="text-title">{c.company_name}</CardTitle>
                    {c.contact_person && (
                      <p className="text-caption text-muted-foreground mt-0.5">{t('clients.contact')} {c.contact_person}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary" className="text-micro">{t('clients.badge')}</Badge>
                    <Button size="icon" variant="ghost" className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => openEdit(c)}>
                      <Pencil className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-1.5 text-body text-muted-foreground">
                {c.phone && (
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>{c.phone}</span>
                  </div>
                )}
                {c.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate">{c.email}</span>
                  </div>
                )}
                {c.address && (
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="line-clamp-1">{c.address}</span>
                  </div>
                )}
                {c.business_registration_url && (
                  <button type="button" onClick={() => openStoredFile(c.business_registration_url).catch(() => {})}
                    className="flex items-center gap-2 text-primary hover:underline">
                    <FileText className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="text-caption">{t('clients.brn.view')}</span>
                  </button>
                )}
                {c.memo && (
                  <p className="text-micro text-muted-foreground/70 pt-1 border-t line-clamp-2">{c.memo}</p>
                )}
                <Button asChild variant="outline" size="sm" className="w-full mt-2 gap-1.5 text-caption h-8">
                  <Link to={`/clients/${c.id}/dashboard`}>
                    <LayoutDashboard className="w-3.5 h-3.5" />
                    고객사 프로필 열기
                  </Link>
                </Button>
                <CreateClientTeamButton company={c} hasTeam={clientTenants.some((t) => t.company_id === c.id)} />
                {clientTenants.some((t) => t.company_id === c.id) && (
                  <Button type="button" variant="ghost" size="sm" className="w-full h-8 gap-1.5 text-caption" onClick={() => setTeamOf(c)}>
                    <Users className="w-3.5 h-3.5" />고객 계정·역할·결재 규칙
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}