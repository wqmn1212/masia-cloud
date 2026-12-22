import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import BomTable from '@/components/prototype/BomTable';
import ConnectionList from '@/components/prototype/ConnectionList';
import Pill from '@/components/prototype/Pill';
import { VERSION_STATUS, fmtDate } from '@/lib/prototype';

// 현재(승인) 설계의 부품표·연결 — 승인 전이면 최신 버전을 보여 준다
export default function BomTab(props) {
  return <div className="space-y-4"><DesignBom {...props} /><StepBom projectId={props.project.id} /></div>;
}

// STEP 도면 분석에서 이 시제품으로 저장한 기구 부품표
function StepBom({ projectId }) {
  const { data: items = [] } = useQuery({ queryKey: ['proto-step-bom', projectId], queryFn: () => base44.entities.BomItem.filter({ project_id: projectId }, '-created_date', 500) });
  const sets = [...items.reduce((m, b) => m.set(b.bom_set_id, [...(m.get(b.bom_set_id) || []), b]), new Map()).values()];
  return (
    <div className="space-y-3 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-title font-semibold">STEP 기구 부품표</p><Link to="/bom-extractor" className="text-label text-primary hover:underline">STEP 도면 분석 열기</Link></div>
      {!sets.length && <p className="text-caption text-muted-foreground">STEP 도면 분석에서 저장할 때 이 시제품을 고르면 여기에 나옵니다.</p>}
      {sets.map((list, i) => (
        <details key={list[0].bom_set_id} open={i === 0} className="rounded-lg border">
          <summary className="cursor-pointer px-3 py-2 text-label font-medium">{list[0].source_file_name} <span className="font-normal text-muted-foreground">· 부품 {list.length}개 · {fmtDate(list[0].created_date)}</span></summary>
          <div className="overflow-x-auto border-t">
            <table className="w-full text-caption">
              <thead className="bg-muted text-left"><tr>{['부품', '수량', '재질', '중량 (g)', '크기 (mm)', '구분'].map((h) => <th key={h} className="whitespace-nowrap px-3 py-1.5">{h}</th>)}</tr></thead>
              <tbody>{list.map((b) => <tr key={b.id} className="border-t"><td className="px-3 py-1.5">{b.display_name || b.part_name}</td><td className="px-3 py-1.5 tabular-nums">{b.quantity || 1}</td><td className="whitespace-nowrap px-3 py-1.5">{b.material}{!b.is_purchased && !b.material_confirmed ? ' (추정)' : ''}</td><td className="px-3 py-1.5 tabular-nums">{b.weight_g != null ? Number(b.weight_g).toFixed(1) : '-'}</td><td className="whitespace-nowrap px-3 py-1.5 tabular-nums">{[b.bbox_x_mm, b.bbox_y_mm, b.bbox_z_mm].map((v) => Number(v || 0).toFixed(1)).join(' × ')}</td><td className="whitespace-nowrap px-3 py-1.5">{b.is_purchased ? '구매품' : '제작품'}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      ))}
    </div>
  );
}

function DesignBom({ project, versions }) {
  const v = versions.find((x) => x.id === project.current_version_id) || versions[0];
  if (!v) return <div className="rounded-xl border border-dashed bg-card p-10 text-center text-body text-muted-foreground">설계 초안을 만들면 부품표가 여기에 나옵니다.</div>;
  const bom = v.bom || [];
  const needs = bom.filter((b) => b.verify_status !== 'VERIFIED').length;
  const qty = bom.reduce((s, b) => s + (Number(b.qty) || 0), 0);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {[['부품 종류', bom.length], ['총 수량', qty], ['검증 대기', needs]].map(([l, n]) => (
          <div key={l} className="rounded-xl border bg-card p-4"><p className="text-caption text-muted-foreground">{l}</p><p className="mt-1 text-2xl font-bold tabular-nums">{n}</p></div>
        ))}
      </div>
      <div className="rounded-xl border bg-card p-5 space-y-3">
        <div className="flex items-center gap-2"><p className="text-title font-semibold">v{v.version_no} PCB 부품표</p><Pill meta={VERSION_STATUS[v.status]} /></div>
        {v.id !== project.current_version_id && <p className="text-caption text-warning-text">아직 승인된 설계가 없어 최신 초안을 보여 줍니다.</p>}
        <BomTable bom={bom} />
      </div>
      <div className="rounded-xl border bg-card p-5 space-y-3">
        <p className="text-title font-semibold">연결 관계 · 신호</p>
        <ConnectionList connections={v.connections} />
      </div>
    </div>
  );
}