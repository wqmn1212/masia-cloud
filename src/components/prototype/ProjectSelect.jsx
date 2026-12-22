import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/** 이미 있는 시제품 고르기 (도면·3D 만들기, STEP 분석, 금형 검토, 2D CAD 도면함이 같이 쓴다) */
export default function ProjectSelect({ value, onChange, empty = '연결하지 않음', label = '시제품', className = 'h-9 w-full', disabled }) {
  const { data: projects = [], isLoading } = useQuery({ queryKey: ['proto-projects', 'picker'], queryFn: () => base44.entities.ProtoProject.list('-updated_date', 200), staleTime: 60_000 });
  return (
    <select value={value || ''} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-label={label} className={`${className} rounded-md border bg-background px-2 text-caption`}>
      <option value="">{isLoading ? '불러오는 중…' : empty}</option>
      {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
    </select>
  );
}
