import React, { useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import ClauseLibraryPanel from '@/components/contract/ClauseLibraryPanel';
import ContractEditor from '@/components/contract/ContractEditor';
import ContractList from '@/components/contract/ContractList';
import SendSignatureDialog from '@/components/contract/esign/SendSignatureDialog';
import FactorySignLinkDialog from '@/components/contract/esign/FactorySignLinkDialog';
import SignaturePanel from '@/components/contract/esign/SignaturePanel';
import SignatureSettingsPanel from '@/components/contract/esign/SignatureSettingsPanel';
import { buildStandardContract } from '@/lib/contractTemplate';
import { addEsignClause, buildServiceContract, buildSupplyContract, defaultContractType } from '@/lib/esignContracts';
import { generateContractPDF } from '@/lib/generateContractPDF';
import { templateContract, templateFields, templateForCompany, templateOf } from '@/lib/contractTemplates';
import { quoteAmount } from '@/lib/quoteAmount';
import { amendKey, partiesOf } from '../../base44/shared/contractParties.ts';

const EMPTY_FORM = {
  id: null,
  quotation_id: '',
  contract_title: '',
  client_name: '',
  factory_name: '',
  contract_date: new Date().toISOString().slice(0, 10),
  amount_usd: '',
  body: '',
  status: 'DRAFT',
  contract_type: 'SUPPLY',
  client_id: '',
  card_id: '',
  service_agreement_id: '',
  template_key: '',
  template_fields: {},
  amends_contract_id: '',
};
const TITLE_SUFFIX = { SUPPLY: '제품 공급 계약서', TRIPARTITE: '3자 제조위탁 및 생산관리 계약서', SERVICE: '서비스 이용 계약서' };
// 견적서 줄 단위로 본문을 만드는 계약 종류. 나머지는 양식으로만 만든다
const FROM_QUOTE = ['SUPPLY', 'TRIPARTITE'];

export default function Contracts() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();
  const [form, setForm] = useState(EMPTY_FORM);
  const bodyRef = useRef(null);
  const [exporting, setExporting] = useState(false);
  const [sending, setSending] = useState(false);
  const [invite, setInvite] = useState(null); // 공장 서명 링크 (보낸 직후 한 번만)

  const { data: contracts = [] } = useQuery({
    queryKey: ['contracts'],
    queryFn: () => base44.entities.Contract.list('-created_date', 100),
  });

  const { data: quotations = [] } = useQuery({
    queryKey: ['contract-quotations'],
    queryFn: () => base44.entities.Quotation.list('-created_date', 100),
  });
  const { data: companies = [] } = useQuery({ queryKey: ['contract-companies'], queryFn: () => base44.entities.Company.filter({ company_type: 'CLIENT' }, 'company_name', 300) });
  const { data: factories = [] } = useQuery({ queryKey: ['contract-factories'], queryFn: () => base44.entities.Company.filter({ company_type: 'FACTORY' }, 'company_name', 300) });
  const { data: cards = [] } = useQuery({ queryKey: ['contract-cards'], queryFn: () => base44.entities.TaskCard.list('-created_date', 300) });
  const { data: agreements = [] } = useQuery({ queryKey: ['contract-agreements'], queryFn: () => base44.entities.ServiceAgreement.list('-start_date', 100) });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['contracts'] });

  const saveMutation = useMutation({
    mutationFn: ({ id, ...data }) => id
      ? base44.entities.Contract.update(id, data)
      : base44.entities.Contract.create(data),
    onSuccess: (saved) => {
      invalidate();
      setForm(prev => ({ ...prev, id: prev.id || saved?.id || null }));
      toast({ title: '계약서를 저장했습니다.' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Contract.delete(id),
    onSuccess: () => { invalidate(); setForm(EMPTY_FORM); },
  });

  const change = (field, value) => setForm(prev => {
    const next = { ...prev, [field]: value };
    if (field === 'client_id') {
      const company = companies.find((c) => c.id === value);
      next.client_name = company?.company_name || prev.client_name;
      // 이 고객사용 양식이 있으면 (예: 도깨비산업기계 → 기계 설비 공급 한·중) 본문을 아직 안 만들었을 때 골라 둔다
      const tpl = templateOf(prev.template_key) || (!prev.body ? templateForCompany(company?.company_name) : null);
      if (tpl) {
        const cur = { ...prev.template_fields };
        // 다른 고객사로 바꾸면 앞 고객사의 이름·주소·대표자를 남기지 않는다
        if (company && prev.client_id && prev.client_id !== value) for (const k of Object.keys(cur)) if (/^(client|buyer)_/.test(k)) cur[k] = '';
        Object.assign(next, { template_key: tpl.key, contract_type: tpl.contract_type, template_fields: templateFields(tpl, { company, current: cur }) });
      }
    }
    return next;
  });

  // 양식 고르기: 고객사·견적서 값으로 칸을 채운다
  // 본문이 남아 있으면 비운다: 앞 양식의 가격이나 회사 이름이 다른 계약에 섞이지 않게 (저장된 계약서는 저장을 눌러야 바뀐다)
  const switchForm = (build) => {
    if (form.body && !window.confirm('양식을 바꾸면 지금 화면의 본문을 비웁니다. 계속할까요?')) return;
    setForm((prev) => {
      const next = build(prev);
      const auto = templateOf(prev.template_key)?.title(prev.template_fields || {});
      const keepTitle = prev.contract_title && prev.contract_title !== auto && !Object.values(TITLE_SUFFIX).some((x) => prev.contract_title.endsWith(x)) && partiesOf(next).includes('CLIENT');
      // 공장 계약에는 고객 금액을 두지 않고, 개발·금형 계약의 금액은 양식이 계산한다: 앞 계약의 금액을 남기지 않는다
      const clearAmount = partiesOf(next).includes('FACTORY') || [prev, next].some((x) => x.contract_type === 'DEVELOPMENT');
      return { ...next, body: '', contract_title: keepTitle ? prev.contract_title : '', ...(clearAmount ? { amount_usd: '' } : {}) };
    });
  };
  const chooseTemplate = (key) => {
    const tpl = templateOf(key);
    if (!tpl || key === form.template_key) return;
    switchForm((prev) => ({
      ...prev, template_key: key, contract_type: tpl.contract_type, amends_contract_id: '',
      template_fields: templateFields(tpl, { company: companies.find((c) => c.id === prev.client_id), quotation: quotations.find((x) => x.id === prev.quotation_id), current: prev.template_fields }),
    }));
  };
  // 견적서·구독 정보로 만드는 기본 양식
  const chooseQuoteForm = (type) => { if (form.template_key || type !== form.contract_type) switchForm((prev) => ({ ...prev, template_key: '', contract_type: type, amends_contract_id: '' })); };

  // 공장 고르기: 거래처에 적힌 이름·주소·연락처를 양식 칸에 넣는다
  const chooseFactory = (id) => {
    const factory = factories.find((x) => x.id === id);
    if (!factory) return;
    setForm((prev) => {
      const tpl = templateOf(prev.template_key);
      const same = prev.template_fields?.factory_name === factory.company_name;
      return { ...prev, factory_name: factory.company_name || prev.factory_name, ...(tpl ? { template_fields: templateFields(tpl, { factory, pickedFactory: true, current: { ...prev.template_fields, ...(same ? {} : { factory_code: '', factory_rep: '', factory_address: '', factory_contact: '' }) } }) } : {}) };
    });
  };

  // 변경 계약: 체결한 계약을 고르면 당사자·제목·체결일을 그대로 가져온다
  const originalOf = (c, depth = 0) => (c?.amends_contract_id && depth < 5 ? contracts.find((x) => x.id === c.amends_contract_id) || null : null);
  const rootOf = (c) => { let x = c; for (let i = 0; i < 5 && x?.contract_type === 'AMENDMENT'; i++) x = originalOf(x) || (i ? x : null); return x && x !== c ? x : null; };
  const amend = (id, base = {}) => setForm((prev) => {
    const from = { ...prev, ...base };
    const o = contracts.find((c) => c.id === id);
    const tpl = templateOf('AMENDMENT');
    if (!o) return { ...from, amends_contract_id: '' };
    const parties = partiesOf(o, rootOf(o));
    const of = o.template_fields || {};
    const company = companies.find((c) => c.id === o.client_id);
    const signed = o.signed_at ? new Date(Date.parse(o.signed_at) + 9 * 3600000).toISOString().slice(0, 10) : '';
    return {
      ...from, template_key: 'AMENDMENT', contract_type: 'AMENDMENT', amends_contract_id: o.id, quotation_id: '', amount_usd: '',
      client_id: parties.includes('CLIENT') ? o.client_id || '' : '', card_id: o.card_id || '', service_agreement_id: '',
      client_name: parties.includes('CLIENT') ? o.client_name || '' : '', factory_name: parties.includes('FACTORY') ? o.factory_name || '' : '',
      contract_title: `${o.contract_title || ''} 변경 계약서`.trim(),
      template_fields: templateFields(tpl, { current: {
        ...from.template_fields, parties: amendKey(parties), orig_title: o.contract_title || '', orig_date: o.contract_date || signed,
        client_name: of.client_name || of.buyer_name || o.client_name || company?.company_name || '', client_rep: of.client_rep || of.buyer_rep || '',
        factory_name: of.factory_name || o.factory_name || '', factory_rep: of.factory_rep || '', aegis_rep: of.aegis_rep || of.seller_rep || '',
      } }),
    };
  });

  const companyOf = (q) => q?.client_id || cards.find((c) => c.id === q?.card_id)?.client_id || '';
  const applyQuotation = (quotationId) => {
    const q = quotations.find(x => x.id === quotationId);
    if (!q) return;
    setForm(prev => {
      const tpl = templateOf(prev.template_key);
      const type = tpl ? tpl.contract_type : prev.body ? prev.contract_type : defaultContractType(q);
      const tf = tpl ? templateFields(tpl, { company: companies.find((c) => c.id === (prev.client_id || companyOf(q))), quotation: q, current: prev.template_fields }) : null;
      return {
        ...prev,
        ...(tpl ? { template_fields: tf } : {}),
        quotation_id: q.id,
        contract_type: type,
        client_id: prev.client_id || companyOf(q),
        card_id: prev.card_id || q.card_id || '',
        contract_title: prev.contract_title || (tpl ? tpl.title(tf) : `${q.client_name || ''} ${q.quote_title || q.product_name || ''} ${TITLE_SUFFIX[type]}`.trim()),
        client_name: q.client_name || prev.client_name,
        factory_name: q.factory_name || prev.factory_name,
        amount_usd: tpl?.amountUsd ? tpl.amountUsd(tf) : tpl && partiesOf({ contract_type: type }).includes('FACTORY') ? '' : quoteAmount(q).usd ?? prev.amount_usd,
      };
    });
  };

  const current = contracts.find((c) => c.id === form.id);
  // 변경 계약의 당사자는 원래 계약을 따른다
  const original = form.contract_type === 'AMENDMENT' ? rootOf(form) : null;

  // 계약 종류에 맞는 양식으로 초안 본문을 만든다 (공급·구독 양식에는 전자서명 조항이 들어 있다)
  const generateDraft = () => {
    const tpl = templateOf(form.template_key);
    if (tpl) {
      // 원래 계약을 골랐으면 당사자는 그 계약을 따른다
      const f = { ...(form.template_fields || {}), ...(original ? { parties: amendKey(partiesOf(original)) } : {}) };
      const t = templateContract(tpl, f);
      const body = tpl.build(f, { contractDate: form.contract_date });
      setForm((prev) => ({
        ...prev,
        contract_type: tpl.contract_type,
        contract_title: prev.contract_title || t.title,
        client_name: t.client_name || prev.client_name,
        factory_name: t.factory_name || prev.factory_name,
        amount_usd: t.amount_usd ?? prev.amount_usd,
        template_fields: f,
        body,
      }));
      toast({ title: '양식으로 계약서 본문을 만들었습니다', description: body.includes('第一条') ? '한국어본과 중국어본이 같은 값으로 들어갔습니다. 확인하고 저장하세요.' : '내용을 확인하고 저장하세요.' });
      return;
    }
    if (form.contract_type === 'SERVICE') {
      const a = agreements.find((x) => x.id === form.service_agreement_id);
      if (!a) return;
      setForm(prev => ({
        ...prev,
        contract_title: prev.contract_title || `${a.company_name || ''} ${TITLE_SUFFIX.SERVICE}`.trim(),
        client_id: prev.client_id || a.company_id || '',
        client_name: prev.client_name || a.company_name || '',
        body: buildServiceContract(a, { clientName: prev.client_name || a.company_name, contractDate: prev.contract_date }),
      }));
      toast({ title: '구독 계약 정보로 계약서 초안을 생성했습니다.' });
      return;
    }
    if (!FROM_QUOTE.includes(form.contract_type || 'SUPPLY')) return;
    const q = quotations.find(x => x.id === form.quotation_id);
    if (!q) return;
    setForm(prev => ({
      ...prev,
      contract_title: prev.contract_title || `${q.client_name || ''} ${q.quote_title || q.product_name || ''} ${TITLE_SUFFIX[prev.contract_type] || ''}`.trim(),
      client_name: q.client_name || prev.client_name,
      factory_name: q.factory_name || prev.factory_name,
      amount_usd: quoteAmount(q).usd ?? prev.amount_usd,
      body: prev.contract_type === 'TRIPARTITE' ? buildStandardContract(q, { contractDate: prev.contract_date }) : buildSupplyContract(q, { clientName: q.client_name || prev.client_name, contractDate: prev.contract_date }),
    }));
    toast({ title: '견적서 정보로 계약서 초안을 생성했습니다.' });
  };

  const exportPDF = async () => {
    setExporting(true);
    try {
      await generateContractPDF(form, { original });
    } finally {
      setExporting(false);
    }
  };

  // 커서 위치에 조항을 삽입 (없으면 본문 끝에 추가)
  const insertClauses = (clauses) => {
    if (['SENT', 'SIGNED'].includes(form.status)) return;
    const text = clauses.map(c => `[${c.title}]\n${c.body}`).join('\n\n');
    const el = bodyRef.current;
    setForm(prev => {
      const body = prev.body || '';
      const pos = el && typeof el.selectionStart === 'number' ? el.selectionStart : body.length;
      const before = body.slice(0, pos);
      const after = body.slice(pos);
      const sep = before && !before.endsWith('\n') ? '\n\n' : '';
      return { ...prev, body: `${before}${sep}${text}\n\n${after}` };
    });
  };

  // AI 비서가 만든 초안처럼 본문이 빈 계약서는 열 때 계약 종류에 맞는 양식으로 채운다 (저장은 직원이)
  const templateFor = (c) => {
    if (c.body || !['DRAFT', 'REVIEW'].includes(c.status || 'DRAFT')) return c.body || '';
    const tpl = templateOf(c.template_key);
    if (tpl) return tpl.build(c.template_fields || {}, { contractDate: c.contract_date });
    if (c.contract_type === 'SERVICE') {
      const a = agreements.find((x) => x.id === c.service_agreement_id);
      return a ? buildServiceContract(a, { clientName: c.client_name || a.company_name, contractDate: c.contract_date }) : '';
    }
    const q = FROM_QUOTE.includes(c.contract_type || 'SUPPLY') ? quotations.find((x) => x.id === c.quotation_id) : null;
    if (!q) return '';
    return c.contract_type === 'TRIPARTITE' ? buildStandardContract(q, { contractDate: c.contract_date }) : buildSupplyContract(q, { clientName: c.client_name || q.client_name, contractDate: c.contract_date });
  };

  const selectContract = (c) => {
    const body = templateFor(c);
    if (body && !c.body) toast({ title: '양식으로 본문을 채웠습니다', description: '빈칸을 확인하고 저장하세요.' });
    selectForm({ ...c, body });
  };
  const selectForm = (c) => setForm({
    id: c.id,
    quotation_id: c.quotation_id || '',
    contract_title: c.contract_title || '',
    client_name: c.client_name || '',
    factory_name: c.factory_name || '',
    contract_date: c.contract_date || '',
    amount_usd: c.amount_usd ?? '',
    body: c.body || '',
    status: c.status || 'DRAFT',
    contract_type: c.contract_type || 'SUPPLY',
    client_id: c.client_id || '',
    card_id: c.card_id || '',
    service_agreement_id: c.service_agreement_id || '',
    template_key: c.template_key || '',
    template_fields: c.template_fields || {},
    amends_contract_id: c.amends_contract_id || '',
  });

  // 알림 링크(/contracts?contract=ID) 또는 비교표 확정(/contracts?quotation=ID)으로 들어온 경우
  const [linked, setLinked] = useState(false);
  useEffect(() => {
    if (linked || !contracts.length && !quotations.length) return;
    const params = new URLSearchParams(window.location.search);
    const cid = params.get('contract');
    const qid = params.get('quotation');
    if (cid) { const c = contracts.find((x) => x.id === cid); if (c) { selectContract(c); setLinked(true); } }
    else if (qid && quotations.some((q) => q.id === qid)) { applyQuotation(qid); setLinked(true); }
  }, [contracts, quotations, linked]);

  const payload = () => ({
    quotation_id: form.quotation_id || undefined,
    contract_title: form.contract_title,
    client_name: form.client_name,
    factory_name: form.factory_name,
    contract_date: form.contract_date || undefined,
    amount_usd: form.amount_usd === '' ? undefined : Number(form.amount_usd),
    body: form.body,
    status: form.status,
    contract_type: form.contract_type || 'SUPPLY',
    client_id: form.client_id || '',
    card_id: form.card_id || '',
    service_agreement_id: form.service_agreement_id || '',
    template_key: form.template_key || '',
    template_fields: form.template_key ? form.template_fields || {} : {},
    amends_contract_id: form.amends_contract_id || '',
  });
  const save = () => saveMutation.mutate({ id: form.id, ...payload() });

  // 서명 요청 전에 지금 화면의 본문을 저장해 서버가 같은 본문을 보게 한다
  const requestSign = async () => {
    try {
      await base44.entities.Contract.update(form.id, payload());
      invalidate();
      setSending(true);
    } catch (e) { toast({ title: e.message, variant: 'destructive' }); }
  };

  const offlineSigned = () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/pdf,image/*';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file || !window.confirm('종이로 서명받은 계약서로 표시할까요? 스캔본을 보관하고 상태를 "체결"로 바꿉니다. 전자서명 기록은 남지 않습니다.')) return;
      try {
        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
        await base44.entities.Contract.update(form.id, { ...payload(), status: 'SIGNED', signed_offline: true, offline_file_uri: file_uri, signed_at: new Date().toISOString() });
        setForm((p) => ({ ...p, status: 'SIGNED' }));
        invalidate();
        toast({ title: '종이 계약 체결로 표시했습니다' });
      } catch (e) { toast({ title: e.message, variant: 'destructive' }); }
    };
    input.click();
  };


  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">계약서 관리</h1>
        <p className="text-body text-muted-foreground mt-1">계약서 양식을 골라 빈칸만 채우면 본문이 만들어집니다. 고객은 포털에서, 공장은 링크로 전자서명합니다. 서명 완료본과 감사 기록은 여기서 보관합니다.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <ContractEditor
            form={form}
            onChange={change}
            quotations={quotations}
            companies={companies}
            cards={cards}
            agreements={agreements}
            onApplyQuotation={applyQuotation}
            onSave={save}
            onReset={() => setForm(EMPTY_FORM)}
            onGenerate={generateDraft}
            onExportPDF={exportPDF}
            onInsertEsign={() => setForm((p) => ({ ...p, body: addEsignClause(p.body, partiesOf(p, original)) }))}
            onRequestSign={requestSign}
            onOfflineSigned={offlineSigned}
            isExporting={exporting}
            isPending={saveMutation.isPending}
            bodyRef={bodyRef}
            onTemplate={chooseTemplate}
            onQuoteForm={chooseQuoteForm}
            factories={factories}
            onFactory={chooseFactory}
            signedContracts={contracts.filter((c) => c.status === 'SIGNED' && c.id !== form.id)}
            original={original}
            onOriginal={(id) => amend(id)}
            onAmend={() => amend(form.id, EMPTY_FORM)}
            onTemplateFields={(f) => setForm((p) => ({ ...p, template_fields: f }))}
          />
          {current && (current.current_request_id || ['SENT', 'SIGNED'].includes(current.status)) && !current.signed_offline && <SignaturePanel key={current.id} contract={current} />}
          <ContractList
            contracts={contracts}
            onSelect={selectContract}
            onDelete={(id) => deleteMutation.mutate(id)}
          />
        </div>
        <div className="space-y-4">
          <SignatureSettingsPanel user={user} />
          <ClauseLibraryPanel onInsert={insertClauses} />
        </div>
      </div>
      {sending && current && (
        <SendSignatureDialog
          open={sending}
          onOpenChange={setSending}
          contract={{ ...current, ...payload(), id: form.id }}
          original={original}
          factory={factories.find((x) => x.company_name && x.company_name === (form.template_fields?.factory_name || form.factory_name))}
          clientName={companies.find((c) => c.id === form.client_id)?.company_name || form.client_name}
          onSent={(res) => { if (res?.factory) setInvite(res); setForm((p) => ({ ...p, status: 'SENT' })); invalidate(); queryClient.invalidateQueries({ queryKey: ['signature-requests', form.id] }); }}
        />
      )}
      <FactorySignLinkDialog invite={invite} onClose={() => setInvite(null)} />
    </div>
  );
}
