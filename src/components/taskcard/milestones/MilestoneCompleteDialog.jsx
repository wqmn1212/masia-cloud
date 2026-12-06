import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useWorkT } from '@/lib/workI18n';
import { todayStr } from '@/lib/milestones';

const RESULT = { PASS: '합격', CONDITIONAL_PASS: '조건부 합격', FAIL: '불합격' };

export default function MilestoneCompleteDialog({ milestone, cardId, onClose, onConfirm }) {
  const { tr, label } = useWorkT();
  const [actual, setActual] = useState('');
  const [shift, setShift] = useState(false);
  const [qcId, setQcId] = useState('');
  const [busy, setBusy] = useState(false);
  const needsQc = !!milestone?.needs_qc_report;
  const { data: reports = [] } = useQuery({ queryKey: ['qc-reports', cardId], queryFn: () => base44.entities.QCReport.filter({ card_id: cardId }, '-created_date', 50), enabled: needsQc });
  useEffect(() => { if (milestone) { setActual(todayStr()); setShift(true); setQcId(milestone.qc_report_id || ''); } }, [milestone]);
  if (!milestone) return null;
  const late = milestone.planned_date && actual > milestone.planned_date;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle className="text-title">{label(milestone)} {tr('완료')}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label className="text-caption">{tr('실제 완료일')}</Label><Input type="date" value={actual} onChange={(e) => setActual(e.target.value)} /></div>
          {needsQc && (
            <div>
              <Label className="text-caption">{tr('QC 보고서 연결 (필수)')}</Label>
              {reports.length ? (
                <Select value={qcId} onValueChange={setQcId}>
                  <SelectTrigger><SelectValue placeholder={tr('보고서 선택')} /></SelectTrigger>
                  <SelectContent>{reports.map((r) => <SelectItem key={r.id} value={r.id} disabled={r.qc_result === 'FAIL'}>{r.created_date?.slice(0, 10)} · {tr(RESULT[r.qc_result] || r.qc_result)}</SelectItem>)}</SelectContent>
                </Select>
              ) : <p className="text-caption text-muted-foreground">{tr('이 카드에 QC 보고서가 없습니다. 업무 탭에서 먼저 작성해 주세요.')}</p>}
            </div>
          )}
          {late && (
            <label className="flex items-center gap-2 text-caption">
              <input type="checkbox" checked={shift} onChange={(e) => setShift(e.target.checked)} />{tr('뒤 단계 계획일도 늦어진 만큼 밀기')}
            </label>
          )}
          <Button className="w-full" disabled={!actual || busy || (needsQc && !qcId)} onClick={async () => { setBusy(true); await onConfirm(actual, shift, qcId); setBusy(false); }}>{busy ? tr('저장 중…') : tr('완료 처리')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}