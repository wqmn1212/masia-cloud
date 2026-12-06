import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FolderInput, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { protoKeys } from '@/lib/prototypeApi';
import { importCardFiles } from '@/lib/protoCardApi';

// 카드에 연결된 시제품: 카드 첨부를 자료함으로 가져온다 (이미 가져온 파일은 건너뜀)
export default function CardFilesImportButton({ projectId, cardId, by, className = '' }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const n = await importCardFiles(projectId, cardId, by);
      await Promise.all([qc.invalidateQueries({ queryKey: protoKeys.project(projectId) }), qc.invalidateQueries({ queryKey: ['card-protos'] })]);
      toast({ title: n ? `카드 첨부 ${n}개를 시제품 자료함으로 가져왔습니다` : '새로 가져올 카드 첨부가 없습니다' });
    } catch (e) { toast({ title: `가져오지 못했습니다: ${e.message || e}`, variant: 'destructive' }); }
    setBusy(false);
  };
  return (
    <Button size="sm" variant="ghost" className={className} onClick={run} disabled={busy}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderInput className="h-3.5 w-3.5" />}카드 첨부 가져오기
    </Button>
  );
}