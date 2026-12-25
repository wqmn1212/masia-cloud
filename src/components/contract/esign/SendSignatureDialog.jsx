import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Loader2, Send } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import { generateContractPDF } from '@/lib/generateContractPDF';
import { hasEsignClause } from '@/lib/esignContracts';
import { templateMissing, templateOf } from '@/lib/contractTemplates';
import { partiesOf } from '../../../../base44/shared/contractParties.ts';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const EMAIL = /[^\s@·,()]+@[^\s@·,()]+\.[A-Za-z]{2,}/;
// 양식의 '연락 담당자 · 이메일' 한 칸에서 이름과 이메일을 나눈다
const splitContact = (v = '') => { const email = v.match(EMAIL)?.[0] || ''; return { email, name: v.replace(email, '').replace(/[·,/|()]/g, ' ').replace(/\s+/g, ' ').trim() }; };

// 서명 요청 보내기 전 확인 창: 당사자(고객·공장)와 서명자, 기한, 전자서명 조항·금액·당사자명을 한 번 더 보여 주고
// 지금 본문으로 PDF 를 만들어 서버에 올린다. 서버가 지문값을 계산해 원본으로 고정한다.
export default function SendSignatureDialog({ open, onOpenChange, contract, original, factory, clientName, onSent }) {
  const parties = partiesOf(contract, original);
  const withClient = parties.includes('CLIENT'), withFactory = parties.includes('FACTORY'), both = withClient && withFactory;
  const [signer, setSigner] = useState('');
  const [days, setDays] = useState(14);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(false); // 3자: 서로의 회사 이름이 보인다는 확인
  const [priceOk, setPriceOk] = useState(false);
  const [fs, setFs] = useState(() => {
    const f = contract?.template_fields || {}, c = splitContact(f.factory_contact);
    return { company: f.factory_name || contract?.factory_name || factory?.company_name || '', name: c.name || f.factory_rep || factory?.contact_person || '', email: c.email || factory?.email || '' };
  });
  const { data, isLoading } = useQuery({
    queryKey: ['signature-signers', contract?.id], enabled: open && !!contract?.id,
    queryFn: async () => (await base44.functions.invoke('sendSignatureRequest', { mode: 'signers', contract_id: contract.id })).data,
  });
  const signers = data?.signers || [];
  useEffect(() => { if (open && signers.length && !signer) setSigner(signers.find((s) => !s.shared)?.id || signers[0].id); }, [open, signers, signer]);

  const checks = [
    { ok: hasEsignClause(contract?.body), text: '전자서명 조항 (제○조 (전자서명))' },
    ...(withClient ? [{ ok: !!contract?.client_id, text: `고객사 연결${clientName ? `: ${clientName}` : ''}` }] : []),
    // 금액 칸은 공급 계약에만 필요하다 (비밀유지·3자·공장 계약에는 없다)
    ...(!['SUPPLY', 'SERVICE'].includes(contract?.contract_type) ? [] : [{ ok: !!contract?.amount_usd || contract?.contract_type === 'SERVICE', text: contract?.amount_usd ? `계약 금액 USD ${Number(contract.amount_usd).toLocaleString()}` : '계약 금액 (월 구독은 본문의 이용료)' }]),
    { ok: !/_{4,}/.test(contract?.body || ''), text: '본문의 빈칸(____) 채움', warn: true },
  ];
  // 양식으로 만든 계약서: 안 채운 양식 칸 (중국어 품목명 등)
  const tpl = templateOf(contract?.template_key);
  const tplMissing = tpl ? templateMissing(tpl, contract.template_fields || {}) : [];
  if (tpl) checks.push({ ok: !tplMissing.length, text: tplMissing.length ? `양식 칸: ${tplMissing.join(', ')}` : `양식 칸 모두 채움 (${tpl.short})`, warn: true });
  if (data?.client_names?.length) checks.push({ ok: false, text: `공장만 보는 계약서에 고객 이름(${data.client_names.join(', ')})이 있습니다. 지우고 저장한 뒤 보내세요` });
  if (data && !data.aegis?.seal) checks.push({ ok: false, warn: true, text: '이지스 직인 이미지 없음 (오른쪽 전자서명 이지스 서명자 칸에서 올리면 함께 찍힙니다)' });
  const prices = data?.prices || [];
  const factoryOk = !withFactory || (fs.company.trim() && fs.name.trim() && new RegExp(`^${EMAIL.source}$`).test(fs.email.trim()));
  const blocking = checks.some((c) => !c.ok && !c.warn) || !data || (withClient && !signer) || !factoryOk || (both && !seen) || (prices.length > 0 && !priceOk);
  const sel = signers.find((s) => s.id === signer);

  const send = async () => {
    setBusy(true);
    try {
      const file = await generateContractPDF(contract, { returnFile: true, original });
      const res = await base44.functions.invoke('sendSignatureRequest', { mode: 'send', contract_id: contract.id, ...(withClient ? { signer_user_id: signer } : {}), ...(withFactory ? { factory_signer: fs, price_confirmed: priceOk } : {}), due_days: days, pdf_base64: file.base64, page_count: file.pages });
      toast({ title: '서명 요청을 보냈습니다', description: `${res.data.document_no}${withClient ? ' · 고객에게 앱 알림과 메일이 갔습니다' : ''}` });
      onSent?.(res.data);
      onOpenChange(false);
    } catch (e) {
      toast({ title: e?.response?.data?.error || e.message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[96vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Send className="h-4 w-4 text-primary" />전자서명 요청</DialogTitle>
          <DialogDescription>지금 저장된 본문으로 PDF 를 만들어 고정합니다. 보낸 뒤에는 본문을 고칠 수 없고, 고치려면 회수한 뒤 새 버전으로 보냅니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-lg bg-muted/50 p-3 text-body">
            <p className="font-medium">{contract?.contract_title}</p>
            <ul className="mt-2 space-y-1">
              {checks.map((c) => (
                <li key={c.text} className="flex items-center gap-1.5 text-label">
                  {c.ok ? <CheckCircle2 className="h-3.5 w-3.5 text-primary" /> : <AlertTriangle className={`h-3.5 w-3.5 ${c.warn ? 'text-warning-text' : 'text-destructive'}`} />}
                  <span className={c.ok ? '' : c.warn ? 'text-warning-text' : 'text-destructive'}>{c.text}{!c.ok && !c.warn ? ' — 필요' : !c.ok ? ' — 확인하세요' : ''}</span>
                </li>
              ))}
            </ul>
          </div>
          {withClient && <label className="block space-y-1">
            <span className="text-label font-medium text-muted-foreground">{both ? '고객 ' : ''}서명자 ({data?.approvers_only ? '고객사 결재권자' : '고객사 계정'})</span>
            {isLoading ? <div className="flex h-9 items-center"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>
              : signers.length === 0 ? <p className="text-label text-destructive">{data?.approvers_only ? '활성 결재권자 계정이 없습니다. 고객사 관리에서 결재권자를 확인하세요.' : '이 고객사에 활성 계정이 없습니다. 고객 계정을 먼저 만들어 주세요.'}</p>
              : <Select value={signer} onValueChange={setSigner}>
                  <SelectTrigger className="h-9 text-body"><SelectValue placeholder="서명자 선택" /></SelectTrigger>
                  <SelectContent>{signers.map((s) => <SelectItem key={s.id} value={s.id} className="text-body">{s.name || '이름 없음'} · {s.email}</SelectItem>)}</SelectContent>
                </Select>}
            {sel?.shared && <span className="flex items-center gap-1 text-caption text-warning-text"><AlertTriangle className="h-3 w-3" />공용 메일 계정입니다. 누가 서명했는지 남기려면 결재권자 개인 계정을 만들어 보내는 편이 좋습니다.</span>}
          </label>}
          {withFactory && (
            <div className="space-y-1.5 rounded-lg border p-3">
              <p className="text-label font-medium text-muted-foreground">공장 서명자 (계정 없이 링크와 비밀번호로 엽니다)</p>
              <Input value={fs.company} maxLength={120} placeholder="공장 중국어 회사명" aria-label="공장 회사명" onChange={(e) => setFs({ ...fs, company: e.target.value })} />
              <div className="grid gap-1.5 sm:grid-cols-2">
                <Input value={fs.name} maxLength={40} placeholder="서명할 사람 이름" aria-label="공장 서명자 이름" onChange={(e) => setFs({ ...fs, name: e.target.value })} />
                <Input type="email" value={fs.email} maxLength={120} placeholder="이메일 (인증번호 받을 곳)" aria-label="공장 서명자 이메일" onChange={(e) => setFs({ ...fs, email: e.target.value })} />
              </div>
              <p className="text-caption text-muted-foreground">법정대표자나 서명 권한을 위임받은 사람이어야 합니다. 서명할 때 이 이메일로 인증번호가 갑니다.</p>
            </div>
          )}
          {prices.length > 0 && (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-label">
              <Checkbox className="mt-0.5" checked={priceOk} onCheckedChange={(v) => setPriceOk(v === true)} />
              <span><b>고객과 공장이 함께 보는 문서에 금액이 있습니다.</b> 가격은 이지스와 각자 맺는 계약에 적는 편이 안전합니다. 확인했으면 체크하세요.
                <span className="mt-1 block text-caption text-muted-foreground">{prices.slice(0, 3).map((l) => <span key={l} className="block truncate">{l}</span>)}</span></span>
            </label>
          )}
          {both && (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-label">
              <Checkbox className="mt-0.5" checked={seen} onCheckedChange={(v) => setSeen(v === true)} />
              <span>고객과 공장이 서로의 회사 이름과 연락처를 알게 됩니다. 두 회사가 직접 거래하지 않는다는 조항이 본문에 있는지 확인했습니다.</span>
            </label>
          )}
          <label className="block space-y-1">
            <span className="text-label font-medium text-muted-foreground">서명 기한</span>
            <div className="flex items-center gap-2"><Input type="number" min={1} max={60} className="w-24" value={days} onChange={(e) => setDays(e.target.value)} /><span className="text-body text-muted-foreground">일 뒤까지 (기본 14일)</span></div>
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>취소</Button>
          <Button disabled={busy || blocking} onClick={send} className="gap-1.5">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}서명 요청 보내기</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
