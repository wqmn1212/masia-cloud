import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Box } from 'lucide-react';
import MoldReviewHistory from '@/components/moldreview/MoldReviewHistory';
import PrivateDrawingPanel from '@/components/prototype/tooling/PrivateDrawingPanel';
import ToolingBoard from '@/components/prototype/tooling/ToolingBoard';

export default function ToolingWorkspace({ project, versions, user }) {
  const [drawing, setDrawing] = useState(null);
  return <div className="space-y-5">
    <header className="rounded-xl border bg-card p-6"><p className="text-caption font-semibold text-primary">시제품 / 금형 제작</p><h2 className="mt-1 text-2xl font-bold">{project.title} · 금형 제작</h2><p className="mt-2 text-body text-muted-foreground">검토한 설계를 제작 사양으로 확정하고, 공장 증빙과 승인 이력을 한곳에서 관리합니다.</p></header>
    <section className="rounded-xl border bg-card p-5"><Box className="text-primary" /><h3 className="mt-3 text-title font-semibold">시제품 검토 자료</h3><p className="text-caption text-muted-foreground">3D·시뮬레이션 결과는 참고 자료이며 실제 성형이나 품질을 검증하지 않습니다.</p><div className="mt-3 flex flex-wrap gap-3 text-label text-primary"><Link to={`/prototypes/${project.id}/review`}>설계 검토</Link><Link to={`/prototypes/${project.id}/develop`}>3D·동작 시뮬레이션</Link></div></section>
    <section className="space-y-3 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-title font-semibold">금형 사전 검토 기록</h3><Link to={`/mold-review?project=${project.id}`} className="text-label text-primary hover:underline">금형 사전 검토 열기</Link></div>
      <MoldReviewHistory projectId={project.id} empty="이 시제품에 저장한 금형 검토가 없습니다. 금형 사전 검토에서 저장할 때 이 시제품을 고르면 여기에 나옵니다." />
    </section>
    <PrivateDrawingPanel project={project} versions={versions} user={user} picked={drawing} onPick={setDrawing} />
    <ToolingBoard project={project} user={user} drawing={drawing} />
  </div>;
}