import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Repeat, UserRound } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import PdfButton from '@/components/reports/PdfButton';
import { generateProjectSummaryPDF } from '@/lib/reportPdf';
import ClientReorderDialog from './ClientReorderDialog';
import { base44 } from '@/api/base44Client';
import { withClientView } from '@/lib/clientView';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import ClientOverviewPanel from './ClientOverviewPanel';
import ClientMilestonePanel from './ClientMilestonePanel';
import ClientQuotationTab from './ClientQuotationTab';
import ClientMfgReport from './ClientMfgReport';
import ClientChatPanel from './ClientChatPanel';
import ClientSettlementPanel from './ClientSettlementPanel';
import ClientQCPanel from './ClientQCPanel';
import ClientShipmentPanel from './ClientShipmentPanel';
import ClientFactoryCheck from './ClientFactoryCheck';
import ClientClaimPanel from './ClientClaimPanel';
import ClientGoldenSample from './ClientGoldenSample';
import ClientImportRequirements from './ClientImportRequirements';
import ClientSharedFiles from '@/components/client/ClientSharedFiles';
import ClientFileReviewSection from './filereview/ClientFileReviewSection';
import { ClientDecisionProvider } from './approval/ClientDecisionContext';
import ClientDevTab, { devQueryKey } from './ClientDevTab';
import DesignRoomsPanel from '@/components/design/DesignRoomsPanel';
import ClientRequestSection from '@/components/requests/ClientRequestSection';

const TABS = ['overview', 'quotation', 'qc', 'chat', 'settlement', 'files', 'dev'];

// 고객 전용 카드 모달 — 진행 정보 · 견적 · 검수 · 문의 · 결제 · 파일 탭, 시제품을 공개했으면 개발 탭.
// 어드민 CardModal 에 조건 분기를 넣지 않고 별도 컴포넌트로 분리해 원가 노출 경로를 원천 차단한다.
export default function ClientCardModal({ cardId, open, onClose, initialTab, onOpenCard }) {
  const { user } = useAuth();
  const [reorderOpen, setReorderOpen] = useState(false);
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['client-card-detail', cardId],
    queryFn: async () => {
      const res = await base44.functions.invoke('getClientCardDetail', withClientView({ card_id: cardId }));
      return res.data;
    },
    enabled: !!cardId && open,
  });
  // 개발 중인 시제품을 담당자가 공개했을 때만 "개발" 탭을 보인다
  const { data: dev } = useQuery({
    queryKey: devQueryKey(cardId),
    queryFn: async () => (await base44.functions.invoke('protoClient', withClientView({ action: 'list', card_id: cardId }))).data,
    enabled: !!cardId && open, staleTime: 30_000,
  });
  const devProjects = dev?.projects || [];
  const devPending = devProjects.some((p) => p.pending.eco + p.pending.doc > 0);
  // 담당자가 요청한 자료 (진행 정보 탭 맨 위)
  const { data: reqData } = useQuery({
    queryKey: ['client-requests-portal', cardId],
    queryFn: async () => (await base44.functions.invoke('clientRequest', withClientView({ action: 'list', card_id: cardId }))).data,
    enabled: !!cardId && open, staleTime: 30_000,
  });
  const requests = reqData?.requests || [];
  const reqWaiting = requests.some((r) => r.status === 'OPEN' && r.progress.waiting > 0);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="touch-form h-[100dvh] max-h-[100dvh] w-full max-w-2xl grid-cols-[minmax(0,1fr)] content-start overflow-y-auto border-0 p-4 sm:h-auto sm:max-h-[92vh] sm:w-[95vw] sm:border sm:p-6">
        {isError ? <div className="py-8 space-y-3"><p role="alert" className="text-body text-destructive">카드 정보를 불러오지 못했습니다.</p><button type="button" onClick={() => refetch()} disabled={isFetching} className="text-body text-primary">다시 불러오기</button></div> : isLoading || !data?.card ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
        ) : (
          <>
            <DialogHeader className="text-left">
              <DialogTitle className="break-words pr-8 text-title">{data.card.title}</DialogTitle>
              {data.pm && (
                <p className="flex flex-wrap items-center gap-x-1.5 text-label text-muted-foreground">
                  <UserRound className="h-3.5 w-3.5" />담당 PM <span className="font-medium text-foreground">{data.pm.name}</span>{data.pm.reply_hours && <span>· 답변 {data.pm.reply_hours}</span>}<span>· 문의 탭에 남기시면 담당 PM이 답합니다</span>
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="mr-auto text-caption text-primary" disabled={isFetching} onClick={() => refetch()}>{isFetching ? '불러오는 중...' : '최신 일정·입금 상태 새로고침'}</button>
                <PdfButton generate={() => generateProjectSummaryPDF(data)} label="보고용 PDF" className="h-8" />
                {user?.account_tier === 'client' && ['PRODUCTION', 'DONE'].includes(data.card.status) && (
                  <Button type="button" size="sm" className="h-8 gap-1.5" onClick={() => setReorderOpen(true)}><Repeat className="h-3.5 w-3.5" />재주문 요청</Button>
                )}
              </div>
            </DialogHeader>
            <ClientReorderDialog open={reorderOpen} onOpenChange={setReorderOpen} card={data.card} onOpenCard={onOpenCard} />
            <ClientDecisionProvider cardId={data.card.id} approvals={data.approvals || []} team={data.team || null}>
            <Tabs key={`${cardId}-${initialTab || ''}-${devProjects.length > 0}`} defaultValue={TABS.includes(initialTab) && (initialTab !== 'dev' || devProjects.length) ? initialTab : 'overview'} className="mt-3">
              <TabsList className={`sticky -top-4 z-20 flex h-auto w-full justify-start overflow-x-auto sm:static sm:grid sm:h-9 ${devProjects.length ? 'sm:grid-cols-7' : 'sm:grid-cols-6'}`}>
                <TabsTrigger value="overview" className="relative min-h-[40px] flex-auto px-2 text-caption sm:min-h-0 sm:px-3 sm:text-body">진행 정보{reqWaiting && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-destructive" aria-label="보내 주실 자료 있음" />}</TabsTrigger>
                <TabsTrigger value="quotation" className="min-h-[40px] flex-auto px-2 text-caption sm:min-h-0 sm:px-3 sm:text-body">견적서</TabsTrigger>
                <TabsTrigger value="qc" className="relative min-h-[40px] flex-auto px-2 text-caption sm:min-h-0 sm:px-3 sm:text-body">
                  검수
                  {((data.qc_reports || []).some((r) => r.decision !== 'APPROVED') || data.quality_spec?.decision === 'PENDING') && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-destructive" aria-label="확인할 검수 결과 있음" />}
                </TabsTrigger>
                <TabsTrigger value="chat" className="min-h-[40px] flex-auto px-2 text-caption sm:min-h-0 sm:px-3 sm:text-body">문의</TabsTrigger>
                <TabsTrigger value="settlement" className="relative min-h-[40px] flex-auto px-2 text-caption sm:min-h-0 sm:px-3 sm:text-body">
                  결제
                  {(data.payment_stages || []).some((st) => st.request_state === 'REQUESTED') && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-destructive" aria-label="결제 요청 있음" />}
                </TabsTrigger>
                <TabsTrigger value="files" className="relative min-h-[40px] flex-auto px-2 text-caption sm:min-h-0 sm:px-3 sm:text-body">
                  파일
                  {(data.file_reviews || []).some((r) => r.status === 'PENDING') && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-destructive" aria-label="확인할 디자인 있음" />}
                </TabsTrigger>
                {devProjects.length > 0 && (
                  <TabsTrigger value="dev" className="relative min-h-[40px] flex-auto px-2 text-caption sm:min-h-0 sm:px-3 sm:text-body">
                    개발
                    {devPending && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-destructive" aria-label="승인·확인할 것 있음" />}
                  </TabsTrigger>
                )}
              </TabsList>
              <TabsContent value="overview" className="mt-4">
                <ClientRequestSection cardId={data.card.id} requests={requests} />
                <ClientShipmentPanel cardId={data.card.id} shipments={data.shipments || []} onChanged={refetch} />
                <ClientMilestonePanel milestones={data.milestones} />
                <ClientFactoryCheck check={data.factory_check || null} />
                <ClientImportRequirements list={data.import_requirements || []} />
                <ClientOverviewPanel card={data.card} />
              </TabsContent>
              <TabsContent value="quotation" className="mt-4">
                <ClientMfgReport cardId={data.card.id} />
                <ClientQuotationTab cardId={data.card.id} cardTitle={data.card.title} clientName={data.card.client_name || ''} />
              </TabsContent>
              <TabsContent value="qc" className="mt-4">
                <ClientGoldenSample sample={data.card.golden_sample || null} />
                <ClientQCPanel cardId={data.card.id} reports={data.qc_reports || []} spec={data.quality_spec || null} />
                <ClientClaimPanel cardId={data.card.id} claims={data.claims || []} onChanged={refetch} />
              </TabsContent>
              <TabsContent value="chat" className="mt-4">
                <ClientChatPanel cardId={data.card.id} chats={data.chats || []} />
              </TabsContent>
              <TabsContent value="files" className="mt-4">
                <ClientFileReviewSection cardId={data.card.id} reviews={data.file_reviews || []} />
                <DesignRoomsPanel cardId={data.card.id} />
                <ClientSharedFiles cardId={data.card.id} />
              </TabsContent>
              {devProjects.length > 0 && (
                <TabsContent value="dev" className="mt-4">
                  <ClientDevTab cardId={data.card.id} projects={devProjects} />
                </TabsContent>
              )}
              <TabsContent value="settlement" className="mt-4">
                <ClientSettlementPanel cardId={data.card.id} stages={data.payment_stages || []} factoryPayment={data.factory_payment || null} receipts={(data.attachments || []).filter((a) => a.document_type?.startsWith('REMITTANCE_'))} canReport={user?.account_tier === 'client'} />
              </TabsContent>
            </Tabs>
            </ClientDecisionProvider>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}