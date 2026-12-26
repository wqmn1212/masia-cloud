import React, { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Boxes, Loader2, ClipboardCheck, Sparkles, Workflow } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import ProtoStageBar from '@/components/prototype/ProtoStageBar';
import ProtoSummary from '@/components/prototype/ProtoSummary';
import RequirementsTab from '@/components/prototype/RequirementsTab';
import DesignTab from '@/components/prototype/DesignTab';
import BomTab from '@/components/prototype/BomTab';
import PcbTab from '@/components/prototype/PcbTab';
import BuildTab from '@/components/prototype/BuildTab';
import ViewerTab from '@/components/prototype/ViewerTab';
import TestsTab from '@/components/prototype/TestsTab';
import FinishTab from '@/components/prototype/finish/FinishTab';
import ToolingWorkspace from '@/components/prototype/ToolingWorkspace';
import { protoKeys, useProtoProject, useProtoTests, useProtoVersions } from '@/lib/prototypeApi';
import { fmtDate } from '@/lib/prototype';

const TABS = [['req', '요구사항'], ['design', '설계 초안'], ['bom', '부품표'], ['pcb', 'PCB 부품'], ['build', '제작'], ['viewer', '3D 검토'], ['finish', '후처리·렌더'], ['tests', '시험·개선'], ['tooling', '금형 제작']];

export default function PrototypeDetail() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  // ?tab=viewer 처럼 주소로 탭을 열 수 있다 (개발 워크벤치의 바로 가기)
  const [tab, setTab] = useState(() => (TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'req'));
  const { data: project, isLoading, error } = useProtoProject(projectId);
  const { data: versions = [] } = useProtoVersions(projectId);
  const { data: tests = [] } = useProtoTests(projectId);

  const refresh = () => ['project', 'versions', 'tests'].forEach((k) => qc.invalidateQueries({ queryKey: protoKeys[k](projectId) })) || qc.invalidateQueries({ queryKey: protoKeys.list });

  if (isLoading) return <div className="py-24 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>;
  if (error || !project) return <div className="py-24 text-center text-body text-muted-foreground">시제품을 찾을 수 없습니다. <Link to="/prototypes" className="text-primary">목록으로</Link></div>;

  const setStage = async (stage) => { await base44.entities.ProtoProject.update(project.id, { stage }); refresh(); };
  const props = { project, versions, tests, user, onChanged: refresh };

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div>
        <Link to="/prototypes" className="inline-flex items-center gap-1 text-label text-muted-foreground hover:text-foreground"><ArrowLeft className="w-4 h-4" />시제품 목록</Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{project.title}</h1>
            <p className="text-caption text-muted-foreground">담당 {project.owner_name || '-'} · 최근 변경 {fmtDate(project.updated_date)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link to={`/prototypes/${project.id}/studio`}><Boxes className="w-4 h-4" />통합 설계실 (부품 끌어다 조립)</Link></Button>
            <Button asChild variant="outline"><Link to={`/prototypes/${project.id}/concept`}><Sparkles className="w-4 h-4" />컨셉 스튜디오 (3D 프리뷰)</Link></Button>
            <Button asChild variant="outline"><Link to={`/prototypes/${project.id}/develop`}><Workflow className="w-4 h-4" />개발 워크벤치 (3D 도면·회로·블루투스)</Link></Button>
            <Button asChild><Link to={`/prototypes/${project.id}/review`}><ClipboardCheck className="w-4 h-4" />설계 검토 워크스페이스</Link></Button>
          </div>
        </div>
      </div>
      <div className="rounded-xl border bg-card p-4"><ProtoStageBar stage={project.stage} onSelect={setStage} /></div>
      <ProtoSummary project={project} versions={versions} tests={tests} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap h-auto">{TABS.map(([k, l]) => <TabsTrigger key={k} value={k}>{l}</TabsTrigger>)}</TabsList>
        <TabsContent value="req" className="mt-4"><RequirementsTab {...props} /></TabsContent>
        <TabsContent value="design" className="mt-4"><DesignTab {...props} /></TabsContent>
        <TabsContent value="bom" className="mt-4"><BomTab {...props} /></TabsContent>
        <TabsContent value="pcb" className="mt-4"><PcbTab {...props} /></TabsContent>
        <TabsContent value="build" className="mt-4"><BuildTab {...props} /></TabsContent>
        <TabsContent value="viewer" className="mt-4"><ViewerTab {...props} /></TabsContent>
        <TabsContent value="finish" className="mt-4"><FinishTab {...props} /></TabsContent>
        <TabsContent value="tests" className="mt-4"><TestsTab {...props} /></TabsContent>
        <TabsContent value="tooling" className="mt-4"><ToolingWorkspace key={`${user?.id}-${project.id}`} {...props} /></TabsContent>
      </Tabs>
    </div>
  );
}