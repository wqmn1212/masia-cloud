import React from 'react';
import { Globe, Mail, HardDrive, ListChecks, Sparkles } from 'lucide-react';

// AI 비서가 쓸 수 있는 연결 기능 (웹 검색 · 연결 서비스 · 스킬)
const ITEMS = [
  { icon: Globe, label: '웹 검색', hint: '최신 시장·규제·공장 정보 조사' },
  { icon: Mail, label: 'Gmail', hint: '메일 검색·읽기 (대표 계정)' },
  { icon: HardDrive, label: 'Google Drive', hint: '파일 검색·읽기 (대표 계정)' },
  { icon: ListChecks, label: 'Google Tasks', hint: '할 일 조회·추가 (대표 계정)' },
  { icon: Sparkles, label: '스킬 3개', hint: '웹 조사 · 연결 서비스 · 비즈니스 문안' },
];

export default function AssistantCapabilities() {
  return (
    <div className="flex flex-wrap gap-1.5 px-4 md:px-6 py-2 border-b border-border bg-card">
      {ITEMS.map(({ icon: Icon, label, hint }) => (
        <span key={label} title={hint} className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-caption text-muted-foreground">
          <Icon className="w-3.5 h-3.5 text-primary" />{label}
        </span>
      ))}
    </div>
  );
}