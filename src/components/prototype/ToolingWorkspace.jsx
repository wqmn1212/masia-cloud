import React from 'react';
import { Link } from 'react-router-dom';
import { Box, FileLock2, Factory } from 'lucide-react';

const stages = ['DFM·제조 사양', '견적·내부 승인', '금형 발주', '금형 가공', '시사출·수정', '양산 인계'];
export default function ToolingWorkspace({ project }) {
  return <div className="space-y-5">
    <header className="rounded-xl border bg-card p-6"><p className="text-caption font-semibold text-primary">시제품 / 금형 제작</p><h2 className="mt-1 text-2xl font-bold">{project.title} · 금형 제작</h2><p className="mt-2 text-body text-muted-foreground">검토한 설계를 제작 사양으로 확정하고, 공장 증빙과 승인 이력을 한곳에서 관리합니다.</p></header>
    <div className="grid gap-4 lg:grid-cols-2"><section className="rounded-xl border bg-card p-5"><Box className="text-primary" /><h3 className="mt-3 text-title font-semibold">시제품 검토 자료</h3><p className="text-caption text-muted-foreground">3D·시뮬레이션 결과는 참고 자료이며 실제 성형이나 품질을 검증하지 않습니다.</p><div className="mt-3 flex flex-wrap gap-3 text-label text-primary"><Link to={`/prototypes/${project.id}/review`}>설계 검토</Link><Link to={`/prototypes/${project.id}/develop`}>3D·동작 시뮬레이션</Link></div></section><section className="rounded-xl border bg-card p-5"><FileLock2 className="text-primary"/><h3 className="mt-3 text-title font-semibold">내 비공개 도면</h3><p className="text-caption text-muted-foreground">업로드한 도면을 다시 올리지 않고 이 프로젝트에서 재사용합니다.</p></section></div>
    <section className="rounded-xl border bg-card p-5"><h3 className="flex items-center gap-2 text-title font-semibold"><Factory className="w-5 h-5" />제작 진행</h3><p className="mt-1 text-caption text-muted-foreground">예시 단계 안내 · 실제 제작 기록이 아닙니다.</p><ol className="mt-4 grid gap-2 grid-cols-2 lg:grid-cols-6">{stages.map((label, i) => <li key={label} className="rounded-lg border bg-muted/40 p-3 text-label"><span className="block text-caption text-primary">0{i+1}</span>{label}</li>)}</ol></section>
  </div>;
}